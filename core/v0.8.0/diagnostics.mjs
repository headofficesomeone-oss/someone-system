// C12-8 development-only regression diagnostics. No business requests.
export const VERSION='0.8.0';
const base='../';
const check=(label,fn)=>({label,ok:fn()===true});
const rejects=async(fn,code)=>{try{await fn();return false}catch(e){return e?.code===code}};
class MemoryStorage {
  map=new Map();
  get length(){return this.map.size}
  key(i){return [...this.map.keys()][i]??null}
  getItem(k){return this.map.get(k)??null}
  setItem(k,v){this.map.set(k,String(v))}
}
async function storageTests(m) {
  const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
  const a=m.makeRecord('TEST_START',{id:A,time:1000}),b=m.makeRecord('TEST_END',{id:B,time:2000});
  const s=new MemoryStorage(),out=[];
  for(const [label,fn] of [
    ['試験記録以外を拒否',()=>m.validRecord(a)&&!m.validRecord({...a,staffId:'X'})],
    ['応急保存・読み込み',()=>m.emergencyPut(a,s)==='saved'&&m.emergencyList(s).rows[0]?.id===A],
    ['同じ記録は重複保存しない',()=>m.emergencyPut(a,s)==='already'],
    ['同一IDの異なる内容を拒否',()=>rejects(()=>m.emergencyPut({...a,action:'TEST_END'},s),'CONFLICT')],
    ['応急保存失敗を通知',()=>rejects(()=>m.emergencyPut(b,{getItem:()=>null,setItem:()=>{throw Error()}}),'EMERGENCY_FAILED')],
    ['別領域に触れない',()=>{s.setItem('other-system','dummy');return m.emergencyList(s).rows.length===1&&s.getItem('other-system')==='dummy'}],
    ['破損記録を検出',()=>{s.setItem(m.PREFIX+B,'bad');return m.emergencyList(s).invalid===1}],
    ['最新記録を上に表示',()=>m.mergeRecords([a,b],[]).rows[0]?.record.id===B],
    ['同一記録を二重表示しない',()=>m.mergeRecords([a],[a]).rows.length===1],
    ['競合を検知',()=>m.mergeRecords([a],[{...a,action:'TEST_END'}]).conflicts===1],
    ['通常保存成功時は応急保存不要',async()=>{const r=await m.saveRecord(a,{write:async()=>'saved',emergency:()=>{throw Error()}});return r.source==='IndexedDB'}],
    ['確定失敗時は応急保存',async()=>{const r=await m.saveRecord(b,{write:async()=>{throw new m.StorageError('ABORTED')},emergency:()=>'saved'});return r.source==='応急保存'}],
    ['結果不明時は二重保存しない',()=>rejects(()=>m.saveRecord(a,{write:async()=>{throw new m.StorageError('UNKNOWN')},emergency:()=>{throw Error()}}),'UNKNOWN')],
    ['両方失敗は成功扱いしない',()=>rejects(()=>m.saveRecord(a,{write:async()=>{throw new m.StorageError('OPEN_FAILED')},emergency:()=>{throw new m.StorageError('EMERGENCY_FAILED')}}),'EMERGENCY_FAILED')],
    ['一部読み込み失敗を通知',async()=>{const r=await m.listRecords({normal:async()=>{throw Error()},emergency:()=>({rows:[a],invalid:0})});return !r.normalOK&&r.rows.length===1}],
    ['DB利用不能を判定',()=>rejects(()=>m.openDB(null),'OPEN_FAILED')]
  ]) {try{out.push({label,ok:await fn()===true})}catch{out.push({label,ok:false})}}
  return out;
}
export const SUITES=Object.freeze([
 {id:'C12-1',title:'起動・開発設定',path:'v0.1.0/diagnostics.js',expected:7,run:m=>m.diagnose({pageVersion:'0.1.0',styleVersion:'0.1.0',protocol:'https:',secureContext:true})},
 {id:'C12-2',title:'端末保存ロジック（抜粋）',path:'v0.2.0/storage.js',expected:16,run:storageTests},
 {id:'C12-3',title:'認証期限・権限判定（模擬）',path:'v0.3.0/auth-cache-diagnostics.js',expected:27,run:m=>m.runAuthDiagnostics()},
 {id:'C12-4',title:'仮登録・本登録・再送（模擬）',path:'v0.4.0/sync-diagnostics.js',expected:26,run:m=>m.diagnostics()},
 {id:'C12-5',title:'情報取得・差分更新（模擬）',path:'v0.5.0/master-diagnostics.js',expected:24,run:m=>m.diagnostics()},
 {id:'C12-6',title:'行動イベント・自動処理（模擬）',path:'v0.6.0/event.mjs',expected:14,run:m=>m.tests()},
 {id:'C12-7',title:'メッセージ・再試行判定',path:'v0.7.0/ui.mjs',expected:16,run:m=>m.diagnostics()}
].map(Object.freeze));
export function normalize(raw,expected){
  if(!Array.isArray(raw)||raw.length!==expected)throw Error('COUNT_MISMATCH');
  return raw.map(item=>{
    const label=Array.isArray(item)?item[0]:item?.label??item?.name;
    const ok=Array.isArray(item)?item[1]:item?.ok;
    if(typeof label!=='string'||!label||typeof ok!=='boolean')throw Error('RESULT_INVALID');
    return {label,status:ok?'OK':'NG'};
  });
}
export const loadModule=path=>import(new URL(base+path,import.meta.url).href);
const deadline=(promise,ms)=>{let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('TIMEOUT')),ms)})]).finally(()=>clearTimeout(timer))};
export async function runSuite(suite,loader=loadModule){
  let mod;
  try{mod=await deadline(Promise.resolve().then(()=>loader(suite.path)),8000)}
  catch{return {id:suite.id,title:suite.title,expected:suite.expected,results:null,note:'試験コードを読み込めません。配置・通信状態を確認してください。'}}
  try{return {id:suite.id,title:suite.title,expected:suite.expected,results:normalize(await deadline(Promise.resolve().then(()=>suite.run(mod)),5000),suite.expected)}}
  catch{return {id:suite.id,title:suite.title,expected:suite.expected,results:null,note:'試験結果を確認できません。版・件数・実行環境を確認してください。'}}
}
export function summarize(groups){
 const c={ok:0,ng:0,unknown:0,total:0};
 for(const g of groups){c.total+=g.expected;if(!g.results){c.unknown+=g.expected;continue}for(const r of g.results){if(r.status==='OK')c.ok++;else if(r.status==='NG')c.ng++;else c.unknown++}}
 return c;
}
// Known C12-5 issue is deliberately not hidden by the previous regression set.
export async function repeatCancelCheck(loader=loadModule){
 try{const m=await deadline(Promise.resolve().then(()=>loader('v0.5.0/master.js')),8000),t=Date.UTC(2026,0,1);
 const one=m.changeServer(m.initialServer(t),'CANCEL',t+1),two=m.changeServer(one,'CANCEL',t+2);
 return {label:'同じ予定を連続して取消しても版番号を増やさない',status:one.current.version===two.current.version?'OK':'NG'};
 }catch{return {label:'同じ予定を連続して取消しても版番号を増やさない',status:'未確認'}}
}
