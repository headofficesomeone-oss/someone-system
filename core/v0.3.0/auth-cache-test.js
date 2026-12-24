import {CONFIG,validateConfig} from './config.js';
import {MIN,HOUR,ROLE,ACTION,initialState,validState,auth,localDecision,localUse,protectedUse,advance,changeMockServer,accessTime,observe,stepUpMock,grantTemporaryMock} from './auth-cache.js';
import {runAuthDiagnostics} from './auth-cache-diagnostics.js';
const el=id=>document.getElementById(id);
const key=CONFIG.storageNamespace+':mock-auth-tab-v1';
const controls=['helper','manager','auth','unlock','shift','approve','office','support','end','advance','advance-hour','advance-five','offline','revoke','revoke-shift','grant-temp','temp','stop','resume','diagnose'];
const labels={
 STEP_UP_OK:'管理操作の模擬本人確認が完了しました。通常認証の期限は変わりません。',AFTER_WORK:'退勤後は管理操作の本人確認を解除できません。',TEMP_EXPIRED:'期限付き権限の有効期限が終了しました。',AUTH_OK:'模擬認証・権限の取得が完了しました。',NO_AUTH:'認証が必要です。',EXPIRED:'認証の有効期限が終了しました。再認証してください。',IDLE_LOCKED:'無操作時間に達しました。再認証してください。',PRIVILEGE_LOCKED:'管理操作には改めて本人確認が必要です。',NO_PERMISSION:'この操作は許可されていません。',SERVER_REQUIRED:'管理操作にはサーバー側の確認が必要です。',OFFLINE:'通信できないため、この操作・認証更新はできません。',LOCAL_DISPLAY:'端末内の権限で表示を許可しました（模擬画面）。',MOCK_APPROVAL:'模擬サーバーで承認を許可しました。実際の承認は行っていません。',STOPPED:'利用停止中のため、操作できません。',STALE:'権限が変更されています。もう一度権限を取得してください。',CLOCK:'端末の時刻に矛盾があります。試験役割を再選択してください。',INVALID_INPUT:'認証条件を確認してください。',UNKNOWN_ACTION:'対象外の操作です。'};
