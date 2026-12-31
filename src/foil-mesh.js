// Wrapper coordinates are the SVG's print units. +Y is down, +Z faces the viewer.
// A shared camera keeps the tear hit region registered with both printed faces.
export const foilView={width:552,height:700,lens:1100};
export const foilHome={yaw:-14,pitch:-6,roll:-5};
export const limit=(x,a,b)=>Math.min(b,Math.max(a,x));
export const degrees=Math.PI/180;
export function foilRotation({yaw,pitch,roll}){
  const s=Math.sin(yaw*degrees), c=Math.cos(yaw*degrees);
  const a=Math.sin(pitch*degrees), b=Math.cos(pitch*degrees);
  const h=Math.sin(roll*degrees), k=Math.cos(roll*degrees);
  // Column-major Rz Rx Ry, identical to the vertex shader.
  return [k*c-h*a*s,h*c+k*a*s,-b*s, -h*b,k*b,a, k*s+h*a*c,h*s-k*a*c,b*c];
}
export function foilPoint(m,x,y,z){
  const depth=m[2]*x+m[5]*y+m[8]*z;
  const scale=foilView.lens/(foilView.lens-depth);
  return {x:(m[0]*x+m[3]*y+m[6]*z)*scale,
          y:(m[1]*x+m[4]*y+m[7]*z)*scale,depth};
}

const segments=80; // two vertices per crimp tooth
const stride=9;    // position, normal, UV and material index
const stripRows=[0,6,11,16,23,29,34,37,39,42];
const bodyRows=[42,44,47,51,56,62,69,78,90,108,134,163,198,234,270,305,335,360,380,392,400,408,416,423,428,432,438,445,452,461,468];
const blendStep=t=>{t=limit(t,0,1);return t*t*(3-2*t)};

