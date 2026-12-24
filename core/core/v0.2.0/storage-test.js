import {makeRecord,saveRecord,listRecords,probe} from './storage.js';
import {CONFIG,validateConfig} from './config.js';
const el=id=>document.getElementById(id);
const controls=['start','end','simulate','refresh','persist'];
let busy=false, safe=false;
function status(text,style=''){el('storage-status').textContent=text;el('storage-status').className='status '+style;}
function setBusy(flag){busy=flag;for(const id of controls)el(id).disabled=flag||!safe;}
function afterPaint(){return new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));}
async function readList(){
  const data=await listRecords();
  const scroll=el('history-box').scrollTop;
  const nodes=data.rows.map(({record,source})=>{
    const li=document.createElement('li');
    const left=document.createElement('span');
    const title=document.createElement('strong');title.textContent=record.action==='TEST_START'?'開始（試験）':'終了（試験）';
    const time=document.createElement('small');time.className='record-date';time.textContent=new Date(record.recordedAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'});
    left.append(title,time);
    const right=document.createElement('strong');right.textContent=source;right.className=source==='IndexedDB'?'ok':'';
    li.append(left,right);return li;
  });
  el('history').replaceChildren(...nodes);
  el('history-box').scrollTop=scroll;
  const bad=!data.normalOK||!data.emergencyOK||data.conflicts>0||data.invalid>0;
  el('count').textContent=data.rows.length+'件'+(bad?'（一部確認できません）':'');
  return !bad;
}
async function persistence(request=false){
  try{
    const s=navigator.storage;
    if(!s?.persisted){el('persistent').textContent='未対応';return;}
    let yes=await s.persisted();
    if(!yes&&request&&s.persist)yes=await s.persist();
    el('persistent').textContent=yes?'許可済み':'未許可（通常保存は可能な場合があります）';
  }catch{el('persistent').textContent='確認できません';}
}
async function check(){
  if(busy||!safe)return;
  setBusy(true);status('端末内の記録を確認しています…');
  try{
    await afterPaint();
    try{el('idb').textContent=await probe()?'OK':'確認できません';}catch{el('idb').textContent='通常保存を確認できません';}
    await persistence();
    const ok=await readList();
    status(ok&&el('idb').textContent==='OK'?'端末内の記録を確認しました。':'一部の保存領域を確認できません。',''+(ok&&el('idb').textContent==='OK'?'ok':'warn'));
  }catch{status('端末内の記録を確認できませんでした。','ng');}
  finally{setBusy(false);}
}
async function save(action){
  if(busy||!safe)return;
  // Capture the time at button press, rather than after rendering or storage.
  let record;try{record=makeRecord(action);}catch{status('試験記録を作成できませんでした。','ng');return;}
  const simulated=el('simulate').checked;
  setBusy(true);status('端末に保存しています…');el('elapsed').textContent='保存時間：計測中…';
  await afterPaint();
  const t=performance.now();
  try{
    const result=await saveRecord(record,{forceEmergency:simulated});
    el('elapsed').textContent='保存時間：'+(performance.now()-t).toFixed(1)+' ms';
    const ok=await readList().catch(()=>false);
    if(result.source==='IndexedDB')status('端末に保存しました。'+(ok?'':' 一覧の確認に失敗しました。'),ok?'ok':'warn');
    else status((simulated?'応急保存の試験：':'通常の保存ができなかったため、')+'応急保存しました。'+(ok?'':' 一覧の一部を確認できません。'),'warn');
  }catch{el('elapsed').textContent='保存時間：—';status('保存を確認できませんでした。再確認するまで押し直さないでください。','ng');}
  finally{setBusy(false);}
}
el('start').addEventListener('click',()=>save('TEST_START'));
el('end').addEventListener('click',()=>save('TEST_END'));
el('refresh').addEventListener('click',check);
el('persist').addEventListener('click',async()=>{if(busy||!safe)return;setBusy(true);try{await persistence(true);}finally{setBusy(false);}});
window.addEventListener('pageshow',e=>{if(e.persisted)check();});
safe=validateConfig(CONFIG)&&CONFIG.version===document.querySelector('meta[name="common-core-version"]')?.content&&location.protocol==='https:'&&isSecureContext===true&&getComputedStyle(document.documentElement).getPropertyValue('--core-version').trim()===CONFIG.version;
if(safe)check();else status('起動設定を確認できません。ページを再読み込みしてください。','ng');
