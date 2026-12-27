import {RELEASES} from './manifest.mjs';
import {checkPublished,checkLocal,checkHealth,checkAuth,checkMock,summarize,formatReport} from './final-check.mjs';
const $=id=>document.getElementById(id);
const gas=globalThis.REGISTER_PUBLIC_CONFIG?.gasUrl;
const fmt=()=>new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',dateStyle:'short',timeStyle:'medium'}).format(new Date())+'（日本時間）';
const apiFetch=(url,options)=>fetch(url,options);
let busy=false,authCalls=0;
const env={crypto:globalThis.crypto,isSecureContext:globalThis.isSecureContext,navigator:globalThis.navigator,get indexedDB(){return globalThis.indexedDB},get localStorage(){return globalThis.localStorage},fetch:(url,opts)=>{authCalls++;return apiFetch(url,opts)}};
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n};
function tagClass(status){return 'tag '+(status==='OK'?'good':status==='NG'?'fail':'warn')}
for(const r of RELEASES){
 const n=el('div',undefined,'ledger-row'),left=el('div'),a=el('a',r.id+'　'+r.title);
 a.href='../'+r.route+(r.id==='C13-7'?'?v=0971':r.id==='C13-8'?'?v=098':'');
 left.append(a,el('p','Ver.'+r.version));
 n.append(left,el('span',r.id==='C13-7'?'1台で確認／2台は未確認':'確認報告済み',r.id==='C13-7'?'tag warn':'tag good'));
 $('releases').append(n);
}
function render(groups){
 const s=summarize(groups);$('ok').textContent=s.ok;$('ng').textContent=s.ng;$('pending').textContent=s.pending;
 $('summary').textContent=s.ok+'/'+s.total+' OK ／ NG '+s.ng+' ／ 未確認 '+s.pending;
 $('results').hidden=false;$('groups').replaceChildren();
 for(const g of groups){
  const d=el('details');d.open=g.rows.some(x=>x.status!=='OK');
  d.append(el('summary',g.label+'　'+g.rows.filter(x=>x.status==='OK').length+'/'+g.rows.length+' OK'));
  for(const r of g.rows){
   const row=el('div',undefined,'group-row');
   row.append(el('strong',r.id+'　'+r.label),el('span',r.status,tagClass(r.status)),el('p',r.detail));
   if(r.files?.length){const list=el('ul');for(const f of r.files)list.append(el('li',f.path+'：'+f.detail));row.append(list)}
   d.append(row);
  }
  $('groups').append(d);
 }
 $('report').value=formatReport(groups,fmt(),authCalls);
 $('final-state').textContent=s.allOK?'診断OK':s.ng?'要確認':'未確認あり';$('final-state').className=tagClass(s.allOK?'OK':s.ng?'NG':'未確認');
 return s;
}
async function run(){
 if(busy)return;busy=true;authCalls=0;$('run').disabled=true;$('copy').disabled=true;$('copy-status').textContent='';
 $('results').hidden=true;$('ok').textContent=$('ng').textContent=$('pending').textContent='—';
 $('state').className='status';$('state').textContent='公開ファイルと認証・通信の状態を確認中…';
 $('summary').textContent='診断中';$('progress').textContent='公開ファイル：取得中…';$('meter').value=0;$('elapsed').textContent='';$('final-state').textContent='診断中';$('final-state').className='tag';
 const t=performance.now();await new Promise(r=>setTimeout(r,80));
 try{
  // Auth is started immediately so the five-minute trial session is not consumed by file checks.
  const online=navigator.onLine!==false;
  const results=await Promise.all([
   checkPublished({base:location.href,fetcher:apiFetch,crypt:env.crypto,online,progress:(done,total)=>{$('meter').max=total;$('meter').value=done;$('progress').textContent='公開ファイル：'+done+'/'+total+' 確認処理済み'}}),
   checkLocal({env,gasUrl:gas}),
   checkAuth({env,gasUrl:gas}),
   checkHealth({storage:{getItem:k=>env.localStorage.getItem(k)},auth:gas,fetcher:apiFetch,online}),
   checkMock(env.crypto)
  ]);
  const groups=[{label:'公開ファイル（実測）',rows:results[0]},{label:'端末・認証表示（実測）',rows:results[1]},{label:'認証GAS・専用GAS（実通信）',rows:[results[2],...results[3]]},{label:'権限判定・端末表示（模擬）',rows:results[4]}];
  const s=render(groups);
  $('state').textContent=s.allOK?'最終診断OK。今回確認した項目はすべて正常です。':s.ng?'確認が必要な項目があります。結果の詳細を確認してください。':'未確認の項目があります。認証・接続状態を確認して再診断してください。';
  $('state').className='status '+(s.allOK?'ok':'bad');
  if(!online)$('progress').textContent='公開ファイル：オフラインのため未確認';
  else if($('meter').value===0)$('progress').textContent='公開ファイル：未確認（端末の計算機能等を確認）';
 }catch{
  $('state').textContent='診断を完了できませんでした。画面を開き直して再実行してください。';$('state').className='status bad';
  $('final-state').textContent='未確認';$('final-state').className='tag warn';
 }finally{
  $('elapsed').textContent='診断時間 '+((performance.now()-t)/1000).toFixed(2)+' 秒 ／ 認証GASリクエスト '+authCalls+' 回';
  busy=false;$('run').disabled=false;$('copy').disabled=$('results').hidden;
 }
}
$('run').onclick=run;
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('report').value);$('copy-status').textContent='コピーしました。チャットに貼り付けて報告してください。'}catch{$('report').focus();$('report').select();$('copy-status').textContent='結果を選択しました。コピーしてください。'}};
