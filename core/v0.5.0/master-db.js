import {CONFIG} from './config.js';
import {initialServer,candidate,validBundle} from './master.js';
const NAME=CONFIG.databaseName+'-master-trial';
function open(){return new Promise((resolve,reject)=>{
 let req,done=false;const fail=()=>{if(!done){done=true;clearTimeout(timer);reject(Error('DB'));}};
 const timer=setTimeout(fail,4000);
 try{req=indexedDB.open(NAME,1);}catch{fail();return;}
 req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('state'))req.result.createObjectStore('state');};
 req.onblocked=fail;req.onerror=fail;req.onsuccess=()=>{if(done){req.result.close();return;}done=true;clearTimeout(timer);req.result.onversionchange=()=>req.result.close();resolve(req.result);};
});}
async function transaction(mode,work){
 const db=await open();
 try{return await new Promise((res,rej)=>{
  let tx,result,why;
  try{
   tx=db.transaction('state',mode);tx.oncomplete=()=>res(result);tx.onabort=()=>rej(why||tx.error||Error('ABORT'));
   const s=tx.objectStore('state'),req=s.get('main');
   req.onsuccess=()=>{try{const state=req.result;const out=work(state);if(mode==='readwrite')s.put(out.state,'main');result=out.result;}catch(e){why=e;tx.abort();}};
  }catch(e){try{tx?.abort();}catch{}rej(e);}
 });}finally{db.close();}
}
export function initialize(){return transaction('readwrite',s=>{const state=s||{server:initialServer(Date.now()),cache:null,blocked:false,calls:0,pending:0};return {state,result:state};});}
export function read(){return transaction('readonly',s=>({result:s}));}
export function editServer(transform){return transaction('readwrite',s=>({state:{...s,server:transform(s.server)},result:true}));}
export function countRequest(){return transaction('readwrite',s=>({state:{...s,calls:s.calls+1},result:s}));}
export function commitResponse(expected,response,now){
 return transaction('readwrite',s=>{
  // Compare full base generation, including blocked state. Do not overwrite a concurrent update.
  if(JSON.stringify(s.cache)!==JSON.stringify(expected.cache)||s.blocked!==expected.blocked)throw Error('STALE');
  const next=candidate(s.cache,response,now);
  return {state:{...s,cache:next,blocked:next===null,pending:next?.version||0},result:next};
 });
}
export function confirmReceipt(version){
 return transaction('readwrite',s=>{
  if(!validBundle(s.cache)||s.blocked||s.cache.version!==version||s.pending!==version||version>s.server.current.version)throw Error('RECEIPT');
  return {state:{...s,pending:0,server:{...s.server,receipt:Math.max(s.server.receipt,version)}},result:true};
 });
}
