import { foilHome, foilRotation, foilPoint, limit, degrees } from './foil-mesh.js';
import { mountFoil } from './foil-renderer.js';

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
  const label=hint.innerHTML;
  const controller=new AbortController(),{signal}=controller;
  const listen=(el,type,fn,options={})=>el.addEventListener(type,fn,{...options,signal});
  let pose={...foilHome},base=pose,goal=pose;
  let current=null,frame=0,prior=0,suppress=false,locked=false;
  let progress=0,direction=1,side=1,pull=0;

  function paint(){
    scene.paint(pose,progress,direction,side,pull);
    const yaw=pose.yaw*degrees;
    button.dataset.yaw=pose.yaw.toFixed(2);
    button.dataset.pitch=pose.pitch.toFixed(2);
    button.dataset.tear=progress.toFixed(4);
    button.style.setProperty('--depth',.23+.77*Math.abs(Math.cos(yaw)));
    button.style.setProperty('--shadow-x',(-Math.sin(yaw)*7).toFixed(2)+'%');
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
    reset.hidden=true;hint.innerHTML=label;
    progress=pull=0;direction=side=1;
    pose={...foilHome};base=goal=pose;
    paint();
  }
  function restore(){
    if(locked||current)return;
    progress=pull=0;direction=side=1;
    base={...foilHome,yaw:foilHome.yaw+360*Math.round((pose.yaw-foilHome.yaw)/360)};
    ease(base);
    hint.innerHTML=label;reset.hidden=true;
  }
  function down(e){
    if(current||locked||!e.isPrimary||e.button!==0)return;
    suppress=false;stop();
    const box=button.getBoundingClientRect();
    current={id:e.pointerId,x:e.clientX,y:e.clientY,startPose:{...pose},width:box.width,
      lastX:e.clientX,lastTime:e.timeStamp,velocity:0,moved:false,mode:'turn'};
    button.setPointerCapture(e.pointerId);
  }
  function move(e){
    const d=current;
    if(locked||!e.isPrimary)return;
    if(!d){
      if(e.pointerType!=='mouse'||reduce.matches||progress||e.buttons)return;
      const box=button.getBoundingClientRect();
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
    if(!cancelled&&d.lastX!==e.clientX)move(e);
    current=null;
    button.classList.remove('turning','tearing');
    if(button.hasPointerCapture(e.pointerId))button.releasePointerCapture(e.pointerId);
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
  listen(button,'pointerleave',()=>{if(!locked&&!current&&!progress)ease(base)});
  listen(button,'click',e=>{
    if(e.detail>0&&suppress){e.preventDefault();e.stopPropagation();suppress=false}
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
  rest();
  return {reset:rest,destroy(){stop();controller.abort();scene.destroy()}};
}
