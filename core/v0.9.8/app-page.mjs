import {runDiagnostics} from './diagnostics.mjs';
import {createTrialAuthConnector,APPS,REASONS,MESSAGES} from './auth-connector.mjs';
import {gasOK,readDisplay,applyResponse,fetchShift} from './master.mjs';
import {sameContext,contextId,restoreAccess,saveAccess,clearAccess,appAvailable,decision} from './access-cache.mjs';
const $=id=>document.getElementById(id);
const gateway=globalThis.REGISTER_PUBLIC_CONFIG?.gasUrl;
let calls=0;
const countedFetch=(url,opts)=>{calls++;$('calls').textContent=calls+' 回';return fetch(url,opts)};
const connector=createTrialAuthConnector({gasUrl:gateway,env:{crypto:globalThis.crypto,isSecureContext:globalThis.isSecureContext,navigator:globalThis.navigator,get localStorage(){return globalThis.localStorage},get indexedDB(){return globalThis.indexedDB},fetch:countedFetch}});
const labels={PORTAL:'ポータル',TRAINING:'研修・任命',KINTAI:'勤怠',ACTION:'行動記録',SHIFT:'シフト',SERVICE_RECORD:'支援記録',EXPENSE:'経費',VEHICLE:'車両',PAYROLL:'給与',MASTER:'マスター',OPEN:'起動',VIEW:'閲覧',SUBMIT:'入力・提出',EDIT:'修正',APPROVE:'承認',ISSUE:'発行',ASSIGN:'依頼',CLOCK:'打刻',MANAGE:'管理',REVIEW:'確認'};
const fmt=x=>new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',dateStyle:'short',timeStyle:'medium'}).format(x);
const ctx=()=>{try{return readDisplay(gateway)}catch{return null}};
let snapshot=null,bound=null,shift=null,selected='PORTAL',opened=false,busy=false,restoring=false,epoch=0,timer;
const storage=()=>{try{return sessionStorage}catch{return null}};
const status=(t,bad=false)=>{$('status').textContent=t;$('status').className='status'+(bad?' bad':'')};
const log=t=>{const n=document.createElement('div');n.textContent=new Date().toLocaleTimeString('ja-JP')+'　'+t;$('history').prepend(n);while($('history').children.length>15)$('history').lastElementChild.remove()};
function clear(){snapshot=null;bound=null;shift=null;opened=false;clearAccess(storage());$('check-result').textContent='';$('operation-feedback').hidden=true;$('shifts').replaceChildren();$('shift-status').textContent=''}
function current(){
 const v=ctx();
 if(snapshot&&(!sameContext(bound,v)||Date.now()>=snapshot.expiresAt))clear();
 return {v,s:snapshot};
}
function render(){
 clearTimeout(timer);
 const {v,s}=current();
 $('staff').textContent=v?.staffId||'認証なし・期限切れ';$('auth-expiry').textContent=v?fmt(v.expires):'—';
 $('menu-expiry').textContent=s?fmt(s.expiresAt):'—';$('updated').textContent=s?fmt(s.issuedAt):'—';$('mode').textContent=s?s.mode==='DEVELOPMENT'?'開発':'本番相当':'—';
 const online=navigator.onLine!==false;$('connection').textContent=online?'オンライン（接続可能性）':'オフライン';
 $('prepare').disabled=$('refresh').disabled=busy||restoring||!v||!online;
 const available=s?Object.keys(APPS).filter(app=>appAvailable(s,app)).length:0;
 $('menu-summary').textContent=s?'取得済み：10アプリ ／ 利用可能 '+available+' ／ 利用不可 '+(10-available):'権限未取得・期限切れ';
 $('apps').replaceChildren();
 for(const app of Object.keys(APPS)){
  const b=document.createElement('button');b.type='button';b.setAttribute('aria-pressed',String(app===selected));
  b.disabled=busy||restoring;b.className=s?(appAvailable(s,app)?'available':'unavailable'):'';
  const name=document.createElement('strong');name.textContent=labels[app];b.append(name);
  const text=document.createElement('small');text.textContent=s?(appAvailable(s,app)?'利用可能（取得時点）':'利用不可'):'未確認';b.append(text);
  b.onclick=()=>{if(busy||restoring)return;selected=app;opened=false;$('operation-feedback').hidden=true;$('check-result').textContent='';render();log(labels[app]+'：端末内の権限表示（通信なし）')};
  $('apps').append(b);
 }
 $('app-name').textContent=labels[selected];$('detail').replaceChildren();
 for(const action of APPS[selected]){
  const row=document.createElement('div');row.className='detail-row';
  const a=document.createElement('strong');a.textContent=labels[action];const b=document.createElement('span');
  const r=s?.apps[selected][action];
  b.textContent=r?(r.own.allowed&&r.others.allowed?'本人・他者分の許可':r.own.allowed?'本人のみ許可':r.others.allowed?'他者分の許可（対象別照合）':'拒否'):'未確認';
  if(r&&!r.own.allowed&&!r.others.allowed)b.textContent+=' ／ '+(REASONS[r.own.reason]||r.own.reason);
  b.className=r?(r.own.allowed||r.others.allowed?'ok':'bad'):'muted';row.append(a,b);$('detail').append(row);
 }
 $('launch').disabled=busy||restoring||!appAvailable(s,selected);
 if(!appAvailable(s,selected))opened=false;
 $('workspace').hidden=!opened;$('shift-panel').hidden=selected!=='SHIFT';
 $('action').disabled=$('target').disabled=$('endpoint').disabled=busy;
 if(opened){$('workspace-title').textContent=labels[selected]+'・模擬業務画面';$('workspace-status').textContent='端末内の表示です。ここでは実業務の登録は行いません。';localCheck();renderShift();}
 else{$('check').disabled=$('shift').disabled=true;}
 const expires=Math.min(v?.expires||Infinity,s?.expiresAt||Infinity);
 if(Number.isFinite(expires))timer=setTimeout(()=>{render();if(!snapshot)status('認証または権限一覧の期限が切れました。再認証・情報更新してください。',true)},Math.max(50,expires-Date.now()+20));
}
function localCheck(){
 const {v,s}=current(),target=$('target').value.trim().toUpperCase(),action=$('action').value;
 const valid=/^TEST[0-9]{3,6}$/.test(target),r=valid&&v?decision(s,selected,action,target!==v.staffId):null;
 $('local-result').textContent=!valid?'試験職員IDを入力してください。':!r?'権限未確認です。':r.allowed?'取得時点の権限：許可候補（最新照合が必要）':'端末内の拒否：'+REASONS[r.reason];
 $('local-result').className='local-result '+(r?.allowed?'ok':'bad');
 $('check').disabled=busy||!opened||!r?.allowed||!v||navigator.onLine===false;
 return r;
}
function launch(){
 const {v,s}=current();if(busy||!v||!appAvailable(s,selected))return;
 opened=true;$('action').replaceChildren();
 for(const action of APPS[selected]){const o=document.createElement('option');o.value=action;o.textContent=labels[action];$('action').append(o)}
 const primary=APPS[selected].find(a=>decision(s,selected,a)?.allowed)||APPS[selected][0];
 $('action').value=primary;$('target').value=v.staffId;$('check-result').textContent='';render();log(labels[selected]+'：模擬画面を表示（通信なし）');
}
function renderShift(){
 const {v,s}=current(),url=$('endpoint').value.trim();$('shift').disabled=busy||!opened||!v||!decision(s,'SHIFT','VIEW')?.allowed||!gasOK(url)||url===gateway||navigator.onLine===false;
 $('shifts').replaceChildren();
 if(selected!=='SHIFT'||!opened||!decision(s,'SHIFT','VIEW')?.allowed||!shift||!sameContext(shift.context,v)||shift.cache.endpoint!==url)return;
 for(const r of [...shift.cache.rows].sort((a,b)=>(a.day+a.start).localeCompare(b.day+b.start))){
  const n=document.createElement('div');n.className='shift-card';n.textContent=r.day+' '+r.start+'～'+r.end+'　'+r.label+' ／ '+r.service;$('shifts').append(n);
 }
}
const pause=()=>new Promise(r=>setTimeout(r,70));
async function run(message,fn){
 if(busy||restoring)return;busy=true;const start=performance.now();status(message);render();await pause();
 try{await fn()}catch(e){clear();status(MESSAGES[e.code]||e.message&&MESSAGES[e.message]||'通信・照合結果を確認できません。設定と認証を確認し、情報更新してください。',true);log('確認失敗：'+(e.code||e.message||'UNKNOWN'))}
 finally{busy=false;$('elapsed').textContent=((performance.now()-start)/1000).toFixed(2)+' 秒';render()}
}
async function update(trigger){const v=ctx();if(!v)return;
 await run('権限情報を取得中…',async()=>{
  clear();const before=calls,s=await connector.getAccessList(),id=await contextId(v);
  if(!sameContext(v,ctx())||Date.now()>=s.expiresAt)throw Object.assign(Error(),{code:'AUTH_CHANGED'});
  snapshot=s;bound=v;const saved=saveAccess(storage(),id,s);
  status('10アプリの権限を取得しました。'+(saved?'端末内に保存しました。':'この画面内だけで使用します（端末保存不可）。'));
  log(trigger+'：一括取得 ／ GAS '+(calls-before)+'リクエスト');
 });
}
async function check(){const {v}=current();const r=localCheck(),app=selected,action=$('action').value,target=$('target').value.trim().toUpperCase();if(!r?.allowed||!v)return;
 await run('操作の権限を最新状態で確認中…',async()=>{
  const result=await connector.checkTrial({app,action,target});
  if(!sameContext(v,ctx()))throw Object.assign(Error(),{code:'AUTH_CHANGED'});
  const text=(result.allowed?'許可（試験）':'拒否（試験）')+' ／ '+REASONS[result.reason]+' ／ サーバー業務書込なし';
  if(!result.allowed){clear();$('operation-feedback').textContent=text+'。権限一覧を更新してください。';$('operation-feedback').className='result bad';$('operation-feedback').hidden=false;status(text+'。権限一覧を更新してください。',true);log(text);return}
  $('check-result').textContent=text;$('check-result').className='result ok';status('試験操作の権限を照合しました。');log(labels[app]+'：'+text);
 });
}
async function getShift(){const {v,s}=current(),url=$('endpoint').value.trim();if(!v||!decision(s,'SHIFT','VIEW')?.allowed||!gasOK(url)||url===gateway)return;
 await run('シフト情報を取得中…',async()=>{
  const old=shift&&sameContext(shift.context,v)&&shift.cache.endpoint===url?shift.cache:null;
  const req={baseVersion:old?.version||0,baseHash:old?.hash||''};
  const {data}=await fetchShift(url,gateway,v.staffId,req,countedFetch);
  const applied=await applyResponse(old,data,url,v.staffId,req);
  if(!sameContext(v,ctx())||Date.now()>=s.expiresAt)throw Object.assign(Error(),{code:'AUTH_CHANGED'});
  shift={context:v,cache:applied.cache};const msg='Ver.'+applied.cache.version+' ／ '+applied.cache.rows.length+'件 ／ '+({FULL:'全件取得',DELTA:'差分更新',UNCHANGED:'変更なし'})[applied.mode];
  $('shift-status').textContent=msg;status('試験シフト情報を確認しました。');log('シフト：'+msg);
 });
}
async function restore(){
 if(busy){render();return}
 const mine=++epoch;restoring=true;render();const v=ctx();
 try{
  if(!v){clear();status('同じブラウザーで自動認証を行ってください。',true);return}
  if(snapshot&&sameContext(bound,v)&&snapshot.expiresAt>Date.now()){status('端末内の権限一覧を表示しています。');return}
  clearTimeout(timer);const id=await contextId(v);
  if(mine!==epoch||!sameContext(v,ctx()))return;
  const s=restoreAccess(storage(),id,v);
  if(s){snapshot=s;bound=v;status('端末内の権限一覧を復元しました（通信なし）。')}
  else{clear();status('認証表示を確認しました。権限情報を一括取得してください。')}
 }catch{clear();status('端末内の情報を確認できません。権限を一括取得してください。',true)}
 finally{if(mine===epoch){restoring=false;render()}}
}
$('prepare').onclick=()=>update('家を出る（試験）');$('refresh').onclick=()=>update('休憩・手動更新（試験）');
$('launch').onclick=launch;$('check').onclick=check;$('shift').onclick=getShift;
$('action').onchange=()=>{$('check-result').textContent='';localCheck()};$('target').oninput=()=>{$('check-result').textContent='';localCheck()};
$('endpoint').oninput=()=>{shift=null;$('shift-status').textContent='';renderShift()};
try{$('endpoint').value=localStorage.getItem('samuwan_common_core_c134_endpoint')||localStorage.getItem('samuwan_common_core_c133_endpoint')||''}catch{}
window.addEventListener('pageshow',restore);window.addEventListener('storage',e=>{if(e.key==='samuwan_c5a_trial_display_v101'||e.key===null)restore()});
window.addEventListener('online',render);window.addEventListener('offline',render);document.addEventListener('visibilitychange',()=>{if(!document.hidden)restore()});
$('diagnostics').onclick=async()=>{
 const b=$('diagnostics');b.disabled=true;$('diag-summary').textContent='診断中…';
 try{const results=await runDiagnostics();$('diag-summary').textContent=results.filter(x=>x.ok).length+'/'+results.length+' OK ／ NG '+results.filter(x=>!x.ok).length;$('diag-list').replaceChildren();for(const t of results){const n=document.createElement('li');n.textContent=(t.ok?'OK ':'NG ')+t.label;$('diag-list').append(n)}$('diag-details').hidden=false}catch{$('diag-summary').textContent='診断を実行できませんでした。'}finally{b.disabled=false}
};
restore();
