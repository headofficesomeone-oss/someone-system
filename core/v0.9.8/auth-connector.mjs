// COMMON_CORE C13-2: real signed calls to the existing C9 TEST gateway.
// No production credentials, writes, session issuance or local authorization.
export const VERSION='0.9.8';
export const APPS=Object.freeze(Object.fromEntries(Object.entries({
 PORTAL:['OPEN'],TRAINING:['VIEW','SUBMIT','ASSIGN','APPROVE','ISSUE'],
 KINTAI:['CLOCK','VIEW','EDIT','APPROVE'],ACTION:['SUBMIT','VIEW','EDIT','APPROVE'],
 SHIFT:['VIEW','MANAGE'],SERVICE_RECORD:['SUBMIT','VIEW','EDIT','REVIEW'],
 EXPENSE:['SUBMIT','VIEW','EDIT','APPROVE'],VEHICLE:['SUBMIT','VIEW','EDIT'],
 PAYROLL:['VIEW','EDIT','APPROVE','ISSUE'],MASTER:['VIEW','EDIT']
}).map(([k,v])=>[k,Object.freeze(v)])));
export const CACHE_KEY='samuwan_c5a_trial_display_v101';
export const DB_NAME='samuwan_c4b_device_register_v100';
const validHex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const staff=x=>typeof x==='string'&&/^TEST[0-9]{3,6}$/.test(x);
const gasOK=x=>typeof x==='string'&&/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(x);
const bytes=s=>new TextEncoder().encode(s);
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export const MESSAGES=Object.freeze({
 LIMIT:'短時間に多くの照合を行いました。2分ほど待って再試行してください。',CONFIG:'認証接続設定を確認してください。',AUTH_REQUIRED:'同じブラウザーで自動認証試験を開いてください。',
 AUTH_CHANGED:'認証状態が変わりました。もう一度照合してください。',KEY_NOT_FOUND:'登録済み端末鍵を確認できません。同じブラウザーで端末登録・自動認証を確認してください。',
 KEY_MISMATCH:'認証した端末鍵と一致しません。自動認証を確認してください。',
 OFFLINE:'通信できません。認証・権限を確認できていません。',BUSY:'ただいま処理が混み合っています。少し時間をおいて再度お試しください。',
 INVALID_INPUT:'業務アプリ・操作・対象試験職員IDを確認してください。',
 SESSION_DENIED:'現在の認証・端末登録状態では利用できません。自動認証試験を確認してください。',
 RESPONSE_INVALID:'サーバーの照合結果を確認できません。許可として扱いません。',
 NETWORK:'通信結果を確認できません。少し時間をおいて再照合してください。',
 TIMEOUT:'通信がタイムアウトしました。少し時間をおいて再照合してください。',
 EXPIRED:'照合の有効時間を過ぎました。もう一度照合してください。',
 SERVER_ERROR:'認証サーバーで処理できませんでした。管理者に確認してください。',
});
export const REASONS=Object.freeze({DEFAULT_DENY:'利用権限がありません（許可未設定）',OWN_SCOPE_ONLY:'本人のみ許可：対象職員IDが認証職員IDと異なります。',EXPLICIT_DENY:'管理者設定による明示拒否',SELF_APPROVAL:'自己承認・自己確認は禁止されています。',EXPLICIT_ALLOW:'明示許可',DEV_TRIAL:'開発者試験全権',TEMP_ALLOW:'期限付き許可',TEMP_EXPIRED:'期限付き権限の期限切れ',RESOURCE_UNAVAILABLE:'試験対象を確認できません。'});
export class AuthConnectionError extends Error{
 constructor(code){super(MESSAGES[code]||MESSAGES.SERVER_ERROR);this.name='AuthConnectionError';this.code=code}
}
const fail=code=>{throw new AuthConnectionError(code)};
export function readTrialKey(factory,waitMs=4000){
 return new Promise((resolve,reject)=>{
  let done=false,req;
  const finish=(value)=>{if(done)return;done=true;clearTimeout(timer);resolve(value)};
  const bad=()=>{if(done)return;done=true;clearTimeout(timer);reject(new AuthConnectionError('KEY_NOT_FOUND'))};
  const timer=setTimeout(bad,waitMs);
  try{
   req=factory.open(DB_NAME,1);
   // Never create, migrate or modify the existing test registration DB.
   req.onupgradeneeded=()=>{try{req.transaction.abort()}catch{}bad()};
   req.onerror=req.onblocked=bad;
   req.onsuccess=()=>{const db=req.result;if(done){db.close();return}
    try{const tx=db.transaction('trial_keys','readonly'),q=tx.objectStore('trial_keys').get('current');
     tx.oncomplete=()=>{db.close();finish(q.result)};tx.onabort=tx.onerror=()=>{db.close();bad()};
    }catch{db.close();bad()}
   };
  }catch{bad()}
 });
}
export function createTrialAuthConnector({
 gasUrl,env=globalThis,now=()=>Date.now(),timeoutMs=30000
}={}){
 let busy=false;const crypt=env.crypto;
 const random=()=>hex(crypt.getRandomValues(new Uint8Array(32)).buffer);
 const digest=async s=>hex(await crypt.subtle.digest('SHA-256',bytes(s)));
 function cached(){
  if(!gasOK(gasUrl))fail('CONFIG');
  let v;try{v=JSON.parse(env.localStorage.getItem(CACHE_KEY))}catch{}
  if(!v||v.v!==1||v.gas!==gasUrl||!validHex(v.ref)||!validHex(v.fp)||!staff(v.staffId)||!Number.isSafeInteger(v.expires)||now()>=v.expires)fail('AUTH_REQUIRED');
  return v;
 }
 function same(v){let x;try{x=cached()}catch{fail('AUTH_CHANGED')}if(x.ref!==v.ref||x.fp!==v.fp||x.staffId!==v.staffId||x.expires!==v.expires)fail('AUTH_CHANGED')}
 function getDisplay(){const v=cached();return Object.freeze({staffId:v.staffId,expires:v.expires,verified:false})}
 async function request(op,data){
  if(!gasOK(gasUrl))fail('CONFIG');
  if(env.navigator?.onLine===false)fail('OFFLINE');
  const rid=random(),ctl=new AbortController();let timer;
  try{
   // Timer ends the whole response operation including JSON body reading.
   const task=(async()=>{
    const r=await env.fetch(gasUrl,{method:'POST',body:new URLSearchParams({mode:'c6a_'+op+'_json',requestId:rid,...data}),mode:'cors',credentials:'omit',redirect:'follow',referrerPolicy:'no-referrer',signal:ctl.signal});
    if(!r.ok||!/^application\/json(?:\s*;|$)/i.test(r.headers.get('content-type')||''))fail('RESPONSE_INVALID');
    const x=await r.json();if(!x||x.requestId!==rid||x.operation!==op||x.version!=='1.0.0')fail('RESPONSE_INVALID');return x;
   })();
   const x=await Promise.race([task,new Promise((_,reject)=>{timer=setTimeout(()=>{ctl.abort();reject(new AuthConnectionError('TIMEOUT'))},timeoutMs)})]);
   if(x.code==='BUSY')fail('BUSY');
   if(x.code==='LIMIT')fail('LIMIT');
   if(x.code==='SESSION_DENIED')fail('SESSION_DENIED');
   if(x.code==='EXPIRED'||x.code==='USED')fail('EXPIRED');
   if(x.code==='CONFIG_DISABLED')fail('CONFIG');
   if(x.code==='SERVER_ERROR')fail('SERVER_ERROR');
   return x;
  }catch(e){if(e instanceof AuthConnectionError)throw e;if(ctl.signal.aborted)fail('TIMEOUT');fail('NETWORK')}
  finally{clearTimeout(timer)}
 }
 async function signed({app,action,target,accessList=false}={}){
  if(busy)fail('BUSY');
  if(typeof app!=='string'||!Object.hasOwn(APPS,app)||!APPS[app].includes(action)||!staff(target))fail('INVALID_INPUT');
  if(env.navigator?.onLine===false)fail('OFFLINE');
  if(env.isSecureContext!==true||!crypt?.subtle)fail('KEY_NOT_FOUND');
  busy=true;
  try {
   const v=cached(),key=await readTrialKey(env.indexedDB);
   if(accessList&&target!==v.staffId)fail('AUTH_CHANGED');
   const k=key?.privateKey,a=k?.algorithm;
   if(!k||k.extractable!==false||k.type!=='private'||a?.name!=='RSASSA-PKCS1-v1_5'||a.modulusLength!==2048||a.hash?.name!=='SHA-256'||!k.usages.includes('sign')||typeof key.n!=='string'||!/^[-_A-Za-z0-9]{342}$/.test(key.n))fail('KEY_NOT_FOUND');
   const fp=await digest('C4A_RSA2048_E65537:'+key.n);
   if(fp!==v.fp)fail('KEY_MISMATCH');
   const resource='DEMO-'+app+'-'+target,nonce=random(),business=JSON.stringify({op:accessList?'APP_ACCESS_LIST':'APP_TRIAL',resource,nonce});
   same(v);
   const p=await request('start',{modulus:key.n,ref:v.ref,app,action,target,business});
   if(p.code!=='CHALLENGE'||!validHex(p.tx)||!validHex(p.challenge)||p.fingerprint!==fp||!Number.isSafeInteger(p.expires)||p.expires<=now())fail('RESPONSE_INVALID');
   same(v);
   const msg='C9_SIGN_V1|'+await digest(['C9_APP_PROOF_V1',p.tx,p.challenge,fp,v.ref,app,action,target,await digest(business)].join('|'));
   let sig;try{sig=b64(await crypt.subtle.sign('RSASSA-PKCS1-v1_5',k,bytes(msg)))}catch{fail('KEY_NOT_FOUND')}
   same(v);
   const r=await request('verify',{tx:p.tx,signature:sig});
   same(v);
   if(accessList){
    if(r.code!=='APP_ACCESS_LIST_OK'||r.staffId!==v.staffId||r.app!==app||r.action!==action||r.target!==target||r.resource!==resource||r.nonce!==nonce||r.businessWrite!==false||r.testOnly!==true)fail('RESPONSE_INVALID');
    const snap=validateSnapshot(r,v,now());
    if(!snap)fail('RESPONSE_INVALID');
    return snap;
   }
   if(r.code==='APP_RESOURCE_DENIED'||r.code==='PERMISSION_DENIED'&&r.reason==='UNKNOWN_TARGET')return Object.freeze({allowed:false,reason:'RESOURCE_UNAVAILABLE',businessWrite:false,testOnly:true,app,action,target,staffId:v.staffId});
   const allowed=r.code==='APP_TRIAL_OK',reasons=allowed?['EXPLICIT_ALLOW','DEV_TRIAL','TEMP_ALLOW']:['SELF_APPROVAL','EXPLICIT_DENY','OWN_SCOPE_ONLY','TEMP_EXPIRED','DEFAULT_DENY'];
   if(!['APP_TRIAL_OK','APP_TRIAL_DENIED'].includes(r.code)||r.staffId!==v.staffId||r.app!==app||r.action!==action||r.target!==target||r.resource!==resource||r.nonce!==nonce||r.businessWrite!==false||r.simulation!==(allowed?'SUCCESS':'BLOCKED')||!reasons.includes(r.reason)||!['DEVELOPMENT','PRODUCTION'].includes(r.mode))fail('RESPONSE_INVALID');
   return Object.freeze({allowed,reason:r.reason,staffId:v.staffId,app,action,target,mode:r.mode,businessWrite:false,testOnly:true});
  }finally{busy=false}
 }
 const checkTrial=({app,action,target}={})=>signed({app,action,target});
 const getAccessList=()=>signed({app:'PORTAL',action:'OPEN',target:cached().staffId,accessList:true});
 return Object.freeze({getDisplay,checkTrial,getAccessList,apps:APPS});
}


