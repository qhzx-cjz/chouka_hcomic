import {limit,degrees} from './foil-mesh.js';
import {settleSpin} from './foil-control.js';

// A browser can suppress the next compatibility click after a touch fling.
// For a stationary, single-finger press on game controls, consume touchend
// and activate the native button once. Scrolling, swipes and form inputs keep
// their normal behavior. Mouse and keyboard activation remain native.
export function gameTaps(root){
  let tap=null;
  const selector='.home [data-draw],.reset-pack,#pack button,.turn-side,.turn-card';
  root.addEventListener('touchstart',event=>{
    tap=null;
    const el=event.target.closest(selector);
    if(event.touches.length!==1||!el||el.disabled)return;
    const {clientX:x,clientY:y,identifier}=event.touches[0];
    tap={el,x,y,identifier,time:event.timeStamp};
  },{passive:true});
  function check(point){
    if(!point||!tap||tap.identifier!==point.identifier||
       Math.hypot(point.clientX-tap.x,point.clientY-tap.y)>=5)tap=null;
  }
  root.addEventListener('touchmove',e=>check(e.touches[0]),{passive:true});
  root.addEventListener('touchcancel',()=>{tap=null},{passive:true});
  root.addEventListener('touchend',event=>{
    check(event.changedTouches[0]);
    const press=tap;tap=null;
    if(!press||event.touches.length||!event.cancelable||event.defaultPrevented||
       !press.el.isConnected||event.timeStamp-press.time>650)return;
    event.preventDefault();
    press.el.click();
  },{passive:false});
}

export const reversePrint='<svg viewBox="0 0 320 440" focusable="false" aria-hidden="true"><use href="#card-print"/></svg>';
export const cardShell='<span class="card-back" aria-hidden="true">'+reversePrint+'</span>'+
  ['left','right','top','bottom'].map(edge=>'<i aria-hidden="true" class="card-edge edge-'+edge+'"></i>').join('');

export function cardLight(el,yaw=0,pitch=0,dx=0,dy=0){
  // Light follows the face normal, including the reverse side during a drag.
  const style=el.style,x=Math.sin(yaw*degrees),y=Math.sin(pitch*degrees);
  style.setProperty('--turn',yaw.toFixed(3)+'deg');
  style.setProperty('--nod',pitch.toFixed(2)+'deg');
  style.setProperty('--shift',dx.toFixed(2)+'px');
  style.setProperty('--rise',dy.toFixed(2)+'px');
  style.setProperty('--cant',limit(dx*.052,-10,10).toFixed(2)+'deg');
  style.setProperty('--shine-x',limit(50+145*x,0,100).toFixed(1)+'%');
  style.setProperty('--shine-y',limit(50-154*y,0,100).toFixed(1)+'%');
  style.setProperty('--lit',Math.min(1,Math.abs(x)*3.8+Math.abs(y)*3).toFixed(3));
  el.dataset.angle=yaw.toFixed(2);
}
export function cardSwipe(dx,dy,width,velocity=0){
  if(Math.abs(dx)<Math.abs(dy)*1.13)return 0;
  return Math.abs(dx)>=limit(width*.18,32,58)||(Math.abs(dx)>18&&Math.abs(velocity)>.48)
    ?(dx<0?1:-1):0;
}

// Finish on the nearest copy of the other print, even after several turns.
export function oppositeCard(yaw){
  const offset=Math.cos(yaw*degrees)<0?0:180;
  return offset+360*Math.round((yaw-offset)/360);
}

