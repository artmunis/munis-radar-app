/* Local device token only. Password and access bearer never persisted. */
(() => {
 "use strict";
 const DB="munis-radar-device-v1",STORE="owner",KEY="device",MAX=8;
 const random=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
 let connection;
 function open(){if(connection)return connection;connection=new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error("Хранилище устройства занято"))}).catch(e=>{connection=null;throw e});return connection}
 async function change(fn){const db=await open();return new Promise((resolve,reject)=>{let out;const tx=db.transaction(STORE,"readwrite"),store=tx.objectStore(STORE),r=store.get(KEY);r.onsuccess=()=>{try{const result=fn(r.result||{});out=result.out;if(result.save)store.put(result.save,KEY)}catch(e){out=e;tx.abort()}};tx.oncomplete=()=>resolve(out);tx.onerror=tx.onabort=()=>reject(out instanceof Error?out:tx.error||Error("Нет доступа к хранилищу"))})}
 async function acquire(owner){return change(s=>{if(s.lease?.until>Date.now()&&s.lease.owner!==owner)return {out:false};return {out:true,save:{...s,lease:{owner,until:Date.now()+90000}}}})}
 async function withLease(fn){const owner=crypto.randomUUID();if(!await acquire(owner))throw Error("Radar уже подключается в другом окне. Повтори через минуту.");
 const access=async f=>change(s=>{if(s.lease?.owner!==owner)throw Error("Хранилище изменилось");const result=f(s);return {out:result.out,save:result.save?{...result.save,lease:{owner,until:Date.now()+90000}}:undefined}});
 try{return await fn(access)}finally{try{await change(s=>s.lease?.owner===owner?{save:{...s,lease:null}}:{})}catch{}}
 }
 function valid(s){return typeof s.id==="string"&&Array.isArray(s.tokens)&&s.tokens.length&&Date.parse(s.expiresAt)>Date.now()}
 async function available(){try{await change(s=>({out:true,save:s}));return true}catch{return false}}
 async function has(){return change(s=>({out:!!valid(s)}))}
 async function save(device){if(!device?.id||typeof device.token!=="string"||!device.expiresAt)throw Error("Неверный ответ устройства");await withLease(async access=>access(()=>({save:{id:device.id,tokens:[device.token],expiresAt:device.expiresAt}})))}
 async function clear(){await withLease(async access=>access(()=>({save:{}})))}
 async function resume(request){
 return withLease(async access=>{
 let s=await access(s=>({out:s}));if(!valid(s)){await access(()=>({save:{}}));return null}
 // If a response was lost, try the newest candidate first; old hash remains a fallback.
 // Persist the successor before sending. No other tab can replace it while lease is held.
 while(s.tokens.length){
  if(s.tokens.length>=MAX)throw Error("Не удалось подтвердить сохранённый вход. Войди по ключу снова.");
  const token=s.tokens.at(-1),nextToken=random();
  s={...s,tokens:[...s.tokens,nextToken]};await access(()=>({save:s}));
  let response;
  try{response=await request({id:s.id,token,nextToken})}catch(e){if(e.status!==401)throw e;s={...s,tokens:s.tokens.filter(t=>t!==token&&t!==nextToken)};await access(()=>({save:s}));continue}
  s={id:s.id,tokens:[nextToken],expiresAt:response.deviceExpiresAt||s.expiresAt};await access(()=>({save:s}));return response;
 }
 await access(()=>({save:{}}));return null;
 })
 }
 async function revoke(request){
 return withLease(async access=>{const s=await access(s=>({out:s}));let ok=false;
 try{if(valid(s))for(const token of [...s.tokens].reverse()){try{await request({id:s.id,token});ok=true;break}catch(e){if(e.status!==401)break}}return ok}finally{await access(()=>({save:{}}))}
 })
 }
 window.RadarDevice={available,has,save,clear,resume,revoke};
})();
