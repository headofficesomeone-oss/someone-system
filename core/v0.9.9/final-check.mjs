import {RELEASES} from './manifest.mjs';
import {createTrialAuthConnector,readTrialKey,APPS,MESSAGES} from './auth-connector.mjs';
import {runDiagnostics} from './diagnostics.mjs';
export const VERSION='0.9.9';
const ok=(id,label,detail='')=>({id,label,status:'OK',detail});
const ng=(id,label,detail='')=>({id,label,status:'NG',detail});
const pending=(id,label,detail='')=>({id,label,status:'未確認',detail});
const gasOK=x=>typeof x==='string'&&/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(x);
const enc=s=>new TextEncoder().encode(s);
export async function normalizedHash(text,crypt){
 const normalized=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
 return Array.from(new Uint8Array(await crypt.subtle.digest('SHA-256',enc(normalized))),n=>n.toString(16).padStart(2,'0')).join('');
}
// Bound whole request including body, and never evaluate downloaded contents.
async function getText(fetcher,url,opts,timeout=15000){
 const ctl=new AbortController();let t;
 try{
  return await Promise.race([(async()=>{
   const r=await fetcher(url,{...opts,signal:ctl.signal});
   if(!r.ok)throw Error('HTTP '+r.status);
   const type=(r.headers.get('content-type')||'').toLowerCase().split(';')[0].trim();
   const body=await r.text();if(body.length>1500000)throw Error('応答サイズ異常');
   return {type,body};
  })(),new Promise((_,reject)=>{t=setTimeout(()=>{ctl.abort();reject(Error('通信タイムアウト'))},timeout)})]);
 }finally{clearTimeout(t)}
}
const commonOpts={method:'GET',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'};
const mimeOK=(kind,mime)=>kind==='html'?mime==='text/html':kind==='css'?mime==='text/css':/^(text|application)\/(javascript|ecmascript|x-javascript)$/.test(mime);
export async function checkPublished({base,fetcher,crypt,online=true,progress=()=>{},timeout=15000}){
 if(!online)return RELEASES.map(r=>pending(r.id,r.title,'オフラインのため公開ファイル未確認'));
 if(!crypt?.subtle)return RELEASES.map(r=>pending(r.id,r.title,'ハッシュ計算機能なし'));
 const root=new URL('../',base),all=RELEASES.flatMap(r=>r.files.map(f=>({release:r.id,...f}))),results=new Map();
 let cursor=0,done=0;
 const worker=async()=>{while(cursor<all.length){
  const item=all[cursor++],url=new URL(item.path,root);let result;
  try{
   if(url.origin!==root.origin||!url.pathname.startsWith(root.pathname))throw Error('公開パス不正');
   const {type,body}=await getText(fetcher,url.href,{...commonOpts,redirect:'error'},timeout);
   if(!mimeOK(item.kind,type))throw Error('ファイル形式不一致');
   if(await normalizedHash(body,crypt)!==item.sha256)throw Error('配布版との内容差分');
   result={path:item.path,status:'OK'};
  }catch(e){const reason=String(e?.message||'');result={path:item.path,status:'NG',detail:/^(HTTP \d{3}|ファイル形式不一致|配布版との内容差分|通信タイムアウト|応答サイズ異常|公開パス不正)$/.test(reason)?reason:'取得できません（通信・配信状態を確認）'}}
  results.set(item.path,result);progress(++done,all.length);
 }};
 await Promise.all(Array.from({length:Math.min(5,all.length)},worker));
 return RELEASES.map(r=>{
  const files=r.files.map(f=>results.get(f.path)),bad=files.filter(x=>x.status!=='OK'),detail=files.filter(x=>x.status==='OK').length+'/'+files.length+' ファイル一致（Ver.'+r.version+'）';
  return {...(bad.length?ng(r.id,r.title,detail):ok(r.id,r.title,detail)),files:bad};
 });
}
export const ENDPOINT_KEYS=['samuwan_common_core_c133_endpoint','samuwan_common_core_c134_endpoint','samuwan_common_core_c135_endpoint','samuwan_common_core_c136_endpoint'];
export function findDedicatedEndpoint(storage,auth){
 let values;
 try{values=[...new Set(ENDPOINT_KEYS.map(k=>storage.getItem(k)).filter(x=>x!==null&&x!==''))]}catch{return {status:'未確認',detail:'端末内の接続先設定を読み取れません'}}
 if(!values.length)return {status:'未確認',detail:'既存試験画面の接続先が未設定'};
 if(values.some(x=>!gasOK(x)||x===auth))return {status:'NG',detail:'専用試験GASの接続先形式または区分が不正'};
 if(values.length!==1)return {status:'NG',detail:'既存試験画面の専用GAS接続先が一致しません'};
 return {status:'OK',endpoint:values[0]};
}
const HEALTH=[['C13-3','通信','0.9.3',''],['C13-4','シフト','0.9.4','c134'],['C13-5','行動記録','0.9.5','c135']];
export async function checkHealth({storage,auth,fetcher,online=true,timeout=20000}){
 if(!online)return HEALTH.map(([id,label])=>pending(id,'専用GAS・'+label,'オフライン'));
 const ep=findDedicatedEndpoint(storage,auth);
 if(ep.status!=='OK')return HEALTH.map(([id,label])=>(ep.status==='NG'?ng:pending)(id,'専用GAS・'+label,ep.detail));
 return Promise.all(HEALTH.map(async([id,label,version,mode])=>{
  try{
   const u=new URL(ep.endpoint);if(mode)u.searchParams.set('mode',mode);
   const {type,body}=await getText(fetcher,u.href,{...commonOpts,mode:'cors',redirect:'follow'},timeout);
   if(type!=='application/json')return ng(id,'専用GAS・'+label,'JSON応答ではありません');
   let d;try{d=JSON.parse(body)}catch{return ng(id,'専用GAS・'+label,'JSON応答不正')}
   return d?.testOnly===true&&d.version===version?ok(id,'専用GAS・'+label,'Ver.'+version+' 試験用疎通応答'):ng(id,'専用GAS・'+label,'版番号または試験専用の応答が不一致');
  }catch{return ng(id,'専用GAS・'+label,'通信結果を確認できません（接続・配信・通信状態を確認）')}
 }));
}
function validTrialKey(key){
 const k=key?.privateKey,a=k?.algorithm;
 return k?.extractable===false&&k?.type==='private'&&a?.name==='RSASSA-PKCS1-v1_5'&&a.modulusLength===2048&&a.hash?.name==='SHA-256'&&k.usages?.includes('sign')&&typeof key.n==='string'&&/^[-_A-Za-z0-9]{342}$/.test(key.n);
}
export async function checkLocal({env,gasUrl,now=()=>Date.now(),readKey=readTrialKey}){
 const rows=[env.isSecureContext===true?ok('L1','安全なブラウザー環境','HTTPS 等の安全なコンテキスト'):ng('L1','安全なブラウザー環境','HTTPS 等が必要')];
 try{rows.push(await normalizedHash('abc',env.crypto)==='ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'?ok('L2','Web Crypto','SHA-256 計算一致'):ng('L2','Web Crypto','計算不一致'))}catch{rows.push(ng('L2','Web Crypto','利用できません'))}
 rows.push(typeof env.navigator?.locks?.request==='function'?ok('L3','Web Locks','既存の排他送信用APIあり'):ng('L3','Web Locks','現在のブラウザーでは送信制御に未対応'));
 rows.push(gasOK(gasUrl)?ok('L4','公開認証設定','既存の認証GAS設定形式一致'):ng('L4','公開認証設定','register-config.js または接続先を確認'));
 let key;try{key=await readKey(env.indexedDB)}catch{}
 rows.push(validTrialKey(key)?ok('L5','登録済み端末鍵','既存IndexedDBを読取可能（書込なし）'):pending('L5','登録済み端末鍵','同じブラウザーで端末登録・認証を確認'));
 try{const d=createTrialAuthConnector({gasUrl,env,now}).getDisplay();rows.push(ok('L6','端末内認証表示','期限内（現在の許可はサーバーで別途確認）'))}catch{rows.push(pending('L6','端末内認証表示','自動認証試験を実施し再診断'))}
 return rows;
}
export async function checkAuth({env,gasUrl,now=()=>Date.now(),timeoutMs=30000}){
 const label='認証GAS・権限一覧署名照合';
 if(env.navigator?.onLine===false)return pending('A1',label,'オフライン');
 if(!gasOK(gasUrl))return ng('A1',label,'公開認証設定を確認');
 try{
  const connector=createTrialAuthConnector({gasUrl,env,now,timeoutMs});
  connector.getDisplay();
  const list=await connector.getAccessList();
  const apps=Object.keys(list.apps).length,actions=Object.values(list.apps).reduce((n,ops)=>n+Object.keys(ops).length,0);
  if(apps!==10||actions!==33)return ng('A1',label,'業務一覧の構造不一致');
  return ok('A1',label,apps+'アプリ・'+actions+'操作の最新一覧を検証／業務書込なし');
 }catch(e){
  const detail=MESSAGES[e?.code]||'照合結果を確認できません';
  return ['AUTH_REQUIRED','KEY_NOT_FOUND','EXPIRED','AUTH_CHANGED'].includes(e?.code)?pending('A1',label,detail):ng('A1',label,detail);
 }
}
export async function checkMock(crypt){
 try{const r=await runDiagnostics(crypt);return r.map((x,i)=>(x.ok?ok:ng)('M'+(i+1),x.label,'模擬テスト'))}
 catch{return Array.from({length:15},(_,i)=>pending('M'+(i+1),'権限判定・保存モデル '+(i+1),'模擬テストを実行できません'))}
}
export function summarize(groups){
 const rows=groups.flatMap(g=>g.rows),count=status=>rows.filter(x=>x.status===status).length;
 return {total:rows.length,ok:count('OK'),ng:count('NG'),pending:count('未確認'),allOK:rows.length===32&&count('OK')===32};
}
export function formatReport(groups,ranAt,requestCount){
 const s=summarize(groups);
 return ['COMMON_CORE C13-9 Ver.0.9.9','診断 '+s.ok+'/'+s.total+' OK / NG '+s.ng+' / 未確認 '+s.pending,'確認時刻 '+ranAt,'認証GASリクエスト '+requestCount+'回',...groups.flatMap(g=>[g.label+'：'+g.rows.filter(r=>r.status==='OK').length+'/'+g.rows.length+' OK',...g.rows.filter(r=>r.status!=='OK').flatMap(r=>['  '+r.id+' '+r.label+'：'+r.status+' '+r.detail,...(r.files||[]).map(f=>'    '+f.path+'：'+f.detail)])]),'複数の実端末を使う重複・統合試験：未確認（別途実施）','実業務・本番データへの接続：未実施'].join('\n');
}
