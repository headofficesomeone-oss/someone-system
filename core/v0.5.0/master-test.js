import {CONFIG,validateConfig} from './config.js';
import {response,changeServer,localView} from './master.js';
import {initialize,read,editServer,countRequest,commitResponse,confirmReceipt} from './master-db.js';
import {diagnostics} from './master-diagnostics.js';
const el=id=>document.getElementById(id);
const controls=['departure','break','refresh','schedule','catalog','cancel','restore','edit','auth','offline','corrupt'];
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const paint=()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,0)));
let ready=false,busy=false,view='schedule',last=null,method='—',seq=0;
function message(s,kind=''){el('msg').textContent=s;el('msg').className='status '+kind;}
function enable(){for(const id of controls)el(id).disabled=!ready||busy&&['departure','break','refresh','cancel','restore','edit','auth','corrupt'].includes(id);}
function render(s){
 if(!s)return;last=s;
 el('local-version').textContent=s.cache?'Ver.'+s.cache.version:'未取得';
 el('server-version').textContent='Ver.'+s.server.current.version;el('method').textContent=method;
 el('receipt').textContent=(s.server.receipt?'Ver.'+s.server.receipt:'未確認')+(s.pending?'（受領確認待ちあり）':'');
 el('calls').textContent=s.calls+'回';el('permission').textContent='模擬サーバーの取得権限：'+(s.server.allowed?'許可':'拒否');
 el('view-title').textContent=(view==='schedule'?'週間予定':'業務区分')+'（試験）';
 const rows=s.blocked?null:localView(s.cache,view,Date.now());
 el('view-status').textContent=s.blocked?'取得権限がないため、表示できません。':rows===null?'有効な取得情報がありません。情報を取得してください。':rows.length+'件（端末内 Ver.'+s.cache.version+'）';
 el('rows').replaceChildren(...(rows||[]).map(x=>{const li=document.createElement('li'),a=document.createElement('span'),b=document.createElement('strong');a.textContent=x.label;b.textContent=x.state==='ACTIVE'?'有効':'取消';b.className=x.state==='ACTIVE'?'ok':'cancelled';li.append(a,b);return li;}));
}
async function draw(){const n=++seq,s=await read();if(n===seq)render(s);}
async function refresh(){
 if(!ready||busy)return;busy=true;enable();
 message('情報を取得しています… 端末内の画面は引き続き閲覧できます。');
 try{
  await paint();
  if(el('offline').checked){message('通信できないため、前回の有効な情報を表示します。','warn');return;}
  const before=await countRequest();
  render(before);
  await delay(1000);
  if(el('offline').checked){message('通信できないため、前回の有効な情報を表示します。','warn');return;}
  let r=response(before.server,before.cache?.version||0,Date.now());
  if(el('corrupt').checked){el('corrupt').checked=false;r={...r,scope:'INVALID'};}
  const b=await commitResponse(before,r,Date.now());
  if(!b){method='取得拒否';message('情報を取得する権限がありません。端末内の試験情報の表示を停止しました。','warn');return;}
  method=({FULL:'全件取得',DELTA:'差分取得',UNCHANGED:'変更なし（版確認のみ）'})[r.kind];
  try{await confirmReceipt(b.version);message(r.kind==='UNCHANGED'?'変更はありません。現在の情報を引き続き使用します。':'情報の更新が完了しました。','ok');}
  catch{message('情報は保存しましたが、更新確認の送信状況を確認できません。再取得してください。','warn');}
 }catch{message('情報を更新できませんでした。前回の有効な情報を保持しています。','ng');}
 finally{try{await draw();}catch{message('端末の保存状況を確認できません。','ng');}busy=false;enable();}
}
async function change(action){
 if(!ready||busy)return;busy=true;enable();
 try{await editServer(s=>action==='AUTH'?{...s,allowed:!s.allowed}:changeServer(s,action,Date.now()));await draw();message('模擬サーバーの情報を変更しました。次の情報取得時に反映します。','warn');}
 catch{message('模擬設定を変更できませんでした。','ng');}
 finally{busy=false;enable();}
}
function diag(){const rows=diagnostics();el('summary').textContent=rows.filter(x=>x.ok).length+' / '+rows.length+' 項目 OK';el('results').replaceChildren(...rows.map(x=>{const li=document.createElement('li'),a=document.createElement('span'),b=document.createElement('strong');a.textContent=x.label;b.textContent=x.ok?'OK':'NG';b.className=x.ok?'ok':'ng';li.append(a,b);return li;}));}
const safe=validateConfig(CONFIG)&&CONFIG.version===document.querySelector('meta[name="common-core-version"]')?.content&&location.protocol==='https:'&&isSecureContext===true&&getComputedStyle(document.documentElement).getPropertyValue('--core-version').trim()===CONFIG.version;
if(safe){
 diag();for(const id of ['departure','break','refresh'])el(id).onclick=refresh;
 for(const id of ['catalog','schedule'])el(id).onclick=()=>{view=id;draw().catch(()=>message('端末内の情報を確認できません。','ng'));};
 for(const [id,action] of [['cancel','CANCEL'],['restore','RESTORE'],['edit','CATALOG'],['auth','AUTH']])el(id).onclick=()=>change(action);
 window.addEventListener('pageshow',()=>{if(ready)draw().catch(()=>{});});document.addEventListener('visibilitychange',()=>{if(ready&&!document.hidden)draw().catch(()=>{});});
 setInterval(()=>{if(ready&&!document.hidden&&last?.cache&&Date.now()>=last.cache.validUntil)render(last);},2000);
 (async()=>{try{await initialize();await draw();ready=true;enable();message('端末内の情報を確認しました。必要なときに情報を取得してください。','ok');}catch{message('端末の保存領域を確認できません。再読み込みしてください。','ng');}})();
}else message('起動設定を確認できません。再読み込みしてください。','ng');
