import {validateSnapshot,APPS} from './auth-connector.mjs';
export const STORAGE_KEY='samuwan_common_core_c138_menu_v098';
export function sameContext(a,b){return !!a&&!!b&&['gas','ref','fp','staffId','expires'].every(k=>a[k]===b[k])}
export async function contextId(v,crypt=globalThis.crypto){
 const bytes=new TextEncoder().encode(JSON.stringify([v.gas,v.ref,v.fp,v.staffId,v.expires]));
 return Array.from(new Uint8Array(await crypt.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
}
export function restoreAccess(storage,id,v,now=Date.now()){
 try{const saved=JSON.parse(storage.getItem(STORAGE_KEY));return saved?.context===id?validateSnapshot(saved.snapshot,v,now):null}catch{return null}
}
export function saveAccess(storage,id,snapshot){
 try{storage.setItem(STORAGE_KEY,JSON.stringify({context:id,snapshot}));return true}catch{return false}
}
export function clearAccess(storage){try{storage.removeItem(STORAGE_KEY)}catch{}}
export function appAvailable(snapshot,app){return !!snapshot&&Object.hasOwn(APPS,app)&&APPS[app].some(action=>{const r=snapshot.apps[app][action];return r.own.allowed||r.others.allowed})}
export function decision(snapshot,app,action,other=false){return snapshot&&Object.hasOwn(APPS,app)&&APPS[app].includes(action)?snapshot.apps[app][action][other?'others':'own']:null}
