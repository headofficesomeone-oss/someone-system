// C12-2: test-only storage. No staff ID, user data, tokens, GPS, or free text.
import {CONFIG} from './config.js';
export const KIND = Object.freeze(['TEST_START','TEST_END']);
const RECORDS = 'trial_records';
const PROBES = 'trial_probes';
export const PREFIX = CONFIG.storageNamespace + ':trial-emergency:';
const fields = ['action','id','recordedAt','schema','testOnly'];
export class StorageError extends Error {
  constructor(code, detail) {super(code); this.name='StorageError'; this.code=code; this.detail=detail;}
}
export function makeRecord(action, {id=globalThis.crypto.randomUUID(),time=Date.now()}={}) {
  const record = {id,action,recordedAt:time,schema:1,testOnly:true};
  if (!validRecord(record)) throw new StorageError('INVALID');
  return Object.freeze(record);
}
export function validRecord(r) {
  return !!r && typeof r==='object' && Object.keys(r).sort().join(',')===fields.join(',') &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(r.id) &&
    KIND.includes(r.action) && Number.isSafeInteger(r.recordedAt) && r.recordedAt>0 &&
    r.recordedAt<=8640000000000000 && r.schema===1 && r.testOnly===true;
}
export function same(a,b) {return validRecord(a) && validRecord(b) && fields.every(k=>a[k]===b[k]);}
export function openDB(factory=globalThis.indexedDB, wait=4000) {
  return new Promise((resolve,reject)=>{
    let req, settled=false;
    const fail=code=>{if(!settled){settled=true;clearTimeout(timer);reject(new StorageError(code));}};
    const timer=setTimeout(()=>fail('OPEN_TIMEOUT'),wait);
    try{
      if(!factory) return fail('OPEN_FAILED');
      req=factory.open(CONFIG.databaseName,1);
      req.onupgradeneeded=()=>{
        const db=req.result;
        if(!db.objectStoreNames.contains(RECORDS))db.createObjectStore(RECORDS,{keyPath:'id'});
        if(!db.objectStoreNames.contains(PROBES))db.createObjectStore(PROBES,{keyPath:'id'});
      };
      req.onblocked=()=>fail('OPEN_BLOCKED');
      req.onerror=()=>fail('OPEN_FAILED');
      req.onsuccess=()=>{
        const db=req.result;
        if(settled){db.close();return;}
        settled=true;clearTimeout(timer);db.onversionchange=()=>db.close();resolve(db);
      };
    }catch{fail('OPEN_FAILED');}
  });
}
function txRun(db, store, mode, work) {
  return new Promise((resolve,reject)=>{
    let tx, value, reason;
    try{tx=db.transaction(store,mode);}catch(e){reject(new StorageError('START_FAILED',e));return;}
    tx.oncomplete=()=>resolve(value);
    tx.onabort=()=>reject(new StorageError(reason?.code || 'ABORTED',reason || tx.error));
    // Do not resolve on individual request success. Only the commit is success.
    try{work(tx.objectStore(store),v=>value=v,e=>{reason=e;try{tx.abort();}catch{}});}
    catch(e){reason=e;try{tx.abort();}catch{reject(new StorageError('UNKNOWN',e));}}
  });
}
async function withDB(factory,work) {
  const db=await openDB(factory);
  try{return await work(db);}finally{db.close();}
}
export async function idbPut(record, factory=globalThis.indexedDB) {
  if(!validRecord(record))throw new StorageError('INVALID');
  return withDB(factory,db=>txRun(db,RECORDS,'readwrite',(store,done,fail)=>{
    const get=store.get(record.id);
    get.onsuccess=()=>{
      if(get.result!==undefined){
        if(!same(get.result,record)) fail(new StorageError('CONFLICT'));
        else done('already');
        return;
      }
      const put=store.add(record);put.onsuccess=()=>done('saved');
    };
  }));
}
export async function idbList(factory=globalThis.indexedDB) {
  return withDB(factory,db=>txRun(db,RECORDS,'readonly',(s,done)=>{
    const x=s.getAll(); x.onsuccess=()=>done(x.result);
  }));
}
export async function probe(factory=globalThis.indexedDB) {
  const id=globalThis.crypto.randomUUID();
  return withDB(factory,db=>txRun(db,PROBES,'readwrite',(s,done,fail)=>{
    const put=s.add({id,value:'probe'});
    put.onsuccess=()=>{
      const get=s.get(id);
      get.onsuccess=()=>{
        if(get.result?.value!=='probe'){fail(new StorageError('PROBE'));return;}
        const del=s.delete(id);del.onsuccess=()=>done(true);
      };
    };
  }));
}
export function emergencyPut(record, storage) {
  if(!validRecord(record))throw new StorageError('INVALID');
  try{
    storage??=globalThis.localStorage;
    const key=PREFIX+record.id;
    const old=storage.getItem(key);
    if(old!==null && !same(JSON.parse(old),record))throw new StorageError('CONFLICT');
    if(old===null) storage.setItem(key,JSON.stringify(record));
    if(!same(JSON.parse(storage.getItem(key)),record))throw new StorageError('VERIFY_FAILED');
    return old===null?'saved':'already';
  }catch(e){throw e instanceof StorageError?e:new StorageError('EMERGENCY_FAILED',e);}
}
export function emergencyList(storage) {
  storage??=globalThis.localStorage;
  const rows=[];let invalid=0;
  for(let i=0;i<storage.length;i++){
    const key=storage.key(i);
    if(!key?.startsWith(PREFIX))continue;
    try{
      const row=JSON.parse(storage.getItem(key));
      if(validRecord(row) && key===PREFIX+row.id)rows.push(row);
      else invalid++;
    }catch{invalid++;}
  }
  return {rows,invalid};
}
export async function saveRecord(record,{forceEmergency=false,write=idbPut,emergency=emergencyPut}={}) {
  if(!validRecord(record))throw new StorageError('INVALID');
  try{
    if(forceEmergency)throw new StorageError('SIMULATED');
    const result=await write(record);
    return {source:'IndexedDB',result,simulated:false};
  }catch(e){
    // Fallback only when no write occurred, or transaction was confirmed aborted.
    // Unknown/conflicting outcomes are not silently saved elsewhere.
    if(!['OPEN_FAILED','OPEN_TIMEOUT','OPEN_BLOCKED','START_FAILED','ABORTED','SIMULATED'].includes(e?.code))throw e;
    const result=emergency(record);
    return {source:'応急保存',result,simulated:forceEmergency};
  }
}
export function mergeRecords(normal,emergency) {
  const map=new Map();let invalid=0,conflicts=0;
  for(const [rows,source] of [[normal,'IndexedDB'],[emergency,'応急保存']]){
    for(const record of rows){
      if(!validRecord(record)){invalid++;continue;}
      const prior=map.get(record.id);
      if(prior){
        if(!same(prior.record,record)){prior.conflict=true;conflicts++;}
        else if(source!==prior.source)prior.source='両方';
      }else map.set(record.id,{record,source,conflict:false});
    }
  }
  return {rows:[...map.values()].filter(x=>!x.conflict).sort((a,b)=>b.record.recordedAt-a.record.recordedAt||a.record.id.localeCompare(b.record.id)),invalid,conflicts};
}
export async function listRecords({normal=idbList,emergency=emergencyList}={}) {
  const [a,b]=await Promise.allSettled([Promise.resolve().then(()=>normal()),Promise.resolve().then(()=>emergency())]);
  const m=mergeRecords(a.status==='fulfilled'?a.value:[],b.status==='fulfilled'?b.value.rows:[]);
  return {...m,invalid:m.invalid+(b.status==='fulfilled'?b.value.invalid:0),normalOK:a.status==='fulfilled',emergencyOK:b.status==='fulfilled'};
}
