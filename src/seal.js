import {foilView,foilRotation,foilPoint,limit} from './foil-mesh.js';

// Compute along and across in CSS pixels. Yaw, tilt, roll and perspective
// change the seam's apparent position, length and even its drawing direction.
export function sealLine(pose,rect){
  const m=foilRotation(pose),face=m[8]<0?-1:1;
  const project=x=>{
    const p=foilPoint(m,x,-211,face);
    return {x:rect.left+rect.width*(.5+p.x/320),y:rect.top+rect.height*(.5+p.y/468),
      w:foilView.lens-p.depth};
  };
  const first=project(-160),last=project(160);
  const dx=last.x-first.x,dy=last.y-first.y;
  const length=Math.hypot(dx,dy)||1;
  return {first,last,face,length,ux:dx/length,uy:dy/length,
    enabled:length>=rect.width*.47,margin:Math.max(23,rect.height*.073)};
}
export function sealGrab(line,x,y){
  const {first,ux,uy,length,margin}=line;
  const along=(x-first.x)*ux+(y-first.y)*uy;
  const across=(y-first.y)*ux-(x-first.x)*uy;
  if(!line.enabled||along< -margin*.6||along>length+margin*.6||Math.abs(across)>margin)return null;
  return {line,x,y,along:limit(along/length,0,1)};
}
export function pullSeal(grab,start,dir,x,y){
  const {ux,uy,length,face}=grab.line;
  const dx=x-grab.x,dy=y-grab.y;
  const travel=dx*ux+dy*uy;
  const direction=start>0?dir:(travel<0?-1:1);
  // The near half of an angled wrapper covers more pixels than the far half.
  // Project the current material coordinate to the screen, add the finger's
  // displacement, then invert the projection to deform the correct teeth.
  const {first,last}=grab.line;
  const w0=direction>0?first.w:last.w,w1=direction>0?last.w:first.w;
  const projected=start*w1/((1-start)*w0+start*w1);
  const remaining=direction>0?1-grab.along:grab.along;
  // Keep the seam attached up to the pull point. Someone picking up a
  // half-open strip can resume at the tip without pulling beyond the screen.
  const span=limit(remaining/Math.max(.001,1-projected),.5,1);
  const t=limit(projected+direction*travel/(length*span),0,1);
  const progress=t*w0/((1-t)*w1+t*w0);
  return {progress:progress>1-1e-6?1:progress,direction,face,
    pull:limit((dy*ux-dx*uy)*face*2/length,-1,1)};
}
