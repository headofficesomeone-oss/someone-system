import {readTrialKey,createTrialAuthConnector} from './auth-connector.mjs';
import {readDisplay} from './event-transport.mjs';
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
export async function getFingerprint(){
 const key=await readTrialKey(indexedDB),k=key?.privateKey,a=k?.algorithm;
 if(!k||k.type!=='private'||k.extractable!==false||a?.name!=='RSASSA-PKCS1-v1_5'||a.modulusLength!==2048||a.hash?.name!=='SHA-256'||!k.usages.includes('sign')||!/^[-_A-Za-z0-9]{342}$/.test(key.n))throw Error('KEY_NOT_FOUND');
 return hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('C4A_RSA2048_E65537:'+key.n)));
}
export function session(gateway){try{return readDisplay(gateway)}catch{return null}}
export function sameSession(a,b){return a&&b&&a.ref===b.ref&&a.staffId===b.staffId&&a.fp===b.fp&&a.expires===b.expires}
export async function prepare(gateway,endpoint){
 if(!navigator.onLine)throw Error('OFFLINE');
 const v=readDisplay(gateway),fp=await getFingerprint();
 if(fp!==v.fp)throw Error('KEY_MISMATCH');
 const result=await createTrialAuthConnector({gasUrl:gateway}).checkTrial({app:'ACTION',action:'SUBMIT',target:v.staffId});
 if(!result.allowed||result.staffId!==v.staffId)throw Error('DENIED');
 if(!sameSession(v,session(gateway)))throw Error('AUTH_CHANGED');
 return {gateway,endpoint,actor:v.staffId,fp,preparedAt:Date.now(),blocked:false};
}
