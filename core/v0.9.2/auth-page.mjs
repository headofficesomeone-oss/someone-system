import {createTrialAuthConnector,APPS,REASONS,MESSAGES} from './auth-connector.mjs';
const $=id=>document.getElementById(id);
const gateway=createTrialAuthConnector({gasUrl:globalThis.REGISTER_PUBLIC_CONFIG?.gasUrl});
const labels={PORTAL:'ポータル',TRAINING:'研修・任命',KINTAI:'勤怠',ACTION:'行動記録',SHIFT:'シフト',SERVICE_RECORD:'支援記録',EXPENSE:'経費',VEHICLE:'車両',PAYROLL:'給与',MASTER:'マスター',OPEN:'起動',VIEW:'閲覧',SUBMIT:'入力・提出',EDIT:'修正',APPROVE:'承認',ISSUE:'発行',ASSIGN:'依頼',CLOCK:'打刻',MANAGE:'管理',REVIEW:'確認'};
let generation=0,busy=false,lastStaff='',expiryTimer;
const fmt=t=>new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',dateStyle:'short',timeStyle:'medium'}).format(t)+'（日本時間）';
function options(id,values,selected){const n=$(id);n.replaceChildren();for(const v of values){const o=document.createElement('option');o.value=v;o.textContent=labels[v];n.append(o)}if(values.includes(selected))n.value=selected;}
function invalidate(){generation++;$('result').className='result';$('result').textContent='照合結果はここに表示されます。';$('detail').textContent='';$('elapsed').textContent='—'}
function display(){
 clearTimeout(expiryTimer);let v;
 try{v=gateway.getDisplay();$('staff').textContent=v.staffId;$('expiry').textContent=fmt(v.expires);$('status').textContent='前回の認証表示（現在の状態は未照合）';$('status').className='status';
  if(!$('target').value||lastStaff&&$('target').value===lastStaff)$('target').value=v.staffId;
  lastStaff=v.staffId;
  expiryTimer=setTimeout(()=>{invalidate();display()},Math.max(50,Math.min(2147483647,v.expires-Date.now()+10)));
 }catch(e){$('status').textContent=e.message||MESSAGES.AUTH_REQUIRED;$('status').className='status bad';$('staff').textContent='—';$('expiry').textContent='—'}
 $('check').disabled=busy||!v||navigator.onLine===false;
 if(navigator.onLine===false){$('status').textContent=v?'オフラインです。前回の認証表示のみ。':MESSAGES.OFFLINE;$('status').className='status bad'}
}
options('app',Object.keys(APPS),'TRAINING');options('action',APPS[$('app').value],'VIEW');
$('app').addEventListener('change',()=>{options('action',APPS[$('app').value]);invalidate()});
$('action').addEventListener('change',invalidate);$('target').addEventListener('input',invalidate);
function refresh(){invalidate();display()}
$('refresh').addEventListener('click',refresh);
window.addEventListener('storage',e=>{if(e.key==='samuwan_c5a_trial_display_v101'||e.key===null)refresh()});
window.addEventListener('pageshow',refresh);window.addEventListener('online',refresh);window.addEventListener('offline',refresh);
document.addEventListener('visibilitychange',()=>{invalidate();if(!document.hidden)display()});
$('check').addEventListener('click',async()=>{
 if(busy)return;invalidate();const epoch=generation;busy=true;
 for(const id of ['check','app','action','target','refresh'])$(id).disabled=true;
 $('result').textContent='サーバーと照合しています…';
 await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 const start=performance.now();
 try{
  const r=await gateway.checkTrial({app:$('app').value,action:$('action').value,target:$('target').value.trim().toUpperCase()});
  if(epoch!==generation)return;
  $('result').className='result '+(r.allowed?'ok':'bad');$('result').textContent=r.allowed?'許可（試験）':'拒否（試験）';
  $('detail').textContent=(REASONS[r.reason]||'判定結果')+' ／ '+(r.mode==='DEVELOPMENT'?'開発':r.mode==='PRODUCTION'?'本番相当':'試験対象確認')+' ／ '+r.staffId+' → '+r.target+' ／ 業務データ書込なし';
 }catch(e){if(epoch===generation){$('result').className='result bad';$('result').textContent='照合できませんでした';$('detail').textContent=e.message||MESSAGES.SERVER_ERROR}}
 finally{if(epoch===generation)$('elapsed').textContent=((performance.now()-start)/1000).toFixed(2)+' 秒（署名・通信）';busy=false;for(const id of ['app','action','target','refresh'])$(id).disabled=false;display()}
});
display();
