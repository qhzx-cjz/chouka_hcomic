import { validCircle } from './store.js';
// Pages serves the public catalogue. The upload service is contacted only by submit().
const UPLOAD_API='https://desktop-kvjoj3h.tail7b991e.ts.net:8443';
export const canPublish = /^https?:$/.test(location.protocol);

function publicItem(raw) {
  const allowed=['id','title','author','rating','masked','created'];
  const validText=(s,n)=>typeof s==='string' && s.trim() && s.length<=n &&
    !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(s);
  const invalid=()=>{throw Error('投稿数据格式无效')};
  if(raw && Object.hasOwn(raw,'circle')){
    if(!validCircle(raw.circle))invalid();
    allowed.push('circle');
  }
  if(!raw || typeof raw!=='object' || Array.isArray(raw) ||
      Object.keys(raw).length!==allowed.length || !allowed.every(k=>Object.hasOwn(raw,k)))invalid();
  const {id,title,author,rating,masked,created}=raw;
  if(typeof id!=='string' || !/^u_[a-f0-9]{32}$/.test(id) ||
      !validText(title,180) || !validText(author,100) ||
      !(rating===null || (Number.isInteger(rating)&&rating>=1&&rating<=5)) ||
      !Number.isSafeInteger(created) || created<=0 || created>253402300799)invalid();

  const prefix='data:image/webp;base64,';
  if(typeof masked!=='string' || !masked.startsWith(prefix) || masked.length>2*1024*1024)invalid();
  const encoded=masked.slice(prefix.length);
  let bytes;
  try{bytes=atob(encoded)}catch{invalid()}
  if(bytes.length<20 || bytes.slice(0,4)!=='RIFF' || bytes.slice(8,12)!=='WEBP' ||
      !['VP8 ','VP8L','VP8X'].includes(bytes.slice(12,16)) || btoa(bytes)!==encoded)invalid();
  return {id,title:title.trim(),author:author.trim(),rating,masked,created,
    ...(raw.circle?{circle:raw.circle}:{})};
}

function publicSnapshot(data){
  if(data?.version!==1 || !Array.isArray(data.items))throw Error('无效的投稿目录');
  const rows=data.items.map(publicItem);
  if(new Set(rows.map(b=>b.id)).size!==rows.length)throw Error('投稿编号重复');
  return rows;
}

// One snapshot key plus one independent key per unsynced ID. Publishing a newer
// snapshot never clears another tab's unsynced entries or stores a raw upload.
async function communityCache(mode,enqueue) {
  const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open('hcomic-community:'+new URL('.',location.href).pathname,1);
    request.onupgradeneeded=()=>request.result.createObjectStore('cache');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('cache',mode);
      const result=enqueue(tx.objectStore('cache'));
      tx.oncomplete=()=>resolve(result?.result);
      tx.onabort=()=>reject(tx.error);
    });
  }finally{db.close()}
}

export function createCommunity(onChange){
  let snapshot=[];
  const pending=new Map();
  function update(){
    const all=new Map(snapshot.map(row=>[row.id,row]));
    for(const [id,row] of pending)if(!all.has(id))all.set(id,row);
    onChange([...all.values()].sort((a,b)=>a.created-b.created));
  }
  async function start(){
    if(!canPublish)return;
    try{
      const entries=await communityCache('readonly',s=>s.getAll());
      for(const record of entries){
        try{
          if(record?.version===1)snapshot=publicSnapshot(record);
          else{
            const row=publicItem(record);
            pending.set(row.id,row);
          }
        }catch{/* Ignore damaged cache entries and refresh from Pages below. */}
      }
      if(snapshot.length||pending.size)update();
    }catch{/* Browsing remains available when storage is disabled. */}
    try{
      const r=await fetch('./community.json',{mode:'same-origin',credentials:'omit',redirect:'error',cache:'no-cache'});
      if(!r.ok)return;
      const next=publicSnapshot(await r.json());
      if(!next.length&&!snapshot.length)return;
      snapshot=next;
      const synced=next.filter(b=>pending.delete(b.id));
      update();
      await communityCache('readwrite',s=>{
        s.put({version:1,items:next},'snapshot');
        for(const row of synced)s.delete(row.id);
      });
    }catch{/* Offline, invalid snapshot or cache quota: keep the last usable list. */}
  }
  async function submit(fields,invite){
    if(!canPublish)throw Error('离线版仅支持本机录入');
    if(!invite || !/^[\x21-\x7e]+$/.test(invite))throw Error('请填写有效的邀请码');
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),20000);
    let response,data;
    try{
      response=await fetch(UPLOAD_API+'/v1/submissions',{
        method:'POST',mode:'cors',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
        cache:'no-store',signal:controller.signal,
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+invite},
        body:JSON.stringify(fields)
      });
      data=await response.json();
    }catch{
      throw Error(controller.signal.aborted?'投稿超时，请稍后重试或改选「仅本机」':'暂时无法连接投稿服务，请稍后重试或改选「仅本机」');
    }finally{clearTimeout(timer)}
    if(response.status!==201){
      const message=data?.error;
      throw Error(typeof message==='string' && message.length>0 && message.length<=200 && !message.includes(invite)
        ? message : '投稿未成功，请稍后重试或改选「仅本机」');
    }
    const item=publicItem(data?.item);
    pending.set(item.id,item);
    update();
    let cached=true;
    try{await communityCache('readwrite',s=>s.put(item,item.id))}
    catch{cached=false}
    return {id:item.id,cached};
  }
  return {start,submit};
}
