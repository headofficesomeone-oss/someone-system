import {SUITES,runSuite,summarize,repeatCancelCheck,VERSION} from './diagnostics.mjs';
import {browserChecks,capabilities} from './browser-probe.mjs';
const $=id=>document.getElementById(id);
const text=(tag,content,cls)=>{const el=document.createElement(tag);el.textContent=content;if(cls)el.className=cls;return el};
let running=false,report='';
const statusCls=s=>s==='OK'?'ok':s==='NG'?'ng':'warn';
function render(g){
 const details=document.createElement('details'),title=text('summary',g.id+'　'+g.title);
 const c=summarize([g]);
 title.append(text('small',g.results?c.ok+' / '+c.total+' OK'+(c.ng?'　NG '+c.ng:''):'未確認 '+c.unknown, c.ng?'ng':c.unknown?'warn':'ok'));
 details.append(title);
 if(g.results){const list=document.createElement('ul');for(const r of g.results){const li=text('li',r.label);li.append(text('strong',r.status,'result '+statusCls(r.status)));list.append(li)}details.append(list)}
 else details.append(text('p',g.note,'warn'));
 if(c.ng||c.unknown)details.open=true;
 $('groups').append(details);
}
function showCaps(){const parent=$('capabilities');parent.replaceChildren();for(const x of capabilities()){parent.append(text('dt',x.label),text('dd',x.value))}}
async function run(){
 if(running)return;
 running=true;report='';$('report-text')?.remove();$('run').disabled=true;$('copy').disabled=true;$('copy-message').textContent='';$('groups').replaceChildren();$('status').className='status';$('status').textContent='診断中です。端末の保存状態と試験コードを確認しています…';$('summary').textContent='診断中';$('elapsed').textContent='—';$('pending').firstElementChild.textContent='予定の連続取消時の版番号：診断中';
 showCaps();
 // Allow the status message to paint before running checks.
 await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 const start=performance.now(),groups=[];
 try {
   const b=await browserChecks();groups.push(b);render(b);
   for(const suite of SUITES){$('status').textContent=suite.id+'　'+suite.title+'を診断しています…';const g=await runSuite(suite);groups.push(g);render(g)}
   const pending=await repeatCancelCheck();
   $('pending').firstElementChild.textContent=pending.label+'：'+(pending.status==='NG'?'要修正（既知の課題）':pending.status);
   $('pending').firstElementChild.className=statusCls(pending.status);
   const c=summarize(groups),duration=((performance.now()-start)/1000).toFixed(2)+' 秒';
   $('summary').textContent=c.ok+' / '+c.total+' OK　NG '+c.ng+'　未確認 '+c.unknown;
   $('elapsed').textContent=duration;
   $('status').textContent=c.ng||c.unknown?'診断完了：確認が必要な項目があります。':pending.status!=='OK'?'自動診断は完了しました。次工程の既知課題は残っています。':'自動診断の対象項目はすべてOKです。';
   $('status').className='status '+(c.ng?'ng':c.unknown||pending.status!=='OK'?'warn':'ok');
   report=['COMMON_CORE C12-8 Ver.'+VERSION,'自動診断 '+c.ok+'/'+c.total+' OK / NG '+c.ng+' / 未確認 '+c.unknown,'診断時間 '+duration,...groups.flatMap(g=>[g.id+' '+g.title+': '+(g.results?summarize([g]).ok+'/'+g.expected+' OK':'未確認 '+g.expected),...(g.results??[]).filter(r=>r.status!=='OK').map(r=>'  '+r.status+' '+r.label)]),'次工程：'+pending.label+' '+pending.status,'実認証・業務サーバー・端末間連携は未試験'].join('\n');
   $('copy').disabled=false;
 } catch{
   $('status').className='status ng';$('status').textContent='診断を完了できませんでした。再実行してください。';$('summary').textContent='一部未確認';
 } finally {running=false;$('run').disabled=false}
}
$('run').addEventListener('click',run);
$('copy').addEventListener('click',async()=>{
 if(!report)return;
 try{await navigator.clipboard.writeText(report);$('copy-message').textContent='診断結果をコピーしました。'}
 catch{$('copy-message').textContent='コピーできませんでした。下の診断結果を選択してコピーしてください。';const old=$('report-text');if(old)old.remove();const p=text('pre',report);p.id='report-text';p.style.whiteSpace='pre-wrap';$('copy-message').after(p)}
});
run();
