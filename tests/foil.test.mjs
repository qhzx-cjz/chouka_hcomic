import test from 'node:test';
import assert from 'node:assert/strict';
import {foilView,foilMesh,foilHome,foilRotation,foilPoint} from '../src/foil-mesh.js';
import {spinPose,settleSpin} from '../src/foil-control.js';
import {sealLine,sealGrab,pullSeal} from '../src/seal.js';
import {cardSwipe,oppositeCard} from '../src/card-motion.js';

test('one wrapper width per turn and no horizontal limit',()=>{
  for(const delta of [-6,-1,1,27]){
    const next=spinPose(foilHome,delta*266,0,266);
    assert.equal(next.yaw,foilHome.yaw+360*delta);
    const a=foilRotation(foilHome),b=foilRotation({...next,roll:foilHome.roll});
    assert(a.every((x,i)=>Math.abs(x-b[i])<1e-12));
  }
  assert.equal(settleSpin(178,2),180);
  assert.equal(settleSpin(95,0),95);
  assert.equal(settleSpin(280,-4),214);
});
test('front/back handedness, thickness at 90°, bounded pitch',()=>{
  const face=yaw=>foilRotation({yaw,pitch:0,roll:0});
  assert(foilPoint(face(0),160,0,0).x>0);
  assert(foilPoint(face(180),160,0,0).x<0);
  assert(foilPoint(face(90),0,0,14).x-foilPoint(face(90),0,0,-14).x>=27.9);
  assert(Math.abs(spinPose(foilHome,0,999,100).pitch)<35);
});
test('an intentional horizontal card swipe is distinct from a tap, scroll or flick',()=>{
  assert.equal(cardSwipe(8,8,270,1.1),0);
  assert.equal(cardSwipe(70,160,260),0);
  assert.equal(cardSwipe(50,1,210),-1);
  assert.equal(cardSwipe(-80,0,320),1);
  assert.equal(cardSwipe(-22,0,300,.7),1);
  assert.equal(cardSwipe(22,0,300,.1),0);
});
test('tapping a tilted card always reaches the other face within half a turn',()=>{
  assert.equal(oppositeCard(0),180);
  for(let angle=-1440;angle<=1440;angle+=5){
    const target=oppositeCard(angle);
    assert(Math.abs(target-angle)<=180);
    assert.equal(Math.abs(target%180),0);
    assert.notEqual(Math.cos(angle*Math.PI/180)<0,Math.cos(target*Math.PI/180)<0);
  }
});
test('the sealed wrapper meets along the entire serration on both sheets',()=>{
  const m=foilMesh();
  assert(m.vertices.length/m.stride<65536);
  assert(m.indices.every(n=>n<m.vertices.length/m.stride));
  for(const side of ['front','back']){
    const {body,strip}=m.faces;
    const first=body[side].start*m.stride;
    const last=(strip[side].start+(strip[side].ny-1)*strip[side].nx)*m.stride;
    for(let i=0;i<strip[side].nx;i++){
      const k=i*m.stride;
      for(let j of [0,1,2,6,7])assert.equal(m.vertices[first+k+j],m.vertices[last+k+j]);
    }
  }
});
test('a continuous peel leaves the attached part still, with a real gap elsewhere',()=>{
  const m=foilMesh(),v=m.vertices;
  const {strip,body}=m.faces;
  const at=(g,i,j)=>(g.start+j*g.nx+i)*m.stride;
  for(const dir of [1,-1])for(const side of [1,-1]){
    for(const p of [.035,.2,.48,.64,.914,1]){
      m.shape(p,dir,side);
      assert(v.every(Number.isFinite));
      const n=strip.front.nx;
      for(let i=0;i<n;i++){
        const u=dir>0?i/(n-1):1-i/(n-1),a=at(strip.front,i,strip.front.ny-1),b=at(body.front,i,0);
        if(u>=p)assert.deepEqual(v.slice(a,a+3),v.slice(b,b+3));
        if(u<p-.025)assert(v[b+1]-v[a+1]>.2);
      }
    }
  }
});

test('the curled strip fits inside the viewport at the limits of a full rotation',()=>{
  const m=foilMesh(),v=m.vertices;
  let maxX=0,maxY=0;
  for(const progress of [.5,.9,1])for(const direction of [-1,1])for(const face of [-1,1]){
    m.shape(progress,direction,face,-1);
    for(let yaw=0;yaw<360;yaw+=10)for(const pitch of [-29,0,20,29])for(const roll of [-8,8]){
      const matrix=foilRotation({yaw,pitch,roll});
      for(const g of [m.faces.strip.front,m.faces.strip.back]){
        for(let i=0;i<g.nx;i++){
          const k=(g.start+i)*m.stride;
          const {x,y}=foilPoint(matrix,v[k],v[k+1],v[k+2]);
          maxX=Math.max(maxX,Math.abs(x));
          maxY=Math.max(maxY,Math.abs(y));
        }
      }
    }
  }
  assert(maxX<foilView.width/2&&maxY<foilView.height/2);
  // A tall phone fits 89vw of wrapper height. A short landscape view
  // reserves 68% of the stage and translates the pack up by 3%.
  assert(maxX<468*.5/.89&&maxY<468*(.5/.68-.03));
});

test('seam grab, progress, reversal and resume use the projected touch distance on either side',()=>{
  for(const yaw of [0,24,58,124,180,-165,350,535])for(const width of [103,193,340]){
    const rect={top:120,left:19,width,height:width*468/320};
    const pose={yaw,pitch:-14,roll:4},line=sealLine(pose,rect);
    // Follow the actual projection of each point on the printed strip.
    const along=u=>{
      const p=foilPoint(foilRotation(pose),320*u-160,-211,line.face);
      return [rect.left+width*(.5+p.x/320),rect.top+rect.height*(.5+p.y/468)];
    };
    assert(!sealGrab(line,rect.left+width/2,rect.top+rect.height/2));
    for(const dir of [-1,1]){
      const start=dir===1?0:1;
      const grab=sealGrab(line,...along(start));
      for(const f of [.2,.41,.56,.91,.3,1,1.2]){
        const result=pullSeal(grab,0,1,...along(start+dir*f));
        assert.equal(result.direction,dir);
        assert(Math.abs(result.progress-Math.min(1,f))<1e-10);
      }
      const middle=sealGrab(line,...along(start+dir*.3));
      assert(Math.abs(pullSeal(middle,.3,dir,...along(start+dir*.7)).progress-.7)<1e-10);
      assert.equal(pullSeal(middle,.3,dir,...along(start+dir)).progress,1);
    }
  }
  assert(!sealLine({yaw:90,pitch:0,roll:0},{width:200,height:293,left:0,top:0}).enabled);
});
