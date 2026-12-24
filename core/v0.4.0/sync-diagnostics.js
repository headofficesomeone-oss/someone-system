import {newRecord,queueRows,recoverRows,retryRows,nextRow,claim,receipt,validReceipt,serverApply,serverStatus,resolve,statusResult} from './sync.js';
const t=1000, id='11111111-1111-4111-8111-111111111111';
const item=()=>newRecord('TEST_START',t,id);
const queued=()=>queueRows([item()],'P')[0];
const sending=()=>claim(queued());
const prov=()=>resolve(sending(),receipt(sending()),t).row;
const final=()=>claim(queueRows([prov()],'F')[0]);
const checks=[
 ['記録は送信指示まで端末に保持',()=>!nextRow([item()],t)],
 ['仮登録対象だけを選択',()=>queueRows([item()],'P')[0].status==='QUEUED'],
 ['送信中の追加記録を巻き込まない',()=>queueRows([sending(),item()],'F')[1].status==='LOCAL'],
 ['仮登録応答後も端末に保持',()=>prov().status==='PROVISIONAL'],
 ['仮登録未確認の記録を本登録しない',()=>queueRows([queued()],'F')[0].stage==='P'],
 ['本登録成功で削除可能',()=>resolve(final(),receipt(final()),t).remove===true],
 ['違うIDの応答で削除しない',()=>!resolve(final(),{...receipt(final()),id:'other'},t).remove],
 ['違う内容の応答で削除しない',()=>!validReceipt(final(),{...receipt(final()),record:{...final().record,action:'TEST_END'}})],
 ['仮登録応答を本登録応答と誤認しない',()=>!validReceipt(final(),receipt(sending()))],
 ['保存前の通信失敗で5秒後に再試行',()=>resolve(sending(),{code:'OFFLINE'},t).row.due===t+5000],
 ['再試行間隔15秒・60秒',()=>resolve({...sending(),attempt:1},{code:'BUSY'},t).row.due===t+15000&&resolve({...sending(),attempt:2},{code:'BUSY'},t).row.due===t+60000],
 ['自動再試行上限で保留',()=>resolve({...sending(),attempt:3},{code:'BUSY'},t).row.status==='HELD'],
 ['保留から明示的な再試行',()=>retryRows([{...sending(),status:'HELD'}])[0].status==='QUEUED'],
 ['応答なしは結果不明として保持',()=>resolve(sending(),null,t).row.status==='UNKNOWN'],
 ['結果不明を通常送信しない',()=>!nextRow([{...sending(),status:'UNKNOWN'}],t)],
 ['中断後の送信中記録は結果不明',()=>recoverRows([sending()])[0].status==='UNKNOWN'],
 ['保存済みの同一ID照会で確認',()=>{let p=serverApply(null,sending());return statusResult(sending(),serverStatus(p.value,sending()),t).row.status==='PROVISIONAL'}],
 ['未保存確認後にのみ再送可能',()=>statusResult(sending(),serverStatus(null,sending()),t).row.status==='QUEUED'],
 ['照会IDが違う未保存応答を拒否',()=>statusResult(sending(),{...serverStatus(null,sending()),id:'other'},t).row.status==='UNKNOWN'],
 ['同一IDの再送は同じ記録として処理',()=>{let p=serverApply(null,sending()),q=serverApply(p.value,sending());return q.code==='OK'&&q.value.id===p.value.id}],
 ['同一ID・別内容を拒否',()=>{let p=serverApply(null,sending());return serverApply(p.value,{...sending(),record:{...sending().record,action:'TEST_END'}}).code==='CONFLICT'}],
 ['仮登録のない本登録を拒否',()=>serverApply(null,final()).code==='MISSING_PROVISIONAL'],
 ['本登録応答消失後の照会で削除可能',()=>{let p=serverApply(null,sending()),f=serverApply(p.value,final());return statusResult(final(),serverStatus(f.value,final()),t).remove===true}],
 ['利用権限なしでは保持',()=>resolve(sending(),{code:'DENIED'},t).row.status==='BLOCKED'],
 ['別職員の試験記録を拒否',()=>serverApply(null,{...sending(),record:{...sending().record,actor:'TEST003'}}).code==='DENIED'],
 ['本登録後の仮登録再送で本登録を取り消さない',()=>{let p=serverApply(null,sending()),f=serverApply(p.value,final());return serverApply(f.value,sending()).value.stage==='F'}],
];
export const diagnostics=()=>checks.map(([label,fn])=>{try{return {label,ok:fn()===true}}catch{return {label,ok:false}}});
