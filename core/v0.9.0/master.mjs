// Disposable fixture contract, NOT the real master or shift schema.
export const SCOPE='MOCK_TEST002_DEVICE';
const TYPES=['catalog','schedule'];
const TTL=24*60*60*1000;
const safeInt=n=>Number.isSafeInteger(n)&&n>=0;
const exact=(o,k)=>!!o&&typeof o==='object'&&Object.keys(o).sort().join(',')===k.split(',').sort().join(',');
const idOK=s=>typeof s==='string'&&/^FIX_[A-Z0-9_]{1,24}$/.test(s);
const labelOK=s=>typeof s==='string'&&s.startsWith('試験')&&s.length<=60;
export function validRow(r){
 return exact(r,'id,label,state')&&idOK(r.id)&&labelOK(r.label)&&['ACTIVE','CANCELLED'].includes(r.state);
}
function validSet(rows){return Array.isArray(rows)&&rows.length<=100&&rows.every(validRow)&&new Set(rows.map(r=>r.id)).size===rows.length;}
function validData(data){return exact(data,'catalog,schedule')&&TYPES.every(k=>validSet(data[k]));}
export function validBundle(b){
 return exact(b,'schema,scope,version,issuedAt,validUntil,data,testOnly')&&b.schema===1&&b.scope===SCOPE&&b.testOnly===true&&safeInt(b.version)&&b.version>0&&safeInt(b.issuedAt)&&safeInt(b.validUntil)&&b.validUntil===b.issuedAt+TTL&&validData(b.data);
}
export function bundle(version,data,now){
 const b={schema:1,scope:SCOPE,version,issuedAt:now,validUntil:now+TTL,data:structuredClone(data),testOnly:true};
 if(!validBundle(b))throw Error('INVALID_BUNDLE');return b;
}
export function initialServer(now){
 const current=bundle(1,{catalog:[{id:'FIX_A',label:'試験区分A',state:'ACTIVE'},{id:'FIX_B',label:'試験区分B',state:'ACTIVE'}],schedule:[{id:'FIX_01',label:'試験予定 09:00～10:00',state:'ACTIVE'},{id:'FIX_02',label:'試験予定 13:00～14:00',state:'ACTIVE'}]},now);
 return {current,previous:null,allowed:true,receipt:0};
}
export function changeServer(s,kind,now){
 if(!validBundle(s.current))throw Error('INVALID_SERVER');
 const d=structuredClone(s.current.data);
 if(kind==='CANCEL')d.schedule=d.schedule.map(r=>r.id==='FIX_02'?{...r,state:'CANCELLED'}:r);
 else if(kind==='RESTORE')d.schedule=d.schedule.map(r=>r.id==='FIX_02'?{...r,state:'ACTIVE'}:r);
 else if(kind==='CATALOG')d.catalog=d.catalog.map(r=>r.id==='FIX_A'?{...r,label:r.label==='試験区分A'?'試験区分A（変更）':'試験区分A'}:r);
 else throw Error('ACTION');
 if(JSON.stringify(d)===JSON.stringify(s.current.data))return s;
 return {...s,previous:s.current,current:bundle(s.current.version+1,d,now)};
}
const eq=(a,b)=>a.id===b.id&&a.label===b.label&&a.state===b.state;
function diff(old,cur){
 const out={};
 for(const k of TYPES){
  const base=new Map(old[k].map(r=>[r.id,r])),next=new Map(cur[k].map(r=>[r.id,r]));
  out[k]={upsert:cur[k].filter(r=>!base.has(r.id)||!eq(base.get(r.id),r)),remove:old[k].filter(r=>!next.has(r.id)).map(r=>r.id)};
 }
 return out;
}
export function response(server,localVersion,now){
 const b=server.current;if(!validBundle(b))throw Error('INVALID_SERVER');
 if(!server.allowed)return {kind:'DENIED',scope:SCOPE,testOnly:true};
 const fresh=bundle(b.version,b.data,now);
 const header={scope:SCOPE,schema:1,testOnly:true,version:fresh.version,issuedAt:fresh.issuedAt,validUntil:fresh.validUntil};
 if(localVersion===b.version)return {kind:'UNCHANGED',...header};
 if(validBundle(server.previous)&&localVersion===server.previous.version)return {kind:'DELTA',...header,baseVersion:localVersion,changes:diff(server.previous.data,b.data)};
 return {kind:'FULL',...header,data:fresh.data};
}
export function candidate(current,r,now){
 // No mutation of old snapshot until entire candidate validates.
 if(!r||r.scope!==SCOPE||r.testOnly!==true)throw Error('SCOPE');
 if(r.kind==='DENIED'){if(!exact(r,'kind,scope,testOnly'))throw Error('INVALID_RESPONSE');return null;}
 const extra={FULL:'data',UNCHANGED:'',DELTA:'baseVersion,changes'}[r.kind];
 if(extra===undefined||!exact(r,'kind,scope,schema,testOnly,version,issuedAt,validUntil'+(extra?','+extra:'')))throw Error('INVALID_RESPONSE');
 if(r.schema!==1||!safeInt(r.version)||r.version<1||!safeInt(r.issuedAt)||r.issuedAt>now||r.validUntil!==r.issuedAt+TTL||r.validUntil<=now)throw Error('INVALID_VERSION');
 if(current&&!validBundle(current))throw Error('INVALID_LOCAL');
 if(current&&(r.version<current.version||r.issuedAt<current.issuedAt))throw Error('STALE');
 let data;
 if(r.kind==='FULL'){data=r.data;if(current&&r.version===current.version&&JSON.stringify(data)!==JSON.stringify(current.data))throw Error('CONFLICT');}
 else if(r.kind==='UNCHANGED'){if(!current||r.version!==current.version)throw Error('BASE');data=current.data;}
 else{
  if(!current||r.baseVersion!==current.version||r.version<=current.version||!exact(r.changes,'catalog,schedule'))throw Error('BASE');
  data=structuredClone(current.data);
  for(const k of TYPES){
   const c=r.changes[k];
   if(!exact(c,'upsert,remove')||!validSet(c.upsert)||!Array.isArray(c.remove)||c.remove.length>100||!c.remove.every(idOK)||new Set(c.remove).size!==c.remove.length)throw Error('DELTA');
   const map=new Map(data[k].map(x=>[x.id,x]));
   for(const id of c.remove){if(!map.has(id)||c.upsert.some(x=>x.id===id))throw Error('DELTA');map.delete(id);}
   for(const row of c.upsert)map.set(row.id,row);
   data[k]=[...map.values()];
  }
 }
 const result={schema:r.schema,scope:r.scope,version:r.version,issuedAt:r.issuedAt,validUntil:r.validUntil,data:structuredClone(data),testOnly:true};
 if(!validBundle(result))throw Error('INVALID_BUNDLE');return result;
}
export function localView(cache,kind,now){
 if(!TYPES.includes(kind)||!validBundle(cache)||!safeInt(now)||now<cache.issuedAt||now>=cache.validUntil)return null;
 return structuredClone(cache.data[kind]);
}
