"use client";
import {useEffect,useRef,useState,type RefObject} from "react";

type Point={x:number;y:number};
type Preview={id:string;name:string;location:string;interest:string;value:string;stage:string;width:number};
type Gesture={preview:Preview;start:Point;point:Point;kind:"touch"|"pointer";identifier:number;active:boolean;timer:number;over:string|null};
type Ghost=Preview&Point&{over:string|null};
const HOLD_MS=280;
const TOUCH_TOLERANCE=9;
const MOUSE_TOLERANCE=5;
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const point=(e:{clientX:number;clientY:number}):Point=>({x:e.clientX,y:e.clientY});
function velocity(position:number,min:number,max:number,edge:number,speed:number){
 if(position<min-edge||position>max+edge)return 0;
 if(position<min+edge)return -speed*Math.min(1,(min+edge-position)/edge);
 if(position>max-edge)return speed*Math.min(1,(position-max+edge)/edge);
 return 0;
}

/**
 * Touch is deliberately handled by non-passive touchmove (not pointer capture):
 * a short swipe must still scroll, but a stationary press lifts the card before
 * the first movement lets the browser start scrolling.
 */
export function useKanbanDrag(board:RefObject<HTMLDivElement|null>,onMove:(id:string,to:string)=>void,blocked:boolean){
 const [ghost,setGhost]=useState<Ghost|null>(null);
 const latest=useRef({onMove,blocked});
 useEffect(()=>{latest.current={onMove,blocked}},[onMove,blocked]);
 useEffect(()=>{
  const node=board.current;if(!node)return;
  let gesture:Gesture|null=null,frame=0,ignoreClickUntil=0,lastTouch=0;
  const read=(target:EventTarget|null):Preview|null=>{
   if(!(target instanceof Element)||target.closest("button,a,input,select,textarea,dialog,[contenteditable=true]"))return null;
   const item=target.closest<HTMLElement>('[data-kanban-draggable="true"]');
   if(!item||!node.contains(item)||latest.current.blocked)return null;
   const get=(key:string)=>item.querySelector<HTMLElement>(key)?.textContent?.trim()??"";
   const id=item.dataset.leadId,stage=item.closest<HTMLElement>("[data-kanban-stage]")?.dataset.kanbanStage;
   if(!id||!stage)return null;
   return {id,stage,name:get("[data-lead-name]"),location:get("[data-lead-location]"),interest:get("[data-lead-interest]"),value:get("[data-lead-value]"),width:Math.min(270,item.getBoundingClientRect().width)};
  };
  function targetStage(p:Point){
   const target=document.elementFromPoint(p.x,p.y)?.closest<HTMLElement>("[data-kanban-stage]");
   return target&&node?.contains(target)?target.dataset.kanbanStage??null:null;
  }
  function update(p:Point){
   if(!gesture?.active)return;
   const over=targetStage(p);gesture.point=p;
   if(gesture.over!==over)gesture.over=over;
   const preview=gesture.preview;
   setGhost(previous=>previous&&previous.x===p.x&&previous.y===p.y&&previous.over===over?previous:{...preview,...p,over});
  }
  function tick(){
   if(!gesture?.active)return;
   const {x,y}=gesture.point,rect=node!.getBoundingClientRect();
   // Continue scrolling even if the finger is held still against an edge.
   if(y>=Math.max(0,rect.top)-30&&y<=Math.min(innerHeight,rect.bottom)+30){
    const vx=velocity(x,Math.max(0,rect.left),Math.min(innerWidth,rect.right),54,18);
    if(vx)node!.scrollLeft+=vx;
   }
   if(x>=rect.left-25&&x<=rect.right+25){
    const vy=velocity(y,0,innerHeight,64,14);
    if(vy)window.scrollBy(0,vy);
   }
   const over=targetStage(gesture.point);
   if(over!==gesture.over)update(gesture.point);
   frame=requestAnimationFrame(tick);
  }
  function activate(){
   if(!gesture||latest.current.blocked)return;
   gesture.active=true;
   node!.dataset.dragActive="true";
   window.getSelection()?.removeAllRanges();
   update(gesture.point);
   frame=requestAnimationFrame(tick);
  }
  function end(commit=false,p?:Point){
   if(!gesture)return false;
   const active=gesture.active;
   const stage=active&&commit?targetStage(p??gesture.point):null;
   const {preview}=gesture;
   clearTimeout(gesture.timer);cancelAnimationFrame(frame);
   gesture=null;frame=0;delete node!.dataset.dragActive;
   if(active){setGhost(null);ignoreClickUntil=performance.now()+450;}
   if(active&&stage&&stage!==preview.stage)latest.current.onMove(preview.id,stage);
   return active;
  }
  function begin(preview:Preview,p:Point,kind:Gesture["kind"],identifier:number){
   end();
   gesture={preview,start:p,point:p,kind,identifier,active:false,timer:0,over:null};
   if(kind==="touch")gesture.timer=window.setTimeout(activate,HOLD_MS);
  }
  function onTouchStart(e:TouchEvent){
   lastTouch=performance.now();
   if(e.touches.length!==1){end();return;}
   const preview=read(e.target),t=e.changedTouches[0];if(!preview||!t)return;
   begin(preview,point(t),"touch",t.identifier);
  }
  function onTouchMove(e:TouchEvent){
   if(gesture?.kind!=="touch")return;
   if(e.touches.length!==1){end();return;}
   const t=Array.from(e.touches).find(t=>t.identifier===gesture?.identifier);if(!t){end();return;}
   const p=point(t);
   if(!gesture.active){
    if(distance(p,gesture.start)>TOUCH_TOLERANCE){end();return;}
    gesture.point=p;return;
   }
   if(e.cancelable)e.preventDefault();
   update(p);
  }
  function onTouchEnd(e:TouchEvent){
   lastTouch=performance.now();
   if(gesture?.kind!=="touch")return;
   const t=Array.from(e.changedTouches).find(t=>t.identifier===gesture?.identifier);if(!t)return;
   if(gesture.active&&e.cancelable)e.preventDefault();
   end(true,point(t));
  }
  function onTouchCancel(){if(gesture?.kind==="touch")end();}
  function onPointerDown(e:PointerEvent){
   if(e.pointerType==="touch"||e.button!==0||!e.isPrimary||performance.now()-lastTouch<500&&lastTouch!==0)return;
   const preview=read(e.target);if(!preview)return;
   begin(preview,point(e),"pointer",e.pointerId);
  }
  function onPointerMove(e:PointerEvent){
   if(gesture?.kind!=="pointer"||gesture.identifier!==e.pointerId)return;
   const p=point(e);
   if(!gesture.active){if(distance(gesture.start,p)<MOUSE_TOLERANCE)return;gesture.point=p;activate();}
   if(gesture.active){e.preventDefault();update(p);}
  }
  function onPointerUp(e:PointerEvent){
   if(gesture?.kind!=="pointer"||gesture.identifier!==e.pointerId)return;
   if(gesture.active)e.preventDefault();
   end(true,point(e));
  }
  function onPointerCancel(e:PointerEvent){if(gesture?.kind==="pointer"&&gesture.identifier===e.pointerId)end();}
  function onContextMenu(e:MouseEvent){
   if(gesture?.kind==="touch"||gesture?.active){e.preventDefault();}
  }
  function onClick(e:MouseEvent){if(e.isTrusted&&performance.now()<ignoreClickUntil){e.preventDefault();e.stopPropagation();}}
  function onKey(e:KeyboardEvent){if(e.key==="Escape"&&gesture){end();e.preventDefault();}}
  function onBlur(){end();}
  function onVisibility(){if(document.hidden)end();}
  function cancelNativeDrag(e:DragEvent){if(e.target instanceof Element&&e.target.closest('[data-kanban-draggable="true"]'))e.preventDefault();}
  node.addEventListener("touchstart",onTouchStart,{passive:true});
  window.addEventListener("touchmove",onTouchMove,{passive:false});
  window.addEventListener("touchend",onTouchEnd,{passive:false});
  window.addEventListener("touchcancel",onTouchCancel);
  node.addEventListener("pointerdown",onPointerDown);
  window.addEventListener("pointermove",onPointerMove,{passive:false});
  window.addEventListener("pointerup",onPointerUp);
  window.addEventListener("pointercancel",onPointerCancel);
  node.addEventListener("contextmenu",onContextMenu);
  node.addEventListener("click",onClick,true);
  node.addEventListener("dragstart",cancelNativeDrag);
  window.addEventListener("keydown",onKey);
  window.addEventListener("blur",onBlur);
  document.addEventListener("visibilitychange",onVisibility);
  return ()=>{
   if(gesture)clearTimeout(gesture.timer);cancelAnimationFrame(frame);delete node.dataset.dragActive;
   node.removeEventListener("touchstart",onTouchStart);
   window.removeEventListener("touchmove",onTouchMove);window.removeEventListener("touchend",onTouchEnd);window.removeEventListener("touchcancel",onTouchCancel);
   node.removeEventListener("pointerdown",onPointerDown);window.removeEventListener("pointermove",onPointerMove);window.removeEventListener("pointerup",onPointerUp);window.removeEventListener("pointercancel",onPointerCancel);
   node.removeEventListener("contextmenu",onContextMenu);node.removeEventListener("click",onClick,true);node.removeEventListener("dragstart",cancelNativeDrag);
   window.removeEventListener("keydown",onKey);window.removeEventListener("blur",onBlur);document.removeEventListener("visibilitychange",onVisibility);
  };
 },[board]);
 return ghost;
}
