import {readTrialKey,CACHE_KEY} from './auth-connector.mjs';
export const VERSION='0.9.4';
const enc=s=>new TextEncoder().encode(s);
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
export const hash=async s=>hex(await crypto.subtle.digest('SHA-256',enc(s)));
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const isHex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const isActor=x=>typeof x==='string'&&/^TEST[0-9]{3,6}$/.test(x);
const isId=x=>typeof x==='string'&&/^TS-00[1-9]$/.test(x);
export const gasOK=x=>typeof x==='string'&&/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(x);
const fail=code=>{throw Object.assign(Error(code),{code})};
export const authDenied=new Set(['DENIED','SESSION_DENIED','EXPLICIT_DENY','DEFAULT_DENY','OWN_SCOPE_ONLY','TEMP_EXPIRED','SELF_APPROVAL','CONFIG_DISABLED','KEY_NOT_FOUND','KEY_MISMATCH']);
export function readDisplay(gas){
 let v;try{v=JSON.parse(localStorage.getItem(CACHE_KEY))}catch{}
 if(!gasOK(gas)||!v||v.v!==1||v.gas!==gas||!isHex(v.ref)||!isHex(v.fp)||!isActor(v.staffId)||!Number.isSafeInteger(v.expires)||v.expires<=Date.now())fail('AUTH_REQUIRED');
 return v;
}
export function canonical(input){
 if(!Array.isArray(input)||input.length>20)fail('INTEGRITY');
 const ids=new Set(),rows=input.map(r=>{
  if(!r||Object.keys(r).sort().join(',')!=='day,end,id,label,service,start'||!isId(r.id)||ids.has(r.id)||typeof r.day!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(r.day)||!Number.isFinite(Date.parse(r.day+'T00:00:00Z'))||new Date(r.day+'T00:00:00Z').toISOString().slice(0,10)!==r.day||typeof r.start!=='string'||typeof r.end!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.start)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.end)||r.start>=r.end||!['試験利用者A','試験利用者B','試験利用者C','試験利用者D'].includes(r.label)||!['身体介護（試験）','生活援助（試験）','移動支援（試験）'].includes(r.service))fail('INTEGRITY');
  ids.add(r.id);return {id:r.id,day:r.day,start:r.start,end:r.end,label:r.label,service:r.service};
 });
 return rows.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
}
const versionOK=x=>Number.isSafeInteger(x)&&x>=1&&x<=100;
export const keyFor=(endpoint,actor)=>JSON.stringify([endpoint,actor]);
export async function validCache(c,endpoint,actor){
 try{
  if(!c||c.key!==keyFor(endpoint,actor)||c.actor!==actor||c.endpoint!==endpoint||!versionOK(c.version)||!isHex(c.hash)||!Number.isSafeInteger(c.updatedAt)||c.updatedAt<=0||typeof c.locked!=='boolean')return null;
  const rows=canonical(c.rows);if(await hash(JSON.stringify(rows))!==c.hash)return null;
  return {...c,rows};
 }catch{return null}
}
export async function applyResponse(old,d,endpoint,actor,requested){
 const {baseVersion,baseHash}=requested;
 if(!d||d.actor!==actor||d.baseVersion!==baseVersion||d.baseHash!==baseHash||!versionOK(d.shiftVersion)||!isHex(d.hash)||!Number.isSafeInteger(d.updatedAt)||d.updatedAt<=0||!Number.isSafeInteger(d.total)||d.total<0||d.total>20||!['FULL','DELTA','UNCHANGED'].includes(d.code))fail('RESPONSE_INVALID');
 if(old&&(d.shiftVersion<old.version||d.shiftVersion===old.version&&d.hash!==old.hash))fail('STALE');
 let rows,changed=0,removed=0;
 if(d.code==='FULL'){
  rows=canonical(d.rows);changed=rows.length;
 }else{
  if(!old||old.version!==baseVersion||old.hash!==baseHash)fail('RESPONSE_INVALID');
  if(d.code==='UNCHANGED'){
   if(d.shiftVersion!==old.version||d.hash!==old.hash||d.updatedAt!==old.updatedAt)fail('RESPONSE_INVALID');
   rows=old.rows;
  }else{
   if(d.shiftVersion<=old.version||!Array.isArray(d.removed)||d.removed.length>20)fail('RESPONSE_INVALID');
   const updates=canonical(d.upserts),m=new Map(old.rows.map(x=>[x.id,x])),deleted=new Set();
   for(const id of d.removed){if(!isId(id)||deleted.has(id)||!m.has(id))fail('RESPONSE_INVALID');deleted.add(id);m.delete(id)}
   for(const r of updates){if(deleted.has(r.id)||JSON.stringify(m.get(r.id))===JSON.stringify(r))fail('RESPONSE_INVALID');m.set(r.id,r)}
   rows=canonical([...m.values()]);changed=updates.length;removed=deleted.size;
  }
 }
 if(rows.length!==d.total||await hash(JSON.stringify(rows))!==d.hash)fail('INTEGRITY');
 return {cache:{key:keyFor(endpoint,actor),endpoint,actor,version:d.shiftVersion,hash:d.hash,updatedAt:d.updatedAt,checkedAt:Date.now(),rows,locked:false},changed,removed,mode:d.code};
}
export function openStore(){
 return new Promise((resolve,reject)=>{
  const q=indexedDB.open('samuwan_common_core_c134_trial',1);
  let done=false;const bad=()=>{if(!done){done=true;reject(Error('STORAGE'))}};
  q.onupgradeneeded=()=>q.result.createObjectStore('snapshots',{keyPath:'key'});
  q.onsuccess=()=>{if(done){q.result.close();return}done=true;resolve(q.result)};q.onerror=q.onblocked=bad;
 });
}
export function transaction(db,mode,action){
 return new Promise((resolve,reject)=>{try{
  const tx=db.transaction('snapshots',mode),q=action(tx.objectStore('snapshots'));
  tx.oncomplete=()=>resolve(q.result);tx.onerror=tx.onabort=()=>reject(Error('STORAGE'));
 }catch(e){reject(e)}});
}
export async function fetchShift(url,gateway,actor,requested,fetchImpl=globalThis.fetch.bind(globalThis)){
 if(!gasOK(url)||url===gateway)fail('CONFIG');
 const v=readDisplay(gateway);if(v.staffId!==actor)fail('AUTH_CHANGED');
 const same=()=>{const x=readDisplay(gateway);if(x.staffId!==v.staffId||x.ref!==v.ref||x.fp!==v.fp||x.expires!==v.expires)fail('AUTH_CHANGED')};
 const key=await readTrialKey(indexedDB),k=key?.privateKey,a=k?.algorithm;
 if(!k||k.type!=='private'||k.extractable!==false||a?.name!=='RSASSA-PKCS1-v1_5'||a.modulusLength!==2048||a.hash?.name!=='SHA-256'||!k.usages.includes('sign')||!/^[-_A-Za-z0-9]{342}$/.test(key.n))fail('KEY_NOT_FOUND');
 const fp=await hash('C4A_RSA2048_E65537:'+key.n);if(fp!==v.fp)fail('KEY_MISMATCH');
 async function post(mode,fields){
  if(navigator.onLine===false)fail('OFFLINE');
  const rid=random(),ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),45000);
  try{
   const r=await fetchImpl(url,{method:'POST',body:new URLSearchParams({mode,requestId:rid,...fields}),credentials:'omit',mode:'cors',redirect:'follow',referrerPolicy:'no-referrer',signal:ctl.signal});
   if(!r.ok||!/^application\/json(?:;|\s|$)/i.test(r.headers.get('content-type')||''))fail('RESPONSE_INVALID');
   const raw=await r.text();if(raw.length>20000)fail('RESPONSE_INVALID');
   const d=JSON.parse(raw);if(!d||d.version!==VERSION||d.requestId!==rid||typeof d.code!=='string')fail('RESPONSE_INVALID');
   return {data:d,bytes:enc(raw).length};
  }catch(e){if(e.code)throw e;fail(ctl.signal.aborted?'TIMEOUT':'NETWORK')}finally{clearTimeout(t)}
 }
 same();
 const {data:p,bytes:b1}=await post('c134_start',{actor,baseVersion:String(requested.baseVersion),baseHash:requested.baseHash,modulus:key.n,ref:v.ref});
 if(p.code!=='CHALLENGE')fail(p.reason||p.code);
 if(!isHex(p.proxyTx)||!isHex(p.tx)||!isHex(p.challenge)||!isHex(p.salt)||p.fingerprint!==fp||!Number.isSafeInteger(p.expires)||p.expires<=Date.now())fail('RESPONSE_INVALID');
 const nonce=await hash('C134_BIND_V1|'+JSON.stringify([actor,requested.baseVersion,requested.baseHash,p.salt]));
 const business=JSON.stringify({op:'APP_TRIAL',resource:'DEMO-SHIFT-'+actor,nonce});
 if(p.business!==business)fail('RESPONSE_INVALID');
 same();
 const msg='C9_SIGN_V1|'+await hash(['C9_APP_PROOF_V1',p.tx,p.challenge,fp,v.ref,'SHIFT','VIEW',actor,await hash(business)].join('|'));
 const signature=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',k,enc(msg))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 same();
 const {data:d,bytes:b2}=await post('c134_verify',{proxyTx:p.proxyTx,signature});
 same();
 if(!['FULL','DELTA','UNCHANGED'].includes(d.code))fail(d.reason||d.code);
 return {data:d,bytes:b1+b2};
}
