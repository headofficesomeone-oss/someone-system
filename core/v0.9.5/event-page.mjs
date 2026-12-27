import {TYPES,LABEL,STATE_LABEL,SHIFT_EVENTS,UPLOAD_EVENTS,blank,closed,allowed,replay,confirmAt,gpsSlots} from './event-rules.mjs';
import {openStore,load,mutate,current,stateOf,nowOf,record,nextJob,acknowledge,advance,claimGps,note} from './event-store.mjs';
import {readDisplay,gasOK,exchange} from './event-transport.mjs';
import {openStore as openMaster,transaction as masterTx,keyFor as masterKey,validCache,fetchShift,applyResponse,authDenied} from './master.mjs';
const $=id=>document.getElementById(id),gateway=window.REGISTER_PUBLIC_CONFIG?.gasUrl,configKey='samuwan_common_core_c135_endpoint';
const fmt=t=>new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',dateStyle:'short',timeStyle:'short'}).format(t);
const msgs={AUTH_REQUIRED:'認証期限を確認してください。記録は端末に残っています。',AUTH_CHANGED:'認証が変わりました。再認証して確認してください。',DENIED:'業務権限が許可されていません。端末記録は残っています。',DEFAULT_DENY:'業務権限が許可されていません。',EXPLICIT_DENY:'管理者による明示拒否です。',SESSION_DENIED:'認証が失効しています。再認証してください。',OFFLINE:'通信できません。端末に保存しています。',BUSY:'現在混み合っています。少し時間をおいて再確認してください。',CONFLICT:'保存内容の整合性を確認できません。管理者に連絡してください。',INTEGRITY:'整合性確認に失敗しました。記録は消去していません。',STORAGE:'端末内の保存を確認できません。',LIMIT:'試験上限に達しました。',BAD_EVENT:'現在の状態ではその操作はできません。',BAD_DURATION:'支援時間を確認してください。',NOT_CLOSED:'退勤してから次の勤務を開始してください。',EVENT_CONFIG:'試験GASの初期設定を確認してください。'};
const msg=e=>msgs[e?.code||e?.message]||'処理結果を確認できません。端末の記録を残しました。';
let db,masterDb,endpoint='',localBusy=false,workerBusy=false,rerun=false,scheduled=false,renderId=0,timer,latest=null,gpsBusy=false;
const status=t=>$('status').textContent=t, syncStatus=t=>$('sync').textContent=t;
function identity(){try{const v=readDisplay(gateway);return gasOK(endpoint)&&endpoint!==gateway?v:null}catch{return null}}
function still(v,url){const n=identity();return n&&endpoint===url&&n.staffId===v.staffId&&n.ref===v.ref&&n.fp===v.fp&&n.expires===v.expires}
function line(parent,text,cls='history'){const p=document.createElement('div');p.className=cls;p.textContent=text;parent.append(p)}
function clear(){
 latest=null;$('state').textContent='認証・接続先を確認';$('actor').textContent='—';$('clock').textContent='—';
 for(const id of ['events','history','actions','shiftRows'])$(id).replaceChildren();
 for(const id of ['records','pending','shift'])$(id).textContent='—';
 for(const id of ['supportInfo','confirm','durationBox','extendBox'])$(id).hidden=true;
 $('advance').disabled=$('retry').disabled=true;
}
async function render(){
 clearTimeout(timer);const epoch=++renderId,v=identity(),url=endpoint;
 $('network').textContent=navigator.onLine?'オンライン（接続可能性）':'オフライン';
 $('config').disabled=workerBusy||localBusy;
 if(!db||!v){clear();return}
 const m=await load(db,url,v.staffId),d=current(m),s=stateOf(m),now=nowOf(m);
 let cached=null;try{if(masterDb)cached=await validCache(await masterTx(masterDb,'readonly',o=>o.get(masterKey(url,v.staffId))),url,v.staffId)}catch{}
 if(epoch!==renderId)return;if(!still(v,url)){clear();return}
 latest=m;$('state').textContent=STATE_LABEL[s.state];$('actor').textContent=v.staffId;$('clock').textContent=fmt(now)+'（試験時刻）';
 $('records').textContent=d?d.events.length+'件 ／ 仮保存確認 '+d.ackRevision+'件':'0件';
 const jobs=m.duties.filter(x=>x.pending),finals=jobs.filter(x=>x.pending.stage==='FINAL');
 $('pending').textContent=jobs.length+'勤務'+(finals.length?'（本保存 '+finals.length+'件）':'');
 $('shift').textContent=closed(s)?'退勤後のため非表示':cached&&!cached.locked?'Ver.'+cached.version+' ／ '+cached.rows.length+'件（端末内）':'未取得・閲覧不可';
 if(m.shiftNeed>m.shiftDone)$('shift').textContent+=' ／ 更新待ち';
 $('shiftRows').replaceChildren();if(!closed(s)&&cached&&!cached.locked){for(const r of [...cached.rows].sort((a,b)=>(a.day+a.start).localeCompare(b.day+b.start)))line($('shiftRows'),r.day.slice(5).replace('-','/')+' '+r.start+'～'+r.end+'　'+r.label,'event-line')}else line($('shiftRows'),closed(s)?'退勤後は非表示':'予定情報未取得・閲覧不可');
 $('retry').disabled=workerBusy||!navigator.locks;$('advance').disabled=localBusy;
 const p=confirmAt(s),nextGps=gpsSlots(s).find(t=>!d?.gpsHandled.includes(t)&&t>now);
 $('supportInfo').hidden=s.state!=='SUPPORT';$('confirm').hidden=!(p!==null&&now>=p);
 $('ok').disabled=localBusy;$('endAt').textContent=s.supportEnd?fmt(s.supportEnd):'—';
 $('promptAt').textContent=s.confirmedAt?'確認済み':p===null?'予定なし':fmt(p);
 $('gpsAt').textContent=nextGps?fmt(nextGps):'予定なし';
 $('durationBox').hidden=!allowed(s,'SUPPORT_START');$('extendBox').hidden=s.state!=='SUPPORT';
 $('actions').replaceChildren();
 const types=TYPES.filter(t=>t!=='CONFIRM'&&(t==='COMMUTE'?(!d||closed(s)):allowed(s,t)));
 for(const t of types){
  const button=document.createElement('button');button.textContent=LABEL[t];button.disabled=localBusy;
  if(t==='QUIT'||t==='SUPPORT_END')button.classList.add('priority');
  button.onclick=()=>act(t);$('actions').append(button);
 }
 $('events').replaceChildren();
 if(d){for(const h of replay(d.events).history.reverse()){
  const e=document.createElement('div');e.className='event-line';const st=document.createElement('strong');st.textContent=LABEL[h.type]+(h.minutes?'（'+h.minutes+'分）':'');e.append(st);line(e,fmt(h.at),'event-time');for(const a of h.auto)line(e,LABEL[a],'event-auto');$('events').append(e);
 }}else line($('events'),'記録なし');
 $('history').replaceChildren();for(const h of m.notices)line($('history'),fmt(h.at)+'　'+h.text);
 const times=[v.expires-Date.now()+10];
 if(s.state==='SUPPORT'){
  if(p!==null&&p>now)times.push(p-now+10);
  for(const t of gpsSlots(s))if(!d.gpsHandled.includes(t))times.push(Math.max(20,t-now+10));
 }
 timer=setTimeout(()=>tick().catch(e=>status(msg(e))),Math.max(30,Math.min(2147483647,...times)));
}
function safeRender(){return render().catch(e=>status(msg(e)))}
async function act(t){
 if(localBusy)return;const v=identity(),url=endpoint;if(!v||!db)return;
 localBusy=true;const minutes=t==='SUPPORT_START'?Number($('duration').value):t==='SUPPORT_EXTEND'?Number($('extension').value):0;
 // Disable only local write buttons; do not wait for network.
 for(const b of $('actions').querySelectorAll('button'))b.disabled=true;$('ok').disabled=$('advance').disabled=true;
 try{
  await mutate(db,url,v.staffId,m=>{if(!still(v,url))throw Error('AUTH_CHANGED');const at=nowOf(m);record(m,t,minutes,at,crypto.randomUUID());});
  status(LABEL[t]+'：端末に保存しました。');
  // Action is already committed; independent effects are queued afterwards.
  if(['ARRIVAL','MOVE','SUPPORT_EXTEND','CONFIRM'].includes(t))void gpsAttempt(v,url,t==='CONFIRM'?'継続確認':LABEL[t]).catch(e=>status(msg(e)));
  if(SHIFT_EVENTS.includes(t)||UPLOAD_EVENTS.includes(t))scheduleWorker();
 }catch(e){status(msg(e))}
 finally{localBusy=false;await safeRender();void tick().catch(e=>status(msg(e)))}
}
function scheduleWorker(){
 if(workerBusy){rerun=true;return}if(scheduled)return;scheduled=true;
 setTimeout(()=>{scheduled=false;if(!document.hidden)void run().catch(e=>syncStatus(msg(e)))},50);
}
async function addNote(v,url,text){await mutate(db,url,v.staffId,m=>note(m,text));}
async function updateShift(v,url){
 if(!masterDb)throw Error('STORAGE');
 const lockResult=await navigator.locks.request('samuwan_common_core_c134_master',{ifAvailable:true},async lock=>{
  if(!lock)return false;
  const m=await load(db,url,v.staffId),ticket=m.shiftNeed;
  if(ticket<=m.shiftDone)return true;
  if(!still(v,url))throw Error('AUTH_CHANGED');
  const old=await validCache(await masterTx(masterDb,'readonly',o=>o.get(masterKey(url,v.staffId))),url,v.staffId);
  const requested={baseVersion:old?.version||0,baseHash:old?.hash||''};
  try{
   const {data}=await fetchShift(url,gateway,v.staffId,requested),r=await applyResponse(old,data,url,v.staffId,requested);
   if(!still(v,url))throw Error('AUTH_CHANGED');
   await masterTx(masterDb,'readwrite',s=>s.put(r.cache));
   await mutate(db,url,v.staffId,m=>{m.shiftDone=Math.max(m.shiftDone,ticket);note(m,'予定 '+(r.mode==='FULL'?'全件取得':r.mode==='DELTA'?'差分更新':'変更なし')+' Ver.'+r.cache.version)});
   return true;
  }catch(e){if(authDenied.has(e.code||e.message)&&old)await masterTx(masterDb,'readwrite',s=>s.put({...old,locked:true}));throw e}
 });
 if(!lockResult)throw Error('BUSY');
}
async function run(){
 const v=identity(),url=endpoint;if(!v||workerBusy||!db||document.hidden)return;
 if(!navigator.onLine){syncStatus('オフライン：保留中');return}
 if(!navigator.locks){syncStatus('このブラウザーでは安全な送信に対応していません。');return}
 workerBusy=true;$('retry').disabled=$('config').disabled=true;syncStatus('保留中の自動処理を確認しています…');
 let failure=false;
 try{
  const acquired=await navigator.locks.request('samuwan_common_core_c135_worker',{ifAvailable:true},async lock=>{
   if(!lock)return false;
   // Bounded pass. Concurrent local actions remain possible.
   for(let i=0;i<4;i++){
    if(!still(v,url)||!navigator.onLine||document.hidden)break;
    const bundle=nextJob(await load(db,url,v.staffId));if(!bundle)break;
    syncStatus(bundle.stage==='FINAL'?'前回勤務の本保存中…':'勤務の仮保存中…');
    try{
     // Exact idempotent snapshot retry; only an authenticated matching ACK permits removal.
     await exchange(url,gateway,bundle);
     if(!still(v,url))throw Error('AUTH_CHANGED');
     await mutate(db,url,v.staffId,m=>acknowledge(m,bundle));
    }catch(e){failure=true;await addNote(v,url,'保存保留：'+msg(e));break}
    await safeRender();
   }
   if(still(v,url)&&navigator.onLine&&!document.hidden){
    const m=await load(db,url,v.staffId);
    if(m.shiftNeed>m.shiftDone){syncStatus('予定情報を更新中…');try{await updateShift(v,url)}catch(e){failure=true;await addNote(v,url,'情報更新保留：'+msg(e))}}
   }
   return true;
  });
  if(!acquired){failure=true;syncStatus('別の画面で通信中です。少し時間をおいて再確認してください。')}
  else if(still(v,url)){
   const m=await load(db,url,v.staffId);syncStatus(failure||nextJob(m)||m.shiftNeed>m.shiftDone?'未完了の処理があります。再確認してください。':'処理完了');
  }
 }catch(e){syncStatus(msg(e))}
 finally{workerBusy=false;await safeRender();if(rerun){rerun=false;scheduleWorker()}}
}
async function gpsAttempt(v,url,label){
 // No geolocation in background, no coordinates read or sent, no mandatory permission.
 if(gpsBusy||!still(v,url)||document.hidden||!navigator.onLine){await addNote(v,url,label+'：GPS見送り');return}
 if(!$('realGps').checked){await addNote(v,url,label+'：GPS取得（模擬）');await safeRender();return}
 if(!navigator.geolocation){await addNote(v,url,label+'：GPS未対応');return}
 gpsBusy=true;try{
  const result=await new Promise(resolve=>{try{navigator.geolocation.getCurrentPosition(()=>resolve('取得成功（座標は破棄）'),()=>resolve('取得不可・見送り'),{enableHighAccuracy:false,timeout:8000,maximumAge:0})}catch{resolve('取得不可・見送り')}});
  await addNote(v,url,label+'：GPS '+result);
 }catch(e){status(msg(e))}finally{gpsBusy=false;await safeRender()}
}
async function tick(){
 if(document.hidden||!db)return;
 const v=identity(),url=endpoint;if(!v){await safeRender();return}
 const m=await load(db,url,v.staffId),d=current(m),s=stateOf(m);
 if(d&&gpsSlots(s).some(t=>t<=nowOf(m)&&!d.gpsHandled.includes(t))){
  const got=await mutate(db,url,v.staffId,m=>claimGps(m,nowOf(m),navigator.onLine,!document.hidden));
  if(got)void gpsAttempt(v,url,'定時確認').catch(e=>status(msg(e)));
 }
 await safeRender();
}
$('ok').onclick=()=>act('CONFIRM');
$('advance').onclick=async()=>{if(localBusy)return;const v=identity(),url=endpoint;if(!v)return;localBusy=true;try{await mutate(db,url,v.staffId,m=>advance(m));status('試験時刻を1時間進めました。')}catch(e){status(msg(e))}finally{localBusy=false;await tick().catch(e=>status(msg(e)))}};
$('retry').onclick=()=>scheduleWorker();
$('config').onclick=()=>{if(localBusy||workerBusy)return;const x=$('endpoint').value.trim();if(!gasOK(x)||x===gateway){status('専用試験GASの /exec を入力してください。');return}try{localStorage.setItem(configKey,x);endpoint=x;status('今回の接続先を保存しました。');syncStatus('—');void safeRender()}catch(e){status(msg(e))}};
window.addEventListener('online',()=>{void safeRender();scheduleWorker()});window.addEventListener('offline',()=>void safeRender());
window.addEventListener('pageshow',()=>void safeRender());window.addEventListener('storage',e=>{if(e.key==='samuwan_c5a_trial_display_v101'||e.key===null)void safeRender()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void tick().catch(e=>status(msg(e)))});
try{
 endpoint=localStorage.getItem(configKey)||localStorage.getItem('samuwan_common_core_c134_endpoint')||localStorage.getItem('samuwan_common_core_c133_endpoint')||'';$('endpoint').value=endpoint;
 db=await openStore();try{masterDb=await openMaster()}catch{}
 await render();status('端末内の試験記録を確認しました。');
}catch(e){status(msg(e))}
