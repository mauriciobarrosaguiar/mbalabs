"use client";
import {useRef,useState} from "react";
import {ChevronLeft,ChevronRight,Expand,Play,X} from "lucide-react";
import type {Media} from "./site-content";
import styles from "./landing.module.css";
type Item=Pick<Media,"id"|"category"|"kind"|"title"|"caption"|"youtube_id"|"image_fit"|"image_x"|"image_y"|"url">;
const batch=8;
export default function MediaGallery({items}:{items:Item[]}){
 const [limit,setLimit]=useState(batch),[active,setActive]=useState<number|null>(null);
 const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement|null>(null),touch=useRef<{x:number;y:number}|null>(null);
 const current=active===null?null:items[active];
 function open(i:number,button:HTMLButtonElement){trigger.current=button;setActive(i);dialog.current?.showModal();}
 function move(step:number){setActive(i=>i===null||!items.length?i:(i+step+items.length)%items.length);}
 function close(){dialog.current?.close();}
 return <>
  <div className={styles.compactGallery}>{items.slice(0,limit).map((m,i)=><button key={m.id} type="button" className={styles.compactCard} onClick={e=>open(i,e.currentTarget)} aria-label={"Abrir "+m.title+", mídia "+(i+1)+" de "+items.length}>
   <span className={styles.compactThumb}>{m.kind==="image"&&m.url?<img src={m.url} alt="" loading="lazy" decoding="async" style={{objectFit:m.image_fit,objectPosition:m.image_x+"% "+m.image_y+"%"}}/>:<span className={styles.videoPlaceholder}><Play size={28}/><span>Vídeo</span></span>}<span className={styles.mediaExpand}>{m.kind==="image"?<Expand size={15}/>:<Play size={15}/>}</span></span>
   <span className={styles.compactInfo}><small>{m.category==="turmas"?"ALUNOS E TURMAS":"OPERAÇÕES EM CAMPO"}</small><strong>{m.title}</strong></span>
  </button>)}</div>
  {limit<items.length&&<div className={styles.galleryMore}><button type="button" className={styles.greenButton} onClick={()=>setLimit(n=>n+batch)}>Ver mais mídias ({items.length-limit})</button></div>}
  <dialog ref={dialog} className={styles.galleryDialog} aria-label="Galeria de fotos e vídeos" onClose={()=>{setActive(null);trigger.current?.focus();}} onClick={e=>{if(e.target===e.currentTarget)close();}} onKeyDown={e=>{if(e.target instanceof HTMLVideoElement||e.target instanceof HTMLIFrameElement)return;if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();move(e.key==="ArrowLeft"?-1:1);}}}>
   {current&&<div className={styles.galleryViewer}>
    <header className={styles.viewerHeader}><span role="status">{(active??0)+1} / {items.length}</span><button type="button" onClick={close} aria-label="Fechar galeria" autoFocus><X/></button></header>
    <div className={styles.viewerStage} onTouchStart={e=>{if(current.kind==="image"&&e.touches.length===1)touch.current={x:e.touches[0].clientX,y:e.touches[0].clientY};else touch.current=null;}} onTouchCancel={()=>{touch.current=null;}} onTouchEnd={e=>{const start=touch.current;touch.current=null;if(!start||!e.changedTouches.length)return;const dx=e.changedTouches[0].clientX-start.x,dy=e.changedTouches[0].clientY-start.y;if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.5)move(dx<0?1:-1);}}>
     {current.kind==="image"&&current.url?<img key={current.id} src={current.url} alt={current.title}/>:current.kind==="video"&&current.url?<video key={current.id} src={current.url} controls playsInline preload="metadata" aria-label={current.title}/>:current.youtube_id?<iframe key={current.id} src={"https://www.youtube-nocookie.com/embed/"+current.youtube_id} title={current.title} allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/>:null}
    </div>
    <footer className={styles.viewerFooter}><button type="button" onClick={()=>move(-1)} disabled={items.length<2} aria-label="Mídia anterior"><ChevronLeft/></button><div><strong>{current.title}</strong>{current.caption&&<p>{current.caption}</p>}</div><button type="button" onClick={()=>move(1)} disabled={items.length<2} aria-label="Próxima mídia"><ChevronRight/></button></footer>
   </div>}
  </dialog>
 </>
}