// Keep the stationary hit target outside the moving card. Even an edge-on
// card can be grabbed, and pointer capture survives crossing its outline.
export function inspectCard(scene,{reduce,spin,canStep,onStep,onFlip}){
  const controller=new AbortController(),{signal}=controller;
  const listen=(el,type,fn,opts={})=>el.addEventListener(type,fn,{...opts,signal});
  let yaw=0,pitch=0,drag=null,swallow=false;
  function pose(angle,tilt=0){
    yaw=angle;pitch=tilt;cardLight(scene,yaw,pitch);
    const back=Math.cos(yaw*degrees)<0;
    scene.classList.toggle('reversed',back);
    onFlip?.(back);
  }
  function settle(angle){
    scene.classList.remove('scrubbing');
    pose(angle);
  }
  function flip(){
    if(drag)return;
    settle(oppositeCard(yaw));
  }
  function down(e){
    if(!e.isPrimary||e.button!==0||drag||e.target.closest('.heart'))return;
    swallow=false;
    const box=scene.getBoundingClientRect();
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,w:box.width,yaw,pitch,last:e.clientX,
          time:e.timeStamp,v:0,moved:false,spin:spin()};
    // Capture on the semantic button so a real tap still produces its click.
    const target=scene.querySelector('.flip,.turn-card');
    target.setPointerCapture(e.pointerId);
    drag.target=target;
  }
  function move(e){
    if(!e.isPrimary)return;
    const d=drag;
    if(!d){
      if(e.pointerType!=='mouse'||e.buttons||reduce.matches)return;
      const r=scene.getBoundingClientRect();
      const x=limit((e.clientX-r.left)/r.width-.5,-.5,.5);
      const y=limit((e.clientY-r.top)/r.height-.5,-.5,.5);
      cardLight(scene,yaw+24*x,pitch-19*y);
      return;
    }
    if(d.id!==e.pointerId)return;
    const dx=e.clientX-d.x,dy=e.clientY-d.y;
    if(!d.moved&&dx*dx+dy*dy<36)return;
    d.moved=true;swallow=true;
    scene.classList.add('scrubbing');
    const dt=e.timeStamp-d.time;
    if(dt>0&&e.clientX!==d.last){
      d.v=limit((e.clientX-d.last)/dt,-2.2,2.2);
      d.time=e.timeStamp;d.last=e.clientX;
    }
    if(d.spin){
      pose(d.yaw+360*dx/d.w,limit(d.pitch-70*dy/d.w,-28,28));
    }else{
      const factor=canStep(dx<0?1:-1)?1:.28;
      const shift=limit(dx*factor,-d.w,d.w);
      cardLight(scene,-shift/d.w*62,limit(-dy/d.w*34,-14,14),shift*.85,dy*.12);
    }
  }
  function up(e,cancel=false){
    const d=drag;
    if(!d||e.pointerId!==d.id)return;
    if(!cancel&&d.last!==e.clientX)move(e);
    drag=null;
    scene.classList.remove('scrubbing');
    if(d.target.hasPointerCapture(d.id))d.target.releasePointerCapture(d.id);
    if(cancel){swallow=true;pose(d.yaw,d.pitch);return}
    if(!d.moved)return;
    const velocity=reduce.matches||e.timeStamp-d.time>95?0:d.v;
    if(d.spin){
      settle(settleSpin(yaw,velocity*360/d.w));
    }else{
      const step=cardSwipe(e.clientX-d.x,e.clientY-d.y,d.w,velocity);
      if(step&&canStep(step))onStep(step);
      else pose(0);
    }
  }
  listen(scene,'pointerdown',down);listen(scene,'pointermove',move);
  listen(scene,'pointerup',e=>up(e));
  for(const type of ['pointercancel','lostpointercapture'])listen(scene,type,e=>up(e,true));
  listen(scene,'pointerleave',()=>{if(!drag)cardLight(scene,yaw,pitch)});
  listen(window,'blur',()=>{if(drag)up({pointerId:drag.id},true)});
  listen(scene,'keydown',e=>{
    if(e.target.closest('.heart'))return;
    const step={ArrowLeft:-1,ArrowRight:1}[e.key];
    if(step){e.preventDefault();if(spin())settle(yaw+step*30);else if(canStep(step))onStep(step)}
    if(e.key==='Home'&&spin()){e.preventDefault();settle(360*Math.round(yaw/360))}
  });
  listen(scene,'click',e=>{
    if(e.target.closest('.heart'))return;
    if((e.detail>0&&swallow)||spin()){
      e.stopPropagation();e.preventDefault();
      if(!swallow||!e.detail)flip();
      swallow=false;
    }
  },{capture:true});
  return {flip,reset(){settle(360*Math.round(yaw/360))},destroy(){
    if(drag)up({pointerId:drag.id},true);
    controller.abort();
    scene.classList.remove('scrubbing','reversed');
    cardLight(scene);
  }};
}

// Album thumbnails need only shallow parallax. Use one delegated handler so
// pagination and filtering never leave listeners on the old set of pictures.
export function shineGallery(root,selector,reduce){
  let active=null;
  function clear(){if(active){cardLight(active);active=null}}
  root.addEventListener('pointermove',e=>{
    if(e.pointerType!=='mouse'||reduce.matches||e.buttons)return;
    const item=e.target.closest(selector);
    if(item!==active)clear();
    if(!item)return;
    active=item;
    const r=item.getBoundingClientRect();
    const x=limit((e.clientX-r.left)/r.width-.5,-.5,.5);
    const y=limit((e.clientY-r.top)/r.height-.5,-.5,.5);
    cardLight(item,18*x,-16*y);
  });
  root.addEventListener('pointerleave',clear);
  return clear;
}
