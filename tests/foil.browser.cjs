// Run with Playwright and Chrome: node tests/foil.browser.cjs
// Use a local page, throwaway browser profiles and real touch event dispatch.
// No product hooks, account, screenshots, uploads or network required.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const url=pathToFileURL(path.resolve(__dirname,'../index.html')).href;

async function exercise(browser,{width,height,software=false,reduced=false}){
  const context=await browser.newContext({viewport:{width,height},hasTouch:true,
    isMobile:true,locale:'zh-CN',deviceScaleFactor:1.5,offline:true,
    reducedMotion:reduced?'reduce':'no-preference'});
  const page=await context.newPage(),errors=[];
  page.setDefaultTimeout(6500);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,160))});
  const cdp=await context.newCDPSession(page);
  // Dispatch completes when the input is queued. Wait for its compositor
  // frame before reading geometry, including on a busy software renderer.
  const paint=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))));
  const touch=async(type,x,y)=>{
    await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x==null?[]:[{id:1,x,y,radiusX:2,radiusY:2}]});
    await paint();
  };
  const start=(x,y)=>touch('touchStart',x,y);
  const move=(x,y)=>touch('touchMove',x,y);
  const release=()=>touch('touchEnd');
  const cancel=()=>touch('touchCancel');
  const q=s=>page.locator(s).first();
  const wait=ms=>page.waitForTimeout(ms);
  const tap=async sel=>{await q(sel).tap();await paint()};
  const data=()=>q('#packet').evaluate(el=>({
    turn:Number(el.dataset.yaw),progress:Number(el.dataset.tear),
    total:JSON.parse(localStorage.getItem('manga-night:v1:'+location.pathname)||'{}').total||0,
    open:document.getElementById('pack').open
  }));
  const current=()=>q('#current').textContent();
  const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('manga-night:v1:'+location.pathname)));
  if(software)await page.addInitScript(()=>{
    const original=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...options){
      return type.includes('webgl')?null:original.call(this,type,...options);
    };
  });
  let phase='load';
  try{
    await page.goto(url);
    await q('#packet.printed').waitFor();
    const renderer=await q('#packet').getAttribute('data-renderer');
    if(software)assert.equal(renderer,'canvas');
    assert(['canvas','webgl'].includes(renderer));
    const box=await q('#packet').boundingBox();
    const x=u=>box.x+box.width*u,y=v=>box.y+box.height*v;
    assert(box.width>70&&box.y>0&&y(1)<height);
    phase='drag without drawing';
    const initial=await data();
    await start(x(.03),y(.55));
    await move(x(.53),y(.55));
    const side=await data();
    assert(Math.abs(side.turn-initial.turn-180)<3);
    await move(x(1.03),y(.55));
    const spun=await data();
    assert(Math.abs(spun.turn-initial.turn-360)<3);
    await release();await wait(110);
    assert.equal((await data()).total,0);
    await tap('.reset-pack');
    await page.waitForFunction(()=>{
      const angle=Number(document.querySelector('#packet').dataset.yaw);
      return Math.abs(Math.sin((angle+14)*Math.PI/360))<.002;
    });
    phase='partial tear';
    await start(x(.03),y(.075));
    await move(x(.34),y(.065));
    const a=await data();
    assert(a.progress>.2&&a.progress<.42);
    await wait(110);
    assert.equal((await data()).progress,a.progress,'holding still changed progress');
    await move(x(.75),y(.045));
    const b=await data();
    assert(b.progress>.64&&b.progress<.9);
    await move(x(.48),y(.056));
    const c=await data();
    assert(a.progress<c.progress&&c.progress<b.progress);
    await release();await wait(110);
    const held=await data();
    assert.equal(held.total,0);
    assert(Math.abs(held.progress-c.progress)<.02);
    if(renderer==='webgl'&&!reduced){
      phase='GPU interruption during a partial tear';
      const lost=await page.evaluate(()=>{
        const gl=document.querySelector('.foil-scene').getContext('webgl');
        const ext=gl.getExtension('WEBGL_lose_context');
        if(ext)ext.loseContext();
        return !!ext;
      });
      if(lost){
        await q('#packet[data-renderer=canvas]').waitFor();
        assert.equal(await page.locator('canvas.foil-scene').count(),1);
        assert.deepEqual(await data(),held,'lost progress after graphics interruption');
      }
    }
    phase='cancel at end of seam';
    await start(x(.48),y(.05));await move(x(1.12),y(.05));
    assert.equal((await data()).progress,1);
    await cancel();await wait(100);
    assert.equal((await data()).total,0);
    assert(Math.abs((await data()).progress-held.progress)<.02);
    phase='resume to full tear';
    await start(x(.48),y(.05));await move(x(1.1),y(.05));await release();
    await q('#pack[open]').waitFor();
    assert.equal((await state()).total,10);
    assert.equal((await state()).history.length,1);
    assert.equal(await page.locator('#pack .slot').count(),10);
    if(!reduced){
      phase='first card, favorite, rotate and swipe';
      const slot='.slot:not([hidden]) ';
      await wait(740);
      assert.equal(await current(),'1 / 10');
      const card=await q(slot+'.card-scene').boundingBox();
      const cx=u=>card.x+card.width*u,cy=v=>card.y+card.height*v;
      const slide=async(from,to)=>{
        await start(cx(from),cy(.45));await move(cx(to),cy(.44));await release();
        await wait(340);
      };
      await tap(slot+'.heart');
      assert.equal(await q(slot+'.heart').getAttribute('aria-pressed'),'true');
      assert.equal(await current(),'1 / 10');
      await tap(slot+'.inspect-switch');
      await slide(.2,.7);
      assert.equal(await current(),'1 / 10');
      assert(Math.abs(Number(await q(slot+'.card-scene').getAttribute('data-angle'))-180)<3);
      assert.equal(await q(slot+'.heart').isVisible(),false);
      await slide(.2,.7);
      assert(Math.abs(Number(await q(slot+'.card-scene').getAttribute('data-angle'))-360)<3);
      await tap(slot+'.inspect-switch');await wait(500);
      assert.equal(await q(slot+'.heart').isVisible(),true);
      assert.equal(Number(await q(slot+'.card-scene').getAttribute('data-angle')),360);
      await slide(.75,.28);
      assert.equal(await current(),'2 / 10');
      await wait(680);
      await slide(.24,.73);
      assert.equal(await current(),'1 / 10');
      await tap('[data-act=all]');
    }
    phase='overview and detail';
    assert.equal(await page.locator('#pack .slot:not([hidden])').count(),10);
    await wait(reduced?75:900);
    await tap('#pack .flip');
    await q('#modal[open] .inspection').waitFor();
    await tap('.turn-side');
    assert.equal(await q('.inspection').getAttribute('data-angle'),'180.00');
    await tap('#modal [data-act=close]');
    await tap('#pack [data-act=back]');
    await wait(135);
    assert.equal((await data()).progress,0);
    phase='navigate away, restore GPU, quick draw';
    await tap('nav [data-go=album]');
    await tap('nav [data-go=home]');
    await q('#packet.printed').waitFor();
    await tap('[data-act=manage]');await q('#quick').check();await tap('#modal [data-act=close]');
    await tap('#packet');
    await q('#pack.overview[open]').waitFor();
    assert.equal((await state()).total,20);
    assert.equal((await state()).history.length,2);
    await tap('#pack [data-act=return]');await wait(80);
    await tap('.single');
    await q('#pack[open]').waitFor();
    assert.equal((await state()).total,21);assert.equal((await state()).history.length,3);
    assert.deepEqual(errors,[]);
    console.log({width,height,renderer,reduced,draws:21,ok:true});
  }catch(error){
    console.error({width,height,phase,errors,state:await data().catch(()=>null)});throw error;
  }finally{await context.close()}
}
// Turn the partially open pack over without losing the material coordinate
// of the cut. Continuing the same cut now requires the opposite screen direction.
async function desktop(browser){
  const page=await browser.newPage({viewport:{width:1366,height:840},offline:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(7000);
  try{
    await page.goto(url);
    const pack=page.locator('#packet.printed');
    await pack.waitFor();
    const turnOver=async target=>{
      await pack.focus();
      for(let i=0;i<6;i++)await page.keyboard.press('ArrowRight');
      await page.waitForFunction(t=>Math.abs(Number(document.querySelector('#packet').dataset.yaw)-t)<.1,target);
    };
    const pull=async(from,to)=>{
      const b=await pack.boundingBox();
      const move=u=>page.mouse.move(b.x+u*b.width,b.y+.06*b.height);
      await move(from);await page.mouse.down();await move(to);
      const progress=Number(await pack.getAttribute('data-tear'));
      await page.mouse.up();
      return progress;
    };
    await turnOver(166);
    const partial=await pull(.97,.53);
    assert(partial>.32&&partial<.58);
    await turnOver(346);
    assert.equal(Number(await pack.getAttribute('data-tear')),partial);
    assert.equal(await pull(.47,1.14),1);
    await page.locator('#pack[open]').waitFor();
    await page.waitForTimeout(700);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('manga-night:v1:'+location.pathname)).total),10);
    const active=page.locator('.slot:not([hidden])');
    await active.locator('.inspect-switch').click();
    const card=active.locator('.card-scene');
    await active.locator('.flip').focus();
    for(let i=0;i<6;i++)await page.keyboard.press('ArrowLeft');
    assert.equal(Number(await card.getAttribute('data-angle')),-180);
    await page.keyboard.press('Home');
    assert.equal(Number(await card.getAttribute('data-angle')),0);
    await active.locator('.inspect-switch').click();
    await active.locator('.caption').click();
    await page.waitForFunction(()=>document.querySelector('#current').textContent==='2 / 10');
    assert.deepEqual(errors,[]);
    console.log({desktop:true,reverseTear:true,keyboard:true,draws:10,ok:true});
  }finally{await page.close()}
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--disable-sync']});
  try{
    const cases=[{width:390,height:844},{width:320,height:568,software:true},{width:812,height:375,reduced:true}];
    for(const c of cases)await exercise(browser,c);
    await desktop(browser);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
