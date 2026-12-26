import {gasOK,readDisplay,keyFor,validCache,applyResponse,fetchShift,openStore,transaction,authDenied} from './master.mjs';
const $=id=>document.getElementById(id),gateway=window.REGISTER_PUBLIC_CONFIG?.gasUrl;
const configKey='samuwan_common_core_c134_endpoint',priorKey='samuwan_common_core_c133_endpoint';
const fmt=t=>new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',dateStyle:'short',timeStyle:'medium'}).format(t);
const msgs={AUTH_REQUIRED:'自動認証試験で認証してください。',AUTH_CHANGED:'認証が変わりました。再確認してください。',SESSION_DENIED:'認証が失効しています。再認証してください。',DENIED:'シフトの閲覧が許可されていません。',EXPLICIT_DENY:'管理者の設定によりシフト閲覧は拒否されています。',DEFAULT_DENY:'シフト閲覧の許可がありません。',OWN_SCOPE_ONLY:'本人の試験予定だけ取得できます。',TEMP_EXPIRED:'期限付き権限の期限切れです。',OFFLINE:'オフラインのため更新できません。端末内の情報を表示します。',BUSY:'ただいま処理が混み合っています。少し時間をおいて再度お試しください。',TIMEOUT:'通信に時間がかかっています。端末内の情報は変更していません。',CONFIG:'専用試験GASの接続設定を確認してください。',MASTER_CONFIG:'試験用予定DBの初期設定を確認してください。',INTEGRITY:'情報の整合性を確認できません。更新を中止しました。',STALE:'古い版の応答を受けたため更新を中止しました。',STORAGE:'端末内に保存できませんでした。',KEY_NOT_FOUND:'登録済み端末鍵を確認できません。',KEY_MISMATCH:'認証した端末鍵が一致しません。'};
let endpoint='',db,busy=false,renderId=0,expiryTimer;
const blocked=new Set();
const status=t=>{$('status').textContent=t};
const log=t=>{const p=document.createElement('div');p.className='history';p.textContent=new Date().toLocaleTimeString('ja-JP')+'　'+t;$('history').prepend(p);while($('history').children.length>30)$('history').lastElementChild.remove()};
function display(){
 clearTimeout(expiryTimer);let v;try{v=readDisplay(gateway);expiryTimer=setTimeout(()=>render().catch(()=>status(msgs.STORAGE)),Math.max(50,Math.min(2147483647,v.expires-Date.now()+20)))}catch{}
 $('actor').textContent=v?v.staffId+'（前回認証表示）':'認証なし・期限切れ';
 $('online').textContent=navigator.onLine?'オンライン（接続可能性）':'オフライン';
 $('update').disabled=$('trigger').disabled=busy||!db||!gasOK(endpoint)||endpoint===gateway||!v||!navigator.locks;
 $('config').disabled=busy;
 return v;
}
const get=(url,actor)=>transaction(db,'readonly',s=>s.get(keyFor(url,actor)));
const put=c=>transaction(db,'readwrite',s=>s.put(c));
function clearShifts(hint){$('shifts').replaceChildren();$('version').textContent='—';$('checked').textContent='—';$('count').textContent='—';$('hint').textContent=hint}
async function render(){
 const mine=++renderId,v=display(),url=endpoint;
 if(!db||!v||!gasOK(url)){clearShifts(!v?'認証後に端末内の予定を表示します。':'接続先を設定してください。');return}
 const c=await validCache(await get(url,v.staffId),url,v.staffId);
 if(mine!==renderId)return;
 let now;try{now=readDisplay(gateway)}catch{}
 if(!now||now.staffId!==v.staffId||now.ref!==v.ref||url!==endpoint){clearShifts('現在の認証・接続先を確認してください。');return}
 if(!c||c.locked||blocked.has(keyFor(url,v.staffId))){clearShifts(c?.locked||blocked.has(keyFor(url,v.staffId))?'閲覧できません。権限を確認してから更新してください。':'まだ試験予定を取得していません。');return}
 $('version').textContent='Ver.'+c.version;$('checked').textContent=Number.isSafeInteger(c.checkedAt)?fmt(c.checkedAt):'—';$('count').textContent=c.rows.length+'件';
 $('hint').textContent='端末保存済みの予定（現在のサーバー状態は更新時に確認）';
 const sorted=[...c.rows].sort((a,b)=>(a.day+a.start+a.id).localeCompare(b.day+b.start+b.id));$('shifts').replaceChildren();let day='';
 for(const r of sorted){
  if(r.day!==day){day=r.day;const el=document.createElement('div');el.className='shift-day';el.textContent=day.replaceAll('-','/');$('shifts').append(el)}
  const el=document.createElement('div');el.className='shift-card';
  for(const [cls,t] of [['shift-time',r.start+' ～ '+r.end],['shift-person',r.label],['shift-service',r.service+' ／ '+r.id]]){const p=document.createElement('div');p.className=cls;p.textContent=t;el.append(p)}
  $('shifts').append(el);
 }
 if(!sorted.length)$('hint').textContent='現在の試験予定はありません。';
}
async function refresh(trigger){
 const v=display(),url=endpoint;if(!v||busy||!db||!gasOK(url)||url===gateway||!navigator.locks)return;
 if(navigator.onLine===false){status(msgs.OFFLINE);$('result').textContent='更新なし（オフライン）';$('received').textContent='0件';$('elapsed').textContent='通信なし';log('オフライン：端末内の予定を保持');return}
 busy=true;display();status(trigger==='break'?'休憩開始（試験）／情報を確認しています…':'サーバーの情報を更新中…');$('result').textContent='確認中';$('received').textContent=$('elapsed').textContent='—';log(trigger==='break'?'休憩開始（試験）から更新開始':'手動で情報更新開始');
 await new Promise(resolve=>setTimeout(resolve,50));const started=performance.now();
 try{
  await navigator.locks.request('samuwan_common_core_c134_master',{ifAvailable:true},async lock=>{
   if(!lock){status('別の画面で更新中です。少し時間をおいて再試行してください。');$('result').textContent='未更新';return}
   const old=await validCache(await get(url,v.staffId),url,v.staffId),requested={baseVersion:old?.version||0,baseHash:old?.hash||''};
   try{
    const {data,bytes}=await fetchShift(url,gateway,v.staffId,requested);
    const r=await applyResponse(old,data,url,v.staffId,requested);
    const now=readDisplay(gateway);if(now.staffId!==v.staffId||now.ref!==v.ref||now.fp!==v.fp||now.expires!==v.expires)throw Object.assign(Error('AUTH_CHANGED'),{code:'AUTH_CHANGED'});
    await put(r.cache);blocked.delete(keyFor(url,v.staffId));
    const label=r.mode==='FULL'?'全件取得':r.mode==='DELTA'?'差分更新':'変更なし';
    $('result').textContent=label;$('received').textContent=r.mode==='FULL'?r.changed+'件（全件）':r.mode==='DELTA'?'追加・変更 '+r.changed+'件 ／ 取消 '+r.removed+'件':'0件（予定データなし）';
    $('elapsed').textContent=((performance.now()-started)/1000).toFixed(2)+'秒 ／ '+bytes.toLocaleString('ja-JP')+' B（JSON応答）';
    status(label+'・端末内 Ver.'+r.cache.version);log(label+' Ver.'+r.cache.version+' ／ '+$('received').textContent);
   }catch(e){
    const code=e.code||e.message;
    if(authDenied.has(code)){
     blocked.add(keyFor(url,v.staffId));clearShifts('権限を確認してから更新してください。');
     // Retain data but mark it hidden until a new server permission succeeds.
     if(old)await put({...old,locked:true});
    }
    const msg=msgs[code]||'通信・更新結果を確認できません。端末内の情報を確認してください。';
    $('result').textContent='更新失敗';status(msg);log(msg);
   }
  });
 }catch(e){$('result').textContent='更新失敗';status(e.message==='STORAGE'?msgs.STORAGE:'更新できませんでした。端末内の情報を確認してください。');log('更新処理を中止')}
 finally{busy=false;try{await render()}catch{status(msgs.STORAGE)}}
}
$('update').onclick=()=>refresh('manual');$('trigger').onclick=()=>refresh('break');
$('config').onclick=()=>{if(busy)return;const x=$('endpoint').value.trim();if(!gasOK(x)||x===gateway){status(msgs.CONFIG);return}
 try{localStorage.setItem(configKey,x);endpoint=x;$('result').textContent=$('received').textContent=$('elapsed').textContent='—';status('接続先を保存しました。');render().catch(()=>status(msgs.STORAGE))}catch{status(msgs.STORAGE)}};
const restore=()=>render().catch(()=>status(msgs.STORAGE));
window.addEventListener('pageshow',restore);window.addEventListener('storage',e=>{if(e.key==='samuwan_c5a_trial_display_v101'||e.key===null)restore()});window.addEventListener('online',display);window.addEventListener('offline',display);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')restore()});
try{endpoint=localStorage.getItem(configKey)||localStorage.getItem(priorKey)||'';$('endpoint').value=endpoint;db=await openStore();await render();status(!navigator.locks?'このブラウザーでは安全な更新制御に対応していません。端末表示のみです。':'端末内の情報を確認しました。必要なときに更新してください。')}catch{status(msgs.STORAGE)}
