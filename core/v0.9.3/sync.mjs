import {readTrialKey,CACHE_KEY} from './auth-connector.mjs';
export const VERSION='0.9.3';
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const enc=s=>new TextEncoder().encode(s);
const hash=async s=>hex(await crypto.subtle.digest('SHA-256',enc(s)));
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const isHex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export const gasOK=x=>typeof x==='string'&&/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(x);
export const knownBlocked=new Set(['DENIED','SESSION_DENIED','CONFIG_DISABLED','CONFIG','CONFLICT','INTEGRITY','BAD_REQUEST','BAD_RECORD','LIMIT','AUTH_REQUIRED','AUTH_CHANGED','KEY_NOT_FOUND','KEY_MISMATCH','EXPLICIT_DENY','DEFAULT_DENY','OWN_SCOPE_ONLY','TEMP_EXPIRED','SELF_APPROVAL']);
const fail=code=>{throw Object.assign(Error(code),{code})};
export function readDisplay(gas){
 let v;try{v=JSON.parse(localStorage.getItem(CACHE_KEY))}catch{}
 if(!gasOK(gas)||!v||v.v!==1||v.gas!==gas||!isHex(v.ref)||!isHex(v.fp)||!/^TEST[0-9]{3,6}$/.test(v.staffId)||!Number.isSafeInteger(v.expires)||v.expires<=Date.now())fail('AUTH_REQUIRED');
 return v;
}
export function nextOperation(row){return row.uncertain?'STATUS':'SAVE'}
export function settle(row,response,operation){
 if(response.code==='SAVED')return {...row,state:'SAVED',uncertain:false,storedAt:response.storedAt,detail:response.duplicate?'既存の同一記録を確認':'サーバー保存を確認'};
 if(response.code==='NOT_FOUND'&&operation==='STATUS')return {...row,state:'LOCAL',uncertain:false,detail:'サーバー未保存を確認。同じ記録IDで再送可能'};
 throw Error('RESPONSE_INVALID');
}
export function openStore(){
 return new Promise((resolve,reject)=>{
  const q=indexedDB.open('samuwan_common_core_c133_trial',1);
  q.onupgradeneeded=()=>q.result.createObjectStore('records',{keyPath:'id'});
  q.onsuccess=()=>resolve(q.result);q.onerror=q.onblocked=()=>reject(Error('STORAGE'));
 });
}
export function transaction(db,mode,action){
 return new Promise((resolve,reject)=>{try{
  const tx=db.transaction('records',mode),q=action(tx.objectStore('records'));
  tx.oncomplete=()=>resolve(q.result);tx.onerror=tx.onabort=()=>reject(Error('STORAGE'));
 }catch(e){reject(e)}});
}
export async function exchange(url,gateway,record,operation,onVerify){
 if(!gasOK(url)||url===gateway)fail('CONFIG');
 const v=readDisplay(gateway);if(v.staffId!==record.actor)fail('AUTH_CHANGED');
 const same=()=>{const x=readDisplay(gateway);if(x.staffId!==v.staffId||x.ref!==v.ref||x.fp!==v.fp||x.expires!==v.expires)fail('AUTH_CHANGED')};
 const key=await readTrialKey(indexedDB),k=key?.privateKey,a=k?.algorithm;
 if(!k||k.type!=='private'||k.extractable!==false||a?.name!=='RSASSA-PKCS1-v1_5'||a.modulusLength!==2048||a.hash?.name!=='SHA-256'||!k.usages.includes('sign')||!/^[-_A-Za-z0-9]{342}$/.test(key.n))fail('KEY_NOT_FOUND');
 const fp=await hash('C4A_RSA2048_E65537:'+key.n);if(fp!==v.fp)fail('KEY_MISMATCH');
 async function post(mode,fields){
  if(navigator.onLine===false)fail('OFFLINE');
  const rid=random(),ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),45000);
  try{
   const r=await fetch(url,{method:'POST',body:new URLSearchParams({mode,requestId:rid,...fields}),credentials:'omit',mode:'cors',redirect:'follow',referrerPolicy:'no-referrer',signal:ctl.signal});
   if(!r.ok||!/^application\/json(?:;|\s|$)/i.test(r.headers.get('content-type')||''))fail('RESPONSE_INVALID');
   const d=await r.json();if(!d||d.version!==VERSION||d.requestId!==rid||typeof d.code!=='string')fail('RESPONSE_INVALID');return d;
  }catch(e){if(e.code)throw e;fail(ctl.signal.aborted?'TIMEOUT':'NETWORK')}finally{clearTimeout(t)}
 }
 const payload=JSON.stringify({id:record.id,actor:record.actor,kind:record.kind,recordedAt:record.recordedAt});
 same();
 const p=await post('c133_start',{operation,record:payload,modulus:key.n,ref:v.ref});
 if(p.code!=='CHALLENGE')fail(p.reason||p.code);
 if(!isHex(p.proxyTx)||!isHex(p.tx)||!isHex(p.challenge)||!isHex(p.salt)||p.fingerprint!==fp||!Number.isSafeInteger(p.expires)||p.expires<=Date.now())fail('RESPONSE_INVALID');
 const nonce=await hash('C133_BIND_V1|'+JSON.stringify([operation,record.id,record.actor,record.kind,record.recordedAt,p.salt]));
 const business=JSON.stringify({op:'APP_TRIAL',resource:'DEMO-ACTION-'+record.actor,nonce});
 if(p.business!==business)fail('RESPONSE_INVALID');
 same();
 const msg='C9_SIGN_V1|'+await hash(['C9_APP_PROOF_V1',p.tx,p.challenge,fp,v.ref,'ACTION','SUBMIT',record.actor,await hash(business)].join('|'));
 const signature=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',k,enc(msg))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 same();await onVerify();same();
 const d=await post('c133_verify',{proxyTx:p.proxyTx,signature});
 if(!['SAVED','NOT_FOUND'].includes(d.code))fail(d.reason||d.code);
 if(d.id!==record.id||d.digest!==await hash(payload)||d.code==='NOT_FOUND'&&operation!=='STATUS'||d.code==='SAVED'&&(d.recordVersion!==1||!Number.isSafeInteger(d.storedAt)||typeof d.duplicate!=='boolean'))fail('RESPONSE_INVALID');
 return d;
}
