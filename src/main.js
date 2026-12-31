import { readBooks, saveBooks, removeBook, asCover, parsePack, exportPack } from './store.js';
import { icon } from './icons.js';
import { draw, rankFor, fresh, rates, levels } from './game.js';
import { parseLibrary } from './csv.js';
import { paintScene } from './scenery.js';
import { createCommunity, canPublish } from './community.js';
import { prepareCover, editMask } from './mask-editor.js';
import { wrapperControl } from './foil-control.js';
import { reversePrint, cardShell, inspectCard, shineGallery, gameTaps } from './card-motion.js';
import { degrees } from './foil-mesh.js';
const $=(sel,root=document)=>root.querySelector(sel);
const $$=(sel,root=document)=>[...root.querySelectorAll(sel)];
const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const main=$('#main'), modal=$('#modal'), pack=$('#pack');
$$('[data-icon]').forEach(n=>n.outerHTML=icon(n.dataset.icon));
const original=JSON.parse($('#shelf').textContent);
const originalIds=new Set(original.map(b=>b.id));
$('#shelf').remove();
// Retain the existing browser progress when upgrading the site.
const key='manga-night:v1:'+location.pathname;
const storageWarning='浏览器无法保存进度，请允许网站数据或换用普通窗口';
let timeout;
function notice(text) {
  clearTimeout(timeout);
  $('#toast').textContent=text; $('#toast').classList.add('on');
  timeout=setTimeout(()=>$('#toast').classList.remove('on'),2600);
}
let names={},authors={},state=fresh(),extras=[],memoryOnly=false;
try {
  state={...state,...JSON.parse(localStorage.getItem(key)||'{}')};
  authors=JSON.parse(localStorage.getItem(key+":authors")||"{}");
  names=JSON.parse(localStorage.getItem(key+":names")||"{}");
}catch{memoryOnly=true}
function save(){
  try{localStorage.setItem(key,JSON.stringify(state))}catch{notice(storageWarning)}
}
const norm=s=>s.normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();
const owned=b=>state.counts[b.id]||0,liked=b=>state.likes.includes(b.id);
const num=n=>String(n).padStart(3,'0');
let page='home',books,byId,query='',status='all',tier='all',offset=0,historyLimit=6;
const perPage=24, coverUrls=new Map();
let submissions=[],deferredList=null;
const community=createCommunity(rows=>{
  // A pack keeps its original card references through the last flip.
  if(opening||pack.open){deferredList=rows;return}
  submissions=rows;
  reloadBooks();
  if(page==='home')updateProgress();
  else if(page==='history')historyPage();
  else {
    $('.heading h2 small',main).textContent=page==='likes'?books.filter(liked).length:books.length;
    filterBooks();
  }
});
function reloadBooks(){
  const extraMap=new Map(extras.map(b=>[b.id,b]));
  const shared=submissions.map(b=>({...b,community:true}));
  books=original.concat(extras.filter(b=>!originalIds.has(b.id)),shared).map((b,i)=>{
    const local=extraMap.get(b.id);
    const linked=names[b.id];
    const title=linked||local?.title||b.title;
    const author=authors[b.id]??local?.author??b.author??'';
    const art=local||b;
    const [x,y]=art.circle||[];
    const placement=Object.hasOwn(art,'circle')?
      {partial:!!art.circle,clear:x<96&&y<120?'left':x>138&&y<99?'right':null}:{};
    return {...b,...local,...placement,local:!!local,title,author,adapted:b.adapted&&!local&&!linked,
      rank:b.rank||rankFor(b.id),number:i+1,search:norm(title+' '+author+' '+num(i+1))};
  });
  byId=new Map(books.map(b=>[b.id,b]));
  for(const [id,cached] of coverUrls){
    if(byId.get(id)?.cover!==cached.source){URL.revokeObjectURL(cached.url);coverUrls.delete(id)}
  }
}
function linkNames(titleMap,authorMap={}){
  localStorage.setItem(key+':authors',JSON.stringify(authorMap));
  localStorage.setItem(key+':names',JSON.stringify(titleMap));
  names=titleMap;authors=authorMap;reloadBooks();
}
reloadBooks();
function coverURL(b){
  if(!b.cover)return b.masked;
  if(!b.cover.startsWith('data:'))return b.cover;
  if(!coverUrls.has(b.id)){
    const [header,encoded]=b.cover.split(',');
    const raw=atob(encoded),bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
    const url=URL.createObjectURL(new Blob([bytes],{type:header.slice(5,-7)}));
    coverUrls.set(b.id,{source:b.cover,url});
  }
  return coverUrls.get(b.id).url;
}
function shortName(b){
  const t=b.title.replace(/^(\([^)]{1,10}\)\s*)?(\[[^\]]+\]\s*)+/,'').replace(/\s*[\[(（【].*$/s,'').trim()||b.title;
  return t.split(' | ').at(-1);
}
const closeButton='<button class="tool close" data-act="close" aria-label="关闭">'+icon('close',21)+'</button>';
const badge=b=>`<span class="badge ${b.rank}">${b.rank}</span>`;
function artType(b){return Object.hasOwn(b,'circle')?'masked':b.cover?'real':b.masked?'masked':'missing'}
function kind(b){return b.community?'公开投稿 · 打码封面':b.local?(artType(b)==='masked'?'本机 · 打码封面':'本机封面'):b.cover?'原封面':b.masked?'打码封面':'像素插画'}
function cover(b,eager=false,defer=false){
  if(b.cover||b.masked){
    const img=defer&&observer?`<img data-img="${b.id}" decoding="async" alt="" draggable="false">`:
      `<img loading="${eager?'eager':'lazy'}" decoding="async" src="${esc(coverURL(b))}" alt="" draggable="false">`;
    const avoid=b.clear==='both'?' clear-left clear-right':b.clear?' clear-'+b.clear:'';
    if(artType(b)==='real')return b.clear?`<span class="land${avoid}">${img}</span>`:img;
    if(b.partial)return `<span class="land masked portrait${avoid}">${img}</span>`;
    return `<span class="land masked">${img}<span class="imprint"><span>${esc(shortName(b))}</span></span></span>`;
  }
  return `<span class="land"><canvas data-art="${b.id}" width="96" height="132"></canvas><span class="imprint">${esc(shortName(b))}</span></span>`;
}
function paintOne(canvas){
  const id=canvas.dataset.art;
  if(!id||!canvas.isConnected)return;
  paintScene(canvas,id);
  canvas.removeAttribute('data-art');
}
function paint(root){
  for(const canvas of $$('canvas[data-art]',root))paintOne(canvas);
}
// Defer decoding and drawing cards outside the next screenful.
const observer=typeof IntersectionObserver==='undefined'?null:new IntersectionObserver(rows=>{
  for(const {target,isIntersecting} of rows){
    if(!isIntersecting||!target.isConnected)continue;
    observer.unobserve(target);
    if(target.dataset.img){
      const b=byId.get(target.dataset.img);
      if(b?.cover||b?.masked)target.src=coverURL(b);
      target.removeAttribute('data-img');
    }else paintOne(target);
  }
},{rootMargin:'240px 0px'});
function prepareList(){
  observer?.disconnect();
  for(const el of $$('canvas[data-art],img[data-img]',main))observer?.observe(el);
  if(!observer)paint(main);
}
function likeButton(b) {
  return `<button data-like="${b.id}" aria-label="${liked(b)?'取消收藏':'收藏'}" aria-pressed="${liked(b)}" class="heart">${icon('heart',17)}</button>`;
}
function card(b,i){
  return `<article class="tile ${b.rank}"><button class="item" data-book="${b.id}" title="${esc(b.title)}">
  <span class="picture">${cover(b,false,i>=6&&status!=='real')}${badge(b)}${owned(b)?`<span class="quantity">${icon('check',13)} × ${owned(b)}</span>`:''}</span>
  <b>${esc(b.title)}</b><small>${esc(b.author||'佚名')}</small></button>${likeButton(b)}</article>`;
}
function activePool(){return state.artOnly?books.filter(b=>artType(b)==='real'):books}
function updateProgress(){
  const pool=activePool();
  $('.progress').innerHTML=`${icon('book',16)} 已收集 <b>${pool.filter(owned).length}<span> / ${pool.length}</span></b><i></i>累计抽取 <b>${state.total}</b>`;
}
let wrapper;
function home(){
  wrapper?.destroy();
  main.innerHTML=`<section class="home">
    <div class="progress"></div>
    <div class="arena">
      <div class="galaxy" aria-hidden="true"><i></i><i></i><b>✦</b><b>✦</b><b>✦</b><b>✦</b><b>✦</b><b>✦</b></div>
      <button id="packet" data-draw="10" aria-label="点击卡包十连抽，左右方向键旋转，Home 键回正" aria-describedby="pack-hint"><span class="pack-deck" aria-hidden="true">${reversePrint}</span><span class="pouch">${$('#foil').innerHTML}</span><span class="seal-tip" hidden></span></button>
      <div id="pack-hint"><span class="pack-note">${icon('rotate',19)} 拖动旋转 <i></i> 横滑封条开包</span>
        <span class="seal-state" hidden></span>
        <button type="button" class="reset-pack" hidden>回正</button></div>
    </div>
    <div class="controls">
      <div class="draw-buttons"><button class="btn single" data-draw="1">${icon('one',22)}单抽</button>
      <button class="btn primary ten" data-draw="10">${icon('cards',23)}十连抽</button></div>
      <button class="rule" data-act="odds">每 10 抽必得 <strong>SR</strong> 或以上 ${icon('info',15)}</button>
    </div></section>`;
  updateProgress();
  wrapper=wrapperControl($('#packet'),()=>startPack(10),reduce);
}
function render(){
  $$('nav button').forEach(b=>b.setAttribute('aria-current',b.dataset.go===page?'page':'false'));
  document.body.classList.toggle('at-home',page==='home');
  observer?.disconnect();
  if(page==='home')return home();
  wrapper?.destroy();wrapper=null;
  if(page==='history')return historyPage();
  const title=page==='likes'?'我的收藏':'漫画图鉴';
  const count=page==='likes'?books.filter(liked).length:books.length;
  main.innerHTML=`<div class="bar heading"><h2>${title}<small>${count}</small></h2>
    <label class="search">${icon('search',18)}<input type="search" id="query" value="${esc(query)}" placeholder="搜索漫画或作者" aria-label="搜索漫画或作者"></label></div>
    <div class="filters">${[['all','全部'],['got','已收集'],['none','未收集'],...(canPublish?[['community','投稿']]:[]),['local','本机录入'],['real','原封面'],['masked','打码封面'],['missing','像素插画']].map(([v,t])=>`<button data-filter="${v}" class="${v===status?'active':''}">${t}</button>`).join('')}
    <select id="tier" aria-label="稀有度"><option value="all">全部稀有度</option>${levels.map(r=>`<option ${tier===r?'selected':''}>${r}</option>`).join('')}</select></div>
    <div id="grid" class="grid"></div><div id="pager"></div>`;
  $('#query').oninput=e=>{query=e.target.value;offset=0;filterBooks()};
  $('#tier').onchange=e=>{tier=e.target.value;offset=0;filterBooks()};
  filterBooks();
}
function empty(text,action='去开包',route='home'){
  return `<div class="empty">${icon('cards',42)}<p>${text}</p><button class="btn" data-go="${route}">${action}</button></div>`;
}
function filterBooks(){
  const q=norm(query);
  const arr=books.filter(b=>(page!=='likes'||liked(b))&&(tier==='all'||b.rank===tier)&&b.search.includes(q)&&
    (status==='all'||(status==='got'&&owned(b))||(status==='none'&&!owned(b))||
      (status==='community'&&b.community)||(status==='local'&&b.local)||status===artType(b)));
  const order=b=>artType(b)==='real'?3:b.partial?2:artType(b)==='masked'?1:0;
  if(status==='local'||status==='community')arr.reverse();else arr.sort((a,b)=>order(b)-order(a));
  if(offset>=arr.length)offset=Math.max(0,Math.floor((arr.length-1)/perPage)*perPage);
  $('#grid').innerHTML=arr.length?arr.slice(offset,offset+perPage).map(card).join(''):
    (page==='likes'&&!books.some(liked)?empty('点亮卡片上的爱心，把喜欢的漫画留在这里','浏览图鉴','album'):empty('没有符合条件的漫画','显示全部',page));
  prepareList();
  $('#pager').innerHTML=arr.length>perPage?`<button data-step="-1" class="btn" ${offset?'':'disabled'}>上一页</button><span>${offset/perPage+1} / ${Math.ceil(arr.length/perPage)}</span><button data-step="1" class="btn" ${offset+perPage<arr.length?'':'disabled'}>下一页</button>`:'';
}
function historyPage(step=0){
  historyLimit+=step*6;
  const entries=state.history.filter(h=>h.batch.some(c=>byId.has(c.id)));
  if(entries.length<=historyLimit-6)historyLimit=Math.max(6,Math.ceil(entries.length/6)*6);
  main.innerHTML=`<div class="bar heading"><h2>抽卡记录</h2><small>最近 100 次开包</small></div>`+
    (entries.slice(historyLimit-6,historyLimit).map(h=>`<section class="log"><div class="line"><b>${h.batch.length===10?'十连抽':'单抽'}</b> ${new Date(h.time).toLocaleString('zh-CN')}</div>
      <div class="minis">${h.batch.map(({id})=>byId.has(id)?`<button class="mini" data-book="${id}" title="${esc(byId.get(id).title)}" aria-label="${esc(byId.get(id).title)}">${cover(byId.get(id),false,true)}${badge(byId.get(id))}</button>`:'').join('')}</div></section>`).join('')||empty('还没有开过卡包'));
  if(entries.length>6)main.insertAdjacentHTML('beforeend',`<div class="paging"><button class="btn" data-act="recent" ${historyLimit===6?'disabled':''}>较新记录</button><button class="btn" data-act="logs" ${entries.length<=historyLimit?'disabled':''}>更早记录</button></div>`);
  if(step)window.scrollTo(0,0);
  prepareList();
}
function navigate(route){
  page=route;query='';status=tier='all';offset=0;historyLimit=6;
  render();window.scrollTo(0,0);
}
let detailMotion;
function clearDetail(){detailMotion?.destroy();detailMotion=null}
modal.addEventListener('close',clearDetail);
function show(html,cls=''){
  clearDetail();
  modal.className=cls;modal.innerHTML=closeButton+html;
  if(!modal.open) modal.showModal();
  modal.scrollTop=0;
}
function detail(b){
  if(!b)return;
  show(`<div class="card-scene inspection ${b.rank}"><div class="card-solid">
    <button type="button" class="turn-card" aria-label="翻转卡片，左右方向键旋转，Home 键回正">
      <span class="large ${b.rank}">${cover(b)}${badge(b)}</span>${cardShell}
    </button>
  </div></div>
    <div class="inspect-tools"><span>${icon('rotate',17)} 拖动旋转</span><button type="button" class="turn-side">看背面</button></div>
    <div class="description">
    <small>${kind(b)}　/　${owned(b)?'已收集 × '+owned(b):'未收集'}</small>
    <h2 id="dialogTitle">${esc(b.title)}</h2><p>${esc(b.author||'佚名')}</p>
    ${b.community?`<span class="submission-score">${b.rating?'投稿者评分　★ '+b.rating+' / 5':'投稿者未评分'}</span>`:''}
    ${b.adapted?'<small class="hint">公开版简写 · 关联本机 CSV 可查看原名</small>':''}
    ${b.cover?`<div class="line">${likeButton(b)}<button class="btn" data-edit="${b.id}">${icon('edit',17)}编辑信息</button></div>`:''}
    <div class="copy-actions">
      ${b.cover?'':likeButton(b)}
      <button class="btn" data-copy="title">${icon('copy',16)}复制漫画名</button>
      <button class="btn" data-copy="author" ${b.author?.trim()?'':'disabled'}>${icon('copy',16)}复制作者</button>
      <span class="copy-status" role="status"></span>
    </div>
    ${b.local?`<button class="danger" data-delete="${b.id}">${original.some(o=>o.id===b.id)?'还原内置版本':'移除这本漫画'}</button>`:''}
  </div>`,'detail');
  const turnSide=$('.turn-side',modal);
  detailMotion=inspectCard($('.inspection',modal),{
    reduce,spin:()=>true,onFlip(back){
      const text=back?'看正面':'看背面';
      if(turnSide.textContent!==text)turnSide.textContent=text;
    }
  });
  turnSide.onclick=()=>detailMotion?.flip();
  const feedback=$('.copy-status',modal);
  let reset,request=0;
  $('.copy-actions',modal).onclick=async e=>{
    const button=e.target.closest('[data-copy]');
    if(!button||button.disabled)return;
    const current=++request;
    const title=button.dataset.copy==='title';
    const target=$(title?'#dialogTitle':'.description p',modal);
    clearTimeout(reset);
    feedback.textContent='';
    try{
      if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(target.textContent);
      else{
        window.getSelection().selectAllChildren(target);
        if(!document.execCommand('copy'))throw Error('Copy unavailable');
        window.getSelection().removeAllRanges();
      }
      if(current!==request)return;
      feedback.textContent=title?'漫画名已复制':'作者已复制';
      reset=setTimeout(()=>{feedback.textContent=''},1800);
    }catch{
      if(current!==request||!target.isConnected||!modal.open)return;
      window.getSelection().selectAllChildren(target);
      feedback.textContent='复制失败，请手动复制已选文字';
    }
    if(feedback.isConnected&&modal.open)feedback.scrollIntoView({block:'nearest'});
  };
  paint(modal);
}
function odds(){
  const weight=levels.reduce((s,r)=>s+(activePool().some(b=>b.rank===r)?rates[r]:0),0);
  show(`<h2 id="dialogTitle">抽取概率</h2>
    <div class="probs">${levels.map(rank=>`<div>${badge({rank})}<span>${activePool().filter(b=>b.rank===rank).length} 部</span><b>${activePool().some(b=>b.rank===rank)?+(rates[rank]*100/weight).toFixed(2):0}%</b></div>`).join('')}</div>
    <p>先决定稀有度，再从该档等概率抽取一本。重复卡会累加收集次数，稀有度只代表游戏中的抽取概率。</p>
    <p>连续 9 抽没有获得 SR 或以上时，下一抽会在 SR、SSR、UR 中按原权重抽取。单抽与十连共用计数。</p>
    <p class="highlight">当前已连续 ${state.streak} 抽未获 SR 或以上</p>`);
}
function editor(b){
  const allowPublic=!b&&canPublish;
  let publish=allowPublic,busy=false;
  show(`<h2 id="dialogTitle">${b?'编辑漫画':'录入漫画'}</h2>
    <form id="entry" autocomplete="off">
    <fieldset>
      ${allowPublic?`<div class="entry-mode" role="group" aria-label="录入方式">
        <button type="button" data-mode="public">公开投稿</button>
        <button type="button" data-mode="local">仅本机</button>
      </div>`:''}
      <small class="entry-note"></small>
      <div class="entry-cover">
        <label class="file" id="pick"><input type="file" id="upload" accept="image/jpeg,image/png,image/webp" aria-label="选择封面">
          <span id="preview">${b?.cover?`<img alt="" src="${esc(coverURL(b))}">`:icon('upload',25)}</span>
          <span class="file-label"><b>${b?.cover?'更换封面':'选择封面 *'}</b><small>JPG、PNG 或 WebP，最大 5 MB</small></span>
        </label>
        <button type="button" id="edit-mask" hidden>${icon('edit',16)}编辑打码</button>
      </div>
      <label>漫画名称 *<input name="title" type="text" required placeholder="输入漫画名称" value="${esc(b?.title)}"></label>
      <div class="entry-credits">
        <label>作者<span class="public-only"> *</span><input name="author" type="text" value="${esc(b?.author)}"></label>
        <label class="public-only">评分<select name="rating" aria-label="评分（选填）">
          <option value="">不评分</option>${[5,4,3,2,1].map(v=>`<option value="${v}">${v} 分</option>`).join('')}
        </select></label>
      </div>
      <label class="public-only">邀请码 *<input id="invite" type="password" placeholder="仅用于本次投稿" maxlength="256" autocomplete="off" spellcheck="false" autocapitalize="none"></label>
    </fieldset>
    <div id="err" role="alert"></div>
    <button class="btn primary wide" type="submit"></button></form>`,'entry-dialog');
  const form=$('#entry'),file=$('#upload'),error=$('#err'),button=$('[type=submit]',form);
  const invite=$('#invite',form),fields=$('fieldset',form);
  const {title:titleInput,author:authorInput,rating}=form.elements;
  const action=()=>publish?'提交公开投稿':b?'保存修改':'加入本机卡池';
  function setMode(isPublic){
    publish=isPublic;
    error.textContent='';
    for(const tab of $$('[data-mode]',form))tab.setAttribute('aria-pressed',String((tab.dataset.mode==='public')===publish));
    for(const el of $$('.public-only',form))el.hidden=!publish;
    invite.disabled=rating.disabled=!publish;
    invite.required=authorInput.required=publish;
    if(!publish)invite.value='';
    titleInput.maxLength=publish?180:500;
    authorInput.maxLength=publish?100:200;
    authorInput.placeholder=publish?'输入作者名':'选填';
    $('.entry-note',form).textContent=publish?
      '名称、作者、评分和打码封面将公开。仅上传处理后的图片，请确认圈内内容适合公开。':
      '仅保存在当前浏览器。新选的封面只保存打码后的图片。';
    button.textContent=action();
  }
  for(const tab of $$('[data-mode]',form))tab.onclick=()=>setMode(tab.dataset.mode==='public');
  setMode(allowPublic);
  const preview=$('#preview',form),reopen=$('#edit-mask',form);
  let draft=null,edited=null,editing=false;
  async function adjust(chosen){
    if(busy||editing)return;
    editing=file.disabled=button.disabled=reopen.disabled=true;
    error.textContent='';
    try{
      const candidate=chosen?await prepareCover(chosen):draft;
      if(!form.isConnected||!modal.open)return;
      const next=await editMask(candidate,chosen?null:edited.circle);
      if(!next||!form.isConnected||!modal.open)return;
      draft=candidate;edited=next;
      const thumbnail=new Image();
      thumbnail.src=next.cover;thumbnail.alt='打码封面预览';
      preview.replaceChildren(thumbnail);
      $('.file-label b',form).textContent='更换封面';
      $('.file-label small',form).textContent=next.circle?'保留圆内':'整图打码';
      reopen.hidden=false;
    }catch(err){
      error.textContent=err.message||'无法编辑这张图片，请重新选择';
      error.scrollIntoView({block:'nearest'});
    }finally{
      editing=file.disabled=button.disabled=reopen.disabled=false;
      if(form.isConnected&&modal.open)(edited?reopen:file).focus({preventScroll:true});
    }
  }
  reopen.onclick=()=>adjust();
  file.onchange=()=>{
    const chosen=file.files[0];
    file.value='';
    if(chosen)adjust(chosen);
  };
  modal.addEventListener('close',()=>{invite.value='';file.value='';draft=edited=null}, {once:true});
  form.onsubmit=async e=>{
    e.preventDefault();
    if(busy||editing)return;
    busy=fields.disabled=button.disabled=true;
    button.textContent=publish?'正在提交…':'正在保存…';
    error.textContent='';
    try{
      const title=titleInput.value.trim(),author=authorInput.value.trim();
      if(!title||(!edited&&!b?.cover))throw Error('请填写名称并选择封面');
      if(publish&&!author)throw Error('公开投稿需要填写作者');
      if(title.length>titleInput.maxLength||author.length>authorInput.maxLength)
        throw Error('名称最多 '+titleInput.maxLength+' 字，作者最多 '+authorInput.maxLength+' 字');
      if(books.some(x=>x.id!==b?.id&&x.title===title&&x.author===author))throw Error('这部漫画已经在卡池中');
      let picture=edited?.cover??b?.cover;
      if(!form.isConnected||!modal.open)return;
      if(publish){
        const result=await community.submit({title,author,rating:rating.value?Number(rating.value):null,cover:edited.cover,circle:edited.circle},invite.value.trim());
        invite.value='';
        if(!form.isConnected||!modal.open)return notice('投稿成功，请在图鉴中查看');
        modal.close();
        page='album';status='community';query='';tier='all';offset=0;
        render();window.scrollTo(0,0);
        detail(byId.get(result.id));
        $('.description',modal).insertAdjacentHTML('afterbegin',`<div class="submission-confirm" role="status">${result.cached?'投稿成功，其他人可在同步后查看':'已投稿，本机缓存失败，请等待图鉴同步'}</div>`);
        return;
      }
      if(picture.startsWith('covers/')){
        const r=await fetch(picture);
        if(!r.ok)throw Error('原图载入失败，请重新选择封面');
        picture=await asCover(await r.blob());
      }
      const row={id:b?.id||crypto.randomUUID(),title,author,cover:picture};
      if(edited||Object.hasOwn(b||{},'circle'))row.circle=edited?edited.circle:b.circle;
      await saveBooks([row]);
      if(b&&names[b.id]) {
        names[b.id]=title;authors[b.id]=author;
        localStorage.setItem(key+':names',JSON.stringify(names));
        localStorage.setItem(key+':authors',JSON.stringify(authors));
      }
      extras=await readBooks();reloadBooks();

      modal.close();if(pack.open)pack.close();navigate('home');notice(b?'修改已保存':'已加入卡池');
    }catch(err){
      error.textContent=err.message;
      error.scrollIntoView({block:'nearest'});
    }finally{
      busy=fields.disabled=button.disabled=false;
      button.textContent=action();
    }
  };
}
function manage(connect=false){
  show(`<h2 id="dialogTitle">${connect?'载入完整书库':'数据与设置'}</h2>
    <div class="library-summary"><b>${books.length} 本漫画　·　${books.filter(b=>artType(b)==='real').length} 张原封面${books.some(b=>artType(b)==='masked')?'　·　'+books.filter(b=>artType(b)==='masked').length+' 张打码封面':''}</b>
    <p>选择「hcomic-本机书库.json」一次载入书名和封面，或只关联 Mihon CSV 中的原始书名。文件只在当前浏览器中读取。</p>
    <div class="line"><button class="btn primary" data-act="import">导入书库</button><button class="btn" data-act="csv">关联 CSV</button></div>
    <input type="file" id="importer" accept=".json" hidden><input hidden type="file" id="csv" accept=".csv">
    <div id="err" role="alert"></div></div>
    <div class="setting"><div><b>快速开包</b><small>跳过拆包动画，直接翻开所有卡牌</small></div><input type="checkbox" aria-label="快速开包" id="quick" ${state.quick?'checked':''}></div>
    <div class="setting"><div><b>只抽原封面</b><small>开启后仅抽取带漫画原图的书目</small></div><input type="checkbox" aria-label="只抽原封面" id="only" ${state.artOnly?'checked':''}></div>
    <h3>本机录入 · ${extras.length} 部</h3><p>默认从全部书目抽取。导出只保存本机录入的漫画及封面。</p>
    <div class="line"><button class="btn" data-act="export" ${extras.length?'':'disabled'}>导出本机录入</button>${Object.keys(names).length?'<button class="btn" data-act="clearNames">取消书名关联</button>':''}</div>
    <small>打码封面只提供处理后的图片。缺图的书目使用像素风景插画。部分公开书名使用简写，关联本机 CSV 可显示对应的完整名称。</small>
    ${memoryOnly?`<p>${storageWarning}</p>`:''}`);
  $('#csv').onchange=async e=>{
    try{
      const f=e.target.files[0];if(!f)return;
      if(f.size>10*1024*1024)throw Error('CSV 不能超过 10 MB');
      const linked=parseLibrary(await f.text()).books.filter(b=>originalIds.has(b.id));
      if(!linked.length)throw Error('未匹配到同一书架中的记录');
      const map=Object.fromEntries(linked.map(b=>[b.id,b.title]));
      linkNames(map,Object.fromEntries(linked.map(b=>[b.id,b.author])));
      modal.close();navigate('album');notice('已关联 '+linked.length+' 个完整书名');
    }catch(err){$('#err').textContent=err.message}
  };
  $('#only').onchange=e=>{state.artOnly=e.target.checked;save();if(page==='home'&&!pack.open)home()};
  $('#quick').onchange=e=>{state.quick=e.target.checked;save()};
  $('#importer').onchange=async e=>{
    const error=$('#err');
    if(!e.target.files.length)return;
    try {
      error.textContent='正在验证书库…';
      const data=await parsePack(e.target.files[0],originalIds);
      if(data.titleMap){
        const n=Object.keys(data.titleMap).length;
        const update=data.covers.filter(row=>{const prior=byId.get(row.id);return !prior?.cover||(prior.local&&prior.cover!==row.cover)});
        const conflict=update.filter(row=>byId.get(row.id)?.local).length;
        if(conflict&&!confirm('将替换本机已有的 '+conflict+' 张封面，继续吗？')){error.textContent='';return}
        if(update.length)await saveBooks(update);
        extras=await readBooks();
        linkNames(data.titleMap,data.authorMap);
        save();
        modal.close();navigate('home');
        notice('已载入 '+n+' 个完整书名和 '+data.covers.length+' 张封面');
        return;
      }
      const rows=data;
      if(!rows.length)throw Error('书库为空');
      const known=rows.filter(x=>byId.has(x.id)).length;
      if(!confirm('将导入 '+rows.length+' 本漫画，更新其中 '+known+' 条同编号记录。继续吗？')){error.textContent='';return}
      await saveBooks(rows);extras=await readBooks();reloadBooks();save();modal.close();navigate('album');
      notice('已导入 '+rows.length+' 本漫画');
    }catch(err){ error.textContent=err.message }
    finally {e.target.value=''}
  };
}
async function deleteLocal(id){
  if(!confirm('确认移除本机保存的这一条记录？'))return;
  await removeBook(id);
  extras=await readBooks();reloadBooks();
  if(!byId.has(id)){delete state.counts[id];state.likes=state.likes.filter(k=>k!==id);save()}
  modal.close();if(pack.open)pack.close();render();notice('已更新书库');
}

let opening=false,round=[],cursor=0,allShown=false,freeTurn=false,heldCard,leaving=null;
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
gameTaps(document);
shineGallery(main,'.tile .picture,.mini',reduce);
const stopGallery=shineGallery(pack,'.overview .card-scene',reduce);
function startPack(quantity){
  if(opening||modal.open)return;
  const {state:next,batch}=draw(activePool(),state,quantity);
  opening=true;
  state=next;round=batch;cursor=0;
  save();
  const fast=state.quick||reduce.matches;
  if(fast||pack.open)return deal(fast);
  const first=byId.get(batch[0].id);
  if(first.cover||first.masked){
    // Use the existing approved cover URL as soon as the seal starts to move.
    const preload=new Image();
    preload.decoding='async';preload.fetchPriority='high';preload.src=coverURL(first);
  }
  document.body.classList.add('opening');
  if(wrapper)wrapper.unwrap(()=>deal(false));
  else deal(false);
}
// Prepare the rest of the pack in small batches while the first card is onscreen.
function warmPile(){
  if(!pack.open||allShown)return;
  // Only pre-decode the next two faces. The rest can stay lazy until a
  // swipe or the overview, which avoids a ten-image burst on mobile.
  for(const slot of $$('.slot',pack).slice(cursor+1,cursor+3)){
    const img=$('img[loading="lazy"]',slot),canvas=$('canvas[data-art]',slot);
    if(img){img.loading='eager';img.decode?.().catch(()=>{})}
    if(canvas)paintOne(canvas);
  }
}
function deal(fast){
  const exiting=!fast&&!pack.open&&$('.unsealed .pack-deck',main);
  const deck=exiting?exiting.getBoundingClientRect():null;
  clearHand();
  allShown=fast||round.length===1;
  pack.className=fast?'fast':'';
  pack.innerHTML=`<section class="result">
    <div class="bar counter"><button class="tool" data-act="return" aria-label="返回开包">${icon('close')}</button><b id="current" aria-live="polite"></b>
    <button class="see-all" data-act="all">全部翻开</button></div>
    <div class="pile">${round.map(({id,first},i)=>{
      const b=byId.get(id);
      const spare=round.length-i-1;
      return `<article class="slot ${b.rank}" style="--order:${i}" hidden>
        <div class="card-scene">
          ${spare?'<div class="under-cards" aria-hidden="true">'+reversePrint.repeat(Math.min(2,spare))+'</div>':''}
          <div class="deal-pivot"><div class="card-solid">
            <button class="flip" data-turn="${i}" aria-label="${b.rank} ${esc(b.title)}">
              <span class="face">${cover(b,i===0)}${badge(b)}${first?'<span class="new">NEW</span>':''}</span>
              ${cardShell}
            </button>${likeButton(b)}
          </div></div>
        </div>
        <div class="card-meta"><button class="caption" data-act="caption" tabindex="-1" title="${esc(b.title)}">${esc(b.title)}</button>
          <button class="inspect-switch" data-act="turn" aria-pressed="false">${icon('rotate',18)} <span>旋转查看</span></button>
        </div>
      </article>`;
    }).join('')}</div>
    <div class="actions"><button class="btn" data-act="info">${icon('book',18)}查看详情</button>
      <button class="btn primary" data-act="one"></button>
      <button class="btn" data-act="back">返回开包</button>
      <button class="btn primary" data-draw="${round.length}">${icon('shuffle',18)}再抽${round.length===1?'一':'十'}次</button>
    </div></section>`;
  reveal();
  if(!pack.open)pack.showModal();
  if(deck&&deck.width)arriveFromWrapper(deck);
  document.body.classList.remove('opening');
  opening=false;
}
function arriveFromWrapper(deck){
  const scene=$('.slot:not([hidden]) .card-scene',pack);
  if(!scene||!scene.animate||reduce.matches)return;
  // Match the screen-space rectangle of the card stack as it exits the
  // wrapper, even if the result page has a different responsive layout.
  const box=scene.getBoundingClientRect();
  const x=deck.left+deck.width/2-box.left-box.width/2;
  const y=deck.top+deck.height/2-box.top-box.height/2;
  const scale=deck.width/(box.width+box.height*Math.sin(2*degrees));
  scene.animate([
    {transform:'translate('+x+'px,'+y+'px) scale('+scale+') rotate(2deg)'},
    {transform:'translate(0,0) scale(1) rotate(0)'}
  ],{duration:340,easing:'cubic-bezier(.21,.65,.24,1)'});
  for(const item of $$('.actions,.counter,.slot:not([hidden]) .card-meta',pack)){
    item.animate([{opacity:0},{opacity:1}],{duration:210,delay:135,fill:'backwards'});
  }
}
function clearHand(){
  if(leaving){clearTimeout(leaving.timer);leaving.node.classList.remove('departing');leaving=null}
  heldCard?.destroy();heldCard=null;
  stopGallery();freeTurn=false;
}
function switchSpin(enabled){
  const slot=$('.slot:not([hidden])',pack);
  const toggle=$('.inspect-switch',slot);
  freeTurn=enabled;
  toggle.setAttribute('aria-pressed',String(enabled));
  $('span',toggle).textContent=enabled?'退出旋转':'旋转查看';
  $('.card-scene',slot).classList.toggle('manual',enabled);
  heldCard?.reset();
}
function reveal(step=1){
  clearHand();
  const total=round.length;
  pack.classList.toggle('overview',allShown&&total>1);
  pack.classList.toggle('complete',allShown);
  $('#current').textContent=allShown?(total===1?'单抽结果':'十连结果'):(cursor+1)+' / '+total;
  if(!allShown)$('[data-act="one"]',pack).innerHTML=(cursor===total-1?'查看全部':'下一张')+icon('right',18);
  $$('.slot',pack).forEach((slot,i)=>{
    slot.hidden=!allShown&&cursor!==i;
    if(!slot.hidden){
      $('.flip',slot).classList.add('up');paint(slot);
      $('.card-scene',slot).classList.remove('manual');
    }
  });
  if(!pack.classList.contains('overview')){
    const scene=$('.slot:not([hidden]) .card-scene',pack);
    scene.style.setProperty('--from',step<0?'-1':'1');
    heldCard=inspectCard(scene,{
      reduce,spin:()=>freeTurn,
      canStep:n=>!allShown&&!leaving&&(n>0||cursor>0),
      onStep:n=>nextCard(n)
    });
    switchSpin(false);
    if(!allShown)requestAnimationFrame(warmPile);
  }
  pack.scrollTop=0;
}
function nextCard(step=1){
  if(allShown||leaving||(step<0&&!cursor))return;
  const finish=()=>{
    if(!pack.open)return;
    if(cursor+step>=round.length)allShown=true;
    else cursor+=step;
    reveal(step);
  };
  if(reduce.matches||state.quick)return finish();
  const node=$('.slot:not([hidden]) .card-scene',pack);
  node.style.setProperty('--to',String(-step));
  node.classList.add('departing');
  leaving={node,timer:setTimeout(finish,180)};
}
pack.onclose=()=>{
  if(pack.open)return;
  wrapper?.reset();
  clearHand();round=[];pack.replaceChildren();
  if(deferredList){submissions=deferredList;deferredList=null;reloadBooks()}
  if(page==='home')updateProgress();else render();
};
modal.onclick=e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()}};
document.addEventListener('click',async e=>{
  const btn=e.target.closest('button');if(!btn||btn.disabled||opening)return;
  const d=btn.dataset;
  try{
    if(d.go)return navigate(d.go);
    if(d.draw)return startPack(+d.draw);
    if(d.book)return detail(byId.get(d.book));
    if(d.edit)return editor(byId.get(d.edit));
    if(d.delete)return await deleteLocal(d.delete);
    if(d.like){
      const b=byId.get(d.like);
      state.likes=liked(b)?state.likes.filter(id=>id!==b.id):[b.id,...state.likes];save();
      $$('[data-like="'+b.id+'"]').forEach(el=>el.outerHTML=likeButton(b));
      if(page==='likes')filterBooks();
      return;
    }
    if(d.filter){
      status=d.filter;offset=0;
      $$('[data-filter]').forEach(t=>t.classList.toggle('active',t===btn));filterBooks();return;
    }
    if(d.step){offset+=Number(d.step)*perPage;filterBooks();window.scrollTo(0,0);return}
    if(d.turn!==undefined){
      if(allShown)return detail(byId.get(round[+d.turn].id));
      return nextCard();
    }
    switch(d.act){
      case 'odds':odds();break;
      case 'manage':manage();break;
      case 'connect':manage(true);break;
      case 'add':editor();break;
      case 'close':modal.close();break;
      case 'logs':historyPage(1);break;
      case 'recent':historyPage(-1);break;
      case 'export':exportPack(extras);break;
      case 'csv':$('#csv').click();break;
      case 'clearNames':linkNames({});manage();render();break;
      case 'import':$('#importer').click();break;
      case 'return':
      case 'back':pack.close();break;
      case 'info':detail(byId.get(round[cursor].id));break;
      case 'turn':if(!leaving)switchSpin(!freeTurn);break;
      case 'caption':$('.flip',btn.closest('.slot')).click();break;
      case 'all':allShown=true;reveal();break;
      case 'one':nextCard();break;
    }
  }catch(err){notice(err.message)}
});
render();

community.start();
readBooks().then(list=>{
  if(!list.length)return;
  extras=list;reloadBooks();
  if(page==='home')updateProgress();
  else if(!pack.open&&!modal.open)render();
}).catch(()=>notice(storageWarning));
