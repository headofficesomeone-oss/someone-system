import {MIN,HOUR,ACTION,initialState,auth,localUse,localDecision,protectedUse,changeMockServer,advance,validSnapshot,validState,stepUpMock,grantTemporaryMock} from './auth-cache.js';
const t=Date.UTC(2026,0,1,0);
const base=()=>initialState('MANAGER',t);
const initial=()=>auth(base(),t).state;
const unlocked=()=>stepUpMock(initial(),t).state;
const checks=[
 ['初回未認証を拒否',()=>!localDecision(base(),ACTION.SHIFT,t).allowed],
 ['権限取得・2時間期限',()=>initial().snapshot.expiresAt===t+2*HOUR && initial().calls===1],
 ['通常画面は端末内判定',()=>{const s=initial(),r=localUse(s,ACTION.SHIFT,t+MIN);return r.allowed&&r.state.calls===s.calls&&r.state.snapshot.expiresAt===s.snapshot.expiresAt}],
 ['オフラインで有効な表示判断',()=>localUse({...initial(),online:false},ACTION.SHIFT,t+MIN).allowed],
 ['オフライン時の認証延長禁止',()=>{const s={...initial(),online:false},r=auth(s,t+MIN,{mode:'OFFICE'});return r.code==='OFFLINE'&&r.state.snapshot.expiresAt===s.snapshot.expiresAt&&r.state.calls===s.calls}],
 ['事務開始で3時間',()=>auth(initial(),t,{mode:'OFFICE'}).state.snapshot.expiresAt===t+3*HOUR],
 ['支援終了予定＋1時間',()=>auth(initial(),t,{mode:'SUPPORT',supportEnd:t+4*HOUR}).state.snapshot.expiresAt===t+5*HOUR],
 ['退勤時は30分・管理ロック',()=>{const s=auth(unlocked(),t,{mode:'AFTER_WORK'}).state;return s.snapshot.expiresAt===t+30*MIN&&localDecision(s,ACTION.ADMIN,t).code==='PRIVILEGE_LOCKED'}],
 ['認証期限到達で拒否',()=>localDecision(initial(),ACTION.SHIFT,t+2*HOUR).code==='EXPIRED'],
 ['無操作2時間で通常画面ロック',()=>{const s=auth(initial(),t,{mode:'OFFICE'}).state;return localDecision(s,ACTION.SHIFT,t+2*HOUR).code==='IDLE_LOCKED'}],
 ['支援中の長時間例外',()=>{const s=auth(initial(),t,{mode:'SUPPORT',supportEnd:t+4*HOUR}).state;return localDecision(s,ACTION.SHIFT,t+3*HOUR).allowed}],
 ['管理操作は別途本人確認',()=>localDecision(initial(),ACTION.ADMIN,t).code==='PRIVILEGE_LOCKED'],
 ['管理操作は毎回サーバー確認',()=>{const s=unlocked(),r=protectedUse(s,ACTION.ADMIN,t+MIN);return !localDecision(s,ACTION.ADMIN,t).allowed&&r.allowed&&r.state.calls===s.calls+1}],
 ['10分経過で管理操作ロック',()=>localDecision(unlocked(),ACTION.ADMIN,t+10*MIN).code==='PRIVILEGE_LOCKED'],
 ['通信不能時は管理承認拒否',()=>protectedUse({...unlocked(),online:false},ACTION.ADMIN,t).code==='OFFLINE'],
 ['管理権限取消をサーバーで拒否',()=>{const s=changeMockServer(unlocked(),'REVOKE_ADMIN'),r=protectedUse(s,ACTION.ADMIN,t);return !r.allowed&&r.state.snapshot===null}],
 ['利用停止をサーバーで拒否',()=>{const s=changeMockServer(unlocked(),'STOP'),r=protectedUse(s,ACTION.ADMIN,t);return r.code==='STOPPED'&&r.state.snapshot===null}],
 ['停止解除だけでは認証復元なし',()=>{const s=auth(changeMockServer(initial(),'STOP'),t).state;return !localDecision(changeMockServer(s,'RESUME'),ACTION.SHIFT,t).allowed}],
 ['権限変更は取得後に反映',()=>{const s=changeMockServer(initial(),'REVOKE_SHIFT');return localDecision(s,ACTION.SHIFT,t).allowed&&!localDecision(auth(s,t).state,ACTION.SHIFT,t).allowed}],
 ['別職員・端末のキャッシュを拒否',()=>!validSnapshot({...initial().snapshot,actor:'TEST003'})&&!validSnapshot({...initial().snapshot,device:'OTHER'})],
 ['不明な操作・壊れた設定を拒否',()=>!localDecision(initial(),'UNKNOWN',t).allowed&&!validState({...initial(),snapshot:{}})],
 ['時刻巻き戻しで拒否',()=>{const s=advance(initial(),t,10);return localDecision(s,ACTION.SHIFT,t-MIN).code==='CLOCK'}],
 ['再読込用の模擬状態を検証',()=>validState(JSON.parse(JSON.stringify(unlocked())))],
 ['管理の再本人確認は通常期限を延長しない',()=>{const s=auth(base(),t,{mode:'OFFICE'}).state,r=stepUpMock(s,t+MIN);return r.code==='STEP_UP_OK'&&r.state.snapshot.expiresAt===s.snapshot.expiresAt&&r.state.snapshot.mode==='OFFICE'}],
 ['退勤中は管理ロックを解除しない',()=>stepUpMock(auth(base(),t,{mode:'AFTER_WORK'}).state,t).code==='AFTER_WORK'],
 ['期限付き権限のみ20分で失効',()=>{const s=auth(grantTemporaryMock(base(),t),t).state;return localDecision(s,ACTION.TEMP,t+19*MIN).allowed&&localDecision(s,ACTION.TEMP,t+20*MIN).code==='TEMP_EXPIRED'&&localDecision(s,ACTION.SHIFT,t+20*MIN).allowed}],
 ['ヘルパーは管理権限なし',()=>localDecision(auth(initialState('HELPER',t),t).state,ACTION.ADMIN,t).code==='NO_PERMISSION']
];
export function runAuthDiagnostics(){return checks.map(([label,check])=>{try{return {label,ok:check()===true}}catch{return {label,ok:false}}});}
