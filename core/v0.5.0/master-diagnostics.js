import {SCOPE,initialServer,changeServer,response,candidate,validBundle,localView,bundle} from './master.js';
const t=Date.UTC(2026,0,1), server=()=>initialServer(t), first=()=>candidate(null,response(server(),0,t),t), changed=()=>changeServer(server(),'CANCEL',t+1);
function fails(fn){try{fn();return false;}catch{return true;}}
const checks=[
 ['初回は全件取得',()=>response(server(),0,t).kind==='FULL'&&validBundle(first())],
 ['同じ版なら本体再取得なし',()=>{const r=response(server(),1,t+1);return r.kind==='UNCHANGED'&&!('data'in r)&&candidate(first(),r,t+1).version===1}],
 ['変更のある情報だけ差分取得',()=>{const r=response(changed(),1,t+1);return r.kind==='DELTA'&&r.changes.catalog.upsert.length===0&&r.changes.schedule.upsert.length===1}],
 ['予定の取消を反映',()=>localView(candidate(first(),response(changed(),1,t+1),t+1),'schedule',t+1).find(r=>r.id==='FIX_02').state==='CANCELLED'],
 ['変更前の端末情報を勝手に書換えない',()=>{const c=first();candidate(c,response(changed(),1,t+1),t+1);return c.data.schedule[1].state==='ACTIVE'}],
 ['版を飛ばした場合は全件取得',()=>response(changeServer(changed(),'CATALOG',t+2),1,t+2).kind==='FULL'],
 ['取消から復活に対応',()=>{const s=changeServer(changed(),'RESTORE',t+2);return candidate(first(),response(s,1,t+2),t+2).data.schedule[1].state==='ACTIVE'}],
 ['他の利用範囲の応答を拒否',()=>fails(()=>candidate(first(),{...response(changed(),1,t+1),scope:'OTHER'},t+1))],
 ['期限切れのデータを表示しない',()=>localView(first(),'schedule',first().validUntil)===null],
 ['端末時刻が発行時刻より前なら拒否',()=>localView(first(),'schedule',t-1)===null],
 ['権限拒否でキャッシュを開かない',()=>candidate(first(),response({...server(),allowed:false},1,t),t)===null],
 ['壊れた差分は拒否',()=>{const r=response(changed(),1,t+1);r.changes.schedule.upsert[0].label='個人情報';return fails(()=>candidate(first(),r,t+1))}],
 ['片方のデータが破損しても両方を維持',()=>{const c=first(),r=response(changed(),1,t+1);r.changes.catalog.upsert=[{id:'bad'}];return fails(()=>candidate(c,r,t+1))&&c.version===1&&c.data.schedule[1].state==='ACTIVE'}],
 ['古い応答を拒否',()=>{const c=candidate(first(),response(changed(),1,t+1),t+1);return fails(()=>candidate(c,response(server(),0,t+2),t+2))}],
 ['違う差分基準版を拒否',()=>fails(()=>candidate(first(),{...response(changed(),1,t+1),baseVersion:0},t+1))],
 ['重複IDを拒否',()=>{const r=response(server(),0,t);r.data.catalog.push(r.data.catalog[0]);return fails(()=>candidate(null,r,t))}],
 ['不明なデータ項目を拒否',()=>{const c=first();c.data.catalog[0].staffId='X';return !validBundle(c)}],
 ['一覧を開いても元データは変わらない',()=>{const c=first();localView(c,'catalog',t)[0].label='変更';return c.data.catalog[0].label==='試験区分A'}],
 ['差分の削除で不要な行を除く',()=>{const s=server();s.previous=s.current;s.current=bundle(2,{...s.current.data,catalog:[s.current.data.catalog[0]]},t+1);return candidate(first(),response(s,1,t+1),t+1).data.catalog.length===1}],
 ['差分の同一ID削除・追加を拒否',()=>{const r=response(changed(),1,t+1);r.changes.schedule.remove=['FIX_02'];return fails(()=>candidate(first(),r,t+1))}],
 ['同じ版で内容が違う全件応答を拒否',()=>{const r=response(server(),0,t);r.data.catalog[0].label='試験矛盾';return fails(()=>candidate(first(),r,t))}],
 ['破損・未知の応答種別を拒否',()=>fails(()=>candidate(first(),{kind:'UNKNOWN',scope:SCOPE,testOnly:true},t))],
 ['未取得の表示を拒否',()=>localView(null,'schedule',t)===null],
 ['保存状態のJSON復元',()=>validBundle(JSON.parse(JSON.stringify(first())))],
];
export function diagnostics(){return checks.map(([label,fn])=>{try{return {label,ok:fn()===true};}catch{return {label,ok:false};}});}
