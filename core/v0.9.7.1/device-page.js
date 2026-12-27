'use strict';
(()=>{
 const $=id=>document.getElementById(id),gas=window.REGISTER_PUBLIC_CONFIG?.gasUrl;
 const actions={KINTAI:'CLOCK',ACTION:'SUBMIT'},kinds={KINTAI:{CLOCK_IN:'出勤開始',BREAK_START:'休憩開始',CLOCK_OUT:'退勤'},ACTION:{MOVE:'移動開始',SUPPORT:'支援開始',OFFICE:'事務開始'}};
 const bytes=s=>new TextEncoder().encode(s),hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join(''),digest=async s=>hex(await crypto.subtle.digest('SHA-256',bytes(s))),random=()=>hex(crypto.getRandomValues(new Uint8Array(32)).buffer),valid=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 const time=t=>new Date(t).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'});
 const toInput=t=>new Date(t+9*3600000).toISOString().slice(0,19);
 const nextTrialTime=(at,now)=>Math.min(at+60000,Math.floor(now/1000)*1000);
 let db=null,busy=false,records=[],snapshot=null;
 function message(id,t,bad=false){$(id).textContent=t;$(id).className=bad?'bad':'ok'}
 function cached(requireActive=true){let v;try{v=JSON.parse(localStorage.getItem('samuwan_c5a_trial_display_v101'))}catch(_){}
  if(!v||v.v!==1||v.gas!==gas||!valid(v.ref)||!valid(v.fp)||!/^TEST[0-9]{3,6}$/.test(v.staffId)||!Number.isSafeInteger(v.expires)||requireActive&&Date.now()>=v.expires)throw Error('同じブラウザーで自動認証試験を行ってください。');return v;
 }
 const readKey=()=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('端末鍵の読込が完了しません。')),4000),ok=x=>{clearTimeout(timer);resolve(x)},bad=e=>{clearTimeout(timer);reject(e)};const r=indexedDB.open('samuwan_c4b_device_register_v100',1);r.onupgradeneeded=()=>r.transaction.abort();r.onerror=r.onblocked=()=>bad(Error('端末鍵を読み込めません。'));r.onsuccess=()=>{const d=r.result;try{const t=d.transaction('trial_keys','readonly'),q=t.objectStore('trial_keys').get('current');t.oncomplete=()=>{d.close();ok(q.result)};t.onerror=t.onabort=()=>{d.close();bad(Error('端末鍵を読み込めません。'))}}catch(e){d.close();bad(e)}}});
 function open(){return new Promise((resolve,reject)=>{const r=indexedDB.open('samuwan_core_c137_device_v097',1);r.onupgradeneeded=()=>r.result.createObjectStore('items',{keyPath:'id'});r.onsuccess=()=>resolve(r.result);r.onerror=r.onblocked=()=>reject(Error('端末内ストレージを開けません。'))})}
 function getAll(){return new Promise((resolve,reject)=>{const t=db.transaction('items','readonly'),q=t.objectStore('items').getAll();t.oncomplete=()=>resolve(q.result);t.onerror=t.onabort=()=>reject(Error('読取に失敗しました。'))})}
 function put(v,add=false){return new Promise((resolve,reject)=>{const t=db.transaction('items','readwrite'),s=t.objectStore('items');if(add)s.add(v);else s.put(v);t.oncomplete=()=>resolve();t.onerror=t.onabort=()=>reject(Error('端末保存に失敗しました。記録を再確認してください。'))})}
 function deleteRecord(id){return new Promise((resolve,reject)=>{const t=db.transaction('items','readwrite');const store=t.objectStore('items'),q=store.get(id);q.onsuccess=()=>{const x=q.result;if(!x||x.attempted||x.uploadState){t.abort();return}store.delete(id)};t.oncomplete=()=>resolve();t.onerror=t.onabort=()=>reject(Error('削除結果を確認できません。'))})}
 function authDisplay(){try{const v=cached(false);$('authState').textContent='前回の認証表示：'+v.staffId+' ／ '+(Date.now()<v.expires?'照合期限内（現在の状態は未確認）':'期限切れ')}catch(_){$('authState').textContent='認証情報なし：先に自動認証試験を行ってください。'}}
 function net(){$('network').textContent=navigator.onLine?'ネットワーク接続あり（サーバー未確認）':'オフライン';authDisplay()}
 function setKinds(){const app=$('app').value;$('kind').replaceChildren();for(const [k,v] of Object.entries(kinds[app])){const o=document.createElement('option');o.value=k;o.textContent=v;$('kind').append(o)}}
 function lock(b){busy=b;for(const id of ['app','kind','at','save','mergeApp','mergeDate','syncList'])$(id).disabled=b||!db;for(const x of $('records').querySelectorAll('button'))x.disabled=b||x.dataset.noDelete==='true';mergeButton()}
 function render(){const host=$('records');host.replaceChildren();$('count').textContent=records.length+'件（端末内）';for(const r of records){const box=document.createElement('div');box.className='entry';const name=document.createElement('strong');name.textContent=kinds[r.app]?.[r.kind]||'不明な試験コード';const at=document.createElement('p');at.textContent=time(r.at)+' ／ '+(r.owner+' ／ '+r.id.slice(0,8));const status=document.createElement('p');status.textContent=r.uploadState==='VOID'?'重複除外済み・端末保持（本保存・状態確認で再確認）':r.uploadState==='FINAL'?'本保存済み・端末保持（本保存・状態確認で再確認）':r.uploadState==='PROVISIONAL'?'仮保存済み・端末保持':r.attempted?'送信結果未確認（再送可能）':'未送信';const del=document.createElement('button');del.className='secondary';del.textContent='未送信記録を削除';del.dataset.noDelete=String(!!r.attempted||!!r.uploadState);del.onclick=()=>remove(r);const send=document.createElement('button');send.textContent=r.uploadState?'同じ記録を仮再送':'仮保存';send.onclick=()=>sync('PROVISIONAL',r.id);const fin=document.createElement('button');fin.className='secondary';fin.textContent='本保存・状態確認';fin.onclick=()=>sync('FINAL',r.id);fin.dataset.noDelete=String(day(r.at)>=day(Date.now()));box.append(name,at,status,send,fin,del);
 if(r.attempted&&!r.uploadState&&!r.digest){const check=document.createElement('button');check.className='secondary';check.textContent='重複記録を確認';check.onclick=()=>checkDuplicate(r);box.append(check)}host.append(box)}lock(busy)}
 async function reload(){const all=await getAll();records=all.filter(x=>x.type==='draft').sort((a,b)=>b.at-a.at);render();
 const archives=all.filter(x=>x.type==='duplicate_archive').sort((a,b)=>b.archivedAt-a.archivedAt);$('archiveSummary').textContent='照合済み重複試験記録（'+archives.length+'件・端末内の履歴）';const host=$('archives');host.replaceChildren();
 for(const r of archives){const box=document.createElement('div');box.className='entry';const a=document.createElement('strong');a.textContent=kinds[r.app]?.[r.kind]+' ／ '+time(r.at);const b=document.createElement('p');b.textContent=r.owner+' ／ 元の記録 '+r.id.slice(0,8)+' ／ 同時刻の登録済み記録 '+r.matchedId.slice(0,8)+'（照合時：'+(r.matchedState==='FINAL'?'本保存':'仮保存')+'）';box.append(a,b);host.append(box)}
 }
 async function request(op,data){
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(gas||''))throw Error('GAS接続設定を確認してください。');
  const rid=random(),ctl=new AbortController();let timer;
  try{
   return await Promise.race([(async()=>{const r=await fetch(gas,{method:'POST',body:new URLSearchParams({mode:'c6a_'+op+'_json',requestId:rid,...data}),mode:'cors',credentials:'omit',redirect:'follow',referrerPolicy:'no-referrer',signal:ctl.signal});if(!r.ok||!/^application\/json(?:\s*;|$)/i.test(r.headers.get('content-type')||''))throw Error('サーバー応答を確認できません。');const x=await r.json();if(x.requestId!==rid||x.operation!==op||x.version!=='1.0.0')throw Error('照合応答不正');return x})(),new Promise((_,reject)=>{timer=setTimeout(()=>{reject(Error('通信がタイムアウトしました。記録は保持します。'));ctl.abort()},30000)})]);
  }catch(e){if(e instanceof TypeError)throw Error('通信結果を確認できません。再送してください。');throw e}finally{clearTimeout(timer)}
 }
 async function signed(app,q,expected){
  if(!navigator.onLine)throw Error('通信できません。記録は端末に保持します。');const v=cached();if(expected&&(v.staffId!==expected.staffId||v.fp!==expected.fp||v.ref!==expected.ref))throw Error('認証情報が変わりました。');const key=await readKey();
  if(!key||!key.privateKey||key.privateKey.extractable!==false||key.privateKey.type!=='private'||key.privateKey.algorithm?.name!=='RSASSA-PKCS1-v1_5'||key.privateKey.algorithm?.modulusLength!==2048||key.privateKey.algorithm?.hash?.name!=='SHA-256'||!key.privateKey.usages.includes('sign')||typeof key.n!=='string'||!/^[-_A-Za-z0-9]{342}$/.test(key.n))throw Error('登録済み端末鍵がありません。');
  const fp=await digest('C4A_RSA2048_E65537:'+key.n);if(fp!==v.fp)throw Error('端末鍵が一致しません。');
  const action=actions[app],target=v.staffId,offline=JSON.stringify(q);const sameSession=()=>{const n=cached();if(n.ref!==v.ref||n.fp!==v.fp||n.staffId!==v.staffId||n.expires!==v.expires)throw Error('認証状態が変わりました。記録は保持します。')};sameSession();
  const p=await request('start',{modulus:key.n,ref:v.ref,app,action,target,offline});if(!p||p.code!=='CHALLENGE')throw Error(p?.code==='LIMIT'?'短時間に照合が集中しました。2分ほど待って再試行してください。':errorMessage(p?.code,p?.reason));if(!valid(p.tx)||!valid(p.challenge)||p.fingerprint!==fp||!Number.isSafeInteger(p.expires)||p.expires<=Date.now())throw Error('照合応答が不正です。');sameSession();
  const m=['C7A_OFFLINE_V1',p.tx,p.challenge,fp,v.ref,app,action,target,await digest(offline)].join('|');
  const signature=b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key.privateKey,bytes('C7A_SIGN_V1|'+await digest(m))));sameSession();const r=await request('verify',{tx:p.tx,signature});sameSession();
  if(!['SYNC_OK','SYNC_LIST_OK','MERGE_OK','RESOLVE_OK'].includes(r.code))throw Error(errorMessage(r.code,r.reason));
  if(r.staffId!==target||r.app!==app||r.action!==action)throw Error('応答不一致');return {r,v,fp};
 }
 function errorMessage(code,reason){return ({SESSION_DENIED:'認証が無効です。利用停止や認証期限を確認してください。',OFFLINE_DENIED:'現在の入力・提出権限では送信できません。',SYNC_DENIED:'閲覧・編集権限または主端末の登録を確認してください。',SYNC_REVIEW:'別端末との重複疑いがあります。仮保存後、主端末で照合してください。',SYNC_CONFLICT:'同じ端末・日時・種類の記録が既に存在するか、内容が一致しません。「重複記録を確認」で確認できます。',SYNC_STALE:'記録が更新されました。最新の状態を再照合してください。',SYNC_STATE:'記録日時・状態・試験対象期間を確認してください。',BUSY:'ただいま処理が混み合っています。少し時間をおいて再度お試しください。',LIMIT:'試験DBの保存上限です。管理者に連絡してください。',EXPIRED:'照合期限が切れました。もう一度お試しください。',USED:'照合期限が切れました。もう一度お試しください。',SERVER_ERROR:'サーバー処理結果を確認できません。管理者に連絡してください。'})[code]||'照合結果を確認できません。再照合してください。'}
 async function save(){if(busy||!db)return;lock(true);try{
  const app=$('app').value,kind=$('kind').value,at=Date.parse($('at').value+'+09:00'),v=cached(false);
  if(Date.now()>=v.expires)throw Error('自動認証試験を行ってください。');
  if(!Object.hasOwn(kinds[app]||{},kind)||!Number.isSafeInteger(at)||at>Date.now()||Date.now()-at>30*86400000)throw Error('日本時間の過去30日以内の記録日時を指定してください。');
  const key=await readKey();if(!key?.privateKey||key.privateKey.extractable!==false||key.privateKey.type!=='private'||typeof key.n!=='string'||await digest('C4A_RSA2048_E65537:'+key.n)!==v.fp)throw Error('登録済み端末鍵が一致しません。');
  const current=cached();if(current.staffId!==v.staffId||current.fp!==v.fp||current.ref!==v.ref)throw Error('認証状態が変わりました。');
  const existing=await getAll();if(existing.length>=100)throw Error('試験記録の上限100件です。');if(existing.some(x=>x.owner===v.staffId&&x.fp===v.fp&&x.app===app&&x.kind===kind&&x.at===at))throw Error('同じ日時・種類の記録が端末内にあります。その記録を再送してください。');
  const r={id:random(),type:'draft',app,kind,at,owner:v.staffId,fp:v.fp,gateway:gas,attempted:false};
  await put(r,true);
  const next=nextTrialTime(at,Date.now());$('at').value=toInput(next);
  await reload();$('mergeApp').value=app;$('mergeDate').value=new Date(at+9*3600000).toISOString().slice(0,10);clearList();message('message','端末に保存しました（未送信・サーバー未照合）。'+(next>at?' 次の入力日時を進めました。':' 現在時刻に達したため、次の日時を確認してください。'));
 }catch(e){message('message',e.message,true)}finally{lock(false)}}
 const day=t=>Math.floor((t+9*3600000)/86400000);
 function same(a,b){return a&&b&&a.id===b.id&&a.type==='draft'&&a.app===b.app&&a.kind===b.kind&&a.at===b.at&&a.gateway===b.gateway&&a.owner===b.owner&&a.fp===b.fp;}
 // Bind local records to the current actor BEFORE the first send. A timeout or concurrent tab
 // cannot silently reassign a pending record to a different employee or device.
 function claimBatch(batch,v){return new Promise((resolve,reject)=>{
  const t=db.transaction('items','readwrite'),store=t.objectStore('items');let invalid=false;
  for(const r of batch){const req=store.get(r.id);req.onsuccess=()=>{const x=req.result;if(!same(x,r)||x.owner!==v.staffId||x.fp!==v.fp||x.gateway!==gas){invalid=true;t.abort();return}store.put({...x,owner:v.staffId,fp:v.fp,attempted:true})}}
  t.oncomplete=()=>resolve();t.onabort=t.onerror=()=>reject(Error(invalid?'他の画面で記録が変わりました。更新して確認してください。':'端末保存結果を確認できません。送信を中止しました。'));
 })}
 function applyAck(batch,v,phase,results){return new Promise((resolve,reject)=>{
  const t=db.transaction('items','readwrite'),store=t.objectStore('items');let count=0;
  for(const r of batch){const req=store.get(r.id);req.onsuccess=()=>{const x=req.result;if(!same(x,r)||x.owner!==v.staffId||x.fp!==v.fp||x.gateway!==gas||x.digest&&x.digest!==results.get(r.id)?.digest){t.abort();return}const ack=results.get(r.id);
   if(phase==='FINAL'&&['FINAL','VOID'].includes(ack.state)){store.delete(r.id);count++}else {if(['FINAL','VOID'].includes(x.uploadState)&&x.uploadState!==ack.state){t.abort();return}store.put({...x,uploadState:ack.state,attempted:true,digest:ack.digest})}
  }}
  t.oncomplete=()=>resolve(count);t.onabort=t.onerror=()=>reject(Error('サーバー保存後の端末更新結果が不明です。再送で確認してください。'));
 })}
 async function sync(phase,id){
  if(busy||!db)return;clearList();let v;
  try{if(!navigator.onLine)throw Error('通信できません。端末の記録は保持します。');v=cached()}catch(e){message('syncStatus',e.message,true);return}
  lock(true);message('syncStatus','記録を確認中…');let saved=0,removed=0;
  try{
   await reload();const now=Date.now(),eligible=records.filter(r=>r.id===id&&(phase!=='FINAL'||day(r.at)<day(now)));
   const mine=eligible.filter(r=>r.owner===v.staffId&&r.fp===v.fp&&r.gateway===gas);
   if(!mine.length){message('syncStatus',eligible.length?'認証情報が異なる記録があります。管理者に確認してください。':'対象の記録がありません。');return}
   const groups=Object.keys(actions).map(app=>mine.filter(r=>r.app===app).slice(0,10)).filter(x=>x.length);
   const batchCount=groups.reduce((n,g)=>n+g.length,0);
   const detail=groups.flat().map(r=>kinds[r.app]?.[r.kind]+' '+time(r.at)).join('\n');
   if(!confirm((phase==='FINAL'?'本アップロード':'仮アップロード')+'：'+batchCount+'件を '+v.staffId+' 本人分として確認し、試験DBに送信しますか？\n'+detail)){message('syncStatus','送信を取り消しました。記録は保持します。');return;}
   // All records, including unverified drafts, need this explicit review in the trial.
   for(const batch of groups){
    if(batch.some(r=>!valid(r.id)||!kinds[r.app]?.[r.kind]||!Number.isSafeInteger(r.at)))throw Error('不正な試験記録があります。');
    const current=cached();if(current.staffId!==v.staffId||current.fp!==v.fp)throw Error('認証情報が変わりました。操作を中止します。');
    await claimBatch(batch,v);const app=batch[0].app,q={op:'SYNC',phase,confirmed:true,records:batch.map(r=>({id:r.id,kind:r.kind,at:r.at}))};
    message('syncStatus','送信中… '+saved+'件確認済み');
    await new Promise(resolve=>setTimeout(resolve,0));const {r:x,v:actual}=await signed(app,q,v);if(actual.staffId!==v.staffId||actual.fp!==v.fp||x.code!=='SYNC_OK'||x.phase!==phase||x.batchDigest!==await digest(JSON.stringify(q))||!Array.isArray(x.records)||x.records.length!==batch.length)throw Error('応答不一致。記録は保持します。');
    const results=new Map();for(const ack of x.records){if(!ack||!batch.some(z=>z.id===ack.id&&(!z.digest||z.digest===ack.digest))||results.has(ack.id)||!valid(ack.digest)||!['PROVISIONAL','FINAL','VOID'].includes(ack.state)||phase==='FINAL'&&!['FINAL','VOID'].includes(ack.state))throw Error('保存結果不正。記録は保持します。');results.set(ack.id,ack)}
    removed+=await applyAck(batch,v,phase,results);saved+=batch.length;
   }
   await reload();message('syncStatus',saved+'件の'+(phase==='FINAL'?'本保存・重複除外を確認、端末から'+removed+'件削除しました。':'仮保存・再送結果を確認しました。端末の記録は保持します。')+(mine.length>batchCount?' 残りは再度実行してください。':'')+(eligible.length>mine.length?' 認証の異なる記録は送信していません。':''));
  }catch(e){try{await reload()}catch(_){}message('syncStatus',saved+'件確認済み。'+e.message+' 未確認の記録は保持します。',true)}finally{lock(false)}
 }
 async function remove(r){if(busy||!db||r.attempted||r.uploadState||!confirm('この試験記録を端末から削除しますか？'))return;lock(true);try{await deleteRecord(r.id);await reload();message('reviewStatus','試験記録を削除しました。')}catch(e){message('reviewStatus',e.message,true)}finally{lock(false)}}

 function mergeButton(){const checked=$('serverRecords').querySelectorAll('input:checked');$('merge').disabled=busy||!db||!snapshot||!snapshot.primary||!checked.length||checked.length>10;for(const x of $('serverRecords').querySelectorAll('input'))x.disabled=busy;for(const x of $('pairRecords').querySelectorAll('button'))x.disabled=busy;}
 function clearList(){snapshot=null;$('serverRecords').replaceChildren();$('pairRecords').replaceChildren();$('listStatus').textContent='';mergeButton()}
 function selectedDay(){const str=$('mergeDate').value;if(!/^\d{4}-\d{2}-\d{2}$/.test(str))throw Error('日付を指定してください。');const d=Date.parse(str+'T00:00:00+09:00');if(!Number.isFinite(d))throw Error('日付が不正です。');return day(d)}
 function validateList(r,app,d){
  if(r.code!=='SYNC_LIST_OK'||r.day!==d||typeof r.primary!=='boolean'||!valid(r.revision)||!Array.isArray(r.records)||r.records.length>900||!Array.isArray(r.pairs)||r.pairs.length>50||typeof r.morePairs!=='boolean'||!r.primary&&r.pairs.length)throw Error('照合応答不正');
   const itemOk=x=>x&&valid(x.id)&&valid(x.digest)&&Object.hasOwn(kinds[app]||{},x.kind)&&Number.isSafeInteger(x.at)&&['PROVISIONAL','FINAL','VOID'].includes(x.state)&&['SELF','OTHER'].includes(x.source)&&typeof x.review==='boolean'&&typeof x.canFinalize==='boolean'&&(!x.canFinalize||!x.review&&x.state==='PROVISIONAL');
   const seen=new Set();for(const x of r.records){if(!itemOk(x)||seen.has(x.id)||day(x.at)!==d||!r.primary&&(x.source!=='SELF'||x.canFinalize))throw Error('照合応答不正');seen.add(x.id)}
   for(const p of r.pairs){const l=p.left,rr=p.right;if(!itemOk(l)||!itemOk(rr)||l.id===rr.id||l.kind!==rr.kind||l.state==='VOID'||rr.state==='VOID'||!l.review||!rr.review||Math.abs(l.at-rr.at)>120000||![day(l.at),day(rr.at)].includes(d)||![p.canExcludeLeft,p.canExcludeRight,p.canDistinct].every(x=>typeof x==='boolean')||p.canExcludeLeft&&l.state!=='PROVISIONAL'||p.canExcludeRight&&rr.state!=='PROVISIONAL'||p.canDistinct&&(l.at===rr.at||l.state!=='PROVISIONAL'&&rr.state!=='PROVISIONAL'))throw Error('重複照合応答不正')}
 }
 // Only an authoritative, complete same-device LIST can establish a duplicate.
 // A same-ID result, another device, changed kind/date, or excluded prior record
 // is never treated as evidence to archive the local draft.
 function duplicateCandidate(local,reply,v){
  const d=day(local.at);validateList(reply,local.app,d);
  if(reply.staffId!==v.staffId||reply.app!==local.app||reply.action!==actions[local.app]||local.owner!==v.staffId||local.fp!==v.fp||local.gateway!==gas||local.type!=='draft'||!valid(local.id)||!Object.hasOwn(kinds[local.app]||{},local.kind)||!Number.isSafeInteger(local.at)||!local.attempted||local.uploadState||local.digest)return null;
  if(reply.records.some(x=>x.id===local.id))return null;
  const matches=reply.records.filter(x=>x.source==='SELF'&&x.id!==local.id&&x.at===local.at&&x.kind===local.kind&&['PROVISIONAL','FINAL'].includes(x.state));
  return matches.length===1?matches[0]:null;
 }
 function archiveDuplicate(local,v,reply){return new Promise((resolve,reject)=>{
  const m=duplicateCandidate(local,reply,v);
  if(!m){reject(Error('重複と確定できません。記録は保持します。'));return}
  const t=db.transaction('items','readwrite'),store=t.objectStore('items'),q=store.get(local.id);
  q.onsuccess=()=>{const x=q.result;try{
   const current=cached();if(current.staffId!==v.staffId||current.fp!==v.fp||current.ref!==v.ref||current.expires!==v.expires||!same(x,local)||!duplicateCandidate(x,reply,v)||!navigator.onLine||document.hidden){t.abort();return}
   store.put({...x,type:'duplicate_archive',archivedAt:Date.now(),matchedId:m.id,matchedState:m.state,matchedDigest:m.digest,matchedRevision:reply.revision});
  }catch(_){t.abort()}};
  t.oncomplete=()=>resolve(m);t.onabort=t.onerror=()=>reject(Error('記録または認証状態が変わりました。記録を保持し、再照合してください。'));
 })}
 async function checkDuplicate(local){
  if(busy||!db)return;clearList();lock(true);message('reviewStatus','サーバー上の記録を確認中…');
  try{
   const v=cached();if(local.owner!==v.staffId||local.fp!==v.fp||local.gateway!==gas)throw Error('本人・端末が一致しません。');
   const d=day(local.at),{r}=await signed(local.app,{op:'LIST',day:d},v);validateList(r,local.app,d);
   if(document.hidden||!navigator.onLine)throw Error('再照合してください。');
   const own=r.records.find(x=>x.id===local.id);
   if(own){message('reviewStatus','同じ記録IDがサーバーに存在します。重複整理せず、本保存・状態確認で再確認してください。');return}
   const m=duplicateCandidate(local,r,v);
   if(!m)throw Error('この端末・同一日時・同一種類の有効な登録済み記録を一意に確認できません。記録を保持し、管理者に確認してください。');
   if(!confirm('同じ日時・種類の記録 '+m.id.slice(0,8)+' がこの端末から登録済みです（'+(m.state==='FINAL'?'本保存':'仮保存')+'）。\n今回の記録 '+local.id.slice(0,8)+' を重複試験記録の履歴に移しますか？\nサーバーの登録済み記録は変更せず、端末の元記録も履歴として保持します。')){message('reviewStatus','整理を取り消しました。記録を保持します。');return}
   await archiveDuplicate(local,v,r);await reload();message('syncStatus','照合済みの重複試験記録を履歴に移しました。');message('reviewStatus','重複と確認できた試験記録を端末内の履歴に移しました。サーバー側は変更していません。');
  }catch(e){message('reviewStatus',e.message,true)}finally{lock(false)}
 }
 async function loadList(){
  if(busy||!db)return;clearList();lock(true);const app=$('mergeApp').value;
  try{const d=selectedDay();message('listStatus','照合中…');const {r,v}=await signed(app,{op:'LIST',day:d});
   if(document.hidden||!navigator.onLine)throw Error('画面を開いて再照合してください。');
   validateList(r,app,d);
   const current=cached();if(current.fp!==v.fp||current.staffId!==v.staffId||current.ref!==v.ref)throw Error('認証情報が変わりました。');
   snapshot={v,app,day:d,revision:r.revision,primary:r.primary,records:r.records,pairs:r.pairs};message('listStatus',(r.primary?'主端末：本人の全端末':'追加端末：この端末のみ')+' ／ '+r.records.length+'件');
   for(const x of r.records){const box=document.createElement('div');box.className='entry';const label=document.createElement('label');if(x.canFinalize){const check=document.createElement('input');check.type='checkbox';check.value=x.id;check.onchange=mergeButton;label.append(check)}const title=document.createElement('strong');title.textContent=kinds[app][x.kind]+' ／ '+time(x.at)+' ／ '+x.id.slice(0,8);label.append(title);const info=document.createElement('p');info.textContent=(x.source==='SELF'?'この端末':'別端末')+' ／ '+(x.state==='FINAL'?'本保存':x.state==='VOID'?'重複除外（履歴保持）':'仮保存')+(x.review?' ／ 重複疑い・要確認':'');if(x.review)info.className='bad';box.append(label,info);$('serverRecords').append(box)}
   const host=$('pairRecords');
   if(!r.pairs.length){const p=document.createElement('p');p.textContent=r.primary?'比較対象はありません。':'主端末で確認してください。';host.append(p)}
   for(const p of r.pairs){
    const box=document.createElement('div');box.className='entry pair';const text=document.createElement('strong');text.textContent=kinds[app][p.left.kind];box.append(text);
    for(const [i,x] of [[1,p.left],[2,p.right]]){const t=document.createElement('p');t.textContent=i+'：'+time(x.at)+' ／ '+(x.source==='SELF'?'この端末':'別端末')+' ／ '+(x.state==='FINAL'?'本保存':'仮保存')+' ／ '+x.id.slice(0,8);box.append(t)}
    const add=(name,decision,subject,other)=>{const b=document.createElement('button');b.className='secondary';b.textContent=name;b.onclick=()=>resolvePair(decision,subject,other);box.append(b)};
    if(p.canExcludeRight)add('①を残す・②を重複除外','VOID',p.right,p.left);
    if(p.canExcludeLeft)add('②を残す・①を重複除外','VOID',p.left,p.right);
    if(p.canDistinct)add('異なる行動：両方を残す','DISTINCT',p.left.state==='PROVISIONAL'?p.left:p.right,p.left.state==='PROVISIONAL'?p.right:p.left);
    if(!p.canExcludeLeft&&!p.canExcludeRight&&!p.canDistinct){const t=document.createElement('p');t.className='muted';t.textContent='訂正権限または記録状態により操作できません。管理者に確認してください。';box.append(t)}
    host.append(box);
   }
   if(r.morePairs){const t=document.createElement('p');t.textContent='ほかにも比較対象があります。処理後に再照合してください。';host.append(t)}
  }catch(e){clearList();message('listStatus',e.message,true)}finally{lock(false)}
 }
 async function resolvePair(decision,subject,other){
  if(busy||!snapshot||!snapshot.primary)return;const s=snapshot;
  if(!confirm((decision==='VOID'?'以下の記録を重複除外します。元の履歴は残ります。':'2件を異なる行動として扱います。')+'\n対象：'+time(subject.at)+'\n比較：'+time(other.at)+'\nよろしいですか？'))return;
  lock(true);
  try{const q={op:'RESOLVE',day:s.day,revision:s.revision,confirmed:true,decision,subject:{id:subject.id,digest:subject.digest},other:{id:other.id,digest:other.digest}};message('listStatus','訂正を保存中…');
   const {r}=await signed(s.app,q,s.v);if(r.code!=='RESOLVE_OK'||r.day!==s.day||r.primary!==true||r.decision!==decision||r.batchDigest!==await digest(JSON.stringify(q)))throw Error('訂正結果を確認できません。再照合してください。');
   clearList();message('listStatus',(decision==='VOID'?'重複除外':'別記録確認')+'を保存しました。再照合してください。');
  }catch(e){clearList();message('listStatus',e.message,true)}finally{lock(false)}
 }
 async function merge(){
  if(busy||!snapshot||!snapshot.primary)return;const s=snapshot,ids=[...$('serverRecords').querySelectorAll('input:checked')].map(x=>x.value),items=s.records.filter(x=>x.canFinalize&&ids.includes(x.id));
  if(!items.length||items.length!==ids.length||items.length>10)return;
  if(!confirm('選択した'+items.length+'件を本保存しますか？ 元の端末の記録は直接削除しません。\n'+items.map(x=>kinds[s.app][x.kind]+' '+time(x.at)).join('\n')))return;
  lock(true);
  try{const q={op:'MERGE',day:s.day,confirmed:true,revision:s.revision,records:items.map(x=>({id:x.id,digest:x.digest}))};message('listStatus','確定処理中…');
   const {r}=await signed(s.app,q,s.v);if(r.code!=='MERGE_OK'||r.day!==s.day||r.primary!==true||r.count!==items.length||r.batchDigest!==await digest(JSON.stringify(q)))throw Error('確定結果を確認できません。再照合してください。');
   clearList();message('listStatus',r.count+'件の本保存を確認しました。再照合して確認できます。');
  }catch(e){clearList();message('listStatus',e.message,true)}finally{lock(false)}
 }
 $('app').onchange=setKinds;$('save').onclick=save;const defaultDate=new Date(Date.now()+9*3600000-86400000).toISOString();$('at').value=defaultDate.slice(0,19);$('mergeDate').value=defaultDate.slice(0,10);$('mergeApp').onchange=clearList;$('mergeDate').onchange=clearList;$('syncList').onclick=loadList;$('merge').onclick=merge;setKinds();net();window.addEventListener('online',net);window.addEventListener('offline',()=>{clearList();net()});window.addEventListener('storage',e=>{if(e.key==='samuwan_c5a_trial_display_v101'){clearList();net()}});document.addEventListener('visibilitychange',()=>{clearList();if(!document.hidden){net();if(!busy&&db)reload().catch(()=>message('message','端末記録の再読み込みに失敗しました。',true))}});window.addEventListener('pageshow',()=>{net();clearList();if(!busy&&db)reload().catch(()=>message('message','端末記録の再読み込みに失敗しました。',true))});
 lock(true);open().then(async d=>{db=d;await reload();lock(false)}).catch(e=>{message('message',e.message,true);lock(true)});
})();
