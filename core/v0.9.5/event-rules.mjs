// C13-5: trial-only state machine. The server replays this same rule set.
export const TYPES=Object.freeze(['COMMUTE','ARRIVAL','OFFICE_OPEN','MOVE','SUPPORT_START','SUPPORT_EXTEND','SUPPORT_END','OFFICE_START','BREAK_START','GAP_START','WAIT_START','OFFICE_CLOSE','QUIT','RESUME','RETURN_HOME','CONFIRM']);
export const SHIFT_EVENTS=Object.freeze(['COMMUTE','MOVE','SUPPORT_START','OFFICE_START','BREAK_START','QUIT','RESUME','OFFICE_OPEN']);
export const UPLOAD_EVENTS=Object.freeze(['SUPPORT_START','SUPPORT_EXTEND','SUPPORT_END','BREAK_START','QUIT']);
export const STAGES=Object.freeze(['PROVISIONAL','FINAL']);
export const LABEL=Object.freeze({COMMUTE:'家を出る',ARRIVAL:'目的地到着',OFFICE_OPEN:'事務所を開ける',MOVE:'移動開始',SUPPORT_START:'支援開始',SUPPORT_EXTEND:'支援延長',SUPPORT_END:'支援終了',OFFICE_START:'事務開始',BREAK_START:'休憩開始',GAP_START:'中抜け開始',WAIT_START:'待機開始',OFFICE_CLOSE:'事務所を閉める',QUIT:'退勤',RESUME:'勤務再開',RETURN_HOME:'帰宅',CONFIRM:'業務継続確認',AUTO_WORK_START:'出勤（自動）',AUTO_RESUME:'勤務再開（自動）',AUTO_COMMUTE_END:'通勤終了（自動）'});
export const STATE_LABEL=Object.freeze({NEW:'勤務前',COMMUTING:'通勤中',READY:'到着・勤務開始前',MOVING:'業務移動中',ARRIVED:'到着・勤務中',SUPPORT:'支援中',IDLE:'勤務中',OFFICE:'事務中',BREAK:'休憩中',GAP:'中抜け中',WAIT:'待機中',OFF:'退勤済み',HOME:'帰宅済み'});
export const blank=()=>({state:'NEW',working:false,officeOpen:false,supportStart:null,supportEnd:null,confirmedAt:null,lastAt:0});
export const closed=s=>['OFF','HOME'].includes(s.state);
const hour=3600000;
const workStarts=['MOVE','SUPPORT_START','OFFICE_START','OFFICE_OPEN'];
const activeStates=['IDLE','MOVING','ARRIVED','OFFICE','BREAK','GAP','WAIT'];
export function allowed(s,type){
 if(!TYPES.includes(type))return false;
 if(type==='COMMUTE')return s.state==='NEW';
 if(type==='ARRIVAL')return ['COMMUTING','MOVING'].includes(s.state);
 if(type==='RESUME')return ['OFF','HOME'].includes(s.state);
 if(type==='RETURN_HOME')return s.state==='OFF';
 if(type==='SUPPORT_END'||type==='SUPPORT_EXTEND'||type==='CONFIRM')return s.state==='SUPPORT';
 if(s.state==='SUPPORT'||closed(s)||s.state==='NEW'||s.state==='COMMUTING')return false;
 if(type==='OFFICE_OPEN')return !s.officeOpen&&(s.state==='READY'||activeStates.includes(s.state));
 if(type==='OFFICE_CLOSE')return s.officeOpen&&activeStates.includes(s.state);
 if(workStarts.includes(type))return (s.state==='READY'||activeStates.includes(s.state))&&!(type==='MOVE'&&s.state==='MOVING')&&!(type==='OFFICE_START'&&s.state==='OFFICE');
 if(['BREAK_START','GAP_START','WAIT_START'].includes(type))return s.working&&activeStates.includes(s.state)&&s.state!==({BREAK_START:'BREAK',GAP_START:'GAP',WAIT_START:'WAIT'}[type]);
 if(type==='QUIT')return s.working&&activeStates.includes(s.state)&&!s.officeOpen;
 return false;
}
export function confirmAt(s){
 if(s.state!=='SUPPORT'||s.confirmedAt!==null||s.supportEnd-s.supportStart<=2*hour)return null;
 // e.g. 3-4h → 2h; 5-6h → 3h; no modal for <=2h.
 const t=s.supportStart+Math.ceil((s.supportEnd-s.supportStart)/(2*hour))*hour;
 return t<s.supportEnd?t:null;
}
export function gpsSlots(s){
 if(s.state!=='SUPPORT')return [];
 const out=[],prompt=confirmAt(s);
 for(let t=s.supportStart+hour;t<s.supportEnd;t+=hour)if(t!==prompt&&t!==s.confirmedAt)out.push(t);
 return out;
}
export function step(s,e){
 if(!e||Object.keys(e).sort().join(',')!=='at,minutes,type'||!Number.isSafeInteger(e.at)||e.at<=0||e.at<s.lastAt||!allowed(s,e.type)||!Number.isSafeInteger(e.minutes))throw Error('BAD_EVENT');
 const t=e.type,minutes=e.minutes;
 if(t==='SUPPORT_START'||t==='SUPPORT_EXTEND'){if(minutes<15||minutes>720||minutes%15!==0)throw Error('BAD_DURATION')}
 else if(minutes!==0)throw Error('BAD_EVENT');
 let n={...s,lastAt:e.at},auto=[];
 if(workStarts.includes(t)&&!s.working){n.working=true;auto.push('AUTO_WORK_START')}
 else if(workStarts.includes(t)&&['BREAK','GAP'].includes(s.state))auto.push('AUTO_RESUME');
 switch(t){
 case 'COMMUTE':n.state='COMMUTING';break;
 case 'ARRIVAL':n.state=s.state==='COMMUTING'?'READY':'ARRIVED';if(s.state==='COMMUTING')auto.push('AUTO_COMMUTE_END');break;
 case 'OFFICE_OPEN':n.officeOpen=true;n.state='IDLE';break;
 case 'OFFICE_CLOSE':n.officeOpen=false;n.state='IDLE';break;
 case 'MOVE':n.state='MOVING';break;
 case 'OFFICE_START':n.state='OFFICE';break;
 case 'BREAK_START':n.state='BREAK';break;
 case 'GAP_START':n.state='GAP';break;
 case 'WAIT_START':n.state='WAIT';break;
 case 'SUPPORT_START':n.state='SUPPORT';n.supportStart=e.at;n.supportEnd=e.at+minutes*60000;n.confirmedAt=null;break;
 case 'SUPPORT_EXTEND':
  n.supportEnd+=minutes*60000;if(n.supportEnd-n.supportStart>24*hour)throw Error('BAD_DURATION');break;
 case 'SUPPORT_END':n.state='IDLE';n.supportStart=n.supportEnd=n.confirmedAt=null;break;
 case 'CONFIRM':{const p=confirmAt(s);if(p===null||e.at<p)throw Error('CONFIRM_NOT_DUE');n.confirmedAt=p;break}
 case 'QUIT':n.state='OFF';n.working=false;break;
 case 'RETURN_HOME':n.state='HOME';break;
 case 'RESUME':n.state='IDLE';n.working=true;break;
 }
 return {state:n,auto};
}
export function replay(events){
 if(!Array.isArray(events)||events.length<1||events.length>100)throw Error('BAD_EVENT');
 let state=blank(),history=[];
 for(const e of events){const n=step(state,e);state=n.state;history.push({type:e.type,at:e.at,minutes:e.minutes,auto:n.auto})}
 return {state,history};
}
export function validBundle(r,now){
 if(!r||Object.keys(r).sort().join(',')!=='actor,dutyId,events,revision,stage'||typeof r.dutyId!=='string'||!(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/).test(r.dutyId)||typeof r.actor!=='string'||!/^TEST[0-9]{3,6}$/.test(r.actor)||!STAGES.includes(r.stage)||!Array.isArray(r.events)||r.revision!==r.events.length)throw Error('BAD_BUNDLE');
 const events=r.events.map(e=>{if(!e||Object.keys(e).sort().join(',')!=='at,minutes,type'||!Number.isSafeInteger(e.at)||e.at<1577836800000||e.at>now+7*24*hour)throw Error('BAD_EVENT');return {type:e.type,at:e.at,minutes:e.minutes}});
 const {state}=replay(events);if(r.stage==='FINAL'&&!closed(state))throw Error('NOT_CLOSED');
 return {dutyId:r.dutyId,actor:r.actor,revision:events.length,stage:r.stage,events};
}
// No backfill of dozens of missed GPS requests. Return the latest due slot only.
// A confirmation slot is handled separately and can be acknowledged or ended.
export function gpsDue(s,now,handled){
 const due=gpsSlots(s).filter(t=>t<=now&&!handled.includes(t));
 return due.length?{latest:due[due.length-1],missed:due.slice(0,-1)}:null;
}
