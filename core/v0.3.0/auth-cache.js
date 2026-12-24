// Development fixture ONLY. These values never authenticate a real user.
// The live server adapter and actual secure credential store are deliberately absent.
export const MIN = 60000;
export const HOUR = 60*MIN;
export const ROLE = Object.freeze({HELPER:'ヘルパー',MANAGER:'管理者'});
export const ACTION = Object.freeze({PORTAL:'PORTAL.OPEN',SHIFT:'SHIFT.VIEW_OWN',ADMIN:'TRAINING.APPROVE_OTHER',TEMP:'TRAINING.VIEW_OWN'});
export const POLICY = Object.freeze({
  initial:2*HOUR, office:3*HOUR, supportGrace:HOUR, afterWork:30*MIN,
  ordinaryIdle:120*MIN, managerIdle:10*MIN, stepUpMax:10*MIN
});
const PERSON='TEST002', DEVICE='MOCK_DEVICE';
const modes=['INITIAL','OFFICE','SUPPORT','AFTER_WORK'];
const keys=['actor','device','expiresAt','grants','issuedAt','mode','privilegeUntil','revision','role','schema','temporaryUntil','testOnly'];
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const roleOK=r=>Object.hasOwn(ROLE,r);
const grantOK=a=>Object.values(ACTION).includes(a);
export function makeServer(role='MANAGER') {
  if(!roleOK(role))throw Error('ROLE');
  return {role,revision:1,stopped:false,ordinaryAllowed:true,adminAllowed:role==='MANAGER',temporaryUntil:0};
}
export function validServer(s) {
  return !!s&&roleOK(s.role)&&integer(s.revision)&&s.revision>0&&typeof s.stopped==='boolean'&&typeof s.ordinaryAllowed==='boolean'&&typeof s.adminAllowed==='boolean'&&integer(s.temporaryUntil)&&(!s.adminAllowed||s.role==='MANAGER');
}
export function validSnapshot(s) {
  return !!s && typeof s==='object' && Object.keys(s).sort().join(',')===keys.join(',') &&
    s.schema===1&&s.testOnly===true&&s.actor===PERSON&&s.device===DEVICE&&roleOK(s.role)&&modes.includes(s.mode)&&
    integer(s.revision)&&s.revision>0&&integer(s.issuedAt)&&integer(s.expiresAt)&&s.expiresAt>s.issuedAt&&
    integer(s.privilegeUntil)&&s.privilegeUntil<=s.expiresAt&&integer(s.temporaryUntil)&&
    Array.isArray(s.grants)&&s.grants.every(grantOK)&&new Set(s.grants).size===s.grants.length&&
    (!s.grants.includes(ACTION.ADMIN)||s.role==='MANAGER')&&(s.privilegeUntil===0||s.role==='MANAGER');
}
export function expiry(now,mode,end=0) {
  if(!integer(now)||!modes.includes(mode))throw Error('TIME');
  let e;
  if(mode==='SUPPORT'){
    if(!integer(end)||end<=now||end-now>24*HOUR)throw Error('SUPPORT_END');
    e=end+POLICY.supportGrace;
  }else e=now+({INITIAL:POLICY.initial,OFFICE:POLICY.office,AFTER_WORK:POLICY.afterWork})[mode];
  if(!integer(e))throw Error('TIME');
  return e;
}
export function issueMock(server,now,{mode='INITIAL',supportEnd=0}={}) {
  if(!validServer(server)||!integer(now))throw Error('STATE');
  if(server.stopped)return null;
  const expiresAt=expiry(now,mode,supportEnd);
  const grants=[ACTION.PORTAL];
  if(server.ordinaryAllowed)grants.push(ACTION.SHIFT);
  if(server.adminAllowed)grants.push(ACTION.ADMIN);
  if(server.temporaryUntil>now)grants.push(ACTION.TEMP);
  return {actor:PERSON,device:DEVICE,expiresAt,grants,issuedAt:now,mode,
    privilegeUntil:0,
    revision:server.revision,role:server.role,schema:1,temporaryUntil:server.temporaryUntil,testOnly:true};
}
export function initialState(role='MANAGER',now=Date.now()) {
  if(!integer(now))throw Error('TIME');
  return {schema:1,testOnly:true,server:makeServer(role),snapshot:null,online:true,offset:0,lastSeen:now,lastActivity:0,lastAdminActivity:0,calls:0};
}
export function validState(s) {
  return !!s&&s.schema===1&&s.testOnly===true&&validServer(s.server)&&
    (s.snapshot===null||validSnapshot(s.snapshot))&&typeof s.online==='boolean'&&integer(s.offset)&&
    integer(s.lastSeen)&&integer(s.lastActivity)&&s.lastActivity<=s.lastSeen&&integer(s.lastAdminActivity)&&s.lastAdminActivity<=s.lastSeen&&integer(s.calls);
}
const outcome=(allowed,code,extra={})=>({allowed,code,...extra});
export function guardedNow(state,wallNow) {
  if(!validState(state)||!integer(wallNow)||!integer(wallNow+state.offset))return null;
  const now=wallNow+state.offset;
  return now<state.lastSeen?null:now;
}
export function observe(state,wallNow) {
  const now=guardedNow(state,wallNow);
  if(now===null)return {...state,snapshot:null,lastActivity:0,lastAdminActivity:0};
  return {...state,lastSeen:now};
}
export function localDecision(state,action,wallNow) {
  if(!grantOK(action))return outcome(false,'UNKNOWN_ACTION');
  const now=guardedNow(state,wallNow);
  if(now===null)return outcome(false,'CLOCK');
  const s=state.snapshot;
  if(!s)return outcome(false,'NO_AUTH');
  if(now<s.issuedAt||now>=s.expiresAt)return outcome(false,'EXPIRED');
  if(!s.grants.includes(action))return outcome(false,'NO_PERMISSION');
  if(action===ACTION.TEMP&&now>=s.temporaryUntil)return outcome(false,'TEMP_EXPIRED');
  if(action===ACTION.ADMIN){
    if(!s.privilegeUntil||now>=s.privilegeUntil||!state.lastAdminActivity||now-state.lastAdminActivity>=POLICY.managerIdle)
      return outcome(false,'PRIVILEGE_LOCKED');
    // Even an unlocked, cached admin grant never authorizes a protected operation.
    return outcome(false,'SERVER_REQUIRED',{showAdmin:true});
  }
  if(s.mode!=='SUPPORT'&&now-state.lastActivity>=POLICY.ordinaryIdle)return outcome(false,'IDLE_LOCKED');
  return outcome(true,'LOCAL_DISPLAY');
}
export function auth(state,wallNow,opts={}) {
  const now=guardedNow(state,wallNow);
  if(now===null)return {state:observe(state,wallNow),code:'CLOCK'};
  const observed={...state,lastSeen:now};
  if(!state.online)return {state:observed,code:'OFFLINE'};
  let snap;
  try{snap=issueMock(state.server,now,opts);}catch{return {state:observed,code:'INVALID_INPUT'};}
  const next={...observed,calls:state.calls+1,snapshot:snap,lastActivity:snap?now:0,lastAdminActivity:snap?.privilegeUntil?now:0};
  return {state:next,code:snap?'AUTH_OK':'STOPPED'};
}
// Separate mock step-up: never extends normal authentication or changes current work mode.
export function stepUpMock(state,wallNow) {
  const now=guardedNow(state,wallNow);
  if(now===null)return {state:observe(state,wallNow),code:'CLOCK'};
  const next={...state,lastSeen:now};
  const s=state.snapshot;
  if(!s||now>=s.expiresAt)return {state:next,code:s?'EXPIRED':'NO_AUTH'};
  if(s.mode==='AFTER_WORK')return {state:next,code:'AFTER_WORK'};
  if(s.mode!=='SUPPORT'&&now-state.lastActivity>=POLICY.ordinaryIdle)return {state:next,code:'IDLE_LOCKED'};
  if(!state.online)return {state:next,code:'OFFLINE'};
  const checked={...next,calls:state.calls+1};
  if(state.server.stopped)return {state:{...checked,snapshot:null,lastActivity:0,lastAdminActivity:0},code:'STOPPED'};
  if(!state.server.adminAllowed||s.role!=='MANAGER')return {state:{...checked,snapshot:null,lastActivity:0,lastAdminActivity:0},code:'NO_PERMISSION'};
  if(s.revision!==state.server.revision)return {state:{...checked,snapshot:null,lastActivity:0,lastAdminActivity:0},code:'STALE'};
  if(!s.grants.includes(ACTION.ADMIN))return {state:checked,code:'NO_PERMISSION'};
  return {state:{...checked,snapshot:{...s,privilegeUntil:Math.min(now+POLICY.stepUpMax,s.expiresAt)},lastAdminActivity:now,lastActivity:now},code:'STEP_UP_OK'};
}
export function grantTemporaryMock(state,wallNow){
  const now=guardedNow(state,wallNow);
  if(now===null)throw Error('TIME');
  return {...state,lastSeen:now,server:{...state.server,revision:state.server.revision+1,temporaryUntil:now+20*MIN}};
}
export function localUse(state,action,wallNow) {
  const d=localDecision(state,action,wallNow);
  const next=observe(state,wallNow);
  // No expiry renewal. Only real user interaction updates normal idle time.
  if(d.allowed)next.lastActivity=next.lastSeen;
  return {state:next,...d};
}
export function protectedUse(state,action,wallNow) {
  const d=localDecision(state,action,wallNow);
  const next=observe(state,wallNow);
  if(action!==ACTION.ADMIN||d.code!=='SERVER_REQUIRED')return {state:next,...outcome(false,d.code)};
  if(!state.online)return {state:next,...outcome(false,'OFFLINE')};
  const checked={...next,calls:state.calls+1};
  if(state.server.stopped)return {state:{...checked,snapshot:null,lastActivity:0,lastAdminActivity:0},...outcome(false,'STOPPED')};
  if(!state.server.adminAllowed||state.server.role!=='MANAGER')return {state:{...checked,snapshot:null,lastActivity:0,lastAdminActivity:0},...outcome(false,'NO_PERMISSION')};
  if(state.snapshot.revision!==state.server.revision)return {state:{...checked,snapshot:null,lastActivity:0,lastAdminActivity:0},...outcome(false,'STALE')};
  return {state:{...checked,lastAdminActivity:checked.lastSeen,lastActivity:checked.lastSeen},...outcome(true,'MOCK_APPROVAL')};
}
export function changeMockServer(state,kind){
  const s={...state.server,revision:state.server.revision+1};
  if(kind==='STOP')s.stopped=true;
  else if(kind==='RESUME')s.stopped=false;
  else if(kind==='REVOKE_ADMIN')s.adminAllowed=false;
  else if(kind==='REVOKE_SHIFT')s.ordinaryAllowed=false;
  else throw Error('ACTION');
  return {...state,server:s};
}
export function advance(state,wallNow,minutes){
  if(!integer(minutes)||minutes>1440)throw Error('TIME');
  const next={...state,offset:state.offset+minutes*MIN};
  return observe(next,wallNow);
}
export function accessTime(state,wallNow){return guardedNow(state,wallNow);}
