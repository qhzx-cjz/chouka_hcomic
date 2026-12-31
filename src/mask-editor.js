import { asCover } from './store.js';
import { icon } from './icons.js';

// Use the card's own coordinate system, including for high-DPI previews.
// Only the flattened canvas is ever encoded, never the comparison layer.
const MASK_W=240, MASK_H=330;
export async function prepareCover(file){
  const image=new Image();
  image.src=await asCover(file);
  await image.decode();
  const w=image.naturalWidth,h=image.naturalHeight;
  if(w>8192||h>8192||w*h>8000000)throw Error('请选择不超过 800 万像素、单边不超过 8192 像素的图片');
  const original=document.createElement('canvas');
  original.width=MASK_W;original.height=MASK_H;
  const ctx=original.getContext('2d',{alpha:false});
  ctx.fillStyle='#e8e5f1';ctx.fillRect(0,0,MASK_W,MASK_H);
  const scale=Math.min(MASK_W/w,MASK_H/h);
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(image,(MASK_W-w*scale)/2,(MASK_H-h*scale)/2,w*scale,h*scale);
  const pixels=ctx.getImageData(0,0,MASK_W,MASK_H);
  return {original,pixels,mosaic:coverMosaic(pixels.data)};
}

// Match the upload service's six columns, ten rows and four channel levels.
function coverMosaic(source){
  const dest=new Uint8ClampedArray(source.length);
  for(let top=0;top<MASK_H;top+=33)for(let left=0;left<MASK_W;left+=40){
    const rgb=[0,0,0];
    for(let y=top;y<top+33;y++)for(let x=left;x<left+40;x++){
      const p=(y*MASK_W+x)*4;
      for(let k=0;k<3;k++)rgb[k]+=source[p+k];
    }
    const color=rgb.map(sum=>32+64*Math.floor(sum/(33*40*64)));
    for(let y=top;y<top+33;y++)for(let x=left;x<left+40;x++){
      const p=(y*MASK_W+x)*4;
      dest[p]=color[0];dest[p+1]=color[1];dest[p+2]=color[2];dest[p+3]=255;
    }
  }
  return dest;
}

