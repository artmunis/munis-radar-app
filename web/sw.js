/* Network only: deliberately no fetch handler, caches or order data. */
self.addEventListener("install",event=>event.waitUntil(self.skipWaiting()));
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
self.addEventListener("push",event=>{
 let tag="radar-new-order";try{const d=event.data?.json();if(/^[A-Za-z0-9_-]{16,32}$/.test(d?.tag||""))tag=d.tag}catch{}
 event.waitUntil(self.registration.showNotification("MUNIS Radar",{body:"Новый заказ в Radar",tag,icon:"./icons/icon-192.png",badge:"./icons/icon-192.png",renotify:false}));
});
self.addEventListener("notificationclick",event=>{
 event.notification.close();event.waitUntil((async()=>{const url=new URL("./",self.registration.scope).href;const windows=await self.clients.matchAll({type:"window",includeUncontrolled:true});for(const w of windows){if(w.url.startsWith(url)){await w.focus();return}}await self.clients.openWindow(url)})());
});
