import { foilHome, foilRotation, foilPoint, limit, degrees } from './foil-mesh.js';
import { mountFoil } from './foil-renderer.js';
import { sealLine,sealGrab,pullSeal } from './seal.js';

export function spinPose(origin,dx,dy,width){
  const yaw=origin.yaw+dx*360/width;
  const pitch=limit(origin.pitch-dy*95/width,-29,29);
  return {yaw,pitch,roll:limit(origin.roll+dx*2.5/width,-8,8)};
}
// A short flick coasts. Pausing before release lets the player hold any angle.
export function settleSpin(angle,velocity){
  const nearest=Math.round(angle/180)*180;
  if(Math.abs(angle-nearest)<9)return nearest;
  return angle+limit(velocity*89,-66,66);
}

export function wrapperControl(button,open,reduce){
  const scene=mountFoil(button);
  const home=button.closest('.home'),reset=home.querySelector('.reset-pack');
  const hint=home.querySelector('.pack-note');
  const status=home.querySelector('.seal-state'),tip=home.querySelector('.seal-tip');
  const controller=new AbortController(),{signal}=controller;
  const listen=(el,type,fn,options={})=>el.addEventListener(type,fn,{...options,signal});
  let pose={...foilHome},base=pose,goal=pose;
  let current=null,frame=0,prior=0,suppress=false,locked=false;
  let progress=0,direction=1,side=1,pull=0,flight=0;

  function paint(){
    scene.paint(pose,progress,direction,side,pull,flight);
    const yaw=pose.yaw*degrees;
    button.dataset.yaw=pose.yaw.toFixed(2);
    button.dataset.pitch=pose.pitch.toFixed(2);
    button.dataset.tear=progress.toFixed(4);
    button.style.setProperty('--depth',.23+.77*Math.abs(Math.cos(yaw)));
    button.style.setProperty('--shadow-x',(-Math.sin(yaw)*7).toFixed(2)+'%');
    const cutting=current?.mode==='tear';
    const partial=progress>0||cutting;
    status.hidden=!partial;hint.hidden=partial;
    if(partial){
      const pct=progress===1?100:Math.floor(progress*100);
      const text=progress===1?'松开十连抽':('已撕开 '+pct+'%　'+(cutting?'滑到另一端':'沿封口继续滑动'));
      if(status.textContent!==text)status.textContent=text;
    }
    const action=progress?'复原':'回正';
    if(reset.textContent!==action)reset.textContent=action;
    tip.hidden=!progress||locked;
    if(!tip.hidden){
      const at=foilPoint(foilRotation(pose),direction*(progress*320-160),-192,side);
      tip.style.left=(50+at.x/3.2)+'%';
      tip.style.top=(50+at.y/4.68)+'%';
    }
  }
  const stop=()=>{cancelAnimationFrame(frame);frame=0;prior=0};
  function step(time){
    frame=0;
    const dt=prior?Math.min(48,time-prior):16;
    prior=time;
    const k=reduce.matches?1:1-Math.exp(-dt/82);
    let moving=false;
    for(const key of ['yaw','pitch','roll']){
      const gap=goal[key]-pose[key];
      if(Math.abs(gap)<.04||k===1)pose[key]=goal[key];
      else{pose[key]+=gap*k;moving=true}
    }
    paint();
    if(moving)frame=requestAnimationFrame(step);
    else prior=0;
  }
  function ease(target){
    goal=target;
    pose={...pose};
    if(!frame)frame=requestAnimationFrame(step);
  }
  function rest(){
    stop();current=null;locked=false;suppress=false;
    button.classList.remove('turning','tearing');
    reset.hidden=true;
    progress=pull=flight=0;direction=side=1;
    button.classList.remove('unsealed','on-seam');
    pose={...foilHome};base=goal=pose;
    paint();
  }
  function restore(){
    if(locked||current)return;
    progress=pull=0;direction=side=1;
    base={...foilHome,yaw:foilHome.yaw+360*Math.round((pose.yaw-foilHome.yaw)/360)};
    ease(base);
    reset.hidden=true;
  }
  function down(e){
    if(current||locked||!e.isPrimary||e.button!==0)return;
    suppress=false;stop();
    const box=button.getBoundingClientRect();
    const grab=sealGrab(sealLine(pose,box),e.clientX,e.clientY);
    current={id:e.pointerId,x:e.clientX,y:e.clientY,startPose:{...pose},width:box.width,
      lastX:e.clientX,lastTime:e.timeStamp,velocity:0,moved:false,mode:grab?'tear':'turn',
      grab,start:progress,dir:direction,side,pull};
    if(grab){suppress=true;button.classList.add('tearing');paint()}
    button.setPointerCapture(e.pointerId);
  }
  function move(e){
    const d=current;
    if(locked||!e.isPrimary)return;
    if(!d){
      if(e.pointerType!=='mouse'||e.buttons)return;
      const box=button.getBoundingClientRect();
      const onSeal=!!sealGrab(sealLine(pose,box),e.clientX,e.clientY);
      button.classList.toggle('on-seam',onSeal);
      if(reduce.matches||progress||onSeal)return;
      const x=limit((e.clientX-box.left)/box.width-.5,-.55,.55);
      const y=limit((e.clientY-box.top)/box.height-.5,-.55,.55);
      ease({yaw:base.yaw+x*10,pitch:base.pitch-y*10,roll:base.roll});
      return;
    }
    if(d.id!==e.pointerId)return;
    const dx=e.clientX-d.x,dy=e.clientY-d.y;
    if(!d.moved&&dx*dx+dy*dy<25)return;
    d.moved=true;suppress=true;
    reset.hidden=false;
    if(d.mode==='tear'){
      const next=pullSeal(d.grab,d.start,d.dir,e.clientX,e.clientY);
      progress=next.progress;direction=next.direction;side=d.start?d.side:next.face;
      pull=next.pull;
      paint();
      return;
    }
    button.classList.add('turning');
    const dt=e.timeStamp-d.lastTime;
    if(dt>0){
      const rate=limit((e.clientX-d.lastX)*360/(dt*d.width),-3,3);
      d.velocity=dt>120?0:.62*rate+.38*d.velocity;
      d.lastX=e.clientX;d.lastTime=e.timeStamp;
    }
    pose=spinPose(d.startPose,dx,dy,d.width);
    paint();
  }
  function release(e,cancelled=false){
    const d=current;
    if(!d||d.id!==e.pointerId)return;
    if(!cancelled)move(e);
    current=null;
    button.classList.remove('turning','tearing');
    if(button.hasPointerCapture(e.pointerId))button.releasePointerCapture(e.pointerId);
    if(d.mode==='tear'){
      if(cancelled){
        progress=d.start;direction=d.dir;side=d.side;pull=d.pull;
      }
      base=pose;
      paint();
      if(!cancelled&&progress===1)open();
      return;
    }
    if(cancelled){suppress=true;ease(base);return}
    if(!d.moved){ease(base);return}
    const velocity=reduce.matches||e.timeStamp-d.lastTime>80?0:d.velocity;
    base={yaw:settleSpin(pose.yaw,velocity),pitch:pose.pitch,roll:foilHome.roll};
    ease(base);
  }
  listen(button,'pointerdown',down);
  listen(button,'pointermove',move);
  listen(button,'pointerup',e=>release(e));
  for(const type of ['pointercancel','lostpointercapture'])listen(button,type,e=>release(e,true));
  listen(window,'blur',()=>{if(current)release({pointerId:current.id},true)});
  listen(button,'contextmenu',e=>e.preventDefault());
  listen(button,'pointerleave',()=>{if(!locked&&!current&&!progress)ease(base)});
  listen(button,'click',e=>{
    if(suppress&&(e.detail>0||!e.isTrusted)){e.preventDefault();e.stopPropagation();suppress=false}
  },{capture:true});
  listen(button,'keydown',e=>{
    if(locked||current)return;
    if(e.key==='Home'||e.key==='Escape'){e.preventDefault();restore();return}
    const turn={ArrowLeft:-1,ArrowRight:1}[e.key];
    if(!turn)return;
    e.preventDefault();
    base={...base,yaw:base.yaw+turn*30};
    reset.hidden=false;
    ease(base);
  });
  listen(reset,'click',restore);

  function unwrap(done){
    stop();locked=true;
    if(current){
      const d=current;current=null;
      if(button.hasPointerCapture(d.id))button.releasePointerCapture(d.id);
    }
    const start=performance.now(),initial=progress,from={...pose};
    const aligned=Math.round(pose.yaw/180)*180;
    if(!progress){direction=side=Math.cos(pose.yaw*degrees)<0?-1:1}
    const duration=385*(1-progress);
    const tick=now=>{
      const elapsed=Math.max(0,now-start);
      const t=duration?limit(elapsed/duration,0,1):1;
      const easeOut=t*t*(3-2*t);
      progress=initial+(1-initial)*easeOut;
      flight=limit((elapsed-duration)/315,0,1);
      const center=initial===1?flight:easeOut;
      pose={yaw:from.yaw+(aligned-from.yaw)*center,pitch:from.pitch*(1-center),roll:from.roll*(1-center)};
      if(t===1)button.classList.add('unsealed');
      paint();
      if(flight<1&&!reduce.matches&&!document.hidden){frame=requestAnimationFrame(tick);return}
      frame=0;done();
    };
    tick(start);
  }
  rest();
  return {reset:rest,unwrap,destroy(){stop();controller.abort();scene.destroy()}};
}
