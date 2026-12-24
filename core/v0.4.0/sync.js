// Mock-only queue. No real identity, server credentials, business payload or network.
export const RETRY_MS=[5000,15000,60000];
export const ACTIONS=['TEST_START','TEST_END'];
const trimKeys=['action','actor','device','id','recordedAt','testOnly'];
export function validRecord(r){
 return !!r&&Object.keys(r).sort().join(',')===trimKeys.join(',')&&r.actor==='TEST002'&&r.device==='MOCK_DEVICE'&&r.testOnly===true&&ACTIONS.includes(r.action)&&
 /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(r.id)&&Number.isSafeInteger(r.recordedAt)&&r.recordedAt>0&&r.recordedAt<=8640000000000000;
}
export const same=(a,b)=>validRecord(a)&&validRecord(b)&&trimKeys.every(k=>a[k]===b[k]);
export function newRecord(action,now=Date.now(),id=crypto.randomUUID()){
 const r={action,actor:'TEST002',device:'MOCK_DEVICE',id,recordedAt:now,testOnly:true};
 if(!validRecord(r))throw Error('INVALID_RECORD');
 return {id,record:r,stage:'P',status:'LOCAL',attempt:0,due:0};
}
export function queueRows(rows,stage){
 if(!['P','F'].includes(stage))throw Error('INVALID_STAGE');
 return rows.map(r=>(stage==='P'&&r.status==='LOCAL')||(stage==='F'&&r.status==='PROVISIONAL')?
 {...r,stage,status:'QUEUED',attempt:0,due:0}:r);
}
export function recoverRows(rows){
 return rows.map(r=>r.status==='SENDING'?{...r,status:'UNKNOWN',due:0}:r);
}
export function retryRows(rows){
 return rows.map(r=>r.status==='RETRY'||r.status==='HELD'?{...r,status:'QUEUED',attempt:0,due:0}:r);
}
export function nextRow(rows,now,allowUnknown=false){
 return rows.filter(r=>r.status==='QUEUED'||(r.status==='RETRY'&&r.due<=now)||(allowUnknown&&r.status==='UNKNOWN'))
 .sort((a,b)=>a.record.recordedAt-b.record.recordedAt||a.id.localeCompare(b.id))[0]||null;
}
export function claim(row){
 if(!['QUEUED','RETRY','UNKNOWN'].includes(row.status))throw Error('STATE');
 return {...row,status:'SENDING',due:0};
}
export function receipt(row){
 return {code:'OK',id:row.id,stage:row.stage,record:{...row.record},testOnly:true};
}
export function validReceipt(row,ack){
 return ack?.code==='OK'&&ack.id===row.id&&ack.stage===row.stage&&ack.testOnly===true&&same(row.record,ack.record);
}
export function serverApply(previous,row){
 if(!validRecord(row.record)||row.id!==row.record.id||!['P','F'].includes(row.stage))return {code:'DENIED'};
 if(previous&&!same(previous.record,row.record))return {code:'CONFLICT'};
 if(row.stage==='F'&&!previous)return {code:'MISSING_PROVISIONAL'};
 const value={id:row.id,record:row.record,stage:previous?.stage==='F'||row.stage==='F'?'F':'P'};
 return {code:'OK',value,ack:receipt(row)};
}
export function serverStatus(previous,row){
 if(!previous)return {...receipt(row),code:'NOT_FOUND'};
 if(!same(previous.record,row.record))return {code:'CONFLICT'};
 if(row.stage==='F'&&previous.stage!=='F')return {...receipt(row),code:'NOT_FOUND'};
 return receipt(row);
}
export function resolve(row,response,now){
 if(row.status!=='SENDING')throw Error('STATE');
 if(validReceipt(row,response)){
   return row.stage==='F'?{remove:true,receipt:response}:{row:{...row,status:'PROVISIONAL',attempt:0,due:0}};
 }
 const code=response?.code;
 if(code==='OFFLINE'||code==='BUSY'){
   const i=row.attempt;
   return {row:{...row,status:i<RETRY_MS.length?'RETRY':'HELD',attempt:i+1,due:i<RETRY_MS.length?now+RETRY_MS[i]:0}};
 }
 if(code==='DENIED'||code==='CONFLICT'||code==='MISSING_PROVISIONAL'){
   return {row:{...row,status:'BLOCKED',reason:code,due:0}};
 }
 // Any malformed or missing receipt remains unknown; it cannot delete data.
 return {row:{...row,status:'UNKNOWN',due:0}};
}
export function statusResult(row,response,now){
 if(response?.code==='NOT_FOUND'&&validReceipt(row,{...response,code:'OK'}))return {row:{...row,status:'QUEUED',due:0}};
 return resolve(row,response,now);
}
