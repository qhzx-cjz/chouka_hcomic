import { foilView, foilMesh, foilRotation, limit } from './foil-mesh.js';
import { foilSoftware } from './foil-software.js';

// Use the same embedded vector artwork for the accessible preview and for the
// two texture maps. No cover, remote resource or WebGL library is loaded here.
let printCache;
function foilPrints(){
  if(printCache)return printCache;
  const w=800,h=1170;
  printCache=Promise.all(['#foil','#foil-reverse'].map(async selector=>{
    const node=document.querySelector(selector).content.querySelector('svg').cloneNode(true);
    node.setAttribute('width',w);node.setAttribute('height',h);
    const image=new Image();
    const svg=new XMLSerializer().serializeToString(node);
    image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
    await image.decode();
    const atlas=document.createElement('canvas');
    atlas.width=w;atlas.height=h;
    const ctx=atlas.getContext('2d');
    ctx.fillStyle='#382878';ctx.fillRect(0,0,w,h);
    ctx.drawImage(image,0,0,w,h);
    return atlas;
  })).catch(error=>{printCache=null;throw error});
  return printCache;
}

const foilVertex=`
  attribute vec3 position,normal,printing;
  uniform mat3 rotation;
  uniform vec3 camera;
  varying vec3 surface, p, ink;
  void main(){
    p=rotation*position;
    surface=rotation*normal;
    ink=printing;
    float w=1.-p.z/camera.z;
    gl_Position=vec4(2.*p.x/camera.x,-2.*p.y/camera.y,-p.z/640.,w);
  }`;
const foilFragment=`
  precision highp float;
  varying vec3 surface, p, ink;
  uniform sampler2D front,reverseSide;
  void main(){
    vec2 uv=ink.xy;
    vec3 view=normalize(vec3(0.,0.,1100.)-p);
    vec3 n=normalize(surface);
    float gloss=1.;
    vec3 color;
    if(ink.z<1.5){
      color=ink.z<.5?texture2D(front,uv).rgb:texture2D(reverseSide,uv).rgb;
      // A very fine lacquer ripple, stronger near the metal welds.
      float edge=1.-smoothstep(.05,.23,min(uv.y,1.-uv.y));
      float fold=sin(uv.x*102.+uv.y*9.);
      n=normalize(n+vec3(.018*fold+.045*edge*sin(uv.x*250.),
          .015*sin(uv.y*77.+uv.x*12.),0.));
      gloss=.68+.32*edge;
    }else if(ink.z<2.5){
      color=mix(vec3(.12,.075,.31),vec3(.56,.49,.9),.5+.36*cos(uv.x*25.13));
      gloss=1.3;
    }else{
      color=mix(vec3(.42,.38,.66),vec3(.94,.95,1.),abs(uv.y-.5)*2.);
    }
    if(!gl_FrontFacing){n=-n;color=vec3(.68,.65,.79);}
    float nv=max(0.,dot(n,view));
    float rim=pow(1.-min(nv,1.),3.);
    vec3 refl=reflect(-view,n);
    // Large diffuse softbox and two narrow strip lights reflected in the foil.
    float diffuse=dot(n,normalize(vec3(-.38,-.43,1.)));
    float panel=dot(refl,normalize(vec3(-.66,-.18,.73)));
    float strip=refl.x-.34*refl.y;
    float soft=pow(max(panel,0.),13.);
    float shine=pow(max(0.,1.-abs(strip-.54)),17.)
                +.72*pow(max(0.,1.-abs(strip+.88)),28.);
    float crossLight=pow(max(0.,1.-abs(refl.y+.64*refl.x+.4)),22.);
    vec3 spectral=.54+.46*cos(7.*strip+uv.y*5.+vec3(.0,2.09,4.19));
    vec3 result=color*(.77+.26*diffuse+.06*soft);
    result+=(.07*soft+.22*shine+.09*crossLight)*gloss*vec3(.95,.97,1.);
    result+=spectral*(.04*soft+.12*shine+.035*crossLight)*gloss;
    result+=rim*vec3(.17,.15,.29);
    gl_FragColor=vec4(result,1.);
  }`;

