import { foilView,limit } from './foil-mesh.js';

// A small CPU rasterizer shares the *same* vertex buffer, depth, camera and
// peel with WebGL. Used when GPU contexts are unavailable or have been lost.
export function foilSoftware(canvas,mesh,images){
  const ctx=canvas.getContext('2d',{alpha:true});
  if(!ctx)throw Error('Canvas unavailable');
  const maps=images.map(im=>im.getContext('2d').getImageData(0,0,im.width,im.height).data);
  const tw=images[0].width,th=images[0].height;
  const {vertices:v,indices,stride}=mesh;
  const pts=new Float32Array(v.length);
  let data,depth;
  return {name:'canvas',release(){data=depth=null},draw(m){
    const w=canvas.width,h=canvas.height;
    if(!data||w!==data.width||h!==data.height){
      data=ctx.createImageData(w,h);depth=new Float32Array(w*h);
    }
    const pixels=data.data;
    pixels.fill(0);depth.fill(-Infinity);
    for(let i=0;i<v.length;i+=stride){
      const x=v[i],y=v[i+1],z=v[i+2];
      const d=x*m[2]+y*m[5]+z*m[8],k=foilView.lens/(foilView.lens-d);
      pts[i]=w*(.5+k*(x*m[0]+y*m[3]+z*m[6])/foilView.width);
      pts[i+1]=h*(.5+k*(x*m[1]+y*m[4]+z*m[7])/foilView.height);
      pts[i+2]=d;
      const nx=v[i+3]*m[0]+v[i+4]*m[3]+v[i+5]*m[6];
      const ny=v[i+3]*m[1]+v[i+4]*m[4]+v[i+5]*m[7];
      const nz=v[i+3]*m[2]+v[i+4]*m[5]+v[i+5]*m[8];
      pts[i+3]=.76+.25*(-.38*nx-.43*ny+.83*nz);
      pts[i+4]=62*Math.pow(Math.max(0,1-Math.abs(nx-.32*ny-.28)),10)+24*(1-nz*nz);
      pts[i+5]=v[i+6]*(tw-1);
      pts[i+6]=v[i+7]*(th-1);
    }
    for(let n=0;n<indices.length;n+=3){
      const a=indices[n]*stride,b=indices[n+1]*stride,c=indices[n+2]*stride;
      const ax=pts[a],ay=pts[a+1],bx=pts[b],by=pts[b+1],cx=pts[c],cy=pts[c+1];
      const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);
      if(Math.abs(det)<1e-5)continue;
      const left=Math.max(0,Math.floor(Math.min(ax,bx,cx)));
      const right=Math.min(w-1,Math.ceil(Math.max(ax,bx,cx)));
      const top=Math.max(0,Math.floor(Math.min(ay,by,cy)));
      const bottom=Math.min(h-1,Math.ceil(Math.max(ay,by,cy)));
      const ax1=(by-cy)/det,ay1=(cx-bx)/det,bx1=(cy-ay)/det,by1=(ax-cx)/det;
      const mat=v[a+8],tex=det>0&&mat<2?maps[mat]:null;
      for(let y=top;y<=bottom;y++){
        let i=w*y+left;
        let p=(left+.5-cx)*ax1+(y+.5-cy)*ay1,q=(left+.5-cx)*bx1+(y+.5-cy)*by1;
        for(let x=left;x<=right;x++,i++,p+=ax1,q+=bx1){
          const r=1-p-q;
          if(p<-.00001||q<-.00001||r<-.00001)continue;
          const z=p*pts[a+2]+q*pts[b+2]+r*pts[c+2];
          if(z<depth[i])continue;
          depth[i]=z;
          const light=p*pts[a+3]+q*pts[b+3]+r*pts[c+3];
          const glint=p*pts[a+4]+q*pts[b+4]+r*pts[c+4];
          const k=4*i;
          if(tex){
            const u=(p*pts[a+5]+q*pts[b+5]+r*pts[c+5]+.5)|0;
            const t=(p*pts[a+6]+q*pts[b+6]+r*pts[c+6]+.5)|0;
            const j=4*(t*tw+u);
            pixels[k]=tex[j]*light+glint;
            pixels[k+1]=tex[j+1]*light+glint;
            pixels[k+2]=tex[j+2]*light+glint;
          }else{
            const base=(mat===2?76:192)*light+glint;
            pixels[k]=base;pixels[k+1]=base-11;pixels[k+2]=base+63;
          }
          pixels[k+3]=255;
        }
      }
    }
    ctx.putImageData(data,0,0);
  }};
}
