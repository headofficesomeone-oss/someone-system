import {TYPES,LABEL,STATE_LABEL,closed,allowed,replay,confirmAt,SHIFT_EVENTS,UPLOAD_EVENTS} from './event-rules.mjs';
import {openStore,load,guarded,readContext,writeContext,blockContext,current,stateOf,note,nowOf,nextJob} from './event-store.mjs';
import {gasOK,exchange} from './event-transport.mjs';
import {getFingerprint,session,sameSession,prepare} from './offline-auth.mjs';
import {contextMode,needsReview,unreviewed,logAction,review,beginAttempt,finishAttempt,loseResponse,PREPARE_MS} from './offline-rules.mjs';
const $=id=>document.getElementById(id);
const gateway=window.REGISTER_PUBLIC_CONFIG?.gasUrl;
const configKey='samuwan_common_core_c136_endpoint';
const fmt=t=>new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',dateStyle:'short',timeStyle:'medium'}).format(t);
const msgs={AUTH_REQUIRED:'自動認証を確認してください。記録は消去していません。',AUTH_CHANGED:'認証状態が変わりました。再認証してください。',DENIED:'業務権限がありません。記録は保留しています。',EXPLICIT_DENY:'管理者設定により拒否されました。',DEFAULT_DENY:'業務権限が許可されていません。',SESSION_DENIED:'セッションが失効しました。再認証してください。',KEY_NOT_FOUND:'端末登録鍵を確認できません。',KEY_MISMATCH:'端末登録鍵が一致しません。',OFFLINE:'通信できません。端末に保持しています。',BUSY:'別の画面で処理中です。少し時間をおいてください。',CONFLICT:'記録の整合性を確認できません。管理者に連絡してください。',STORAGE:'端末内の保存に失敗しました。記録を確認してください。',LIMIT:'試験上限に達しました。',BAD_EVENT:'現在の状態では操作できません。',BAD_DURATION:'支援時間を確認してください。',REVIEW_CHANGED:'確認対象が変わりました。もう一度確認してください。',NETWORK:'通信結果を確認できません。記録を保留しました。',TIMEOUT:'通信のタイムアウトです。記録を保留しました。',RESPONSE_INVALID:'保存応答を確認できません。記録を保留しました。',INTEGRITY:'整合性確認に失敗しました。記録を保留しました。'};
const msg=e=>msgs[e?.code||e?.message]||'処理を確認できません。端末記録は消去していません。';
const status=t=>$('status').textContent=t,syncStatus=t=>$('sync').textContent=t;
const lockedErrors=new Set(['DENIED','EXPLICIT_DENY','DEFAULT_DENY','OWN_SCOPE_ONLY','TEMP_EXPIRED','SESSION_DENIED','KEY_NOT_FOUND','KEY_MISMATCH','CONFIG_DISABLED']);
let db,endpoint='',shellReady=false,localBusy=false,workerBusy=false,preparing=false,scheduled=false,rerun=false,renderEpoch=0,timer,displayedReview=null;
let simulatedLoss=false;
function line(p,text,cls='event-line'){const e=document.createElement('div');e.className=cls;e.textContent=text;p.append(e)}
function currentMode(ctx,fp){return contextMode(ctx,{gateway,endpoint,fingerprint:fp,session:session(gateway),online:navigator.onLine,now:Date.now()})}
async function identity(){
 if(!db||!gasOK(endpoint)||!gasOK(gateway)||endpoint===gateway)return null;
 const ctx=await readContext(db);if(!ctx)return null;
 let fp;try{fp=await getFingerprint()}catch{return null}
 const mode=currentMode(ctx,fp);if(mode==='LOCKED')return null;
 return {ctx,fp,mode,v:session(gateway)};
}
function guardMode(id,wanted){
 const mode=currentMode(id.ctx,id.fp);
 if(mode==='LOCKED'||(wanted&&mode!==wanted))throw Error('AUTH_CHANGED');
 if(wanted==='ONLINE'&&!sameSession(id.v,session(gateway)))throw Error('AUTH_CHANGED');
 return mode;
}
function clear(){
 for(const n of ['actions','events','history','reviewList'])$(n).replaceChildren();
 for(const n of ['records','duties','pending','reviewCount','inflight','clock','mode','actor'])$(n).textContent='—';
 $('state').textContent='行動記録';$('auth').textContent='利用準備または再認証が必要';
 $('durationBox').hidden=$('extendBox').hidden=$('reviewBox').hidden=true;
 $('retry').disabled=$('review').disabled=$('lose').disabled=true;
 $('confirmReview').checked=false;displayedReview=null;
}
async function render(){
 clearTimeout(timer);
 const epoch=++renderEpoch,online=navigator.onLine,v=session(gateway);
 $('network').textContent=online?'オンライン（接続可能性）':'オフライン（機内モード等）';
 $('shellRetry').disabled=!online||shellReady||preparing;
 $('shell').textContent=shellReady?'準備済み（画面の再起動が可能）':'準備未完了';
 $('expires').textContent=v?fmt(v.expires):'期限切れ・未認証';
 $('prepare').disabled=!online||!v||!shellReady||!db||preparing||workerBusy||localBusy||!gasOK(endpoint)||endpoint===gateway||!navigator.locks;
 $('config').disabled=!online||preparing||workerBusy||localBusy;
 const id=await identity();if(epoch!==renderEpoch)return;
 if(!id){clear();if(!workerBusy)syncStatus('利用準備または再認証が必要です。記録は削除しません。');return}
 const {ctx,mode}=id,m=await load(db,ctx.endpoint,ctx.actor);
 if(epoch!==renderEpoch)return;if(currentMode(ctx,id.fp)!==mode){clear();return}
 $('actor').textContent=ctx.actor;
 $('auth').textContent=mode==='ONLINE'?'認証表示有効・送信時にサーバー照合':'通信不能：未照合の試験記録のみ';
 $('mode').textContent=mode==='ONLINE'?'通常試験':'オフライン記録';
 const d=current(m),s=stateOf(m);
 $('state').textContent=STATE_LABEL[s.state];$('clock').textContent=fmt(nowOf(m));
 $('records').textContent=d?d.events.length+'件 ／ 仮保存確認 '+d.ackRevision+'件':'0件';
 $('duties').textContent=m.duties.length+'勤務（本保存成功まで保持）';
 $('pending').textContent=m.duties.filter(x=>x.pending).length+'勤務'+(m.inFlight?' ／ 再送対象あり':'');
 $('inflight').textContent=m.inFlight?(m.inFlight.stage==='FINAL'?'本保存':'仮保存')+'・'+m.inFlight.revision+'件（応答保留）':'なし';
 if(!workerBusy){
  if(needsReview(m))syncStatus(mode==='OFFLINE'?'端末内に保存・通信復帰後に本人確認':'本人確認待ち');
  else if(m.pause)syncStatus('保存応答不明：再確認ボタンで再送');
  else if(m.inFlight||nextJob(m))syncStatus('端末内に送信待ちの記録あり');
  else syncStatus('送信待ちなし');
 }
 const items=unreviewed(m);
 $('reviewCount').textContent=items.length+'件';
 $('reviewBox').hidden=!needsReview(m);
 if(displayedReview!==m.reviewSeq){displayedReview=m.reviewSeq;$('confirmReview').checked=false}
 $('reviewList').replaceChildren();
 for(const e of [...items].reverse())line($('reviewList'),fmt(e.at)+'　'+LABEL[e.type]+(e.minutes?'（'+e.minutes+'分）':''));
 $('review').disabled=mode!=='ONLINE'||localBusy||workerBusy||!$('confirmReview').checked;
 $('confirmReview').disabled=mode!=='ONLINE'||localBusy||workerBusy;
 $('retry').disabled=mode!=='ONLINE'||localBusy||workerBusy||needsReview(m)||!navigator.locks;
 $('lose').disabled=mode!=='ONLINE'||workerBusy||!navigator.locks;
 $('durationBox').hidden=!allowed(s,'SUPPORT_START');$('extendBox').hidden=s.state!=='SUPPORT';
 $('actions').replaceChildren();
 for(const t of TYPES.filter(t=>t==='COMMUTE'?(!d||closed(s)):t==='CONFIRM'?allowed(s,t)&&confirmAt(s)!==null&&nowOf(m)>=confirmAt(s):allowed(s,t))){
  const b=document.createElement('button');b.textContent=LABEL[t];b.disabled=localBusy||preparing;
  if(t==='QUIT'||t==='SUPPORT_END')b.className='priority';b.onclick=()=>act(t);$('actions').append(b);
 }
 $('events').replaceChildren();
 if(d){for(const e of replay(d.events).history.reverse()){
  const b=document.createElement('div');b.className='event-line';const st=document.createElement('strong');st.textContent=LABEL[e.type]+(e.minutes?'（'+e.minutes+'分）':'');b.append(st);line(b,fmt(e.at),'event-time');for(const a of e.auto)line(b,LABEL[a],'event-auto');$('events').append(b)
 }}else line($('events'),'記録なし');
 $('history').replaceChildren();for(const h of m.notices)line($('history'),fmt(h.at)+'　'+h.text,'history');
 const times=[ctx.preparedAt+PREPARE_MS-Date.now()+20];if(v)times.push(v.expires-Date.now()+20);const p=confirmAt(s);if(p!==null&&p>nowOf(m))times.push(p-nowOf(m)+20);
 timer=setTimeout(()=>void safeRender(),Math.max(40,Math.min(...times)));
}
function safeRender(){return render().catch(e=>status(msg(e)))}
async function act(t){
 if(localBusy||preparing)return;
 localBusy=true;for(const b of $('actions').querySelectorAll('button'))b.disabled=true;
 try{
  const id=await identity();if(!id)throw Error('AUTH_REQUIRED');
  const min=t==='SUPPORT_START'?Number($('duration').value):t==='SUPPORT_EXTEND'?Number($('extension').value):0;
  const wasOffline=await guarded(db,id.ctx,m=>{
   const mode=guardMode(id);logAction(m,t,min,nowOf(m),crypto.randomUUID(),mode==='OFFLINE');return mode==='OFFLINE';
  });
  status(LABEL[t]+'：端末に保存しました。'+(wasOffline?'（未照合・送信前に内容確認）':''));
  if(wasOffline)syncStatus('通信不能：端末内で保留');
  else if(UPLOAD_EVENTS.includes(t)||SHIFT_EVENTS.includes(t))scheduleWorker();
 }catch(e){status(msg(e))}
 finally{localBusy=false;await safeRender()}
}
function scheduleWorker(){
 if(workerBusy){rerun=true;return}if(scheduled)return;scheduled=true;
 setTimeout(()=>{scheduled=false;if(!document.hidden)void run().catch(e=>syncStatus(msg(e)))},40);
}
async function run(){
 if(!navigator.onLine||document.hidden||workerBusy||!navigator.locks)return;
 workerBusy=true;$('retry').disabled=$('prepare').disabled=$('lose').disabled=$('review').disabled=true;
 try{
  const id=await identity();if(!id||id.mode!=='ONLINE'){syncStatus('再認証後に確認してください');return}
  const {ctx}=id;
  const locked=await navigator.locks.request('samuwan_common_core_c136_worker',{ifAvailable:true},async lock=>{
   if(!lock)return false;
   for(let i=0;i<4;i++){
    if(document.hidden||!navigator.onLine)break;
    const b=await guarded(db,ctx,m=>{guardMode(id,'ONLINE');return beginAttempt(m)});
    if(!b)break;
    syncStatus(b.stage==='FINAL'?'前回勤務の本保存中…':'勤務の仮保存中…');
    try{
     const ack=await exchange(ctx.endpoint,gateway,b);
     guardMode(id,'ONLINE');
     if(simulatedLoss){simulatedLoss=false;$('lose').checked=false;await guarded(db,ctx,m=>loseResponse(m,b));syncStatus('試験：保存応答不明。再確認ボタンで再送してください。');return true}
     await guarded(db,ctx,m=>{guardMode(id,'ONLINE');finishAttempt(m,b,ack)});
    }catch(e){
     try{await guarded(db,ctx,m=>note(m,'保存保留：'+msg(e)))}catch{}
     if(lockedErrors.has(e.code||e.message))await blockContext(db,ctx);
     status(msg(e));syncStatus(msg(e));return true
    }
    await safeRender();
   }
   const m=await load(db,ctx.endpoint,ctx.actor);
   syncStatus(needsReview(m)?'オフライン記録の本人確認待ち':m.pause?'保存応答不明：再確認ボタンで再送':m.inFlight||nextJob(m)?'送信待ち：再確認してください':'送信完了');
   return true;
  });
  if(!locked)syncStatus('別の画面で送信中です。少し時間をおいてください。');
 }catch(e){syncStatus(msg(e))}
 finally{workerBusy=false;await safeRender();if(rerun){rerun=false;scheduleWorker()}}
}
$('prepare').onclick=async()=>{
 if(preparing||workerBusy||localBusy||!shellReady||!navigator.onLine)return;
 preparing=true;$('prepare').disabled=true;status('認証・業務権限を確認しています…');
 try{
  const ctx=await prepare(gateway,endpoint);
  if(ctx.endpoint!==endpoint)throw Error('AUTH_CHANGED');
  await writeContext(db,ctx);
  status('オフライン利用準備完了。機内モードで試験できます。');
 }catch(e){
  if(lockedErrors.has(e.code||e.message)){
   try{const c=await readContext(db),v=session(gateway);if(c&&v&&c.actor===v.staffId&&c.fp===v.fp&&c.endpoint===endpoint)await blockContext(db,c)}catch{}
  }
  status(msg(e))
 }
 finally{preparing=false;await safeRender()}
};
$('confirmReview').onchange=()=>void safeRender();
$('review').onclick=async()=>{
 if(localBusy||workerBusy||!$('confirmReview').checked)return;
 const expected=displayedReview;localBusy=true;$('review').disabled=true;
 try{
  const id=await identity();if(!id||id.mode!=='ONLINE')throw Error('AUTH_REQUIRED');
  await guarded(db,id.ctx,m=>{guardMode(id,'ONLINE');review(m,expected);m.pause=false});
  $('confirmReview').checked=false;status('確認完了。送信処理を開始します。');scheduleWorker();
 }catch(e){status(msg(e))}
 finally{localBusy=false;await safeRender()}
};
$('retry').onclick=async()=>{
 if(localBusy||workerBusy)return;localBusy=true;$('retry').disabled=true;
 try{
  const id=await identity();if(!id||id.mode!=='ONLINE')throw Error('AUTH_REQUIRED');
  await guarded(db,id.ctx,m=>{guardMode(id,'ONLINE');if(needsReview(m))throw Error('REVIEW_CHANGED');m.pause=false});
  scheduleWorker();
 }catch(e){status(msg(e))}
 finally{localBusy=false;await safeRender()}
};
$('lose').onchange=()=>{simulatedLoss=$('lose').checked};
$('config').onclick=async()=>{
 if(localBusy||workerBusy||preparing||!navigator.onLine)return;
 try{
  const x=$('endpoint').value.trim();if(!gasOK(x)||x===gateway)throw Error('CONFIG');
  const ctx=await readContext(db);
  if(ctx&&ctx.endpoint!==x){status('準備済みの接続先はこの試験画面では変更できません。記録保護のため保持します。');return}
  localStorage.setItem(configKey,x);endpoint=x;status('接続先を保存しました。');await safeRender();
 }catch(e){status(msg(e))}
};
async function shellCheck(){
 try{
  const sw=navigator.serviceWorker;if(!sw)throw Error('SW');
  let reg=await sw.getRegistration('./');
  if(reg?.scope!==new URL('./',location.href).href)reg=null;
  if(navigator.onLine&&!reg)reg=await sw.register('./sw.js',{scope:'./'});
  const cacheName='samuwan-c136-shell-0.9.6';
  shellReady=!!(reg?.active&&sw.controller?.scriptURL===new URL('./sw.js',location.href).href&&await caches.has(cacheName));
  if(shellReady){
   const cache=await caches.open(cacheName);
   const assets=['index.html','../core/v0.9.6/style.css','../core/v0.9.6/offline-page.mjs','../core/v0.9.6/offline-rules.mjs','../core/v0.9.6/offline-auth.mjs','../core/v0.9.6/event-store.mjs','../core/v0.9.6/event-rules.mjs','../core/v0.9.6/event-transport.mjs','../core/v0.9.6/auth-connector.mjs','../../payroll/staff/register/register-config.js'];
   shellReady=(await Promise.all(assets.map(a=>cache.match(new URL(a,location.href).href)))).every(Boolean);
  }
 }catch{shellReady=false}
 await safeRender();
}
$('shellRetry').onclick=async()=>{
 if(!navigator.onLine||preparing)return;
 $('shellRetry').disabled=true;status('画面データを取得中…');
 try{
  if(!navigator.onLine)throw Error('OFFLINE');
  const sw=navigator.serviceWorker;
  let r=await sw.getRegistration('./');
  if(r?.scope!==new URL('./',location.href).href)r=await sw.register('./sw.js',{scope:'./'});
  if(r.active){
   const ch=new MessageChannel();
   await new Promise((resolve,reject)=>{
    const t=setTimeout(()=>{ch.port1.close();reject(Error('TIMEOUT'))},20000);
    ch.port1.onmessage=e=>{clearTimeout(t);ch.port1.close();e.data?.ok?resolve():reject(Error('NETWORK'))};
    r.active.postMessage({type:'REFRESH_SHELL'},[ch.port2]);
   });
  }else await r.update();
  await shellCheck();
  status(shellReady?'画面データ取得完了':'画面準備中です。オンラインで再表示してください。');
 }catch(e){status(msg(e));await safeRender()}
};
navigator.serviceWorker?.addEventListener('controllerchange',()=>void shellCheck());
window.addEventListener('online',()=>{void shellCheck();scheduleWorker()});
window.addEventListener('offline',()=>{syncStatus('オフライン：端末内で保留');void safeRender()});
window.addEventListener('pageshow',()=>void safeRender());
window.addEventListener('storage',e=>{if(e.key==='samuwan_c5a_trial_display_v101'||e.key===null)void safeRender()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void safeRender()});
try{
 endpoint=localStorage.getItem(configKey)||localStorage.getItem('samuwan_common_core_c135_endpoint')||localStorage.getItem('samuwan_common_core_c134_endpoint')||localStorage.getItem('samuwan_common_core_c133_endpoint')||'';
 $('endpoint').value=endpoint;db=await openStore();
 await shellCheck();status('端末の保存状態を確認しました。');
}catch(e){status(msg(e))}