export function editMask(draft,previous){
  const {original,pixels,mosaic}=draft;
  let [cx,cy,r]=previous||[120,105,46],enabled=!!previous;
  const dialog=document.createElement('dialog');
  dialog.id='mask-editor';
  dialog.setAttribute('aria-labelledby','mask-title');
  dialog.innerHTML=`
    <header class="bar">
      <h2 id="mask-title">编辑封面</h2>
      <button id="mask-compare" type="button">${icon('eye',17)}按住看原图</button>
    </header>
    <p id="mask-help">点按或拖动选择位置，圆圈外自动打码。</p>
    <div class="mask-board">
      <button id="mask-stage" type="button" aria-label="选择清晰区域，方向键移动，加减键缩放" aria-describedby="mask-help" autofocus>
        <canvas width="240" height="330"></canvas>
        <span class="mask-ring" hidden><span class="mask-handle">${icon('resize',15)}</span></span>
      </button>
    </div>
    <div class="mask-tools" role="group" aria-label="打码方式">
      <button type="button" id="mask-all">${icon('grid',17)}整图打码</button>
      <button type="button" id="mask-circle">${icon('ring',18)}保留圆内</button>
    </div>
    <div class="mask-size">
      <label for="mask-size">圆圈大小</label>
      <input id="mask-size" type="range" min="8" max="96" step="1" value="${r}">
      <output for="mask-size"></output>
    </div>
    <div class="mask-actions">
      <button type="button" class="btn" id="mask-cancel">取消</button>
      <button type="button" class="btn primary" id="mask-apply">${icon('check',19)}使用封面</button>
    </div>`;
  const get=s=>dialog.querySelector(s);
  const stage=get('#mask-stage'),ring=get('.mask-ring'),handle=get('.mask-handle');
  const size=get('#mask-size'),all=get('#mask-all'),circle=get('#mask-circle');
  const canvas=get('canvas'),ctx=canvas.getContext('2d',{alpha:false});
  const frame=ctx.createImageData(MASK_W,MASK_H);
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,Math.round(value)));
  function paint(){
    cx=clamp(cx,0,MASK_W-1);cy=clamp(cy,0,MASK_H-1);r=clamp(r,8,96);
    frame.data.set(mosaic);
    if(enabled){
      // Pixel-center test avoids leaking antialiased edges outside the circle.
      for(let y=Math.max(0,cy-r);y<Math.min(MASK_H,cy+r);y++){
        for(let x=Math.max(0,cx-r);x<Math.min(MASK_W,cx+r);x++){
          if((2*x+1-2*cx)**2+(2*y+1-2*cy)**2>4*r*r)continue;
          const p=4*(y*MASK_W+x);
          frame.data[p]=pixels.data[p];
          frame.data[p+1]=pixels.data[p+1];
          frame.data[p+2]=pixels.data[p+2];
        }
      }
      ring.style.left=cx/MASK_W*100+'%';ring.style.top=cy/MASK_H*100+'%';
      ring.style.width=2*r/MASK_W*100+'%';
      const left=cx+r*.71>MASK_W-16,up=cy+r*.71>MASK_H-16;
      // On tiny selections leave the center free to grab. The slider still works.
      handle.hidden=r<26;
      handle.style.left=left?'14.645%':'85.355%';
      handle.style.top=up?'14.645%':'85.355%';
      handle.classList.toggle('reverse',left!==up);
    }
    ctx.putImageData(frame,0,0);
    ring.hidden=!enabled;
    stage.classList.toggle('selected',enabled);
    circle.setAttribute('aria-pressed',String(enabled));
    all.setAttribute('aria-pressed',String(!enabled));
    size.value=r;
    const diameter=Math.round(200*r/MASK_W)+'%';
    size.setAttribute('aria-valuetext','直径占封面宽度 '+diameter);
    get('output').value=diameter;
  }
  all.onclick=()=>{enabled=false;paint()};
  circle.onclick=()=>{enabled=true;paint()};
  size.oninput=()=>{r=+size.value;enabled=true;paint()};
  let drag;
  function point(e){
    const box=stage.getBoundingClientRect();
    return [(e.clientX-box.left)*MASK_W/box.width,(e.clientY-box.top)*MASK_H/box.height];
  }
  stage.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||drag)return;
    stage.setPointerCapture(e.pointerId);
    const [x,y]=point(e),distance=Math.hypot(x-cx,y-cy);
    const resize=enabled&&handle.contains(e.target);
    if(!enabled||(!resize&&distance>r)){cx=x;cy=y}
    drag={id:e.pointerId,resize,dx:x-cx,dy:y-cy,dr:r-distance};
    enabled=true;paint();
  };
  stage.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    const [x,y]=point(e);
    if(drag.resize)r=Math.hypot(x-cx,y-cy)+drag.dr;
    else {cx=x-drag.dx;cy=y-drag.dy}
    paint();
  };
  stage.onlostpointercapture=stage.onpointercancel=()=>{drag=null};
  stage.onclick=e=>{if(e.detail===0){enabled=true;paint()}};
  stage.onkeydown=e=>{
    const step=e.shiftKey?10:1;
    switch(e.key){
      case 'ArrowLeft':cx-=step;break;
      case 'ArrowRight':cx+=step;break;
      case 'ArrowUp':cy-=step;break;
      case 'ArrowDown':cy+=step;break;
      case '+':case '=':r+=step;break;
      case '-':r-=step;break;
      default:return;
    }
    e.preventDefault();enabled=true;paint();
  };

  // Holding the button only displays a separate local layer.
  const compare=get('#mask-compare');
  const hide=()=>{original.remove();stage.classList.remove('comparing')};
  const showSource=()=>{stage.append(original);stage.classList.add('comparing')};
  compare.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    compare.setPointerCapture(e.pointerId);showSource();
  };
  compare.onkeydown=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();showSource()}};
  compare.onkeyup=compare.onblur=compare.onpointerup=compare.onlostpointercapture=compare.onpointercancel=hide;
  document.body.append(dialog);
  paint();
  dialog.showModal();
  window.addEventListener('blur',hide);
  document.addEventListener('visibilitychange',hide);
  return new Promise(resolve=>{
    let result=null;
    get('#mask-apply').onclick=()=>{
      result={cover:canvas.toDataURL('image/png'),circle:enabled?[cx,cy,r]:null};
      dialog.close();
    };
    get('#mask-cancel').onclick=()=>dialog.close();
    dialog.onclose=()=>{
      hide();
      window.removeEventListener('blur',hide);
      document.removeEventListener('visibilitychange',hide);
      dialog.remove();
      resolve(result);
    };
  });
}
