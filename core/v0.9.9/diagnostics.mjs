import {APPS,validateSnapshot} from './auth-connector.mjs';
import {appAvailable,decision,saveAccess,restoreAccess,clearAccess,sameContext,contextId} from './access-cache.mjs';
export async function runDiagnostics(crypt=globalThis.crypto){
 const now=1800000000000,v={gas:'test',staffId:'TEST002',ref:'r',fp:'f',expires:now+300000};
 const denied={allowed:false,reason:'DEFAULT_DENY'},allow={allowed:true,reason:'EXPLICIT_ALLOW'};
 const apps={};for(const [app,actions] of Object.entries(APPS)){apps[app]={};for(const act of actions)apps[app][act]={own:['APPROVE','REVIEW'].includes(act)?{allowed:false,reason:'SELF_APPROVAL'}:{...denied},others:{...denied}}}
 const fixture={staffId:v.staffId,issuedAt:now,expiresAt:now+300000,mode:'PRODUCTION',revision:'INITIAL',apps};
 const clone=()=>JSON.parse(JSON.stringify(fixture));
 const tests=[];const test=async(label,f)=>{try{tests.push({label,ok:!!(await f())})}catch{tests.push({label,ok:false})}};
 const val=s=>validateSnapshot(s,v,now);
 const id=await contextId(v,crypt),mem=new Map(),store={getItem:k=>mem.get(k)||null,setItem:(k,x)=>mem.set(k,x),removeItem:k=>mem.delete(k)};
 await test('10アプリ・33操作が揃っている',()=>Object.keys(apps).length===10&&Object.values(apps).reduce((n,a)=>n+Object.keys(a).length,0)===33&&val(fixture));
 await test('既定値は全アプリ拒否',()=>Object.keys(apps).every(a=>!appAvailable(val(fixture),a)));
 await test('本人だけ許可を判定',()=>{const s=clone();s.apps.TRAINING.VIEW.own=allow;return appAvailable(val(s),'TRAINING')&&decision(val(s),'TRAINING','VIEW').allowed&&!decision(val(s),'TRAINING','VIEW',true).allowed});
 await test('他者分だけ許可・自己承認は禁止',()=>{const s=clone();s.apps.TRAINING.APPROVE.others=allow;return appAvailable(val(s),'TRAINING')&&!decision(val(s),'TRAINING','APPROVE').allowed&&decision(val(s),'TRAINING','APPROVE',true).allowed});
 await test('不正な自己承認を拒否',()=>{const s=clone();s.apps.TRAINING.APPROVE.own=allow;return !val(s)});
 await test('アプリ定義欠落を拒否',()=>{const s=clone();delete s.apps.SHIFT;return !val(s)});
 await test('操作定義欠落を拒否',()=>{const s=clone();delete s.apps.SHIFT.VIEW;return !val(s)});
 await test('不正な許可理由を拒否',()=>{const s=clone();s.apps.SHIFT.VIEW.own={allowed:true,reason:'DEFAULT_DENY'};return !val(s)});
 await test('期限切れの一覧を拒否',()=>!validateSnapshot(fixture,v,v.expires));
 await test('認証期限より長い一覧を拒否',()=>!val({...fixture,expiresAt:v.expires+1}));
 await test('期限付き権限の期限超過を拒否',()=>{const s=clone();s.apps.SHIFT.VIEW.own={allowed:true,reason:'TEMP_ALLOW',expiresAt:now+1000};return !val(s)});
 await test('別職員の一覧を拒否',()=>!val({...fixture,staffId:'TEST003'}));
 await test('端末表示の保存・復元',()=>saveAccess(store,id,fixture)&&!!restoreAccess(store,id,v,now));
 await test('別セッション・端末に持ち越さない',async()=>!restoreAccess(store,await contextId({...v,ref:'other'},crypt),v,now)&&!sameContext(v,{...v,fp:'other'}));
 await test('一覧削除後は未確認',()=>{clearAccess(store);return !restoreAccess(store,id,v,now)});
 return tests;
}