function foilGpu(canvas,mesh,images){
  const gl=canvas.getContext('webgl',{alpha:true,antialias:true,depth:true,
    powerPreference:'low-power',preserveDrawingBuffer:false});
  if(!gl)throw Error('WebGL unavailable');
  const program=gl.createProgram();
  function compile(type,code){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,code);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);gl.deleteShader(shader);
  }
  compile(gl.VERTEX_SHADER,foilVertex);compile(gl.FRAGMENT_SHADER,foilFragment);
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const buffers=[gl.createBuffer(),gl.createBuffer()];
  gl.bindBuffer(gl.ARRAY_BUFFER,buffers[0]);
  gl.bufferData(gl.ARRAY_BUFFER,mesh.vertices,gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,buffers[1]);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);
  for(const [i,name] of ['position','normal','printing'].entries()){
    const location=gl.getAttribLocation(program,name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location,3,gl.FLOAT,false,mesh.stride*4,i*12);
  }
  const textures=images.map((im,i)=>{
    const texture=gl.createTexture();
    gl.activeTexture(gl.TEXTURE0+i);
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);
    gl.uniform1i(gl.getUniformLocation(program,i?'reverseSide':'front'),i);
    return texture;
  });
  gl.enable(gl.DEPTH_TEST);gl.frontFace(gl.CW);
  const turn=gl.getUniformLocation(program,'rotation');
  gl.uniform3f(gl.getUniformLocation(program,'camera'),foilView.width,foilView.height,foilView.lens);
  if(gl.getError()!==gl.NO_ERROR)throw Error('Unable to prepare textures');
  return {
    name:'webgl',
    draw(rotation,changed){
      if(changed)gl.bufferSubData(gl.ARRAY_BUFFER,0,mesh.vertices);
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix3fv(turn,false,rotation);
      gl.drawElements(gl.TRIANGLES,mesh.indices.length,gl.UNSIGNED_SHORT,0);
    },
    release(){
      if(gl.isContextLost())return;
      buffers.forEach(buffer=>gl.deleteBuffer(buffer));
      textures.forEach(texture=>gl.deleteTexture(texture));
      gl.deleteProgram(program);
    }
  };
}

// There is only one wrapper in the game. Retain its graphics context across
// tab changes, but suspend drawing and observation when home is not visible.
let foilStage;
function makeStage(images,software){
  const mesh=foilMesh();
  let renderer,canvas=document.createElement('canvas');
  if(!software){
    try{renderer=foilGpu(canvas,mesh,images)}
    catch{canvas=document.createElement('canvas')}
  }
  if(!renderer)renderer=foilSoftware(canvas,mesh,images);
  canvas.className='foil-scene';canvas.setAttribute('aria-hidden','true');
  canvas.style.width=foilView.width/320*100+'%';
  canvas.style.height=foilView.height/468*100+'%';
  const stage={mesh,renderer,canvas,onLoss:null};
  if(renderer.name==='webgl')canvas.addEventListener('webglcontextlost',()=>{
    // The browser need not restore this context. Drop it, retaining the
    // caller's current pose and exact seam state on the new software canvas.
    if(foilStage!==stage)return;
    canvas.remove();
    foilStage=null;
    stage.onLoss?.();
    stage.onLoss=null;
  },{once:true});
  return stage;
}
export function mountFoil(button){
  let attached=true,ready=false,pose=foilRotation({yaw:0,pitch:0,roll:0});
  let tear=[0,1,1,0],previous=null,scale=1;
  function render(force=false){
    if(!attached||!ready)return;
    const {mesh,renderer,canvas}=foilStage;
    const changed=force||!previous||tear.some((value,i)=>previous[i]!==value);
    if(changed){mesh.shape(...tear);previous=tear}
    renderer.draw(pose,changed);
    if(!button.classList.contains('printed')){
      button.prepend(canvas);
      button.dataset.renderer=renderer.name;
      button.classList.add('printed');
    }
  }
  function resize(){
    if(!ready||!attached)return;
    const {canvas,renderer}=foilStage;
    const dpr=renderer.name==='webgl'?limit(window.devicePixelRatio||1,1.35,2.5):1.25;
    scale=limit(button.clientWidth/320*dpr,.45,2.25);
    const w=Math.round(foilView.width*scale),h=Math.round(foilView.height*scale);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    render(true);
  }
  function attach(images,software=false){
    if(!attached)return;
    foilStage??=makeStage(images,software);
    foilStage.onLoss=()=>{
      ready=false;
      button.classList.remove('printed');
      if(attached)attach(images,true);
    };
    ready=true;resize();
  }
  const watcher=typeof ResizeObserver!=='undefined'?new ResizeObserver(resize):null;
  watcher?.observe(button);
  window.addEventListener('resize',resize);
  foilPrints().then(images=>attach(images)).catch(()=>{
    // If even canvas is blocked the printed SVG and draw buttons remain usable.
    if(attached)button.dataset.renderer='svg';
  });
  return {
    paint(angles,progress,dir,face,pull,flight){
      pose=foilRotation(angles);
      tear=[progress,dir,face,pull,flight];
      render();
    },
    destroy(){
      attached=false;watcher?.disconnect();window.removeEventListener('resize',resize);
      if(ready&&foilStage){
        foilStage.onLoss=null;
        foilStage.canvas.remove();
      }
    }
  };
}
