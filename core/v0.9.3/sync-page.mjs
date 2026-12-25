import {gasOK,readDisplay,nextOperation,settle,openStore,transaction,exchange,knownBlocked} from './sync.mjs';
const $=id=>document.getElementById(id),gateway=window.REGISTER_PUBLIC_CONFIG?.gasUrl,configKey='samuwan_common_core_c133_endpoint';
const fmt=t=>new Date(t).toLocaleString('ja-JP'),kind=v=>v==='TEST_START'?'試験開始':'試験終了';
const names={LOCAL:'端末保存済み・未送信',SENDING:'通信中',UNKNOWN:'保存結果未確認',BLOCKED:'確認が必要',SAVED:'サーバー保存確認済み'};
const messages={OFFLINE:'通信できません。端末に保存しています。',BUSY:'処理が混み合っています。少し時間をおいて再確認してください。',AUTH_REQUIRED:'同じブラウザーで自動認証を行ってください。',AUTH_CHANGED:'認証が変わりました。記録した職員で認証してください。',SESSION_DENIED:'認証が失効しています。自動認証を確認してください。',DENIED:'行動記録の入力・提出が許可されていません。',EXPLICIT_DENY:'管理者による明示拒否です。',DEFAULT_DENY:'行動記録の入力・提出が許可されていません。',TEMP_EXPIRED:'期限付き権限の期限切れです。',CONFIG:'試験GASの接続設定を確認してください。',CONFIG_DISABLED:'認証試験サーバーの設定を確認してください。',CONFLICT:'同一IDの異なる記録があります。管理者に連絡してください。',INTEGRITY:'試験DBの整合性を確認してください。',LIMIT:'試験上限に達しました。',KEY_NOT_FOUND:'登録済みの端末鍵が見つかりません。',KEY_MISMATCH:'認証した端末鍵が一致しません。',SIMULATED:'保存応答を試験的に破棄しました。'};
let db,url='',running=false,adding=false,scheduled=false,rerun=false,expiryTimer;
const status=t=>{$('status').textContent=t};
function log(t){const p=document.createElement('div');p.className='history';p.textContent=new Date().toLocaleTimeString('ja-JP')+'　'+t;$('history').prepend(p);while($('history').children.length>30)$('history').lastElementChild.remove()}
function display(){
 clearTimeout(expiryTimer);let v;try{v=readDisplay(gateway);expiryTimer=setTimeout(()=>render().catch(()=>status('端末保存の確認に失敗しました。')),Math.max(50,Math.min(2147483647,v.expires-Date.now()+20)))}catch{}
 $('auth').textContent=v?v.staffId+' ／ '+fmt(v.expires)+' まで（前回表示）':'認証表示なし';
 $('network').textContent=navigator.onLine?'オンライン（接続可能性）':'オフライン';
 $('start').disabled=$('end').disabled=!db||!v||adding;
 $('retry').disabled=!db||running||!gasOK(url)||!navigator.locks;
 $('config').disabled=running;
 return v;
}
const list=()=>transaction(db,'readonly',s=>s.getAll());
const put=row=>transaction(db,'readwrite',s=>s.put(row));
async function render(){
 display();if(!db)return;
 const rows=await list(),v=display();
 // Show only current cached actor's own trial records.
 const own=rows.filter(r=>v&&r.actor===v.staffId).sort((a,b)=>b.recordedAt-a.recordedAt);
 $('count').textContent=v?own.length+'件 ／ 未確認 '+own.filter(r=>r.state!=='SAVED').length+'件':'認証後に表示します';
 $('records').replaceChildren();
 for(const r of own){
  const el=document.createElement('div');el.className='record';
  const b=document.createElement('strong');b.textContent=kind(r.kind)+'　'+(names[r.state]||r.state);el.append(b);
  for(const x of [fmt(r.recordedAt),r.detail||'',r.id]){const p=document.createElement('p');p.textContent=x;el.append(p)}
  if(r.state==='SAVED'){const b=document.createElement('button');b.className='secondary';b.textContent='同じ記録をサーバーで再確認';b.disabled=running;b.onclick=()=>run(r.id);el.append(b)}
  $('records').append(el);
 }
}
async function add(k){
 const at=Date.now(),v=display();if(!v||adding||!db)return;
 adding=true;display();
 try{
  const row={id:crypto.randomUUID(),actor:v.staffId,kind:k,recordedAt:at,state:'LOCAL',uncertain:false,detail:'端末保存済み',drop:$('drop').checked};
  await transaction(db,'readwrite',s=>s.add(row));$('drop').checked=false;
  status('端末に保存しました。'+kind(k));log(kind(k)+'：端末保存完了');await render();
  schedule();
 }catch{status('端末に保存できませんでした。記録を確認してください。')}
 finally{adding=false;display()}
}
function schedule(){
 if(running){rerun=true;return}if(scheduled)return;scheduled=true;
 setTimeout(()=>{scheduled=false;if(document.visibilityState==='visible')run()},0);
}
async function process(row,inspect=false){
 let r={...row},operation=inspect?'STATUS':nextOperation(r);
 const previousSaved=r.state==='SAVED';
 if(r.endpoint&&r.endpoint!==url){status('この記録の送信先が異なります。元の接続先を設定してください。');return false}
 if(previousSaved&&!inspect)return true;
 status(kind(r.kind)+'：'+(operation==='STATUS'?'保存状況を確認中…':'データを送信中…'));log(kind(r.kind)+'：'+(operation==='STATUS'?'サーバー照会':'通信開始'));
 await new Promise(resolve=>setTimeout(resolve,30));
 try{
  if(!previousSaved){r={...r,endpoint:url,state:'SENDING',detail:'通信中'};await put(r);await render()}
  const result=await exchange(url,gateway,r,operation,async()=>{
   // Persist uncertainty before dispatching the potentially committing request.
   if(operation==='SAVE'){r={...r,uncertain:true};await put(r)}
  });
  if(r.drop&&operation==='SAVE'&&result.code==='SAVED'){
   r={...r,drop:false,uncertain:true};await put(r);throw Object.assign(Error('SIMULATED'),{code:'SIMULATED'});
  }
  if(previousSaved){if(result.code!=='SAVED')throw Error('CONFLICT');status('同じ記録がサーバーに保存されています。');log('同一IDの保存確認（新規行なし）');return true}
  r=settle(r,result,operation);await put(r);log(r.detail);status(r.detail);
  return true;
 }catch(e){
  const code=e.code||e.message,detail=messages[code]||'通信結果を確認できません。再確認してください。';
  if(!previousSaved){r={...r,state:knownBlocked.has(code)?'BLOCKED':r.uncertain?'UNKNOWN':'LOCAL',detail};await put(r)}
  status(detail);log(detail);return false;
 }finally{await render()}
}
async function run(inspectId){
 if(running||!db||document.visibilityState!=='visible')return;
 if(!gasOK(url)){status('接続先を端末に保存してください。記録は端末に残っています。');return}
 if(navigator.onLine===false){status(messages.OFFLINE);return}
 if(!navigator.locks){status('このブラウザーでは送信できません。記録は端末に保存しています。');return}
 let v;try{v=readDisplay(gateway)}catch{status(messages.AUTH_REQUIRED);return}
 running=true;display();
 try{
  await navigator.locks.request('samuwan_common_core_c133_sync',{ifAvailable:true},async lock=>{
   if(!lock){status('別の画面で通信中です。少し時間をおいて再確認してください。');return}
   let rows=(await list()).filter(r=>r.actor===v.staffId);
   if(inspectId){const r=rows.find(r=>r.id===inspectId&&r.state==='SAVED');if(r)await process(r,true);return}
   // Recover an interrupted send. Always inspect first if a commit could have occurred.
   rows=rows.filter(r=>r.state!=='SAVED').sort((a,b)=>a.recordedAt-b.recordedAt);
   for(const row of rows){
    if(document.visibilityState!=='visible'||!navigator.onLine)break;
    const ok=await process(row);if(!ok)break;
    const updated=(await list()).find(r=>r.id===row.id);
    if(updated?.state==='LOCAL'&&!updated.uncertain){if(!await process(updated))break}
   }
  });
 }catch{status('通信または端末保存に失敗しました。記録を再確認してください。')}
 finally{running=false;try{await render()}catch{status('端末保存の確認に失敗しました。')}if(rerun){rerun=false;schedule()}}
}
$('config').onclick=()=>{const x=$('endpoint').value.trim();if(running)return;if(!gasOK(x)||x===gateway){status('専用試験GASの /exec URLを入力してください。');return}
 try{localStorage.setItem(configKey,x);url=x;status('接続先を端末に保存しました。');display()}catch{status('接続先を端末に保存できませんでした。')}};
$('start').onclick=()=>add('TEST_START');$('end').onclick=()=>add('TEST_END');$('retry').onclick=()=>run();
window.addEventListener('storage',e=>{if(e.key==='samuwan_c5a_trial_display_v101'||e.key===null)render().catch(()=>status('端末保存の確認に失敗しました。'))});
window.addEventListener('online',()=>{display();schedule()});window.addEventListener('offline',display);
window.addEventListener('pageshow',()=>{render().catch(()=>status('端末保存の確認に失敗しました。'))});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')render().catch(()=>status('端末保存の確認に失敗しました。'))});
try{url=localStorage.getItem(configKey)||'';$('endpoint').value=url;db=await openStore();await render();status(navigator.locks?'準備完了。試験記録を入力してください。':'このブラウザーは通信の排他制御に未対応です。端末保存のみ行えます。')}catch{status('端末保存を利用できません。')}