const short={TEMP_EXPIRED:'追加権限の期限切れ',NO_AUTH:'未認証',EXPIRED:'期限切れ',IDLE_LOCKED:'無操作ロック',PRIVILEGE_LOCKED:'再本人確認が必要',NO_PERMISSION:'権限なし',SERVER_REQUIRED:'サーバー照合が必要',LOCAL_DISPLAY:'端末内表示可',CLOCK:'時刻異常'};
let state,storageOK=true;
function restore(){
  try{const raw=sessionStorage.getItem(key);if(raw){const s=JSON.parse(raw);if(validState(s))return observe(s,Date.now());}}
  catch{storageOK=false;}
  return initialState();
}
function persist(){
  try{sessionStorage.setItem(key,JSON.stringify(state));storageOK=true;}
  catch{storageOK=false;}
}
function msg(text,kind=''){el('msg').textContent=text+(!storageOK?'（このタブの試験状態を保存できません）':'');el('msg').className='status '+kind;}
function date(n){return n===null||!n?'—':new Date(n).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'});}
function draw(){
  const t=Date.now(),s=state.snapshot;
  const local=localDecision(state,ACTION.SHIFT,t),admin=localDecision(state,ACTION.ADMIN,t);
  el('role').textContent=ROLE[state.server.role];el('clock').textContent=date(accessTime(state,t));
  el('expiry').textContent=date(s?.expiresAt);
  el('privilege').textContent=admin.showAdmin?'本人確認済み（模擬）':short[admin.code]||admin.code;
  el('calls').textContent=state.calls+'回';
  el('revision').textContent=s?'Ver.'+s.revision:'未取得';
  el('shift-state').textContent=short[local.code]||local.code;const d=localDecision(state,ACTION.TEMP,t);el('temp-state').textContent=(short[d.code]||d.code)+(s?.temporaryUntil&&d.allowed?' ／ '+date(s.temporaryUntil)+'まで':'');el('admin-state').textContent=short[admin.code]||admin.code;
  el('offline').checked=!state.online;
  el('server').textContent='模擬サーバー：'+(state.server.stopped?'利用停止中':'利用可')+' ／ シフト '+(state.server.ordinaryAllowed?'許可':'拒否')+' ／ 管理承認 '+(state.server.adminAllowed?'許可':'拒否')+' ／ Ver.'+state.server.revision;
}
function apply(result){state=result.state;persist();draw();msg(labels[result.code]||'確認してください。',result.allowed||['AUTH_OK','STEP_UP_OK'].includes(result.code)?'ok':'warn');}
function authAction(mode='INITIAL'){
  const wall=Date.now(),now=accessTime(state,wall);
  const opts={mode,supportEnd:mode==='SUPPORT'&&now!==null?now+4*HOUR:0};
  apply(auth(state,wall,opts));
}
function change(kind){state=changeMockServer(state,kind);persist();draw();msg('模擬サーバーの設定を変更しました。端末内の権限は次の取得時に更新します。','warn');}
function jump(minutes){state=advance(state,Date.now(),minutes);persist();draw();msg('試験時刻を '+minutes+' 分進めました。','');}
function start(role){state=initialState(role);persist();draw();msg('試験役割を設定しました。模擬認証を行ってください。');}
function diagnose(){
  const rows=runAuthDiagnostics();const n=rows.filter(x=>x.ok).length;
  el('summary').textContent=n+' / '+rows.length+' 項目 OK';
  el('results').replaceChildren(...rows.map(({label,ok})=>{let li=document.createElement('li'),a=document.createElement('span'),b=document.createElement('strong');a.textContent=label;b.textContent=ok?'OK':'NG';b.className=ok?'ok':'ng';li.append(a,b);return li;}));
}
const safe=validateConfig(CONFIG)&&CONFIG.version===document.querySelector('meta[name="common-core-version"]')?.content&&location.protocol==='https:'&&isSecureContext===true&&getComputedStyle(document.documentElement).getPropertyValue('--core-version').trim()===CONFIG.version;
if(!safe)el('msg').textContent='起動設定を確認できません。再読み込みしてください。';
else {
  state=restore();persist();draw();diagnose();msg(state.snapshot?'このタブの模擬状態を復元しました。':'試験役割を選択し、模擬認証を行ってください。');
  controls.forEach(id=>el(id).disabled=false);
  el('helper').onclick=()=>start('HELPER');el('manager').onclick=()=>start('MANAGER');
  el('auth').onclick=()=>authAction();
  el('unlock').onclick=()=>apply(stepUpMock(state,Date.now()));
  el('office').onclick=()=>authAction('OFFICE');el('support').onclick=()=>authAction('SUPPORT');el('end').onclick=()=>authAction('AFTER_WORK');
  el('shift').onclick=()=>apply(localUse(state,ACTION.SHIFT,Date.now()));el('temp').onclick=()=>apply(localUse(state,ACTION.TEMP,Date.now()));
  el('grant-temp').onclick=()=>{try{state=grantTemporaryMock(state,Date.now());persist();draw();msg('模擬サーバーに20分の期限付き権限を付与しました。認証・権限を取得してください。','warn');}catch{msg(labels.CLOCK,'warn');}};
  el('approve').onclick=()=>apply(protectedUse(state,ACTION.ADMIN,Date.now()));
  el('advance').onclick=()=>jump(10);el('advance-hour').onclick=()=>jump(60);el('advance-five').onclick=()=>jump(300);
  el('revoke').onclick=()=>change('REVOKE_ADMIN');el('revoke-shift').onclick=()=>change('REVOKE_SHIFT');el('stop').onclick=()=>change('STOP');el('resume').onclick=()=>change('RESUME');
  el('offline').onchange=()=>{state={...observe(state,Date.now()),online:!el('offline').checked};persist();draw();msg(state.online?'模擬通信を再開しました。':'模擬通信を停止しました。','warn');};
  el('diagnose').onclick=diagnose;
  // Idle/expiry display also updates without activating or renewing the session.
  setInterval(()=>{if(!document.hidden)draw();},1000);
  window.addEventListener('pageshow',()=>draw());document.addEventListener('visibilitychange',()=>{if(!document.hidden)draw();});
}
