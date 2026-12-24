(() => {
"use strict";
const $=id=>document.getElementById(id),$$=s=>[...document.querySelectorAll(s)];
const cfg=window.RADAR_CONFIG||{},apiBase=String(cfg.apiBase||"").replace(/\/$/,"");
const TG=undefined,Device=window.RadarDevice;
let deviceMode=false,pushRegistration=null,pushInfo=null;
const STATUS={new:"Новый",reply:"Откликнуться",active:"В работе",rejected:"Отклонён"};
const TAGS=["3D-анимация","Motion Design","VFX / Reels","Blender","After Effects"];
const REASONS=["Не подходит направление","Слишком низкий бюджет","Неподходящий софт","Оплата через посредника","Подозрительное объявление","Закрыт / не фриланс","Другое"];
const initial=()=>({query:"",tag:"all",source:"all",status:"all",min:0,period:"24",sort:"priority",review:"all"});
const emptyState=()=>({leads:[],sources:[],counts:{all:0,new:0,reply:0,active:0,rejected:0,recent:0,maybe:0,recentMaybe:0},settings:{usd:90,eur:100,filters:[]},sync:null,nextOffset:null,nextCursor:null,feedback:{}});
let historyRecords=[],historyLimit=30,historyDb=null;
let roster=null,rosterBusy=false,rosterAt=0,rosterError="",rosterEpoch=0;
let cloudHistoryRows=[],cloudHistoryData=null,cloudHistoryCursor=null,cloudHistorySide="all",cloudHistoryBusy=false,cloudHistoryEpoch=0,cloudHistoryError="",cloudHistoryAt=0,cloudHistoryQueryTimer=null;

let archiveMode="cloud",reviewMode="new",reviewSkipped=new Set(),reviewUndoStack=[],reviewBusy=false,reviewDrag=false,reviewCurrent=null;
let session="",expiresAt=0,absoluteExpiry=0,renewing=null,activeCalls=0,mutationEpoch=0,autoDelay=60000,needsReopen=false,cloudError=false,data=emptyState(),filter=initial(),selected=[],page="review",busy=false,toastTimer,locked=true;
const node=(tag,cl,txt)=>{const n=document.createElement(tag);if(cl)n.className=cl;if(txt!==undefined)n.textContent=txt;return n};
const btn=(text,cl,fn)=>{const n=node("button",cl,text);n.type="button";n.addEventListener("click",fn);return n};
const days=d=>d&&Number.isFinite(Date.parse(d))?new Intl.DateTimeFormat("ru-RU",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",timeZone:"Asia/Dushanbe"}).format(new Date(d)):"Дата не указана";
const rub=n=>new Intl.NumberFormat("ru-RU",{maximumFractionDigits:0}).format(n)+" ₽";
const money=x=>x.budget||"Не указан";
function toast(s){$("toast").textContent=s;$("toast").classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").classList.remove("show"),3800)}
function box(title,detail){const n=node("div","empty");n.append(node("strong","",title),node("div","",detail));return n}
function safeLink(value){try{const u=new URL(value);if(u.protocol==="https:"&&!u.username&&!u.password)return u.href}catch{}return null}
function link(text,value){const safe=safeLink(value),a=node("a","secondary",text);if(!safe){a.textContent="Ссылка недоступна";return a}a.href=safe;a.rel="noopener noreferrer";a.target="_blank";a.addEventListener("click",event=>{try{if(TG?.initData&&safe.startsWith("https://t.me/")&&TG.openTelegramLink){event.preventDefault();TG.openTelegramLink(safe)}}catch{}});return a}
function checkUrl(){try{const u=new URL(apiBase);return !u.pathname.replace(/^\/$/,"")&&!u.username&&!u.password&&!u.search&&!u.hash&&!/YOUR|REPLACE/i.test(u.host)&&(u.protocol==="https:"||["localhost","127.0.0.1"].includes(u.hostname)&&u.protocol==="http:")}catch{return false}}
function mountBotDeck(root,ready,remote=null){
 const g=id=>root.querySelector('#mr'+id),on=(id,fn)=>g(id).onclick=fn;
 const names={pending:'Корзина · /trash',noise:'Фильтр · /rejected',not_relevant:'Не подходит',not_order:'Не заказ',archived:'Архив',stale:'Устарело'};
 const actions={order:'Подходит',not_order:'Не заказ',not_relevant:'Не подходит',later:'Пропущено'};
 const which=l=>l==='pending'||l==='noise'?'auto':l==='stale'||l==='archived'?'archive':'manual';
 const key=typeof location!=="undefined"&&location.protocol==='http:'?'munis.bot.pc.v2':'munis.bot.deck.v1';
 let cards=[],moves=[],votes=new Map(),current=null,busy=false,epoch=0;
 const el=(t,cls,txt)=>{const n=document.createElement(t);n.className=cls;n.textContent=txt;return n};
 let live=false,botName='',prompted=false,lastLive=0,needReload=false,gesturing=false;
 const safeCode=/^mr_[tm][1-9][0-9]{0,18}_[a-f0-9]{20}$/;
 function freeze(value){
   busy=value;
   for(const id of ['Source','Status','Sort','Live','Clear','Input','Yes','No','NoFit','Later'])g(id).disabled=value;
   g('Undo').disabled=value||!moves.length;g('Export').disabled=value||!cards.some(c=>votes.has(c.id));
 }
 function unpack(raw){
    if(!Array.isArray(raw)||raw.length>400)throw Error('format');
    const map=new Map(),checked=new Map();
    for(const v of raw){
      if(typeof v?.id!=='string'||!safeCode.test(v.id)||map.has(v.id)||typeof v.body!=='string'||!v.body.trim()||
         !Number.isSafeInteger(v.rev)||v.rev<0||!(v.choice==='todo'||Object.hasOwn(actions,v.choice))||
         v.queue!==(v.id[3]==='t'?'trash':'noise')||!Number.isSafeInteger(v.stamp))throw Error('format');
      const valid=/^https:\/\/t\.me\/[a-z][a-z0-9_]{3,31}\/[1-9][0-9]{0,18}$/i.test(v.url||'');
      const id=v.id;
      map.set(id,{id,label:v.queue==='trash'?'pending':'noise',body:mask(v.body),rule:mask(v.why).slice(0,480),score:Number.isFinite(v.score)?v.score:null,url:valid?v.url:'',time:v.stamp*1000,rev:v.rev});
      if(v.choice!=='todo')checked.set(id,{id,action:v.choice});
    }
    return [[...map.values()],checked];
 }
 function localStart(raw,bot){
   const [rows]=unpack(raw.map(r=>({...r,rev:0,choice:'todo'})));
   cards=rows;botName=bot;moves=[];votes.clear();
   try{restore(JSON.parse(localStorage.getItem(key)||'[]'))}catch{}
   g('Source').value='all';g('Status').value='todo';g('Msg').textContent='Снимок с ПК · '+cards.length+' карточек. Корзина и отсеянные.';render();
 }
 async function loadLive(force=false){
   if(!ready()||busy||gesturing||!remote)return;
   if(!force&&(cards.length&&!live||prompted&&Date.now()-lastLive<60000))return;
   const mark=++epoch;prompted=true;lastLive=Date.now();freeze(true);
   g('Msg').textContent='Загружаю из бота…';
   try{
     const result=await remote('/api/swipes');
     if(!ready()||epoch!==mark)return;
     const [rows,checked]=unpack(result.items);
     if(!live){g('Source').value='all';g('Status').value='todo'}
     cards=rows;votes=checked;data.counts.filterPending=rows.filter(c=>!checked.has(c.id)).length;updateFilterBadge(data.counts.filterPending);moves=moves.filter(m=>rows.some(c=>c.id===m.id&&c.rev===m.afterRev));live=true;needReload=false;
     botName=result.botName||'';
     g('Msg').textContent=result.expired?'Нет свежего обмена. Монитор может быть недоступен.':!result.updated?'Монитор ещё не прислал очередь.':'Облако · '+new Date(result.updated*1000).toLocaleString('ru-RU')+' · '+cards.length+' из разрешённых каналов';
     render();
   }catch(e){if(ready()&&epoch===mark)g('Msg').textContent=e.status===403?'Доступ разрешён только владельцу.':e.status===404||e.status===503?'Очередь ещё недоступна на сервере.':'Нет связи с очередью. Нажми «Обновить».'}
   finally{if(epoch===mark)freeze(false)}
 }
 async function commit(c,action,undo=null){
   if(!ready()||busy||needReload||!live||!c)return;
   const token=epoch,prev=votes.get(c.id),old=c.rev;
   const last={id:c.id,prev,src:g('Source').value,st:g('Status').value,sort:g('Sort').value};
   freeze(true);g('Msg').textContent='Сохраняю…';
   try{
     const r=await remote('/api/swipes/vote',{method:'POST',body:{id:c.id,choice:action,rev:old}});
     if(!ready()||token!==epoch)return;
     if(!r?.ok||r.id!==c.id||r.choice!==action||r.rev!==old+1)throw Error('ack');
     c.rev=r.rev;
     if(undo){
       moves.pop();g('Source').value=undo.src;g('Status').value=undo.st;g('Sort').value=undo.sort;
     }else{moves.push({...last,afterRev:r.rev});if(moves.length>100)moves.shift()}
     if(action==='todo')votes.delete(c.id);else votes.set(c.id,{id:c.id,action,at:new Date().toISOString()});data.counts.filterPending=cards.filter(c=>!votes.has(c.id)).length;updateFilterBadge(data.counts.filterPending);
     g('Msg').textContent=undo?'Решение отменено':action==='order'?'В «Подходят» · оценка для обучения сохранена':actions[action]+' · сохранено';
     try{window.Telegram?.WebApp?.HapticFeedback?.selectionChanged?.()}catch{}
     render();
   }catch(e){
     if(!ready()||token!==epoch)return;
     needReload=true;
     g('Msg').textContent=e.status===409?'Карточка изменилась. Нажми «Обновить».':'Сервер не подтвердил решение. Нажми «Обновить» перед продолжением.';
   }finally{if(epoch===token)freeze(false)}
 }
 function badge(c){
   const line=el('div','mbar mlinks','');
   function anchor(name,url){
     const a=el('a','',name);a.href=url;a.target='_blank';a.rel='noreferrer noopener';a.addEventListener('click',e=>{
       try{const tg=window.Telegram?.WebApp;if(tg?.openTelegramLink&&tg.isVersionAtLeast?.('6.1')){tg.openTelegramLink(url);e.preventDefault()}}catch{}});
     return a;
   }
   if(c.url)line.append(anchor('Оригинал ↗',c.url));
   if(votes.get(c.id)?.action==='order'&&safeCode.test(c.id)&&/^[a-z][a-z0-9_]{1,28}bot$/i.test(botName))
      line.append(anchor('Проверить в боте →','https://t.me/'+botName+'?start='+c.id));
   if(line.children.length)g('Stack').append(line);
 }
 on('Live',()=>loadLive(true));
 function restore(rows){
   if(!Array.isArray(rows))return;
   for(const r of rows)if(r&&typeof r.id==='string'&&(/^(trash|munis):[0-9]+$/.test(r.id)||safeCode.test(r.id))&&Object.hasOwn(actions,r.action)&&typeof r.at==='string'&&Number.isFinite(Date.parse(r.at)))votes.set(r.id,{id:r.id,action:r.action,at:r.at});
 }
 function persist(){
   try{localStorage.setItem(key,JSON.stringify([...votes.values()]))}
   catch{g('Msg').textContent='Нет доступа к хранилищу. Сохрани решения в файл перед выходом.'}
 }
 function render(){
   if(!ready())return;gesturing=false;
   g('Live').hidden=!remote;g('Live').disabled=busy;g('Live').textContent=live?'Обновить очередь':'Загрузить очередь';
   g('Files').hidden=live;g('Clear').textContent=live?'К файлам':'Закрыть файл';
   g('Note').textContent=live?'Оценки сохраняются в Radar и передаются облачному монитору. Отклик не отправляется.': 'Локальная оценка. Перед выходом сохрани решения. Свайпы не меняют CRM и обучение.';
   let src=g('Source').value,sort=g('Sort').value,status=g('Status').value;
   const set=cards.filter(r=>src==='all'||which(r.label)===src);
   let list=set.filter(r=>(votes.get(r.id)?.action||'todo')===status);
   list.sort((a,b)=>(sort==='score'?(b.score??-1)-(a.score??-1):0)||(sort==='old'?1:-1)*(a.time-b.time)||a.id.localeCompare(b.id));
   g('Undo').disabled=!moves.length;g('Export').disabled=!cards.some(x=>votes.has(x.id));
   g('Count').replaceChildren(el('span','',list.length+' из '+set.length),el('span','',set.filter(x=>votes.has(x.id)&&votes.get(x.id).action!=='later').length+' проверено'));
   const wrap=g('Stack');wrap.replaceChildren();current=list[0]||null;g('Actions').hidden=!current;
   if(!current){if(live&&!cards.length){wrap.append(el('div','mempty','В последнем снимке нет отсеянных из разрешённых каналов.'));return}wrap.append(el('div','mempty',!cards.length?'Пока нет новых кандидатов от фильтра.':!set.length?'В файле нет таких карточек. Выбери другой раздел.':status==='todo'?'Очередь разобрана. Пропущенные можно открыть отдельно.':'В этой группе пока нет карточек.'));return}
   const c=current,card=el('article','mcard',''),top=el('div','mhead','');
   top.append(el('span','',names[c.label]+'  ·  №'+(safeCode.test(c.id)?c.id.split('_')[1].slice(1):c.id.split(':')[1])),el('strong','',c.score===null?'—':c.score+'/100'));
   card.append(top,el('small','',c.time?new Date(c.time).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'Дата неизвестна'));
   if(c.rule)card.append(el('div','mwhy','Фильтр: '+c.rule));
   card.append(el('div','mbody',c.body));
   const stamp=el('span','mstamp','');card.append(stamp);wrap.append(card);badge(c);
   window.RadarSwipe.attach(card,stamp,{allowed:()=>ready()&&!busy&&!needReload,busy:v=>{gesturing=v},commit:side=>choose(side==='right'?'order':'not_order',c)});

 }
 function choose(action,c=current){
   if(!ready()||busy||!c||c!==current)return;if(needReload){g('Msg').textContent='Сначала нажми «Обновить». Оценки не дублируются.';return}
   if(g('Status').value===action){g('Msg').textContent='Эта оценка уже стоит. Выбери другую или вернись в «На разбор».';return}
   if(live)return commit(c,action);
   moves.push({id:c.id,prev:votes.get(c.id),src:g('Source').value,st:g('Status').value,sort:g('Sort').value});
   if(moves.length>100)moves.shift();
   votes.set(c.id,{id:c.id,action,at:new Date().toISOString()});
   g('Msg').textContent=actions[action]+' · '+(action==='order'?'Смотри список «Подходят»':'Решение можно отменить');
   persist();render();
 }
 on('Yes',()=>choose('order'));on('No',()=>choose('not_order'));on('NoFit',()=>choose('not_relevant'));on('Later',()=>choose('later'));
 on('Undo',()=>{if(busy||!ready()||!moves.length)return;if(live){const m=moves.at(-1);return commit(cards.find(x=>x.id===m.id),m.prev?.action||"todo",m)}const m=moves.pop();if(m.prev)votes.set(m.id,m.prev);else votes.delete(m.id);
   g('Source').value=m.src;g('Status').value=m.st;g('Sort').value=m.sort;g('Msg').textContent='Решение отменено';persist();render()});
 for(const id of ['Source','Sort','Status'])g(id).onchange=render;
 const clear=()=>{epoch++;live=prompted=gesturing=needReload=false;botName="";lastLive=0;freeze(false);cards=[];current=null;moves=[];votes.clear();busy=false;g('Stack').replaceChildren();g('Input').value='';g('Input').disabled=false;g('Msg').textContent='Открой JSONL с ПК. Решения можно вернуть из сохранённого файла.';g('Count').textContent='';g('Actions').hidden=true;g('Export').disabled=g('Undo').disabled=true};
 on('Clear',()=>{if(!ready())return;clear();render()});
 const mask=x=>String(x||'').slice(0,4000).replace(/(?:https?:\/\/|(?:www\.|t\.me\/))\S+/gi,'[ссылка]').replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}|@[\w_]+/gi,'[контакт]').replace(/\+?\d[\d ()\-.]{8,}\d/g,'[телефон]');
 async function read(file){
   if(!file||!ready()||busy||live)return;
   if(file.size>40*1024*1024){g('Msg').textContent='Файл больше 40 МБ. Раздели его на части.';return}
   let rev=++epoch;busy=true;g('Input').disabled=true;
   try{
     const raw=await file.text();if(!ready()||rev!==epoch)return;
     if(raw.trimStart().startsWith('{')&&raw.includes('"munis_recheck_v1"')){
       let x=null;try{x=JSON.parse(raw)}catch{}
       if(x?.format==='munis_recheck_v1'&&x.profile==='munis'&&Array.isArray(x.votes)){
         if(!cards.length){g('Msg').textContent='Сначала открой исходную выгрузку, затем файл решений.';return}
         const allowed=new Set(cards.map(v=>v.id));restore(x.votes.filter(v=>allowed.has(v?.id)));moves=[];persist();g('Msg').textContent='Решения загружены';render();return
       }
     }
     const map=new Map();let bad=0,yes=0;
     for(const line of raw.replace(/^\uFEFF/,'').split(/\r?\n/)){
       if(!line.trim())continue;
       let r;try{r=JSON.parse(line)}catch{bad++;continue}
       if(!r||r.profile!=='munis'||typeof r.record_id!=='string'||!(/^(?:munis|trash):[0-9]+$/).test(r.record_id)||typeof r.text!=='string'){bad++;continue}
       if(r.label==='order'){yes++;continue}
       if(!Object.hasOwn(names,r.label)||r.record_id.startsWith('trash:')!==(r.label==='pending')){bad++;continue}
       const body=mask(r.text).trim();if(!body){bad++;continue}
       map.set(r.record_id,{id:r.record_id,label:r.label,body,rule:mask(r.rule).slice(0,480),time:Date.parse(r.source_timestamp_utc||r.ingestion_timestamp_utc||r.feedback_timestamp_utc)||0,score:Number.isFinite(r.score)?Math.max(0,Math.min(100,Math.round(r.score))):null});
     }
     if(!map.size){g('Msg').textContent='Нет отказов Муниса. Открытый список оставлен без изменений.';return}
     live=false;needReload=false;botName='';cards=[...map.values()];moves=[];votes.clear();
     try{restore(JSON.parse(localStorage.getItem(key)||'[]'))}catch{}
     g('Source').value=cards.some(x=>which(x.label)==='auto')?'auto':cards.some(x=>which(x.label)==='manual')?'manual':'archive';
     g('Status').value='todo';g('Msg').textContent='Фильтр: '+cards.filter(r=>which(r.label)==='auto').length+' · мои отказы: '+cards.filter(r=>which(r.label)==='manual').length+' · архив: '+cards.filter(r=>which(r.label)==='archive').length+(yes?' · без '+yes+' положительных':'')+(bad?' · пропущено: '+bad:'');
     render();
   }catch{g('Msg').textContent='Не удалось открыть выгрузку.'}
   finally{if(rev===epoch){busy=false;g('Input').disabled=false}}
 }
 g('Input').onchange=e=>{const file=e.target.files?.[0];e.target.value='';read(file)};
 on('Export',()=>{
   if(!ready()||busy)return;
   const rows=cards.filter(c=>votes.has(c.id)).map(c=>({...votes.get(c.id),original:c.label}));
   if(!rows.length)return;
   const blob=new Blob([JSON.stringify({format:'munis_recheck_v1',profile:'munis',votes:rows})],{type:'application/json'});
   const a=el('a','','');a.href=URL.createObjectURL(blob);a.download='MUNIS_DECISIONS.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
   g('Msg').textContent='Если файл не скачался, открой разбор в браузере на ПК.';
 });
 document.addEventListener('keydown',e=>{if(root.hidden||!current||!ready()||!root.getClientRects().length||e.repeat||e.target.closest?.('select,input,button,textarea')||e.metaKey||e.ctrlKey||e.altKey)return;
   const t={ArrowLeft:'not_order',ArrowRight:'order',ArrowDown:'later'}[e.key];if(t){e.preventDefault();choose(t)}});
 return {clear,render,read,loadLive,localStart,isBusy:()=>busy||gesturing};
}

const botDeck=mountBotDeck($("mrDeck"),()=>!locked,(path,options)=>call(path,options));
function openFilterQueue(){if(locked||reviewBusy||reviewDrag||botDeck.isBusy())return;reviewMode="bot";go("review");renderReview();botDeck.render();botDeck.loadLive(false)}
$("mrTab").addEventListener("click",openFilterQueue);
$("reviewModeBot").addEventListener("click",openFilterQueue);
function applySession(j){if(typeof j.token!=="string"||!Number.isFinite(Date.parse(j.expiresAt)))throw Error("Некорректная сессия");session=j.token;expiresAt=Date.parse(j.expiresAt);absoluteExpiry=Date.parse(j.absoluteExpiresAt)||expiresAt}
async function rawCall(path,{method="GET",body,anonymous=false}={}){
 const headers={};if(!anonymous)headers.Authorization="Bearer "+session;if(body!==undefined)headers["Content-Type"]="application/json";
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);activeCalls++;
 try{
 const res=await fetch(apiBase+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer",redirect:"error",signal:controller.signal});
 let json;try{json=await res.json()}catch{throw Object.assign(Error("Сервер не ответил корректно"),{status:res.status})}
 if(!res.ok)throw Object.assign(Error(json.error||"Ошибка сервера ("+res.status+")"),{status:res.status});return json;
 }finally{activeCalls--;clearTimeout(timer)}
}
function requireReopen(){lock("Сессия истекла. Повтори сохранённый вход или введи ключ владельца.")}
async function renewDevice(){
 if(!renewing)renewing=(async()=>{const j=await Device.resume(body=>rawCall("/api/device/rotate",{method:"POST",body,anonymous:true}));if(!j)throw Object.assign(Error("Устройство не подтверждено"),{status:401});applySession(j);deviceMode=true;return j})().finally(()=>{renewing=null});
 return renewing;
}
async function ensureSession(){if(!session)return;if(deviceMode&&expiresAt-Date.now()<120000){try{await renewDevice();return}catch(e){if(e.status===401||Date.now()>=expiresAt){requireReopen();throw e}}}if(Date.now()>=expiresAt){requireReopen();throw Error("Сессия истекла")}}
async function call(path,options={}){
 const {anonymous=false,method="GET"}=options;
 if(!anonymous)await ensureSession();
 if(!anonymous&&method!=="GET")mutationEpoch++;
 try{return await rawCall(path,options)}catch(e){if(e.status===401&&!anonymous){if(deviceMode){try{await renewDevice();return await rawCall(path,options)}catch{}}requireReopen();throw Error("Сессия истекла")}throw e}
}
function lock(message){rosterEpoch++;roster=null;rosterAt=0;rosterBusy=false;rosterError="";cloudHistoryEpoch++;cloudHistoryRows=[];cloudHistoryData=null;cloudHistoryAt=0;cloudHistoryBusy=false;cloudHistoryCursor=null;cloudHistorySide="all";$("cloudHistoryList").replaceChildren();$("sourceList").replaceChildren();botDeck.clear();historyRecords=[];$("historyList").replaceChildren();$("historyCount").textContent="0";reviewSkipped.clear();reviewUndoStack=[];reviewCurrent=null;reviewBusy=false;reviewDrag=false;reviewMode="new";archiveMode="cloud";$("swipeStack").replaceChildren();$("rejectedList").replaceChildren();session="";expiresAt=0;absoluteExpiry=0;deviceMode=false;pushInfo=null;data=emptyState();selected=[];filter=initial();locked=true;document.body.classList.add("locked");$("dashboard").hidden=true;$("bottomNav").hidden=true;$("compareTray").hidden=true;$("lockedView").hidden=false;if($("modal").open)$("modal").close();$("leadList").replaceChildren();$("compareList").replaceChildren();$("sourceList").replaceChildren();$("savedList").replaceChildren();$("modalBody").replaceChildren();$$("[data-count], [data-compare-count]").forEach(e=>e.textContent="0");$("authMessage").textContent=message;$("browserKey").value="";$("browserLogin").hidden=!cfg.browserLogin||!!TG?.initData;$("authRetry").hidden=!TG?.initData;$("authRetry").textContent="Подключиться";showResume();}
async function showResume(){try{$("resumeDevice").hidden=!await Device.has()}catch{$("resumeDevice").hidden=true}}
async function openDashboard(){ $("browserKey").value="";locked=false;document.body.classList.remove("locked");$("lockedView").hidden=true;$("dashboard").hidden=false;$("bottomNav").hidden=false;page="review";reviewMode="new";archiveMode="cloud";await fetchData(false,true);go("review");loadHistory();refreshPushState();}
async function login(key){if(busy)return;if(!checkUrl()){lock("API ещё не настроен.");return}busy=true;$("browserSubmit").disabled=true;try{
 const remember=$("rememberDevice").checked;if(remember&&!await Device.available())throw Error("Хранилище недоступно. Сними галочку «Запомнить устройство» для обычного входа.");
 const j=await rawCall("/api/session",{method:"POST",anonymous:true,body:{key,remember}});
 if(j.device){try{if(await Device.has())await Device.revoke(body=>rawCall("/api/device/revoke",{method:"POST",body,anonymous:true}));await Device.save(j.device);deviceMode=true}catch(e){try{await rawCall("/api/device/revoke",{method:"POST",body:{id:j.device.id,token:j.device.token},anonymous:true})}catch{}throw Error("Не удалось сохранить устройство. Войди без галочки или повтори.")}}
 else deviceMode=false;
 applySession(j);await openDashboard();
 }catch(e){lock(e.message||"Не удалось войти")}finally{busy=false;$("browserSubmit").disabled=false}}
async function resumeLogin(){if(busy||!locked)return;busy=true;$("browserSubmit").disabled=true;$("resumeDevice").disabled=true;try{
 if(!checkUrl()||!await Device.has())return;
 $("authMessage").textContent="Подключаю сохранённое устройство…";await renewDevice();await openDashboard();
 }catch(e){lock(e.status===401?"Сохранённый вход больше не действителен. Введи ключ владельца.":"Не получилось подключить устройство. Повтори сохранённый вход или войди по ключу.")}finally{busy=false;$("browserSubmit").disabled=false;$("resumeDevice").disabled=false;showResume()}}
async function logoutDevice(){if(busy||locked)return;busy=true;let revoked=false;try{
 if(deviceMode){try{await rawCall("/api/device/revoke-current",{method:"POST"});revoked=true;await Device.clear()}catch{try{revoked=await Device.revoke(body=>rawCall("/api/device/revoke",{method:"POST",body,anonymous:true}))}catch{}}}
 else{try{if(await Device.has())revoked=await Device.revoke(body=>rawCall("/api/device/revoke",{method:"POST",body,anonymous:true}));else revoked=true}catch{}}
 try{const sub=await pushRegistration?.pushManager.getSubscription();await sub?.unsubscribe()}catch{}
 }finally{busy=false;lock(revoked?"Выход выполнен. Устройство забыто.":"Локальный вход завершён. Серверный отзыв не подтверждён; при необходимости смени ключ владельца.")}
}
function merge(paged,append){const map=new Map((append?data.leads:[]).map(x=>[x.id,x]));for(const l of paged.leads)map.set(l.id,l);const leads=[...map.values()].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)||a.id.localeCompare(b.id));data={...paged,leads};selected=selected.filter(id=>leads.some(l=>l.id===id))}
async function fetchData(append=false,initialLoad=false,quiet=false){if(locked||(!initialLoad&&busy))return;busy=true;const controls=[$("refresh"),$("refreshTop"),$("loadMore")];controls.forEach(x=>x.disabled=true);try{
 const epoch=mutationEpoch,old=append?[]:data.leads,seen=new Set(),wanted=new Set(old.map(l=>l.id));let next=append?data.nextCursor:null;
 if(append&&!next&&data.nextOffset===null)return;let offset=append?data.nextOffset:0,first=null,last=null,rows=[];
 do{const j=await call("/api/radar?limit=100"+(next?"&cursor="+encodeURIComponent(next):"&offset="+(offset||0)));
 if(locked||epoch!==mutationEpoch)return false;if(!first)first=j;last=j;for(const l of j.leads)if(!seen.has(l.id)){seen.add(l.id);wanted.delete(l.id);rows.push(l)}
 next=j.nextCursor;offset=j.nextOffset;if(append||!next||!wanted.size)break;
 }while(true);
 if(locked||epoch!==mutationEpoch)return false;cloudError=false;merge({...first,leads:rows,nextOffset:last.nextOffset,nextCursor:last.nextCursor},append);renderAll();if(!initialLoad&&!append&&!quiet)toast("Облачные данные обновлены");return true
 }catch(e){if(initialLoad)throw e;if(!locked){cloudError=true;syncState();if(!quiet)toast(e.message||"Не удалось обновить")}return false}finally{busy=false;controls.forEach(x=>x.disabled=false)}}
