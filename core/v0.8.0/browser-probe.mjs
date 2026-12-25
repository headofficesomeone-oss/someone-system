// The probes are isolated from real and previous test data.
const PREFIX='someone-system:development:diagnostic-v080:';
export function storageProbe(storage,key){
  if(!storage)throw Error('UNAVAILABLE');
  if(storage.getItem(key)!==null)throw Error('COLLISION');
  try{storage.setItem(key,'diagnostic-only');if(storage.getItem(key)!=='diagnostic-only')throw Error('READ_MISMATCH')}
  finally{storage.removeItem(key)}
  if(storage.getItem(key)!==null)throw Error('DELETE_FAILED');
  return true;
}
function open(factory,name,create){
 return new Promise((resolve,reject)=>{
  let expired=false,req;
  const timer=setTimeout(()=>{expired=true;reject(Error('OPEN_TIMEOUT'))},3500);
  const fail=()=>{expired=true;clearTimeout(timer);reject(Error('OPEN_FAILED'))};
  try{req=factory.open(name,1);
    req.onupgradeneeded=()=>{if(create&&!expired){req.result.createObjectStore('probe')}else req.transaction.abort()};
    req.onsuccess=()=>{clearTimeout(timer);const db=req.result;if(expired){db.close();return}db.onversionchange=()=>db.close();resolve(db)};
    req.onerror=fail;req.onblocked=fail;
  }catch{fail()}
 });
}
function tx(db,mode,op){
 return new Promise((resolve,reject)=>{
  let t,r;
  const timer=setTimeout(()=>{try{t?.abort()}catch{}reject(Error('TX_TIMEOUT'))},3500);
  const fail=()=>{clearTimeout(timer);reject(Error('TX_FAILED'))};
  try{t=db.transaction('probe',mode);t.oncomplete=()=>{clearTimeout(timer);resolve(r?.result)};t.onabort=fail;t.onerror=()=>{};r=op(t.objectStore('probe'))}catch{try{t?.abort()}catch{}fail()}
 });
}
function removeDB(factory,name){
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('DELETE_TIMEOUT')),3500);
  try{const r=factory.deleteDatabase(name);r.onsuccess=()=>{clearTimeout(timer);resolve()};r.onerror=r.onblocked=()=>{clearTimeout(timer);reject(Error('DELETE_FAILED'))}}
  catch(e){clearTimeout(timer);reject(e)}
 });
}
export async function indexedProbe(factory,name){
 let db;
 try{
  db=await open(factory,name,true);await tx(db,'readwrite',s=>s.add('diagnostic-only','test'));db.close();db=null;
  db=await open(factory,name,false);
  if(await tx(db,'readonly',s=>s.get('test'))!=='diagnostic-only')throw Error('READ_MISMATCH');
  await tx(db,'readwrite',s=>s.delete('test'));
  if(await tx(db,'readonly',s=>s.get('test'))!==undefined)throw Error('DELETE_FAILED');
 }finally{db?.close();await removeDB(factory,name)}
 return true;
}
export async function browserChecks(env=globalThis){
 const results=[];
 const verify=async(label,fn)=>{try{results.push({label,status:await fn()===true?'OK':'NG'})}catch{results.push({label,status:'NG'})}};
 await verify('HTTPS・安全なブラウザ環境',()=>env.location.protocol==='https:'&&env.isSecureContext===true);
 await verify('診断画面のスタイルと版番号',()=>env.getComputedStyle(env.document.documentElement).getPropertyValue('--core-version').trim()==='0.8.0'&&env.document.documentElement.dataset.version==='0.8.0');
 let key;try{key=PREFIX+env.crypto.randomUUID()}catch{}
 await verify('端末保存（IndexedDB）書込・再接続・読込・削除',()=>key?indexedProbe(env.indexedDB,key):false);
 await verify('応急保存（localStorage）書込・読込・削除',()=>key?storageProbe(env.localStorage,key):false);
 await verify('一時保存（sessionStorage）書込・読込・削除',()=>key?storageProbe(env.sessionStorage,key):false);
 return {id:'BROWSER',title:'現在の端末・ブラウザ（実測）',expected:5,results};
}
export function capabilities(env=globalThis){
 return [
  {label:'通信状態（ブラウザ申告）',value:env.navigator?.onLine===false?'オフライン':env.navigator?.onLine===true?'オンライン（サーバー疎通は未確認）':'不明'},
  {label:'同時送信制御（Web Locks）',value:typeof env.navigator?.locks?.request==='function'?'利用可能':'非対応・代替制御が必要'},
  {label:'GPS・LINE認証・実サーバー通信',value:'未試験（この画面では実行しません）'}
 ];
}
