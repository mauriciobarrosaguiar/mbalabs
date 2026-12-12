"use client";
import {useState} from "react";
import styles from "./admin.module.css";
type Props={url?:string;title:string;category:string;fit:"contain"|"cover";x:number;y:number};
export default function MediaFraming({url,title,category,fit:initialFit,x:initialX,y:initialY}:Props){
 const [fit,setFit]=useState(initialFit??"contain"),[x,setX]=useState(initialX??50),[y,setY]=useState(initialY??50);
 const ratio=category==="instrutor"?"3/4":category==="capa"?"16/9":"4/5";
 return <div className={styles.framing}>
  <h3>Enquadramento da foto</h3><p>Veja a prévia antes de salvar. Foto inteira preserva todo o conteúdo; preencher permite escolher o recorte.</p>
  {url&&<div className={styles.framePreview} style={{aspectRatio:ratio}}><img src={url} alt={title} style={{objectFit:fit,objectPosition:x+"% "+y+"%"}}/></div>}
  <label>Modo de exibição<select name="image_fit" value={fit} onChange={e=>setFit(e.target.value==="cover"?"cover":"contain")}><option value="contain">Foto inteira (sem cortes)</option><option value="cover">Preencher quadro (ajustar recorte)</option></select></label>
  <label>Posição horizontal • {x}%<input name="image_x" type="range" min="0" max="100" value={x} onChange={e=>setX(Number(e.target.value))}/></label>
  <label>Posição vertical • {y}%<input name="image_y" type="range" min="0" max="100" value={y} onChange={e=>setY(Number(e.target.value))}/></label>
  <button type="button" className={styles.secondaryAction} onClick={()=>{setFit("contain");setX(50);setY(50)}}>Restaurar foto inteira</button>
 </div>
}
