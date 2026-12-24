import {CONFIG} from './config.js';
import {same,serverApply,serverStatus,validReceipt} from './sync.js';
const NAME=CONFIG.databaseName+'-sync-trial';
const stores=['queue','mockServer','receipts'];
function open(){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(NAME,1);let settled=false;
  const fail=()=>{if(!settled){settled=true;clearTimeout(timer);reject(Error('端末の保存領域を開けません'));}};
  const timer=setTimeout(fail,4000);
  req.onupgradeneeded=()=>{for(const s of stores)if(!req.result.objectStoreNames.contains(s))req.result.createObjectStore(s,{keyPath:'id'});};
  req.onblocked=fail;req.onerror=fail;
  req.onsuccess=()=>{if(settled){req.result.close();return;}settled=true;clearTimeout(timer);req.result.onversionchange=()=>req.result.close();resolve(req.result);};
 });
}
async function tx(names,mode,work){
 const db=await open();
 try{return await new Promise((resolve,reject)=>{
  let t,result;
  try{t=db.transaction(names,mode);t.oncomplete=()=>resolve(result);t.onabort=()=>reject(t.error||Error('保存が中断されました'));
   work(t,v=>result=v);
  }catch(e){try{t?.abort();}catch{}reject(e);}
 });}finally{db.close();}
}
export function addRow(row){return tx(['queue'],'readwrite',(t,done)=>{t.objectStore('queue').add(row);done(row);});}
export function getAll(){return tx(stores,'readonly',(t,done)=>{
 const result={};let left=stores.length;
 for(const s of stores){const req=t.objectStore(s).getAll();req.onsuccess=()=>{result[s]=req.result;if(!--left)done(result);};}
});}
export function updateRows(transform){
 return tx(['queue'],'readwrite',(t,done)=>{
  const s=t.objectStore('queue'),q=s.getAll();
  q.onsuccess=()=>{try{const rows=transform(q.result);for(const r of rows)s.put(r);done(rows);}catch{t.abort();}};
 });
}
export function claimRow(select,claim){
 return tx(['queue'],'readwrite',(t,done)=>{
  const s=t.objectStore('queue'),q=s.getAll();
  q.onsuccess=()=>{try{const row=select(q.result);if(!row){done(null);return;}const next=claim(row);s.put(next);done({row:next,previousStatus:row.status});}catch{t.abort();}};
 });
}
export function finishRow(row,result){
 return tx(['queue','receipts'],'readwrite',(t,done)=>{
  const store=t.objectStore('queue'),req=store.get(row.id);
  req.onsuccess=()=>{
   const current=req.result;
   if(!current||current.stage!==row.stage||current.status!=='SENDING'||!same(current.record,row.record)){t.abort();return;}
   if(result.remove){
    if(row.stage!=='F'||!validReceipt(row,result.receipt)){t.abort();return;}
    t.objectStore('receipts').put({id:row.id,receipt:result.receipt,at:Date.now()});store.delete(row.id);
   }else{if(!result.row||!same(result.row.record,row.record)||result.row.stage!==row.stage){t.abort();return;}store.put(result.row);}
   done(true);
  };
 });
}
export function mockRequest(row,lookup=false){
 return tx(['mockServer'],lookup?'readonly':'readwrite',(t,done)=>{
  const s=t.objectStore('mockServer'),q=s.get(row.id);
  q.onsuccess=()=>{try{
   if(lookup){done(serverStatus(q.result,row));return;}
   const r=serverApply(q.result,row);if(r.code==='OK'){s.put(r.value);done(r.ack);}else done({code:r.code});
  }catch{t.abort();}};
 });
}
