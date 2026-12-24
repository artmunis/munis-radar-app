/* Shared pointer-driven swipe for Telegram and installed Web App. */
(function(global){
"use strict";
function decide(dx,dy,width,velocity=0){
 const threshold=Math.max(42,Math.min(95,width*.20));
 return Math.abs(dx)>Math.abs(dy)*1.12&&(Math.abs(dx)>=threshold||(Math.abs(dx)>=30&&Math.abs(velocity)>.62&&Math.sign(dx)===Math.sign(velocity)))?(dx>0?"right":"left"):null;
}
function attach(card,stamp,opt){
 let drag=null,finished=false,timer=0,revision=0;
 const touchCapable=("ontouchstart" in global)||(global.navigator?.maxTouchPoints||0)>0;
 const reduced=global.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches===true;
 const width=()=>Math.max(160,card.offsetWidth||card.getBoundingClientRect().width);
 const clearVisual=()=>{card.classList.remove("gesture-dragging","gesture-return","gesture-flight");card.style.transform="";card.style.opacity="";card.style.removeProperty("--swipe-progress");stamp.textContent="";stamp.classList.remove("gesture-visible","accept","decline");stamp.style.removeProperty("--swipe-progress");stamp.style.color=""};
 function mark(dx,dy){
  const p=Math.min(1,Math.abs(dx)/Math.max(42,width()*.20)),side=dx>0?"right":"left";
  const angle=Math.max(-17,Math.min(17,dx/18));
  card.style.transform=`translate3d(${dx}px,${dy*.65}px,0) rotate(${angle}deg)`;
  card.style.setProperty("--swipe-progress",String(p));
  stamp.textContent=side==="right"?opt.rightText||"ПОДХОДИТ":opt.leftText||"МУСОР";
  stamp.classList.toggle("accept",side==="right");stamp.classList.toggle("decline",side==="left");stamp.classList.toggle("gesture-visible",Math.abs(dx)>8);stamp.style.setProperty("--swipe-progress",String(Math.max(.08,p)));
 }
 function unlock(){opt.busy?.(false)}
 function release(id){try{if(card.hasPointerCapture(id)) card.releasePointerCapture(id)}catch{}}
 function cancel(animate=true){
  if(finished)return;const id=drag?.id,active=drag?.axis==="x";drag=null;revision++;
  if(id!==undefined&&typeof id==="number")release(id);
  if(active&&animate&&!reduced){card.classList.remove("gesture-dragging");card.classList.add("gesture-return");card.style.transform="translate3d(0px,0px,0) rotate(0deg)";stamp.classList.remove("gesture-visible");timer=global.setTimeout(()=>{clearVisual();unlock()},200)}
  else{clearVisual();unlock()}
 }
 function flight(side,dy=0){
  if(finished||!opt.allowed())return;
  finished=true;const id=drag?.id;drag=null;if(id!==undefined&&typeof id==="number")release(id);
  opt.busy?.(true);
  card.classList.remove("gesture-dragging","gesture-return");card.classList.add("gesture-flight");
  const holder=card.parentElement;holder?.classList.add("gesture-saving");
  const sign=side==="right"?1:-1,off=Math.max(global.innerWidth||0,width())*1.35;
  stamp.textContent=side==="right"?opt.rightText||"ПОДХОДИТ":opt.leftText||"МУСОР";stamp.classList.add("gesture-visible");stamp.classList.toggle("accept",sign>0);stamp.classList.toggle("decline",sign<0);stamp.style.setProperty("--swipe-progress","1");
  card.style.transform=`translate3d(${sign*off}px,${dy*.65-24}px,0) rotate(${sign*24}deg)`;card.style.opacity="0";
  const token=++revision;
  timer=global.setTimeout(async()=>{
   if(token!==revision)return;
   if(!card.isConnected){holder?.classList.remove("gesture-saving");unlock();return}
   unlock();
   try{await opt.commit(side)}finally{holder?.classList.remove("gesture-saving");if(card.isConnected){finished=false;clearVisual()}}
  },reduced?0:340);
 }
 function down(e){
  if(finished||drag||!opt.allowed()||e.isPrimary===false||e.button>0||e.target.closest?.("button,a,input,select,textarea"))return;
  global.clearTimeout(timer);clearVisual();
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,axis:null,lastX:e.clientX,lastT:e.timeStamp,v:0}; opt.busy?.(true);
  // Capture only once horizontal intent is clear so native vertical scrolling works.
 }
 function move(e){
  if(!drag||e.pointerId!==drag.id)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y,dt=e.timeStamp-drag.lastT;
  if(dt>0){const v=(e.clientX-drag.lastX)/dt;drag.v=.5*drag.v+.5*v;drag.lastT=e.timeStamp;drag.lastX=e.clientX}
  if(!drag.axis){
   if(Math.abs(dy)>10&&Math.abs(dy)>Math.abs(dx)*1.2){cancel(false);return}
   if(Math.abs(dx)<5||Math.abs(dx)<Math.abs(dy)*.95)return;
   drag.axis="x";card.classList.add("gesture-dragging");if(typeof e.pointerId==="number")try{card.setPointerCapture(e.pointerId)}catch{}
  }
  if(e.cancelable)e.preventDefault();mark(dx,dy);
 }
 function up(e){
  if(!drag||e.pointerId!==drag.id)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y,v=e.timeStamp-drag.lastT>140?0:drag.v,side=drag.axis==="x"?decide(dx,dy,width(),v):null;
  if(side)flight(side,dy);else cancel(true);
 }
 // iOS can cancel PointerEvents while deciding between scrolling and dragging.
 // Use native touch events for touch; PointerEvents remain for mouse/pen.
 const fromTouch=(e,t)=>({target:e.target,pointerId:"touch:"+t.identifier,clientX:t.clientX,clientY:t.clientY,timeStamp:e.timeStamp,button:0,isPrimary:true,cancelable:e.cancelable,preventDefault:()=>e.preventDefault()});
 const findTouch=(list,id)=>Array.from(list||[]).find(t=>"touch:"+t.identifier===id);
 if(touchCapable){
  card.addEventListener("touchstart",e=>{if(e.touches.length!==1){cancel(false);return}down(fromTouch(e,e.changedTouches[0]||e.touches[0]))},{passive:true});
  card.addEventListener("touchmove",e=>{if(!drag||e.touches.length!==1){if(drag)cancel(false);return}const t=findTouch(e.touches,drag.id);if(t){move(fromTouch(e,t));if(drag?.axis==="x"&&e.cancelable)e.preventDefault()}},{passive:false});
  card.addEventListener("touchend",e=>{if(!drag)return;const t=findTouch(e.changedTouches,drag.id);if(t){const horizontal=drag.axis==="x";up(fromTouch(e,t));if(horizontal&&e.cancelable)e.preventDefault()}},{passive:false});
  card.addEventListener("touchcancel",()=>cancel(false),{passive:true});
 }
 const nonTouch=e=>!touchCapable||e.pointerType!=="touch";
 card.addEventListener("pointerdown",e=>{if(nonTouch(e))down(e)});card.addEventListener("pointermove",e=>{if(nonTouch(e))move(e)},{passive:false});card.addEventListener("pointerup",e=>{if(nonTouch(e))up(e)});card.addEventListener("pointercancel",e=>{if(nonTouch(e))cancel(false)});
 card.addEventListener("lostpointercapture",()=>{if(drag&&typeof drag.id==="number")cancel(false)});
 card.addEventListener("pointerleave",e=>{if(nonTouch(e)&&drag&&drag.axis!=="x")cancel(false)});
 return {flight};
}
global.RadarSwipe={attach,decide};
})(typeof window==="undefined"?globalThis:window);
