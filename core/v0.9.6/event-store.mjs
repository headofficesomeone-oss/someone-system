import {blank,closed,replay,step,SHIFT_EVENTS,UPLOAD_EVENTS,validBundle,gpsDue} from './event-rules.mjs';
export const keyFor=(endpoint,actor)=>JSON.stringify([endpoint,actor]);
export const fresh=(endpoint,actor)=>({key:keyFor(endpoint,actor),endpoint,actor,active:null,duties:[],offset:0,shiftNeed:0,shiftDone:0,notices:[]});
export const current=m=>m.duties.find(d=>d.id===m.active)||null;
export const stateOf=m=>current(m)?replay(current(m).events).state:blank();
export function note(m,text,at=nowOf(m)){
 m.notices=[{at,text},...m.notices].slice(0,24);
}
export function nowOf(m,now=Date.now()){return Math.max(now+m.offset,stateOf(m).lastAt)}
const queue=(d,stage)=>{d.pending={revision:d.events.length,stage}};
export function record(m,type,minutes,at,id){
 let d=current(m),s=d?replay(d.events).state:blank();
 if(type==='COMMUTE'){
  if(d&&!closed(s))throw Error('NOT_CLOSED');
  if(m.duties.length>=40)throw Error('LIMIT');
  // Validate the new duty before mutating the previous one.
  validBundle({dutyId:id,actor:m.actor,revision:1,stage:'PROVISIONAL',events:[{type,at,minutes}]},Date.now());
  if(d)queue(d,'FINAL');
  d={id,events:[],pending:null,ackRevision:0,gpsHandled:[]};m.duties.push(d);m.active=id;s=blank();
 }
 if(!d||d.events.length>=100)throw Error('LIMIT');
 const e={type,at,minutes},next=step(s,e);d.events.push(e);
 if(type==='SUPPORT_START')d.gpsHandled=[];
 if(UPLOAD_EVENTS.includes(type))queue(d,'PROVISIONAL');
 if(SHIFT_EVENTS.includes(type))m.shiftNeed++;
 return next;
}
export function nextJob(m){
 const d=m.duties.find(x=>x.pending);
 if(!d)return null;
 return {dutyId:d.id,actor:m.actor,revision:d.pending.revision,stage:d.pending.stage,events:d.events.slice(0,d.pending.revision).map(e=>({...e}))};
}
export function acknowledge(m,b){
 const d=m.duties.find(x=>x.id===b.dutyId);
 if(!d)return false;
 if(m.actor!==b.actor||JSON.stringify(d.events.slice(0,b.revision))!==JSON.stringify(b.events))throw Error('CONFLICT');
 if(b.stage==='FINAL'){
  if(d.id===m.active||d.pending?.stage!=='FINAL'||d.pending.revision!==b.revision||d.events.length!==b.revision)throw Error('CONFLICT');
  m.duties=m.duties.filter(x=>x.id!==d.id);note(m,'前回勤務：本保存確認・端末内記録を除去');return true;
 }
 d.ackRevision=Math.max(d.ackRevision,b.revision);
 if(d.pending?.stage===b.stage&&d.pending.revision===b.revision)d.pending=null;
 note(m,'仮保存確認（'+b.revision+'件）');return true;
}
export function advance(m){if(m.offset>=72*3600000)throw Error('LIMIT');m.offset+=3600000;}
export function claimGps(m,now,online,visible){
 const d=current(m);if(!d||!visible)return null;
 const s=stateOf(m),due=gpsDue(s,now,d.gpsHandled);if(!due)return null;
 d.gpsHandled.push(...due.missed,due.latest);
 if(due.missed.length)note(m,'過ぎたGPS予定 '+due.missed.length+'件は見送り',now);
 if(!online||now>=s.supportEnd||now-due.latest>300000){note(m,'GPS予定：通信なし・予定終了・時刻経過のため見送り',now);return null}
 return {slot:due.latest,dutyId:d.id,supportStart:s.supportStart};
}
export function openStore(){
 return new Promise((resolve,reject)=>{
  const q=indexedDB.open('samuwan_common_core_c136_trial',1);let done=false;
  const bad=()=>{if(!done){done=true;reject(Error('STORAGE'))}};
  q.onupgradeneeded=()=>{q.result.createObjectStore('work',{keyPath:'key'});q.result.createObjectStore('meta',{keyPath:'key'})};
  q.onsuccess=()=>{if(done){q.result.close();return}done=true;resolve(q.result)};q.onerror=q.onblocked=bad;
 });
}
export function load(db,endpoint,actor){
 return new Promise((resolve,reject)=>{try{const tx=db.transaction('work','readonly'),q=tx.objectStore('work').get(keyFor(endpoint,actor));tx.oncomplete=()=>resolve(q.result||fresh(endpoint,actor));tx.onerror=tx.onabort=()=>reject(Error('STORAGE'))}catch(e){reject(e)}});
}
// Synchronous read-modify-write in one IDB transaction; never await network in it.
export function mutate(db,endpoint,actor,fn){
 return new Promise((resolve,reject)=>{try{
  const tx=db.transaction('work','readwrite'),s=tx.objectStore('work'),q=s.get(keyFor(endpoint,actor));let result,error;
  q.onsuccess=()=>{try{const m=q.result||fresh(endpoint,actor);if(m.key!==keyFor(endpoint,actor)||m.actor!==actor||m.endpoint!==endpoint)throw Error('INTEGRITY');result=fn(m);s.put(m)}catch(e){error=e;tx.abort()}};
  tx.oncomplete=()=>resolve(result);tx.onerror=tx.onabort=()=>reject(error||Error('STORAGE'));
 }catch(e){reject(e)}});
}
export function readContext(db){
 return new Promise((resolve,reject)=>{try{const t=db.transaction('meta','readonly'),q=t.objectStore('meta').get('active');t.oncomplete=()=>resolve(q.result||null);t.onerror=t.onabort=()=>reject(Error('STORAGE'))}catch(e){reject(e)}});
}
export function writeContext(db,ctx){
 return new Promise((resolve,reject)=>{try{const t=db.transaction('meta','readwrite');t.objectStore('meta').put({...ctx,key:'active'});t.oncomplete=()=>resolve();t.onerror=t.onabort=()=>reject(Error('STORAGE'))}catch(e){reject(e)}});
}
// Context and work read in one transaction, to guard against another tab changing preparation.
export function guarded(db,ctx,fn){
 return new Promise((resolve,reject)=>{try{
  const tx=db.transaction(['meta','work'],'readwrite'),s=tx.objectStore('work'),q=tx.objectStore('meta').get('active');let result,error;
  const abort=e=>{error=e;tx.abort()};
  q.onsuccess=()=>{try{
   const a=q.result;if(!a||a.blocked||['gateway','endpoint','actor','fp','preparedAt'].some(k=>a[k]!==ctx[k]))throw Error('AUTH_CHANGED');
   const work=s.get(keyFor(ctx.endpoint,ctx.actor));
   work.onsuccess=()=>{try{const m=work.result||fresh(ctx.endpoint,ctx.actor);if(m.actor!==ctx.actor||m.endpoint!==ctx.endpoint||m.key!==keyFor(ctx.endpoint,ctx.actor))throw Error('INTEGRITY');result=fn(m);s.put(m)}catch(e){abort(e)}};
  }catch(e){abort(e)}};
  tx.oncomplete=()=>resolve(result);tx.onerror=tx.onabort=()=>reject(error||Error('STORAGE'));
 }catch(e){reject(e)}});
}
export function blockContext(db,ctx){
 return new Promise((resolve,reject)=>{try{
 const tx=db.transaction('meta','readwrite'),s=tx.objectStore('meta'),q=s.get('active');
 q.onsuccess=()=>{const a=q.result;if(a&&['gateway','endpoint','actor','fp','preparedAt'].every(k=>a[k]===ctx[k]))s.put({...a,blocked:true})};
 tx.oncomplete=()=>resolve();tx.onerror=tx.onabort=()=>reject(Error('STORAGE'));
 }catch(e){reject(e)}});
}
