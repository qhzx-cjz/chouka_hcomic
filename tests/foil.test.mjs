import test from 'node:test';
import assert from 'node:assert/strict';
import {foilMesh,foilHome,foilRotation,foilPoint} from '../src/foil-mesh.js';
import {spinPose,settleSpin} from '../src/foil-control.js';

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