function syncState(){const sync=data.sync||{},last=sync.lastSync||"",fresh=Number.isFinite(Date.parse(last))&&Date.now()-Date.parse(last)<=600000;$$("[data-sync-dot]").forEach(x=>x.className="dot "+(cloudError?"stale":fresh?"fresh":last?"stale":""));$$("[data-sync-caption]").forEach(x=>x.textContent=cloudError?"Облако недоступно":last?"Связь "+days(last):"Нет связи");$("syncHeadline").textContent=cloudError?"Не удалось обновить данные":last?(fresh?"Связь с монитором недавняя":"Связь с монитором устарела"):"Нет синхронизации";$("syncDetails").textContent="Heartbeat: "+(last?days(last):"нет")+" · Доставка: "+(sync.lastDelivery?days(sync.lastDelivery):"нет")+" · ACK: "+(sync.lastAck?days(sync.lastAck)+" ("+sync.lastAckCount+")":"нет")+" · Heartbeat не подтверждает доставку.";$("reviewSync").textContent=$("syncDetails").textContent;const d=sync.diagnostics||{},labels={active_sources:"Активных источников",public_sources:"Проверенных публичных",authorized_private_sources:"Разрешённых закрытых",private_or_unverified_sources:"Всего непубличных / непроверенных",eligible_lead:"Подходящих",eligible_maybe:"Сомнительных",excluded_age:"Старше 24 ч",excluded_profile:"Другой профиль",excluded_feedback:"Уже оценено",excluded_label:"Другой класс",excluded_source:"Источник исключён",excluded_invalid:"Неверные данные",queued:"В очереди ПК",acked_this_cycle:"ACK в цикле",failed_this_cycle:"Ошибок цикла"};const lines=Object.entries(labels).filter(([k])=>Number.isInteger(d[k])).map(([k,v])=>v+": "+d[k]);$("syncDiagnostics").textContent=(lines.length?lines.join(" · "):"Статистика ПК пока отсутствует") + " · Оценки: ожидание "+(data.feedback?.pending||0)+", приняты ПК "+(data.feedback?.applied||0)+", конфликт / сбой "+((data.feedback?.conflict||0)+(data.feedback?.not_found||0)+(data.feedback?.unsupported||0));}
function updateFilterBadge(n){const e=$("filterPendingBadge");if(n===null||n===undefined){e.textContent="—";e.classList.remove("has-pending");return}e.textContent=String(Math.max(0,Number(n)||0));e.classList.toggle("has-pending",Number(n)>0)}
function counts(){updateFilterBadge(data.counts.filterPending);for(const el of $$("[data-count]"))el.textContent=data.counts[el.dataset.count]??0;$("recentCount").textContent=data.counts.recent||0;}
function matches(l){if(l.quality==="maybe"&&l.status==="new")return false;if(filter.status==="all"&&l.status==="rejected")return false;if(filter.status!=="all"&&l.status!==filter.status)return false;if(filter.period!=="all"&&Date.now()-Date.parse(l.date)>Number(filter.period)*36e5)return false;if(filter.tag!=="all"&&!l.tags.includes(filter.tag))return false;if(filter.source!=="all"&&l.kind!==filter.source&&l.source!==filter.source)return false;if(filter.min&&!(l.rub!==null&&l.rub>=filter.min))return false;if(filter.review==="review"&&!l.review||filter.review==="verified"&&l.review)return false;return !filter.query||[l.title,l.task,l.client,l.source,l.requirements].join(" ").toLowerCase().includes(filter.query.toLowerCase())}
function visible(){return data.leads.filter(matches).sort((a,b)=>filter.sort==="date"?Date.parse(b.date)-Date.parse(a.date):filter.sort==="budget"?(b.rub||0)-(a.rub||0):Number(b.kind==="Telegram")-Number(a.kind==="Telegram")||Number(a.review)-Number(b.review)||b.score-a.score||Date.parse(b.date)-Date.parse(a.date))}
function selectLead(id){if(selected.includes(id))selected=selected.filter(x=>x!==id);else if(selected.length<4)selected.push(id);else return toast("Можно сравнить до 4 заказов");renderFeed();renderCompare();renderSelection()}
function renderSelection(){$$("[data-compare-count]").forEach(e=>e.textContent=selected.length);$("compareTray").hidden=locked||page!=="feed"||!selected.length;$("compareTrayText").textContent="Выбрано: "+selected.length+" из 4"}
function card(l){const a=node("article","lead-card"),head=node("div","lead-head"),info=node("div"),meta=node("div","lead-meta");meta.append(node("span","source-badge",l.kind),node("span","",l.source),node("span","",days(l.date)));info.append(meta,btn(l.title,"lead-title",()=>detail(l.id)));const score=node("div","score",l.score+"%");score.append(node("small","","FIT"));head.append(info,score);a.append(head,node("p","summary",l.task));const chips=node("div","chips");l.tags.forEach(t=>chips.append(node("span","chip",t)));if(chips.children.length)a.append(chips);const price=node("div","lead-budget");price.append(node("strong","budget-val",money(l)),node("span","pill "+l.status,STATUS[l.status]||l.status));if(l.quality==="maybe")price.append(node("span","pill review","Сомнительная"));if(l.review)price.append(node("span","pill review","На проверке"));a.append(price);const footer=node("div","lead-footer"),compare=btn(selected.includes(l.id)?"Выбрано":"Сравнить","secondary "+(selected.includes(l.id)?"selected":""),()=>selectLead(l.id));compare.setAttribute("aria-pressed",String(selected.includes(l.id)));footer.append(btn("Подробнее","primary",()=>detail(l.id)),compare,link("Оригинал",l.url));a.append(footer);return a}
function renderedFilters(){const chips=$("activeFilters");chips.replaceChildren();let active=0;for(const [k,v,label] of [["tag",filter.tag,filter.tag],["source",filter.source,filter.source],["period",filter.period,filter.period==="all"?"Все даты":"За "+filter.period+" ч"],["min",filter.min,filter.min?"От "+rub(filter.min):""],["review",filter.review,filter.review==="review"?"На проверке":"Условия указаны"]]){const def=initial()[k];if(v===def)continue;active++;chips.append(btn(label+" ×","chip accent",()=>{filter[k]=def;renderFeed()}))}$("filterCount").hidden=!active;$("filterCount").textContent=active;}
function renderFeed(){const list=$("leadList"),ls=visible();list.replaceChildren();$("resultsCount").textContent=ls.length+" заказ(ов) по фильтру";$("loadedInfo").textContent="Загружено "+data.leads.length+" из "+data.counts.all;$("loadMore").hidden=data.nextOffset===null;$$("[data-filter-status]").forEach(x=>x.setAttribute("aria-pressed",String(x.dataset.filterStatus===filter.status)));$("search").value=filter.query;$("sort").value=filter.sort;renderedFilters();if(!ls.length)list.append(box(data.leads.length?"Нет подходящих объявлений":"Радар пока пуст",data.leads.length?"Измени фильтр, период или загрузи старые записи.":"Запусти разрешённую синхронизацию в локальном мониторе. Уже сохранённые записи будут доступны здесь."));else ls.forEach(l=>list.append(card(l)))}
const ROSTER_STATUS={active:"Активен",disabled:"Отключён",pending:"Ожидает",retry:"Повтор подключения",flood_wait:"Ожидание лимита Telegram",failed:"Не подключён",not_found:"Не найден",not_joined:"Нет членства",approval_pending:"Ожидает подтверждения",unverified:"Не проверен",stale:"Проверка устарела",wrong_id_or_handle:"Адрес не совпал",handle_collision:"Дубликат",existing_policy_conflict:"Конфликт настроек",wrong_id_or_private_type:"Тип не совпал",invalid_type:"Неверный тип"};
async function loadRoster(force=false){if(locked||rosterBusy||!force&&rosterAt&&Date.now()-rosterAt<120000)return;rosterBusy=true;const e=++rosterEpoch;rosterError="";renderSources();try{const j=await call("/api/sources/live");if(!locked&&e===rosterEpoch){if(!Array.isArray(j.sources)||j.sources.length>300||!j.counts)throw Error("Неожиданный список");roster=j;rosterAt=Date.now()}}catch(err){if(!locked&&e===rosterEpoch)rosterError=err.status===404?"Реестр ещё подключается.":"Не удалось обновить список."}finally{if(e===rosterEpoch){rosterBusy=false;renderSources()}}}
function renderSources(){
 if(locked||page!=="sources")return;const cont=$("sourceList");cont.replaceChildren();$("sourceRefresh").disabled=rosterBusy;const c=roster?.counts||{};
 for(const [id,k] of [["rosterActive","active"],["rosterPublic","public"],["rosterPrivate","private"],["rosterPending","pending"]])$(id).textContent=c[k]??"—";
 $("rosterStatus").textContent=rosterError||(roster?.stale?"Последний снимок устарел · "+days(roster.updatedAt):roster?.updatedAt?"Проверено монитором · "+days(roster.updatedAt):rosterBusy?"Получаю живой список…":"Ожидаю первый снимок.");
 if(!roster){cont.append(box("Список пока недоступен",rosterError||"Реестр появится после синхронизации."));return}
 const f=$("sourceScope").value,q=$("sourceSearch").value.toLowerCase().trim();
 const pending=new Set(["pending","retry","flood_wait","approval_pending"]), rows=roster.sources.filter(x=>(!q||(x.title+" "+(x.handle||"")).toLowerCase().includes(q))&&(f==="all"||f==="new"&&x.isNew||f==="active"&&x.status==="active"||f==="private"&&x.kind==="private"||f==="problem"&&x.status!=="active"&&!pending.has(x.status)));
 rows.sort((a,b)=>Number(b.isNew)-Number(a.isNew)||Number(b.status==="active")-Number(a.status==="active")||String(a.title).localeCompare(String(b.title),"ru"));
 $("sourceVisibleCount").textContent=rows.length+" из "+roster.sources.length+" источников";
 if(!rows.length){cont.append(box("Нет совпадений","Измени поиск или категорию."));return}
 for(const x of rows){const a=node("article","source-card roster-card"+(x.isNew?" roster-new":"")),d=node("div","roster-name");const h=node("h3","",x.title||"Без названия");d.append(h);if(x.isNew)d.append(node("span","new-tag","НОВЫЙ"));
 const ok=typeof x.url==="string"&&/^https:\/\/t\.me\/[a-zA-Z][a-zA-Z0-9_]{3,31}$/.test(x.url);
 if(ok)d.append(link("@"+x.url.split("/").at(-1)+" ↗",x.url));else d.append(node("small","muted",x.kind==="private"?"Закрытый рабочий чат":x.handle?"@"+x.handle:"Ссылка недоступна"));
 const st=node("span","roster-pill "+(x.status==="active"?"is-active":pending.has(x.status)?"is-pending":"is-problem"),ROSTER_STATUS[x.status]||"Неизвестно");a.append(d,st);cont.append(a)}
}
$("sourceRefresh").addEventListener("click",()=>loadRoster(true));$("sourceSearch").addEventListener("input",renderSources);$("sourceScope").addEventListener("change",renderSources);

