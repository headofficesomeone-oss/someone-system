import {record,current,nextJob,acknowledge,note} from './event-store.mjs';
import {validBundle} from './event-rules.mjs';
export const PREPARE_MS=12*3600000;
const staff=x=>typeof x==='string'&&/^TEST[0-9]{3,6}$/.test(x);
const hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
export function contextMode(c,{gateway,endpoint,fingerprint,session,online,now}){
 if(!c||c.gateway!==gateway||c.endpoint!==endpoint||!staff(c.actor)||!hex(c.fp)||c.fp!==fingerprint||c.blocked||!Number.isSafeInteger(c.preparedAt)||now<c.preparedAt||now>=c.preparedAt+PREPARE_MS)return 'LOCKED';
 if(session&&(session.staffId!==c.actor||session.fp!==c.fp))return 'LOCKED';
 if(online)return session&&session.expires>now?'ONLINE':'LOCKED';
 return 'OFFLINE'; // trial-only unverified writing, never authorization for any server operation
}
export const needsReview=m=>(m.reviewSeq||0)>(m.reviewedSeq||0);
export const unreviewed=m=>(m.offlineEvents||[]).filter(x=>x.seq>(m.reviewedSeq||0));
export function logAction(m,type,minutes,at,id,offline){
 const result=record(m,type,minutes,at,id),d=current(m);
 if(offline){
  m.reviewSeq=(m.reviewSeq||0)+1;
  m.offlineEvents=[...(m.offlineEvents||[]),{seq:m.reviewSeq,dutyId:d.id,revision:d.events.length,type,minutes,at}];
  // Include offline-only actions even if not normally upload triggers.
  d.pending={revision:d.events.length,stage:'PROVISIONAL'};
  note(m,'通信不能時の試験記録：確認待ち');
 }else if (needsReview(m)&&d.pending?.stage!=='FINAL'){
  d.pending={revision:d.events.length,stage:'PROVISIONAL'};
 }
 return result;
}
export function review(m,expected){
 if(!needsReview(m)||m.reviewSeq!==expected)throw Error('REVIEW_CHANGED');
 m.reviewedSeq=expected;
 m.offlineEvents=[]; // actual event data remains unchanged in each duty
 note(m,'本人がオフライン記録の内容を確認しました');
}
export function beginAttempt(m){
 if(needsReview(m)||m.pause)return null;
 if(m.inFlight){
  validBundle(m.inFlight,Date.now());
  const d=m.duties.find(x=>x.id===m.inFlight.dutyId);
  if(!d||m.inFlight.actor!==m.actor||JSON.stringify(d.events.slice(0,m.inFlight.revision))!==JSON.stringify(m.inFlight.events))throw Error('CONFLICT');
  return m.inFlight;
 }
 const b=nextJob(m);if(!b)return null;
 validBundle(b,Date.now());m.inFlight=b;
 return b;
}
export function finishAttempt(m,b,ack){
 if(!m.inFlight||JSON.stringify(m.inFlight)!==JSON.stringify(b)||ack?.dutyId!==b.dutyId||ack?.revision!==b.revision||ack?.stage!==b.stage||typeof ack.duplicate!=='boolean')throw Error('CONFLICT');
 // transport checked the hash and all response fields before passing the receipt here.
 acknowledge(m,b);m.inFlight=null;
 if(ack.duplicate)note(m,'同じ記録の保存済み応答を確認（重複追加なし）');
}
export function loseResponse(m,b){
 if(!m.inFlight||JSON.stringify(m.inFlight)!==JSON.stringify(b))throw Error('CONFLICT');
 m.pause=true;note(m,'試験：保存応答を見失いました。記録を保持しました。');
}