// The two sheets share vertices at the unopened seam. Each grid has hard
// normal boundaries at its folds, including the narrow, rounded side gussets.
export function foilMesh(){
  const grids=[],faces={};
  let count=0;
  function grid(nx,ny,mat,sign){
    const g={nx,ny,mat,sign,start:count};
    grids.push(g);
    count+=nx*ny;
    return g;
  }
  for(const panel of ['body','strip']){
    const n=(panel==='body'?bodyRows:stripRows).length;
    faces[panel]={
      front:grid(segments+1,n,0,1), back:grid(segments+1,n,1,-1),
      left:grid(7,n,2,-1), right:grid(7,n,2,1),
      top:grid(segments+1,2,3,-1), bottom:grid(segments+1,2,3,1)
    };
  }
  const vertices=new Float32Array(count*stride),ids=[];
  for(const {nx,ny,start,sign} of grids){
    for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){
      const a=start+j*nx+i,b=a+1,c=a+nx,d=c+1;
      if(sign>0)ids.push(a,b,c,c,b,d);
      else ids.push(a,c,b,c,d,b);
    }
  }
  const indices=new Uint16Array(ids);
  function put(k,x,y,z,u,v,mat){
    vertices[k]=x;vertices[k+1]=y;vertices[k+2]=z;
    vertices[k+6]=u;vertices[k+7]=v;vertices[k+8]=mat;
  }
  function normals({start,nx,ny,sign}){
    const v=vertices;
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
      const k=stride*(start+j*nx+i);
      const a=i?k-stride:k, b=i<nx-1?k+stride:k;
      const c=j?k-stride*nx:k, d=j<ny-1?k+stride*nx:k;
      const ux=v[b]-v[a],uy=v[b+1]-v[a+1],uz=v[b+2]-v[a+2];
      const vx=v[d]-v[c],vy=v[d+1]-v[c+1],vz=v[d+2]-v[c+2];
      const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;
      const len=sign/(Math.sqrt(x*x+y*y+z*z)||1);
      v[k+3]=x*len;v[k+4]=y*len;v[k+5]=z*len;
    }
  }
  function stitch(g,front,back,atEnd,side){
    const v=vertices;
    for(let j=0;j<g.ny;j++)for(let i=0;i<g.nx;i++){
      const col=side?(atEnd?segments:0):i;
      const row=side?j:(atEnd?front.ny-1:0);
      const a=(front.start+row*front.nx+col)*stride;
      const b=(back.start+row*back.nx+col)*stride;
      const f=side?i/(g.nx-1):j, g1=1-f;
      const bulge=side?Math.sin(f*Math.PI)*(atEnd?1:-1)*Math.abs(v[a+2]-v[b+2])*.35:0;
      put((g.start+j*g.nx+i)*stride,
          v[a]*g1+v[b]*f+bulge,v[a+1]*g1+v[b+1]*f,v[a+2]*g1+v[b+2]*f,
          side?f:col/segments,side?v[a+7]:f,g.mat);
    }
  }

  // Shape the pillow around the card stack, then press it almost flat at
  // either seal. The tooth, crimp and the tiny paper wrinkles are in object space.
  function shape(progress=0,direction=1,face=1,pull=0,flight=0){
    const length=limit(progress,0,1)*320;
    // Roll the detached foil inward instead of inflating an ever larger
    // cylinder. Leave clearance between overlapping turns of the crimp.
    const radius=39,taper=1.32;
    for(const name of ['body','strip']){
      const strip=name==='strip',rows=strip?stripRows:bodyRows;
      const {front,back,left,right,top,bottom}=faces[name];
      for(let i=0;i<=segments;i++){
        const u=i/segments, offset=320*u-160;
        const edge=Math.min(u,1-u)*320;
        const tooth=(i%2===0?5:0);
        const cut=42+Math.sin(i*15.63)*.7+(i%2===0?.85:-.85);
        const across=direction>0?u:1-u;
        const free=Math.max(0,length-across*320);
        // Integrate a unit tangent with a linearly decreasing bend radius.
        // free = radius * bend - taper * bend² / 2, in print units.
        const bend=2*free/(radius+Math.sqrt(radius*radius-2*taper*free));
        const localRadius=radius-taper*bend;
        const sn=Math.sin(bend),cs=Math.cos(bend);
        const arc=localRadius*sn+taper*(1-cs),rise=radius-localRadius*cs-taper*sn;
        const lift=blendStep(free/30);
        for(let j=0;j<rows.length;j++){
          const r=rows[j];
          const y=r===0?tooth:r===468?468-tooth:r===42?cut:r;
          const end=Math.min(y,468-y);
          const inflated=blendStep((end-40)/46);
          const crease=1-blendStep((end-38)/70);
          const rim=blendStep(edge/16);
          const x=offset*(1-inflated*.032);
          const crimp=end<39?Math.cos(i*Math.PI)*.33:0;
          const wrinkle=(Math.sin(i*.86+y*.039)+.48*Math.cos(i*1.73-y*.086))*crease
             +.58*Math.sin(y*.104+i*.61)*(1-rim);
          const depth=.91+crimp+inflated*(5+7*rim+4*Math.cos((u-.5)*Math.PI)+.6*Math.sin(y*.042))
             +wrinkle*blendStep((end-39)/11)*1.22;
          for(let s=1;s>=-1;s-=2){
            const g=s===1?front:back,k=(g.start+j*g.nx+i)*stride;
            let xx=x, yy=y-234, zz=depth*s;
            if(free>0&&strip){
              // An inextensible rolled strip. Arc length, not a clock, is the
              // distance from this vertex to the moving rupture front.
              xx+=direction*(free-arc+face*zz*sn);
              yy+=rise*(-.08+pull*.075)-lift*4;
              zz=face*rise+zz*cs;
            }else if(free>0){
              const gap=lift*(1-blendStep((y-42)/38));
              yy+=gap*(5+3*progress);
              zz+=s*gap*(3.5+4*progress);
            }
            if(strip&&flight){
              xx+=direction*420*flight;yy-=flight*(250+across*165);
            }
            put(k,xx,yy,zz,s===1?u:1-u,y/468,g.mat);
          }
        }
      }
      stitch(left,front,back,false,true);stitch(right,front,back,true,true);
      stitch(top,front,back,false,false);stitch(bottom,front,back,true,false);
    }
    for(const g of grids)normals(g);
    return vertices;
  }
  shape();
  return {vertices,indices,shape,faces,stride};
}