function renderSaved(){const list=$("savedList");list.replaceChildren();if(!data.settings.filters.length)return list.append(box("Сохранённых фильтров нет","Настрой фильтры в радаре и нажми «Сохранить фильтр»."));data.settings.filters.forEach((f,i)=>{const a=node("article","source-card"),d=node("div");d.append(node("h3","",f.name),node("small","",[f.filter.tag==="all"?"Все направления":f.filter.tag,f.filter.period==="all"?"Все даты":f.filter.period+" ч",f.filter.min?"От "+rub(f.filter.min):"Любой бюджет"].join(" · ")));a.append(d,btn("Применить","primary",()=>{filter={...initial(),...f.filter};go("feed")}),btn("×","icon-button",async()=>{if(confirm("Удалить этот сохранённый фильтр?"))await patchSettings({filters:data.settings.filters.filter((_,j)=>i!==j)})}));list.append(a)})}
function renderCompare(){const list=$("compareList");list.replaceChildren();const ls=selected.map(id=>data.leads.find(l=>l.id===id)).filter(Boolean);if(!ls.length)return list.append(box("Выбери заказы","В карточках нажми «Сравнить» и открой эту вкладку."));ls.forEach(l=>{const a=node("article","compare-card");a.append(btn("Убрать","quiet",()=>selectLead(l.id)),node("h3","",l.title),node("div","score",l.score+"%"));for(const [k,v] of [["Бюджет",money(l)],["Способ оплаты",l.payment],["Клиент",l.client],["Источник",l.source],["Дата",days(l.date)],["Требования",l.requirements],["Статус",STATUS[l.status]],["Проверка",l.review?"Требует уточнения":"Условия указаны"]]){const row=node("div","compare-row");row.append(node("small","",k),node("b","",v));a.append(row)}a.append(link("Оригинал",l.url));list.append(a)})}
function renderProfile(){$("rateUsd").value=data.settings.usd;$("rateEur").value=data.settings.eur;$("profileTags").replaceChildren(...TAGS.map(t=>node("span","chip accent",t)))}
function renderAll(){if(locked)return;counts();syncState();renderFeed();renderSources();renderSaved();renderCompare();renderProfile();renderSelection();renderReview()}
const ARCHIVE_STATUS={archive:"Архив (без оценки)",not_order:"Не заказ",not_fit:"Не подходит",ok:"Подходит",unreviewed:"Без оценки",stale:"Устарело",unknown:"Неясная отметка"};
const ARCHIVE_SIDE={right:"Вправо · подходит",left:"Влево · не проходит",review:"Нужна проверка"};
function cloudHistoryParams(cursor){const q=new URLSearchParams({side:cloudHistorySide,status:$("cloudHistoryStatus").value||"all",sort:$("cloudHistorySort").value||"newest",q:$("cloudHistorySearch").value.trim().slice(0,120),limit:"30"});if(cursor)q.set("cursor",cursor);return q}
async function loadCloudArchive(append=false){
 if(locked||cloudHistoryBusy&&append)return;
 const epoch=++cloudHistoryEpoch;cloudHistoryBusy=true;cloudHistoryError="";
 if(!append){cloudHistoryRows=[];cloudHistoryCursor=null}
 renderCloudArchive();try{const j=await call("/api/history?"+cloudHistoryParams(append?cloudHistoryCursor:null));if(locked||epoch!==cloudHistoryEpoch)return;if(!Array.isArray(j.items)||j.items.length>50)throw Error("Неверный формат архива");
 cloudHistoryData=j;cloudHistoryAt=Date.now();const stored=new Map(cloudHistoryRows.map(x=>[x.id,x]));for(const x of j.items)stored.set(x.id,x);cloudHistoryRows=[...stored.values()];cloudHistoryCursor=j.nextCursor||null;
 }catch(e){if(!locked&&epoch===cloudHistoryEpoch)cloudHistoryError=e.status===404?"Импорт ещё не подключён.":"Не удалось получить архив."}finally{if(epoch===cloudHistoryEpoch){cloudHistoryBusy=false;renderCloudArchive()}}
}
function renderCloudArchive(){
 if(locked)return;const cont=$("cloudHistoryList");cont.replaceChildren();const j=cloudHistoryData,a=j?.autoCounts||{};
 $("cloudArchiveCount").textContent=j?String(Object.values(j.counts||{}).reduce((n,x)=>n+(Number(x)||0),0)):"—";
 for(const [id,k] of [["arcRight","right"],["arcLeft","left"],["arcReview","review"]])$(id).textContent=j?String(a[k]||0):"—";
 $("cloudHistoryMsg").textContent=cloudHistoryError||(cloudHistoryBusy?"Загружаю…":j?cloudHistoryRows.length+" из "+j.total+" записей · импорт дополняется":"Ожидаю первый пакет истории");
 $("cloudHistoryMore").hidden=!cloudHistoryCursor;$("cloudHistoryMore").disabled=cloudHistoryBusy;
 $$("[data-archive-side]").forEach(b=>b.classList.toggle("chosen",b.dataset.archiveSide===cloudHistorySide));
 if(!cloudHistoryRows.length){cont.append(box(cloudHistoryBusy?"Загрузка":"Пока пусто",cloudHistoryError||"Архив импортируется небольшими порциями. Можно вернуться позже."));return}
 for(const x of cloudHistoryRows){const r=node("article","history-card archive-result");r.append(node("span","archive-side "+(x.autoSide==="right"?"archive-right":x.autoSide==="left"?"archive-left":"archive-review"),ARCHIVE_SIDE[x.autoSide]||"Не оценено"),node("b","",Number.isFinite(x.autoScore)?x.autoScore+"/100 · текущая оценка":"Без оценки"),node("small","muted","Ранее: "+(ARCHIVE_STATUS[x.status]||x.status||"—")+" · "+days(typeof x.stamp==="number"?new Date(x.stamp*1000).toISOString():x.stamp)),node("p","",String(x.body||"").slice(0,320)));
 if(x.autoReason)r.append(node("small","muted",x.autoReason));const row=node("div","swipe-footer");row.append(btn("Подробнее","secondary",()=>{const b=modal("Архив · "+(ARCHIVE_SIDE[x.autoSide]||"Проверить"));b.append(node("p","muted","Прежняя оценка: "+(ARCHIVE_STATUS[x.status]||x.status||"—")),node("p","",x.body||""),node("p","notice",x.autoReason||"Причина не указана"));if(x.url)b.append(link("Оригинал ↗",x.url))}));if(x.url)row.append(link("Оригинал ↗",x.url));r.append(row);cont.append(r)}
}
$("cloudHistoryAll").addEventListener("click",()=>{cloudHistorySide="all";loadCloudArchive(false)});
$$("[data-archive-side]").forEach(b=>b.addEventListener("click",()=>{cloudHistorySide=b.dataset.archiveSide;loadCloudArchive(false)}));
$("cloudHistoryRefresh").addEventListener("click",()=>loadCloudArchive(false));$("cloudHistoryMore").addEventListener("click",()=>loadCloudArchive(true));$("cloudHistorySearch").addEventListener("input",()=>{clearTimeout(cloudHistoryQueryTimer);cloudHistoryQueryTimer=setTimeout(()=>loadCloudArchive(false),350)});$("cloudHistoryStatus").addEventListener("change",()=>loadCloudArchive(false));$("cloudHistorySort").addEventListener("change",()=>loadCloudArchive(false));
$("cloudHistoryExport").addEventListener("click",async()=>{if(locked||cloudHistoryBusy)return;const b=$("cloudHistoryExport");b.disabled=true;try{let cursor=null,items=[],n=0;do{const j=await call("/api/history?"+cloudHistoryParams(cursor));if(locked)return;items.push(...j.items);cursor=j.nextCursor||null;n++}while(cursor&&n<70);if(cursor)throw Error("Слишком большой экспорт. Выбери категорию.");const a=node("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(items,null,2)],{type:"application/json"}));a.download="MUNIS_ARCHIVE_SORTED.json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);toast("Экспортировано "+items.length)}catch(e){toast(e.message||"Экспорт не выполнен")}finally{b.disabled=false}});
const PAGES=["review","feed","archive","profile","sources","saved","compare"];
const primaryPage=p=>["saved","compare"].includes(p)?"feed":p==="archive"?"review":p;
function go(p,status){if(locked||!PAGES.includes(p)||reviewDrag||botDeck.isBusy())return;page=p;if(status){filter.status=status;filter.period=["all","new"].includes(status)?"24":"all";}for(const x of PAGES)$(x+"Page").hidden=x!==p;$$("[data-page]").forEach(b=>{const primary=!!b.closest(".bottom-nav,.side-nav"),active=b.dataset.page===(primary?primaryPage(p):p);b.classList.toggle("active",active);if(primary){if(active)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current")}});renderAll();try{window.scrollTo(0,0)}catch{}try{if(TG?.isVersionAtLeast?.("6.1")&&TG.BackButton){if(p==="review")TG.BackButton.hide();else TG.BackButton.show()}}catch{}if(p==="profile")refreshPushState();if(p==="sources")loadRoster();if(p==="archive"&&archiveMode==="cloud"&&(!cloudHistoryData||Date.now()-cloudHistoryAt>120000))loadCloudArchive(false);}
function backPage(){if($("modal").open)return closeModal();go(page==="sources"?"profile":["saved","compare"].includes(page)?"feed":"review")}
function modal(title,eyebrow="РАДАР"){const body=$("modalBody");body.replaceChildren();$("modalEyebrow").textContent=eyebrow;body.append(node("h2","",title));if(!$("modal").open)$("modal").showModal();return body}
function closeModal(){$("modal").close();if(!locked)renderSelection()}
function lab(label,input){const l=node("label");l.append(document.createTextNode(label),input);return l}
function select(options,value){const s=node("select");options.forEach(([v,label])=>{const o=node("option","",label);o.value=v;s.append(o)});s.value=value;return s}
function input(type,value,placeholder=""){const i=node("input");i.type=type;i.value=value??"";i.placeholder=placeholder;return i}
function detail(id){const l=data.leads.find(x=>x.id===id);if(!l)return;const b=modal(l.title,l.source+" · "+days(l.date));b.append(node("p","muted",l.client+" · "+l.score+"% соответствие"));const pairs=node("div","detail-pairs");for(const [key,val] of [["Бюджет",money(l)],["Оплата",l.payment]]){const d=node("div");d.append(node("small","",key),node("b","",val));pairs.append(d)}b.append(pairs,node("p","notice",l.reason),node("h3","","Задача"),node("p","",l.task),node("h3","","Требования"),node("p","",l.requirements),link("Открыть оригинал",l.url),node("h3","","Статус Radar"));
 if(l.feedback_sync)b.append(node("p","notice","Оценка ПК: "+feedbackLabel(l)));if(!l.manual)b.append(btn("Исходная ручная карточка","quiet",async()=>{try{const j=await call("/api/leads/"+encodeURIComponent(id)+"/manual-history");if(!j.history)return toast("Ручной карточки нет");const m=modal("Исходная ручная карточка");m.append(node("p","",j.history.snapshot.title),node("p","",j.history.snapshot.task),node("p","muted",j.history.snapshot.notes||""));}catch(e){toast(e.message)}}));const statuses=node("div","status-actions");Object.entries(STATUS).forEach(([k,v])=>statuses.append(btn(v,"secondary "+(k===l.status?"chosen":""),async()=>{if(k==="rejected")return reject(id,l);if(await patchLead(id,{status:k},l))detail(id)})));b.append(statuses);
 if(l.status==="rejected"&&l.reject_reason)b.append(node("p","notice","Причина: "+l.reject_reason));
 const notes=node("textarea");notes.rows=4;notes.maxLength=2000;notes.value=l.notes||"";notes.placeholder="Уточнить срок, аванс, объём…";b.append(lab("Заметка",notes),btn("Сохранить заметку","primary full",async()=>{if(await patchLead(id,{notes:notes.value},l))detail(id)}),node("p","dialog-note","Статусы и заметки остаются в Radar. Явные оценки во вкладке разбора передаются ПК при наличии подтверждённой версии заявки."));
}
function reject(id,l){l=l||data.leads.find(x=>x.id===id);if(!l)return;const b=modal("Причина отклонения");b.append(node("p","",l.title));const sel=select(REASONS.map(x=>[x,x]),REASONS.includes(l.reject_reason)?l.reject_reason:REASONS[0]);b.append(lab("Причина",sel),btn("Отклонить","primary full",async()=>{if(await patchLead(id,{status:"rejected",rejectReason:sel.value},l))closeModal()}),btn("Отмена","secondary full",()=>detail(id)))}
const mutationId=()=>crypto.randomUUID();
function feedbackLabel(l){return ({pending:"ожидает ПК",applied:"подтверждена ПК",conflict:"конфликт с более новой оценкой ПК",not_found:"не найдена на ПК",unsupported:"не поддерживается ПК",cloud_only:"только Radar"})[l.feedback_sync]||"—"}
function replaceLocal(old,l){data.leads=data.leads.map(x=>x.id===l.id?l:x);if(!old)return;const recent=Date.now()-Date.parse(old.date)<=864e5,slot=x=>x.quality==="maybe"&&x.status==="new"?"maybe":x.status;const a=slot(old),b=slot(l);if(a!==b){data.counts[a]=Math.max(0,(data.counts[a]||0)-1);data.counts[b]=(data.counts[b]||0)+1;if(recent&&a==="new")data.counts.recent=Math.max(0,data.counts.recent-1);if(recent&&b==="new")data.counts.recent++;if(recent&&a==="maybe")data.counts.recentMaybe=Math.max(0,data.counts.recentMaybe-1);if(recent&&b==="maybe")data.counts.recentMaybe++}}
async function patchLead(id,patch,l){try{if(!l)throw Error("Обнови карточку");const j=await call("/api/leads/"+encodeURIComponent(id),{method:"PATCH",body:{...patch,...reviewGuard(l),mutationId:mutationId()}});replaceLocal(l,j.lead);renderAll();toast("Изменения сохранены");return true}catch(e){toast(e.message||"Не удалось сохранить");if(e.status===409)await fetchData(false,true,true);return false}}
function filters(){const b=modal("Настроить фильтры");const tag=select([["all","Все направления"],...TAGS.map(x=>[x,x])],filter.tag),source=select([["all","Все источники"],["Telegram","Telegram"],["Веб","Веб"],["Ручной","Ручной"],...data.sources.map(x=>x.source).filter((x,i,a)=>a.indexOf(x)===i).map(x=>[x,x])],filter.source),period=select([["24","За 24 часа"],["168","За неделю"],["720","За месяц"],["all","Все даты"]],filter.period),review=select([["all","Все заказы"],["review","Требуют проверки"],["verified","Условия указаны"]],filter.review),min=input("number",filter.min);min.min=0;min.max=1e9;b.append(lab("Направление",tag),lab("Источник",source),lab("Период",period),lab("Минимальный бюджет, ₽",min),lab("Условия",review),btn("Применить","primary full",()=>{if(!min.reportValidity())return;filter={...filter,tag:tag.value,source:source.value,period:period.value,review:review.value,min:Number(min.value)||0};closeModal();renderFeed()}))}
async function patchSettings(patch){try{const j=await call("/api/settings",{method:"PATCH",body:patch});data.settings=j.settings;await fetchData(false,true);toast("Сохранено");return true}catch(e){toast(e.message||"Не удалось сохранить");return false}}
function saveFilter(){const b=modal("Сохранить фильтр"),name=input("text","","Например: VFX от 20 000 ₽");name.maxLength=80;name.required=true;b.append(lab("Название",name),btn("Сохранить","primary full",async()=>{if(!name.reportValidity())return;if(await patchSettings({filters:[...data.settings.filters,{name:name.value.trim(),filter:{...filter}}]}))closeModal()}))}
function manual(){const b=modal("Добавить публичный заказ");b.append(node("p","dialog-note","Ручная запись для Radar. Не передаётся в локальный бот и не обучает его."));const form=node("form"),fields={title:input("text","","3D-ролик"),client:input("text","","Имя / публичный контакт"),url:input("url","","https://t.me/channel/123"),source:input("text","Ручной импорт"),budget:input("text","","25 000 ₽"),payment:input("text","","Прямая оплата / не указан"),requirements:input("text","","Blender / After Effects"),task:node("textarea")};fields.url.required=true;fields.task.required=true;fields.task.rows=5;fields.task.maxLength=12000;fields.task.placeholder="Что нужно сделать?";fields.title.maxLength=180;fields.client.maxLength=180;fields.source.maxLength=180;fields.budget.maxLength=240;fields.payment.maxLength=240;fields.requirements.maxLength=1000;form.append(...Object.entries(fields).map(([k,x])=>lab({title:"Название",client:"Клиент",url:"Публичная HTTPS-ссылка",source:"Источник",budget:"Бюджет",payment:"Оплата",requirements:"Требования",task:"Текст задачи"}[k],x)));const save=node("button","primary full","Добавить в Radar");save.type="submit";form.append(save);form.addEventListener("submit",async e=>{e.preventDefault();save.disabled=true;try{await call("/api/leads",{method:"POST",body:{...Object.fromEntries(Object.entries(fields).map(([k,x])=>[k,x.value])),date:new Date().toISOString()}});filter.period="all";filter.status="all";await fetchData(false,true);closeModal();go("feed");toast("Заказ добавлен")}catch(e){toast(e.message)}finally{save.disabled=false}});b.append(form)}
const REVIEW_REASONS={notFit:"Не подходит по профилю",falseLead:"Не заказ / ложное",archive:"Архив без оценки"};
const scoreOf=l=>Number.isFinite(l.score)?Math.max(0,Math.min(100,Math.round(l.score))):null;
function reviewCandidates(leads,skip,sort,clock=Date.now(),quality="lead"){
 const items=leads.filter(l=>(l.quality||"lead")===quality&&l.status==="new"&&Date.parse(l.date)>=clock-864e5&&Date.parse(l.date)<=clock+3600000&&!skip.has(l.id));
 return items.sort((a,b)=>sort==="date"?Date.parse(b.date)-Date.parse(a.date):sort==="budget"?(b.rub||0)-(a.rub||0)||Date.parse(b.date)-Date.parse(a.date):(scoreOf(b)??-1)-(scoreOf(a)??-1)||Date.parse(b.date)-Date.parse(a.date));
}
function reviewSummary(l){
 const tags=(l.tags||[]).slice(0,4),directions=tags.length?tags.join(" · "):"Направление не уточнено";
 const budget=l.budget&&!/не указан/i.test(l.budget)?l.budget:"Бюджет уточнить";
 const payment=l.review?"Условия оплаты / бюджет проверить":"Условия указаны";
 return {directions,budget,payment,note:l.reason||"Сверь требования с оригиналом."};
}
function swipeDirection(dx,dy){return Math.abs(dx)>=75&&Math.abs(dx)>1.35*Math.abs(dy)?(dx>0?"yes":"no"):null}
function renderReview(){
 if(locked||reviewDrag||reviewBusy||botDeck.isBusy())return;
 const items=reviewCandidates(data.leads,reviewSkipped,$("reviewSort").value,Date.now(),reviewMode==="maybe"?"maybe":"lead");
 $("reviewQueueCount").textContent=data.counts.recent||0; $("reviewMaybeCount").textContent=data.counts.recentMaybe||0; $("reviewModeMaybe").setAttribute("aria-pressed",String(reviewMode==="maybe")); $("reviewModeNew").setAttribute("aria-pressed",String(reviewMode==="new"));
 $("reviewModeCloud").setAttribute("aria-pressed",String(archiveMode==="cloud"));$("cloudArchive").hidden=archiveMode!=="cloud";$("reviewModeArchived").setAttribute("aria-pressed",String(archiveMode==="archived"));$("reviewModeRejected").setAttribute("aria-pressed",String(archiveMode==="rejected"));$("reviewModeHistory").setAttribute("aria-pressed",String(archiveMode==="history"));
 $("mrTab").setAttribute("aria-pressed",String(reviewMode==="bot"));$("reviewModeBot").setAttribute("aria-pressed",String(reviewMode==="bot"));$("mrDeck").hidden=reviewMode!=="bot";$("reviewExport").hidden=archiveMode==="cloud";$("reviewUndo").disabled=!reviewUndoStack.length;$("reviewUndo").hidden=reviewMode==="bot";
 $("reviewQueue").hidden=reviewMode==="bot";$("reviewRejected").hidden=!["archived","rejected"].includes(archiveMode);$("reviewHistory").hidden=archiveMode!=="history";if(page==="archive"&&archiveMode==="history")renderHistory();
 $("reviewResetSkip").hidden=!reviewSkipped.size;$("reviewLoad").hidden=data.nextOffset===null;$("rejectLoad").hidden=data.nextOffset===null;
 if(reviewMode==="bot"&&page==="review"){botDeck.loadLive(false);return}const stack=$("swipeStack");stack.replaceChildren();reviewCurrent=items[0]||null;$("reviewActions").hidden=!reviewCurrent;$("reviewArchive").hidden=!reviewCurrent;$("reviewNoFit").hidden=!reviewCurrent;
 $("reviewProgress").textContent=items.length+" в разборе · последние 24 ч";
 if(!reviewCurrent){stack.append(box("Всё просмотрено",reviewSkipped.size?"Верни пропущенные или дождись новых заказов.":"Новые заказы появятся после синхронизации. Здесь не показываются завершённые и обработанные заявки."));}
 else{
 const l=reviewCurrent,card=node("article","swipe-card"),score=scoreOf(l),summary=reviewSummary(l);
 card.tabIndex=0;card.setAttribute("aria-label","Карточка заказа, свайп вправо или влево");
 const top=node("div","swipe-card-top"),dial=node("div","swipe-dial");dial.style.setProperty("--fit",String(score??0)+"%");dial.append(node("strong","",score===null?"—":String(score)),node("span","","/ 100"));
 const heading=node("div","swipe-fit");heading.append(node("small","",l.manual?"Расчёт Radar":"Оценка Phase48"),node("b","",score===null?"Нет оценки":score>=80?"Высокое совпадение":score>=60?"Стоит проверить":"Нужно уточнить"));
 const source=node("div","swipe-source");source.append(node("span","source-badge",l.kind),node("span","",l.source+" · "+days(l.date)));heading.append(source);top.append(dial,heading);card.append(top,node("div","swipe-title",l.title));
 const quick=node("div","swipe-brief");quick.append(node("div","eyebrow","КРАТКО · ПО ДАННЫМ КАРТОЧКИ"),node("b","",summary.directions),node("span","",summary.budget+" · "+summary.payment),node("small","",summary.note));card.append(quick);
 const tags=node("div","chips");(l.tags||[]).forEach(t=>tags.append(node("span","chip",t)));if(tags.children.length)card.append(tags);
 const text=node("div","swipe-original");const body=node("p","",l.task);text.append(node("div","eyebrow","ТЕКСТ ИЗ ИСТОЧНИКА (ПОЛУЧЕННЫЙ ФРАГМЕНТ)"),body);card.append(text);
 const footer=node("div","swipe-footer");footer.append(link("Оригинал ↗",l.url),btn("Подробнее","secondary",()=>detail(l.id)));card.append(footer);
 const stamp=node("div","swipe-stamp");card.append(stamp);stack.append(card);
 window.RadarSwipe.attach(card,stamp,{allowed:()=>!locked&&!reviewBusy,busy:v=>{reviewDrag=v},commit:side=>reviewDecide(l,side==="right"?"right":"left",side==="left"?REVIEW_REASONS.falseLead:"")});

 }
 const reject=$("rejectedList");reject.replaceChildren();
 const allRejected=data.leads.filter(l=>l.status==="rejected"),archived=allRejected.filter(isArchived);$("archivedCount").textContent=archived.length;$("declinedCount").textContent=allRejected.length-archived.length;$("archiveQueueLabel").textContent=archiveMode==="archived"?"Архив Radar":"Отсеянные";const sorted=allRejected.filter(l=>isArchived(l)===(archiveMode==="archived")).sort((a,b)=>$("rejectSort").value==="score"?(scoreOf(b)??-1)-(scoreOf(a)??-1)||Date.parse(b.crm_updated_at||b.date)-Date.parse(a.crm_updated_at||a.date):$("rejectSort").value==="reason"?String(a.reject_reason).localeCompare(String(b.reject_reason),"ru")||Date.parse(b.date)-Date.parse(a.date):Date.parse(b.crm_updated_at||b.date)-Date.parse(a.crm_updated_at||a.date));
 if(!sorted.length)reject.append(box(archiveMode==="archived"?"Архив пуст":"Нет отсеянных карточек",archiveMode==="archived"?"Заказы, архивированные без оценки, появятся здесь.":"Здесь появятся отклонённые заявки."));
 sorted.forEach(l=>{const row=node("article","rejected-card");row.append(node("small","",l.source+" · "+days(l.date)+" · "+(scoreOf(l)??"—")+"/100"),node("h3","",l.title),node("span","reject-pill",l.reject_reason||"Причина не указана"),node("small","muted",l.feedback_sync?feedbackLabel(l):"Архив CRM"));const actions=node("div","swipe-footer");actions.append(btn("Вернуть в новые (Radar)","secondary",()=>reviewDecide(l,"restore")),btn("Подробнее","quiet",()=>detail(l.id)));row.append(actions);reject.append(row)});
}
function isArchived(l){return /архив/i.test(l.reject_reason||"")||(!l.reject_reason&&l.last_feedback_action==="archive")}
function reviewGuard(l){return {expectedCrmUpdatedAt:l.crm_updated_at||"",expectedUpdatedAt:l.updated_at||"",expectedStatus:l.status,expectedRevision:l.source_revision||""}}
async function reviewDecide(l,action,reason=""){
 if(reviewBusy||locked||!l)return;
 if(action==="skip"){reviewSkipped.add(l.id);reviewUndoStack.push({skipped:l.id});renderReview();toast("Пропущено без оценки");return;}
 const before={status:l.status,rejectReason:l.reject_reason||"",notes:l.notes||""},patch=action==="right"?{status:"reply",rejectReason:"Подходит / оценка Radar",feedbackAction:"positive"}:action==="restore"?{status:"new",rejectReason:""}:{status:"rejected",rejectReason:reason||REVIEW_REASONS.archive,feedbackAction:action==="archive"?"archive":reason===REVIEW_REASONS.notFit?"not_fit":"false"};
 reviewBusy=true;
 try{
 const j=await call("/api/leads/"+encodeURIComponent(l.id),{method:"PATCH",body:{...patch,...reviewGuard(l),mutationId:mutationId()}});
 if(locked)return;
 replaceLocal(l,j.lead);reviewSkipped.delete(l.id);reviewUndoStack.push({id:l.id,before,after:j.lead,actionId:j.actionId,explicit:!!patch.feedbackAction});reviewUndoStack=reviewUndoStack.slice(-20);closeModal();toast(action==="right"?"В списке откликов":action==="restore"?"Возвращено в новые":"Решение сохранено");
 }catch(e){toast(e.message||"Не удалось сохранить");if(e.status===409&&!locked)await fetchData(false,true,true)}
 finally{reviewBusy=false;renderAll()}
}
function reviewReject(l){if(!l||reviewBusy)return;const b=modal("Почему отклоняем?","ОЦЕНКА ЗАЯВКИ");b.append(node("p","",l.title),btn("Не подходит мне","secondary full",()=>reviewDecide(l,"left",REVIEW_REASONS.notFit)),btn("Это не заказ / мусор","secondary full",()=>reviewDecide(l,"left",REVIEW_REASONS.falseLead)),btn("В архив без оценки","secondary full",()=>reviewDecide(l,"archive",REVIEW_REASONS.archive)),btn("Отмена","quiet full",closeModal));}
async function reviewUndo(){
 if(reviewBusy||!reviewUndoStack.length||locked)return;
 const entry=reviewUndoStack.at(-1);
 if(entry.skipped){reviewSkipped.delete(entry.skipped);reviewUndoStack.pop();renderReview();return}
 reviewBusy=true;try{const j=await call("/api/leads/"+encodeURIComponent(entry.id),{method:"PATCH",body:{...entry.before,...reviewGuard(entry.after),mutationId:mutationId(),...(entry.explicit?{feedbackAction:"undo",undoOf:entry.actionId}:{})}});if(locked)return;data.leads=data.leads.map(l=>l.id===entry.id?j.lead:l);reviewUndoStack.pop();await fetchData(false,true,true);toast("Решение отменено")}catch(e){toast(e.message||"Не удалось отменить");if(e.status===409){reviewUndoStack.pop();await fetchData(false,true,true)}}finally{reviewBusy=false;renderAll()}
}
$("reviewModeMaybe").addEventListener("click",()=>{if(!botDeck.isBusy()&&!reviewDrag){reviewMode="maybe";renderReview()}});$("reviewModeNew").addEventListener("click",()=>{if(!botDeck.isBusy()&&!reviewDrag){reviewMode="new";renderReview()}});$("reviewModeArchived").addEventListener("click",()=>{archiveMode="archived";renderReview()});$("reviewModeCloud").addEventListener("click",()=>{archiveMode="cloud";renderReview();loadCloudArchive(false)});$("reviewModeRejected").addEventListener("click",()=>{archiveMode="rejected";renderReview()});$("reviewSort").addEventListener("change",renderReview);$("rejectSort").addEventListener("change",renderReview);
$("reviewYes").addEventListener("click",()=>reviewDecide(reviewCurrent,"right"));$("reviewNo").addEventListener("click",()=>reviewDecide(reviewCurrent,"left",REVIEW_REASONS.falseLead));$("reviewNoFit").addEventListener("click",()=>reviewDecide(reviewCurrent,"left",REVIEW_REASONS.notFit));$("reviewSkip").addEventListener("click",()=>reviewDecide(reviewCurrent,"skip"));$("reviewArchive").addEventListener("click",()=>reviewDecide(reviewCurrent,"archive",REVIEW_REASONS.archive));$("reviewUndo").addEventListener("click",reviewUndo);$("reviewResetSkip").addEventListener("click",()=>{reviewSkipped.clear();renderReview()});$("reviewLoad").addEventListener("click",()=>fetchData(true));$("rejectLoad").addEventListener("click",()=>fetchData(true));
document.addEventListener("keydown",e=>{if(locked||page!=="review"||!["new","maybe"].includes(reviewMode)||$("modal").open||e.repeat||e.target.closest?.("input,textarea,select,button,a"))return;if(e.key==="ArrowRight"){e.preventDefault();reviewDecide(reviewCurrent,"right")}else if(e.key==="ArrowLeft"){e.preventDefault();reviewDecide(reviewCurrent,"left",REVIEW_REASONS.falseLead)}else if(e.key==="ArrowDown"){e.preventDefault();reviewDecide(reviewCurrent,"skip")}});
async function exportFeedback(){
 if(locked||reviewBusy)return;
 reviewBusy=true;try{let offset=0,records=[],pages=0;
 while(offset!==null&&pages++<50){const j=await call("/api/feedback?limit=100&offset="+offset);records.push(...j.records);offset=j.nextOffset;}
 if(locked)return;
 const unique=[...new Map(records.map(x=>[x.record_id,x])).values()];
 if(!unique.length){toast("Пока нет явно оценённых публичных заявок");return}
 const blob=new Blob([unique.map(r=>JSON.stringify(r)).join("\n")+"\n"],{type:"application/x-ndjson;charset=utf-8"}),url=URL.createObjectURL(blob),a=node("a");
 a.href=url;a.download="RADAR_FEEDBACK_FOR_REVIEW.jsonl";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);
 toast("Оценок: "+unique.length+(offset!==null?" · экспорт ограничен 5000":" · проверь перед отправкой"));
 }catch(e){toast(e.message||"Не удалось выгрузить оценки")}finally{reviewBusy=false;renderReview()}
}
$("reviewExport").addEventListener("click",exportFeedback);
const HISTORY_LABELS={order:"Подходит",not_relevant:"Не подходит",not_order:"Не заказ",archived:"Архив",stale:"Устарело"};
function historySanitize(input){return String(input||"").replace(/https?:\/\/\S+|(?:www\.|t\.me\/)\S+/gi,"[link]").replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|(?<!\w)@[\w_]+/gi,"[contact]").replace(/(?<!\w)\+?\d[\d ().-]{8,}\d(?!\w)/g,"[contact]").replace(/\b\d{5,}:[A-Za-z0-9_-]{20,}\b|\b(?:sk|ghp|gho|xox[bp])[-_][A-Za-z0-9_-]{16,}\b|\b[A-Fa-f0-9]{32,}\b/g,"[redacted]").slice(0,4000)}
function normalizeHistory(r){
 if(!r||r.profile!=="munis"||typeof r.record_id!=="string"||!/^munis:[0-9]+$/.test(r.record_id)||!Object.hasOwn(HISTORY_LABELS,r.label)||typeof r.text!=="string")return null;
 const text=historySanitize(r.text).trim();if(!text)return null;
 const date=x=>typeof x==="string"&&Number.isFinite(Date.parse(x))?new Date(x).toISOString():null;
 return {record_id:r.record_id,profile:"munis",label:r.label,feedback:String(r.feedback||"").slice(0,24),source_timestamp_utc:date(r.source_timestamp_utc),feedback_timestamp_utc:date(r.feedback_timestamp_utc),category:String(r.category||"").slice(0,80),source:"Локальный архив Phase48",score:Number.isFinite(r.score)?Math.max(0,Math.min(100,Math.round(r.score))):null,text,label_strength:["archived","stale"].includes(r.label)?"weak_dismissal":"explicit"};
}
function openHistory(){if(historyDb)return Promise.resolve(historyDb);return new Promise((resolve,reject)=>{const q=indexedDB.open("munis-radar-owner-history-v1",1);q.onupgradeneeded=()=>{q.result.createObjectStore("records",{keyPath:"record_id"})};q.onsuccess=()=>{historyDb=q.result;resolve(historyDb)};q.onerror=()=>reject(q.error)})}
async function historyRead(){const db=await openHistory();return new Promise((resolve,reject)=>{const tx=db.transaction("records","readonly"),q=tx.objectStore("records").getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)})}
async function historyWrite(records,clear=false){const db=await openHistory();return new Promise((resolve,reject)=>{const tx=db.transaction("records","readwrite"),store=tx.objectStore("records");if(clear)store.clear();records.forEach(r=>store.put(r));tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)})}
async function loadHistory(){if(locked)return;try{const records=await historyRead();if(!locked){historyRecords=records.filter(r=>r.profile==="munis");$("historyCount").textContent=historyRecords.length;renderHistory()}}catch{toast("Локальный архив недоступен в этом устройстве")}}
function renderHistory(){if(locked)return;$("historyCount").textContent=historyRecords.length;const f=$("historyFilter").value,s=$("historySort").value;const list=historyRecords.filter(r=>f==="all"||(r.reviewLabel||r.label)===f||(f==="archived"&&(r.reviewLabel||r.label)==="stale")).sort((a,b)=>s==="score"?(b.score??-1)-(a.score??-1):s==="review"?Number(!!b.reviewLabel)-Number(!!a.reviewLabel)||Date.parse(b.reviewAt||b.feedback_timestamp_utc||0)-Date.parse(a.reviewAt||a.feedback_timestamp_utc||0):Date.parse(b.source_timestamp_utc||b.feedback_timestamp_utc||0)-Date.parse(a.source_timestamp_utc||a.feedback_timestamp_utc||0));const root=$("historyList");root.replaceChildren();$("historyMore").hidden=list.length<=historyLimit;if(!list.length)root.append(box("Локальный архив пуст","Выбери MUNIS_OWNER_HISTORY.jsonl. Старые оценки не перемешиваются с новыми заказами."));
 list.slice(0,historyLimit).forEach(r=>{const card=node("article","rejected-card");card.append(node("small","",days(r.source_timestamp_utc||r.feedback_timestamp_utc)+" · "+(r.score??"—")+"/100"),node("h3","",r.text.slice(0,150)),node("span","reject-pill",HISTORY_LABELS[r.label]+(r.reviewLabel?" → "+HISTORY_LABELS[r.reviewLabel]:"")));card.append(btn("Перепроверить","secondary full",()=>historyDetail(r)));root.append(card)});
}
function historyDetail(r){const b=modal("Архив · "+HISTORY_LABELS[r.label],"ТОЛЬКО НА ЭТОМ УСТРОЙСТВЕ");b.append(node("p","",r.text),node("p","notice","Исходная оценка остаётся сохранённой. Новая оценка — отдельно."));for(const k of ["order","not_relevant","not_order","archived"])b.append(btn(HISTORY_LABELS[k],"secondary full",async()=>{if(locked)return;const n={...r,reviewLabel:k,reviewAt:new Date().toISOString()};try{await historyWrite([n]);if(!locked){historyRecords=historyRecords.map(x=>x.record_id===r.record_id?n:x);closeModal();renderHistory();toast("Новая оценка сохранена локально")}}catch{toast("Не удалось сохранить архив")}}));}
async function importHistory(file){if(locked||!file)return;if(file.size>20*1024*1024){toast("Файл больше 20 МБ");return}try{const lines=(await file.text()).replace(/^\uFEFF/,"").split(/\r?\n/);const current=new Map((await historyRead()).map(r=>[r.record_id,r]));const imported=new Map();let skipped=0;for(const line of lines){if(!line.trim())continue;try{const r=normalizeHistory(JSON.parse(line));if(!r){skipped++;continue}const previous=current.get(r.record_id);if(previous?.reviewLabel){r.reviewLabel=previous.reviewLabel;r.reviewAt=previous.reviewAt}imported.set(r.record_id,r)}catch{skipped++}}
 if(locked)return;await historyWrite([...imported.values()]);await loadHistory();if(!locked)toast("Импортировано "+imported.size+" · пропущено "+skipped);
 }catch{toast("Не удалось импортировать файл. Нужен JSONL из Phase48.")}}