// Strictly bounded, presentation-only snapshot. Never used as server authority.
export function validateSnapshot(s,v,now=Date.now()){
 if(!s||!v||s.staffId!==v.staffId||!['DEVELOPMENT','PRODUCTION'].includes(s.mode)||typeof s.revision!=='string'||s.revision.length>128||
 !Number.isSafeInteger(s.issuedAt)||!Number.isSafeInteger(s.expiresAt)||s.issuedAt>now+60000||s.expiresAt<=now||s.expiresAt<=s.issuedAt||s.expiresAt>s.issuedAt+300000||s.expiresAt>v.expires||
 !s.apps||typeof s.apps!=='object'||Object.keys(s.apps).sort().join(',')!==Object.keys(APPS).sort().join(','))return null;
 const apps={};
 for(const [app,actions] of Object.entries(APPS)){
  const ar=s.apps[app];
  if(!ar||Object.keys(ar).sort().join(',')!==[...actions].sort().join(','))return null;
  apps[app]={};
  for(const action of actions){
   const row=ar[action];
   if(!row||Object.keys(row).sort().join(',')!=='others,own')return null;
   const clean={};
   for(const scope of ['own','others']){
    const r=row[scope];
    if(!r||typeof r.allowed!=='boolean'||!(r.allowed?['EXPLICIT_ALLOW','DEV_TRIAL','TEMP_ALLOW']:['SELF_APPROVAL','EXPLICIT_DENY','OWN_SCOPE_ONLY','TEMP_EXPIRED','DEFAULT_DENY']).includes(r.reason))return null;
    if(r.reason==='TEMP_ALLOW'){
     if(!Number.isSafeInteger(r.expiresAt)||r.expiresAt<s.expiresAt)return null;
    }else if(r.expiresAt!==undefined)return null;
    if(scope==='own'&&['APPROVE','REVIEW'].includes(action)&&(r.allowed||r.reason!=='SELF_APPROVAL'))return null;
    clean[scope]={allowed:r.allowed,reason:r.reason,...(r.expiresAt?{expiresAt:r.expiresAt}:{})};
   }
   apps[app][action]=clean;
  }
 }
 return {staffId:s.staffId,mode:s.mode,revision:s.revision,issuedAt:s.issuedAt,expiresAt:s.expiresAt,apps};
}
