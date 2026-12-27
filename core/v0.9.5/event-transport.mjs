import {readTrialKey,CACHE_KEY} from './auth-connector.mjs';
export const VERSION='0.9.5';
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
export async function exchange(url,gateway,bundle){
 if(!gasOK(url)||url===gateway)fail('CONFIG');
 const v=readDisplay(gateway);if(v.staffId!==bundle.actor)fail('AUTH_CHANGED');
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
 const payload=JSON.stringify(bundle);
 same();
 const p=await post('c135_start',{bundle:payload,modulus:key.n,ref:v.ref});
 if(p.code!=='CHALLENGE')fail(p.reason||p.code);
 if(!isHex(p.proxyTx)||!isHex(p.tx)||!isHex(p.challenge)||!isHex(p.salt)||p.fingerprint!==fp||!Number.isSafeInteger(p.expires)||p.expires<=Date.now())fail('RESPONSE_INVALID');
 const nonce=await hash('C135_BIND_V1|'+JSON.stringify([bundle,p.salt]));
 const business=JSON.stringify({op:'APP_TRIAL',resource:'DEMO-ACTION-'+bundle.actor,nonce});
 if(p.business!==business)fail('RESPONSE_INVALID');
 same();
 const msg='C9_SIGN_V1|'+await hash(['C9_APP_PROOF_V1',p.tx,p.challenge,fp,v.ref,'ACTION','SUBMIT',bundle.actor,await hash(business)].join('|'));
 const signature=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',k,enc(msg))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 same();
 const d=await post('c135_verify',{proxyTx:p.proxyTx,signature});
 same();
 if(d.code!=='SAVED')fail(d.reason||d.code);
 if(d.dutyId!==bundle.dutyId||d.revision!==bundle.revision||d.stage!==bundle.stage||d.digest!==await hash(payload)||!Number.isSafeInteger(d.storedAt)||typeof d.duplicate!=='boolean')fail('RESPONSE_INVALID');
 return d;
}