function exportHistory(){if(locked)return;const out=historyRecords.map(r=>{const label=r.reviewLabel||r.label;if(!["order","not_relevant","not_order"].includes(label))return null;return {...r,label,feedback:label==="order"?"ok":label==="not_relevant"?"not_fit":"bad",feedback_source:r.reviewLabel?"radar_history_review":"phase48_history",original_label:r.label,feedback_timestamp_utc:r.reviewAt||r.feedback_timestamp_utc,label_strength:"explicit",text_snapshot:"stored_card"}}).filter(Boolean);if(!out.length){toast("Нет явных оценок для обучения");return}const blob=new Blob([out.map(r=>JSON.stringify(r)).join("\n")+"\n"],{type:"application/x-ndjson;charset=utf-8"}),url=URL.createObjectURL(blob),a=node("a");a.href=url;a.download="MUNIS_HISTORY_FEEDBACK_FOR_REVIEW.jsonl";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);toast("Экспортировано "+out.length+" явных оценок");}
$("reviewModeHistory").addEventListener("click",()=>{archiveMode="history";historyLimit=30;renderReview();loadHistory()});$("historyFile").addEventListener("change",e=>{const file=e.target.files?.[0];e.target.value="";importHistory(file)});$("historyFilter").addEventListener("change",()=>{historyLimit=30;renderHistory()});$("historySort").addEventListener("change",()=>{historyLimit=30;renderHistory()});$("historyMore").addEventListener("click",()=>{historyLimit+=30;renderHistory()});$("historyExport").addEventListener("click",exportHistory);$("historyClear").addEventListener("click",async()=>{if(locked||!confirm("Очистить только локальную копию архива на этом устройстве? Файл и база ПК останутся."))return;try{await historyWrite([],true);await loadHistory()}catch{toast("Не удалось очистить архив")}});
function exportData(){if(locked)return;const hasPrivate=data.leads.some(l=>/^https:\/\/t\.me\/c\//.test(l.url||""));if(hasPrivate&&!confirm("В выгрузке могут быть данные разрешённых закрытых групп. Сохраняй файл только для себя и не отправляй другим без разрешения. Продолжить?"))return;const file=new Blob([JSON.stringify({version:1,profile:"munis",exportedAt:new Date().toISOString(),leads:data.leads},null,2)],{type:"application/json"}),url=URL.createObjectURL(file),a=node("a");a.href=url;a.download="munis-radar-loaded.json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);toast("Экспорт загруженных записей подготовлен")}
$$("[data-page]").forEach(b=>b.addEventListener("click",()=>go(b.dataset.page,b.dataset.status)));
$$("[data-filter-status]").forEach(b=>b.addEventListener("click",()=>{filter.status=b.dataset.filterStatus;filter.period=["new","all"].includes(filter.status)?"24":"all";go("feed")}));
$("search").addEventListener("input",e=>{filter.query=e.target.value;renderFeed()});$("sort").addEventListener("change",e=>{filter.sort=e.target.value;renderFeed()});$("filtersBtn").addEventListener("click",filters);$("resetFilters").addEventListener("click",()=>{filter=initial();renderFeed()});$("saveFilterBtn").addEventListener("click",saveFilter);$("addBtn").addEventListener("click",manual);$("loadMore").addEventListener("click",()=>fetchData(true));$("refresh").addEventListener("click",()=>fetchData());$("refreshTop").addEventListener("click",()=>fetchData());$("clearCompare").addEventListener("click",()=>{selected=[];renderFeed();renderCompare();renderSelection()});$("closeModal").addEventListener("click",closeModal);$("saveRates").addEventListener("click",()=>{if($("rateUsd").reportValidity()&&$("rateEur").reportValidity())patchSettings({usd:Number($("rateUsd").value),eur:Number($("rateEur").value)})});$("logoutBtn").addEventListener("click",logoutDevice);$("exportBtn").addEventListener("click",exportData);
$("resumeDevice").addEventListener("click",resumeLogin);$("authRetry").addEventListener("click",()=>login());$("browserSubmit").addEventListener("click",()=>{const key=$("browserKey").value;$("browserKey").value="";login(key)});
const installed=()=>window.matchMedia?.("(display-mode: standalone)")?.matches||navigator.standalone===true;
const pwaPushSupported=()=>installed()&&"serviceWorker" in navigator&&typeof Notification!=="undefined"&&typeof PushManager!=="undefined";
async function setupPush(){if(!pwaPushSupported())return;try{await navigator.serviceWorker.register("./sw.js?v=2",{scope:"./"});pushRegistration=await navigator.serviceWorker.ready;if(!locked)refreshPushState()}catch{pushRegistration=null}}
function showPush(message,enable=false,disable=false){$("pushStatus").textContent=message;$("pushEnable").disabled=!enable;$("pushDisable").hidden=!disable}
async function refreshPushState(){
 if(locked)return;$("deviceStatus").textContent=deviceMode?"Устройство запомнено. Вход действует до 30 дней, можно отозвать кнопкой выхода.":"Вход без запоминания: 2 часа. Для уведомлений войди с галочкой «Запомнить устройство».";
 pushInfo=null;if(!deviceMode){showPush("Включи запоминание устройства при входе.");return}if(!pwaPushSupported()){showPush("Добавь Radar на экран «Домой» из Safari и открой ярлык. Уведомления доступны в установленном веб-приложении iOS 16.4+.");return}
 if(!pushRegistration){showPush("Уведомления загружаются. Если не появились, закрой и открой Radar снова.");return}
 try{pushInfo=await call("/api/push/status");const sub=await pushRegistration.pushManager.getSubscription();
 if(!pushInfo.enabled){showPush("Сервер уведомлений ещё не настроен.");return}
 if(Notification.permission==="denied"){showPush("Уведомления запрещены. Разреши их в Настройках iPhone → Уведомления.",false,!!sub||pushInfo.subscribed);return}
 if(sub&&pushInfo.subscribed&&Notification.permission==="granted"){showPush("Уведомления включены для этого устройства.",false,true);return}
 showPush("Нажми «Включить уведомления» и разреши их в системном окне.",true,!!sub||pushInfo.subscribed);
 }catch(e){showPush("Не удалось проверить уведомления: "+(e.message||"нет связи"))}
}
const decodeVapid=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
$("pushEnable").addEventListener("click",async()=>{
 if(locked||!deviceMode||!pushRegistration||!pushInfo?.enabled)return;
 $("pushEnable").disabled=true;let created=null;
 try{const permission=await Notification.requestPermission();if(permission!=="granted"){showPush("Разрешение не получено. Можно включить его в настройках iPhone.");return}
 const key=decodeVapid(pushInfo.publicKey);let sub=await pushRegistration.pushManager.getSubscription();
 if(sub&&sub.options?.applicationServerKey){const old=new Uint8Array(sub.options.applicationServerKey);if(old.length!==key.length||old.some((v,i)=>v!==key[i])){await sub.unsubscribe();sub=null}}
 if(!sub){sub=await pushRegistration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});created=sub}
 await call("/api/push/subscribe",{method:"POST",body:sub.toJSON()});showPush("Уведомления включены.",false,true);
 }catch(e){try{await created?.unsubscribe()}catch{}showPush("Не удалось включить уведомления: "+(e.message||"ошибка"),true)}
});
$("pushDisable").addEventListener("click",async()=>{let ok=false;try{await call("/api/push/unsubscribe",{method:"POST"});ok=true}catch{}try{const sub=await pushRegistration?.pushManager.getSubscription();await sub?.unsubscribe()}catch{}showPush(ok?"Уведомления отключены.":"Уведомления отключены локально; серверный отзыв не подтверждён.",true,false)});
lock("Войди по приватному ключу владельца.");if(!checkUrl())lock("API ещё не настроен.");else resumeLogin();setupPush();let autoTimer=null,autoRunning=false;
async function autoRefresh(){if(autoRunning)return;autoRunning=true;try{
 if(!locked&&!document.hidden&&!busy&&!reviewBusy&&!reviewDrag&&!botDeck.isBusy()&&activeCalls===0&&!$("modal").open){
   if(page==="review"&&reviewMode==="bot")botDeck.loadLive(false);if(page==="sources")loadRoster(false);
  const ok=await fetchData(false,false,true);
  autoDelay=ok?60000:Math.min(300000,Math.max(60000,autoDelay*2));
 }
 }finally{autoRunning=false;clearTimeout(autoTimer);autoTimer=setTimeout(autoRefresh,autoDelay)}}
autoTimer=setTimeout(autoRefresh,60000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&!locked&&!autoRunning){clearTimeout(autoTimer);autoDelay=60000;autoTimer=setTimeout(autoRefresh,500)}});

})();
