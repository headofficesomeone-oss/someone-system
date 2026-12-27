// C13-7 standalone policy model. No authentication, network or persistent writes.
export function model(){
 const rows=[],latest=new Map(),distinct=new Set();let rev=0;
 const key=(a,b)=>[a,b].sort().join('|');
 const near=(a,b)=>a&&b&&a.id!==b.id&&a.actor===b.actor&&a.app===b.app&&a.device!==b.device&&a.kind===b.kind&&Math.abs(a.at-b.at)<=120000&&a.state!=='VOID'&&b.state!=='VOID'&&!distinct.has(key(a.id,b.id));
 const review=x=>[...latest.values()].some(y=>near(x,y));
 const same=(x,y)=>x&&y&&['id','actor','app','device','kind','at'].every(k=>x[k]===y[k]);
 const push=x=>{rows.push({...x});latest.set(x.id,{...x});rev++};
 const allowed=d=>d.active&&d.submit;
 function send(d,r,phase){
  if(!allowed(d))return d.active?'OFFLINE_DENIED':'SESSION_DENIED';
  if(d.actor!==r.actor||d.device!==r.device)return 'SYNC_DENIED';
  const p=latest.get(r.id);
  if(p&&!same(p,r))return 'SYNC_CONFLICT';
  if(p&&(p.state!=='PROVISIONAL'||phase==='PROVISIONAL'))return p.state;
  if(phase==='FINAL'&&review(r))return 'SYNC_REVIEW';
  if([...latest.values()].some(x=>x.id!==r.id&&x.actor===r.actor&&x.app===r.app&&x.device===r.device&&x.kind===r.kind&&x.at===r.at))return 'SYNC_CONFLICT';
  push({...r,state:phase});return phase;
 }
 function list(d){
  if(!allowed(d)||!d.view)return null;
  return {rev,records:[...latest.values()].filter(x=>x.actor===d.actor&&(d.primary||x.device===d.device)).map(x=>({...x,review:review(x),canFinalize:d.primary&&x.state==='PROVISIONAL'&&!review(x)}))};
 }
 function resolve(d,v,a,b,decision){
  if(!allowed(d)||!d.view||!d.primary||!d.edit)return 'SYNC_DENIED';
  if(rev!==v)return 'SYNC_STALE';
  const x=latest.get(a),y=latest.get(b);
  if(!near(x,y)||x.actor!==d.actor||x.state!=='PROVISIONAL'||decision==='DISTINCT'&&x.at===y.at)return 'SYNC_STATE';
  if(decision==='DISTINCT'){distinct.add(key(a,b));push({...x});}else push({...x,state:'VOID'});
  return 'RESOLVE_OK';
 }
 function merge(d,v,id){
  if(!allowed(d)||!d.view||!d.primary)return 'SYNC_DENIED';
  if(v!==rev)return 'SYNC_STALE';
  const x=latest.get(id);if(!x||x.actor!==d.actor||x.state!=='PROVISIONAL')return 'SYNC_STATE';
  if(review(x))return 'SYNC_REVIEW';
  push({...x,state:'FINAL'});return 'MERGE_OK';
 }
 return {send,list,resolve,merge,rows};
}
export function runDiagnostics(){
 const out=[];
 const test=(name,fn)=>{try{out.push({name,ok:fn()===true})}catch{out.push({name,ok:false})}};
 const a={actor:'TEST002',device:'A',active:true,submit:true,view:true,edit:true,primary:true},b={...a,device:'B',primary:false};
 const r={id:'A1',actor:a.actor,device:a.device,app:'ACTION',kind:'SUPPORT',at:1000000},s={...r,id:'B1',device:'B'};
 const pair=(other=s)=>{const m=model();m.send(a,r,'PROVISIONAL');m.send(b,other,'PROVISIONAL');return m};
 test('同じIDの仮保存を再送しても履歴を増やさない',()=>{const m=model();return m.send(a,r,'PROVISIONAL')==='PROVISIONAL'&&m.send(a,r,'PROVISIONAL')==='PROVISIONAL'&&m.rows.length===1});
 test('同一端末・同時刻・別IDの二重登録を拒否',()=>{const m=model();m.send(a,r,'PROVISIONAL');return m.send(a,{...r,id:'A2'},'PROVISIONAL')==='SYNC_CONFLICT'&&m.rows.length===1});
 test('主端末から本人の2台分を確認',()=>pair().list(a).records.length===2);
 test('追加端末は自端末の記録だけを確認',()=>{const l=pair().list(b);return l.records.length===1&&l.records[0].id===s.id&&!l.records[0].canFinalize});
 test('別端末の同時刻記録は重複疑い',()=>pair().list(a).records.every(x=>x.review));
 test('重複疑いがあるまま本保存できない',()=>{const m=pair();return m.send(a,r,'FINAL')==='SYNC_REVIEW'&&m.merge(a,m.list(a).rev,r.id)==='SYNC_REVIEW'});
 test('同時刻の2記録を両方残すことはできない',()=>{const m=pair();return m.resolve(a,m.list(a).rev,r.id,s.id,'DISTINCT')==='SYNC_STATE'});
 test('追加端末による重複訂正・統合は拒否',()=>{const m=pair();return m.resolve(b,m.list(b).rev,s.id,r.id,'VOID')==='SYNC_DENIED'&&m.merge(b,m.list(b).rev,r.id)==='SYNC_DENIED'});
 test('主端末でも編集権限がなければ訂正不可',()=>{const m=pair();return m.resolve({...a,edit:false},m.list(a).rev,s.id,r.id,'VOID')==='SYNC_DENIED'});
 test('重複除外は履歴を残す',()=>{const m=pair();return m.resolve(a,m.list(a).rev,s.id,r.id,'VOID')==='RESOLVE_OK'&&m.rows.length===3&&m.rows[1].state==='PROVISIONAL'&&m.rows[2].state==='VOID'});
 test('重複除外後、主端末で残す記録を確定',()=>{const m=pair();m.resolve(a,m.list(a).rev,s.id,r.id,'VOID');return m.merge(a,m.list(a).rev,r.id)==='MERGE_OK'&&m.send(a,r,'FINAL')==='FINAL'&&m.rows.length===4});
 test('追加端末は本保存・除外応答でのみ端末記録を除去',()=>{const m=pair();let retained=true;const ack=(phase,state)=>{if(phase==='FINAL'&&['FINAL','VOID'].includes(state))retained=false};ack('PROVISIONAL',m.send(b,s,'PROVISIONAL'));if(!retained)return false;m.resolve(a,m.list(a).rev,s.id,r.id,'VOID');if(!retained)return false;ack('FINAL',m.send(b,s,'FINAL'));return !retained});
 test('異なる時刻の行動は訂正で両方残せる',()=>{const q={...s,at:s.at+60000},m=pair(q);return m.resolve(a,m.list(a).rev,s.id,r.id,'DISTINCT')==='RESOLVE_OK'&&m.list(a).records.every(x=>!x.review)});
 test('2分を超える別端末の記録は重複疑いなし',()=>pair({...s,at:s.at+120001}).list(a).records.every(x=>!x.review));
 test('本保存済み記録は除外不可',()=>{const m=model();m.send(a,r,'FINAL');m.send(b,s,'PROVISIONAL');return m.resolve(a,m.list(a).rev,r.id,s.id,'VOID')==='SYNC_STATE'});
 test('古い一覧による更新を拒否',()=>{const m=pair();const previous=m.list(a).rev;m.send(a,{...r,id:'A3',at:r.at+500000},'PROVISIONAL');return m.resolve(a,previous,s.id,r.id,'VOID')==='SYNC_STALE'});
 test('権限が明示拒否・停止なら記録を送信しない',()=>{const m=model();return m.send({...a,submit:false},r,'PROVISIONAL')==='OFFLINE_DENIED'&&m.send({...a,active:false},r,'PROVISIONAL')==='SESSION_DENIED'&&m.rows.length===0});
 test('権限復旧後、同じ記録を送信できる',()=>{const m=model();m.send({...a,submit:false},r,'PROVISIONAL');return m.send(a,r,'PROVISIONAL')==='PROVISIONAL'&&m.rows.length===1});
 test('別職員・別端末の記録を送信できない',()=>{const m=model();return m.send(b,r,'PROVISIONAL')==='SYNC_DENIED'&&m.send({...a,actor:'TEST003'},r,'PROVISIONAL')==='SYNC_DENIED'&&m.rows.length===0});
 test('本保存の再送でも記録は増えない・仮保存に戻らない',()=>{const m=model();return m.send(a,r,'FINAL')==='FINAL'&&m.send(a,r,'FINAL')==='FINAL'&&m.send(a,r,'PROVISIONAL')==='FINAL'&&m.rows.length===1});
 return out;
}
if(typeof document!=='undefined'){
 const button=document.getElementById('diagnose'),summary=document.getElementById('diagSummary'),host=document.getElementById('diagResults');
 button.onclick=()=>{const cases=runDiagnostics(),n=cases.filter(x=>x.ok).length;summary.textContent=n+'/'+cases.length+' OK ／ NG '+(cases.length-n)+'（模擬）';summary.className=n===cases.length?'ok':'bad';host.replaceChildren();for(const c of cases){const p=document.createElement('p'),label=document.createElement('span'),result=document.createElement('strong');label.textContent=c.name;result.textContent=c.ok?'OK':'NG';result.className=c.ok?'ok':'bad';p.append(label,result);host.append(p)}};
}
