import {CONFIG,validateConfig} from './config.js';
import {newRecord,queueRows,recoverRows,retryRows,nextRow,claim,resolve,statusResult} from './sync.js';
import {addRow,getAll,updateRows,claimRow,finishRow,mockRequest} from './sync-db.js';
import {diagnostics} from './sync-diagnostics.js';
const el=id=>document.getElementById(id);
const lockName=CONFIG.storageNamespace+':sync-trial';
let syncing=false,saving=false,ready=false,timer=null,drawId=0;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const paint=()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const labels={LOCAL:'未送信',QUEUED:'送信待ち',SENDING:'処理中',RETRY:'再試行待ち',HELD:'保留（再確認）',UNKNOWN:'結果不明（要照会）',PROVISIONAL:'仮登録済み',BLOCKED:'拒否（端末に保持）'};
function msg(id,text,kind=''){el(id).textContent=text;el(id).className='status '+kind;}
const saveMsg=(s,c)=>msg('save-msg',s,c),syncMsg=(s,c)=>msg('sync-msg',s,c);
function controls(){
 for(const id of ['start','end'])el(id).disabled=!ready||saving;
 for(const id of ['provision','finalize','retry'])el(id).disabled=!ready||syncing;
 for(const id of ['offline','fault'])el(id).disabled=!ready;
}
function showDiag(){
 const data=diagnostics();el('summary').textContent=data.filter(x=>x.ok).length+' / '+data.length+' 項目 OK';
 el('results').replaceChildren(...data.map(x=>{const li=document.createElement('li'),a=document.createElement('span'),b=document.createElement('strong');a.textContent=x.label;b.textContent=x.ok?'OK':'NG';b.className=x.ok?'ok':'ng';li.append(a,b);return li;}));
}
async function draw(){
 const seq=++drawId;
 const data=await getAll();if(seq!==drawId)return;
 const rows=data.queue.sort((a,b)=>b.record.recordedAt-a.record.recordedAt||b.id.localeCompare(a.id));
 el('local').textContent=rows.length+'件';el('provisional').textContent=data.mockServer.filter(x=>x.stage==='P').length+'件';el('final').textContent=data.mockServer.filter(x=>x.stage==='F').length+'件';el('receipts').textContent=data.receipts.length+'件';el('count').textContent=rows.length+'件（端末保有）';
 const list=el('history-box'),scroll=list.scrollTop;
 el('history').replaceChildren(...rows.map(r=>{
  const li=document.createElement('li'),a=document.createElement('span'),b=document.createElement('small'),c=document.createElement('strong');
  a.textContent=r.record.action==='TEST_START'?'開始（試験）':'終了（試験）';b.textContent=new Date(r.record.recordedAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'});a.append(b);
  c.textContent=(r.stage==='F'?'本：':'')+(labels[r.status]||'確認が必要');c.className='rowstate '+(r.status==='PROVISIONAL'?'ok':r.status==='BLOCKED'?'ng':'');li.append(a,c);return li;
 }));list.scrollTop=scroll;
}
async function save(action){
 if(!ready||saving)return;
 let row;try{row=newRecord(action);}catch{saveMsg('記録を作成できませんでした。','ng');return;}
 saving=true;controls();saveMsg('端末に保存しています…');
 try{await paint();const t=performance.now();await addRow(row);saveMsg('端末に保存しました。 '+(performance.now()-t).toFixed(1)+' ms','ok');await draw();}
 catch{saveMsg('保存状況を確認できませんでした。一覧を確認してください。','ng');}
 finally{saving=false;controls();}
}
function schedule(rows){
 clearTimeout(timer);if(el('offline').checked||!ready)return;
 const due=rows.filter(r=>r.status==='RETRY').map(r=>r.due);
 if(due.length)timer=setTimeout(()=>pump('auto'),Math.max(100,Math.min(...due)-Date.now()));
}
async function transport(row,lookup){
 if(el('offline').checked)return {code:'OFFLINE'};
 await delay(1500);
 if(el('offline').checked)return {code:'OFFLINE'};
 const fault=lookup?'normal':el('fault').value;if(!lookup)el('fault').value='normal';
 if(fault==='BUSY'||fault==='DENIED')return {code:fault};
 const response=await mockRequest(row,lookup);
 if(!lookup&&(fault==='lost'||el('offline').checked))return null;
 return response;
}
async function pump(mode='auto'){
 if(!ready||syncing)return;
 syncing=true;clearTimeout(timer);controls();
 syncMsg('送信待ちの記録を確認しています…');
 try{
  await paint();
  if(!navigator.locks?.request){syncMsg('このブラウザでは同期試験の排他制御を利用できません。Chromeなどで開いてください。','ng');return;}
  let later=false;
  await navigator.locks.request(lockName,{ifAvailable:true},async lock=>{
   if(!lock){syncMsg('別の画面で同期中です。記録は保存できます。後で再確認してください。','warn');later=true;return;}
   let rows=await updateRows(recoverRows);
   if(mode==='P'||mode==='F')rows=await updateRows(r=>queueRows(r,mode));
   if(mode==='manual')rows=await updateRows(retryRows);
   if(el('offline').checked){syncMsg('通信できないため、端末に記録を保持しています。','warn');await draw();return;}
   // Only rows already unknown at the start of this explicit pass may be queried.
   const unknown=new Set(mode==='auto'?[]:rows.filter(r=>r.status==='UNKNOWN').map(r=>r.id));
   let unknownResult=false,blocked=false,processed=0;
   while(!el('offline').checked){
    const claimed=await claimRow(r=>nextRow(r.filter(x=>x.status!=='UNKNOWN'||unknown.has(x.id)),Date.now(),true),claim);
    if(!claimed)break;
    const {row,previousStatus}=claimed,lookup=previousStatus==='UNKNOWN';unknown.delete(row.id);
    syncMsg(lookup?'送信結果を確認中…':(row.stage==='P'?'仮登録を実行中…':'本登録を実行中…')+' 記録操作は続けられます。');
    await draw();
    let response;
    try{response=await transport(row,lookup);}catch{response=null;}
    // A failed status query cannot turn an unknown outcome into a normal retry.
    const result=lookup?(['OFFLINE','BUSY'].includes(response?.code)?resolve(row,null,Date.now()):statusResult(row,response,Date.now())):resolve(row,response,Date.now());
    await finishRow(row,result);processed++;
    if(result.row?.status==='UNKNOWN')unknownResult=true;
    if(result.row?.status==='BLOCKED')blocked=true;
    await draw();
   }
   const data=await getAll();schedule(data.queue);
   const pending=data.queue.some(r=>['QUEUED','RETRY','HELD'].includes(r.status));
   if(el('offline').checked)syncMsg('通信できないため、記録を端末に保持しています。','warn');
   else if(unknownResult||data.queue.some(r=>r.status==='UNKNOWN'))syncMsg('送信結果が確認できません。記録は残しています。「送信状況を再確認・再試行」を押してください。','warn');
   else if(blocked||data.queue.some(r=>r.status==='BLOCKED'))syncMsg('許可されていない記録があります。記録は削除していません。','warn');
   else if(pending)syncMsg('通信に失敗した記録を保持しています。再試行予定、または保留中です。','warn');
   else syncMsg(processed?'処理が完了しました。':'今回の送信対象はありません。','ok');
  });
  if(later)timer=setTimeout(()=>pump(mode),1500);
 }catch{syncMsg('通信・保存結果を確認できません。記録は確認できるまで削除しません。再確認してください。','ng');}
 finally{syncing=false;controls();draw().catch(()=>{});}
}
const safe=validateConfig(CONFIG)&&CONFIG.version===document.querySelector('meta[name="common-core-version"]')?.content&&location.protocol==='https:'&&isSecureContext===true&&getComputedStyle(document.documentElement).getPropertyValue('--core-version').trim()===CONFIG.version;
if(safe){
 showDiag();
 el('start').onclick=()=>save('TEST_START');el('end').onclick=()=>save('TEST_END');
 el('provision').onclick=()=>pump('P');el('finalize').onclick=()=>pump('F');el('retry').onclick=()=>pump('manual');
 el('offline').onchange=()=>{if(el('offline').checked){clearTimeout(timer);syncMsg('模擬通信を停止しました。端末内の記録は保持されます。','warn');}else{syncMsg('模擬通信を再開しました。送信状況を確認します。');pump('auto');}};
 window.addEventListener('pageshow',()=>{if(ready)draw().catch(()=>{});});
 (async()=>{try{await draw();ready=true;controls();saveMsg('端末に試験記録を保存できます。','ok');syncMsg('送信を待っています。');pump('auto');}catch{saveMsg('端末の保存領域を確認できません。','ng');syncMsg('再読み込みしてください。','ng');}})();
}else{saveMsg('起動設定を確認できません。再読み込みしてください。','ng');syncMsg('起動できませんでした。','ng');}
