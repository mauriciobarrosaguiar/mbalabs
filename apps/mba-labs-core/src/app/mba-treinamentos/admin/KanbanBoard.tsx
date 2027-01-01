"use client";
import {useRef,useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {GripVertical,ArrowRightLeft} from "lucide-react";
import {stages} from "./operations";
import {money} from "./payment-plan";
import {moveLead} from "./kanban-actions";
import s from "./admin.module.css";
type Card={id:string;stage:string;offer:number|null;content:React.ReactNode};
const labels:Record<string,string>={...stages,contato:"Contato realizado",convertido:"Convertido"};
export default function KanbanBoard({cards,service=false}:{cards:Card[];service?:boolean}){
 const [drag,setDrag]=useState<string|null>(null),[over,setOver]=useState<string|null>(null),[notice,setNotice]=useState(""),[pending,start]=useTransition(),[failure,setFailure]=useState(false);
 const [loss,setLoss]=useState(""),[selected,setSelected]=useState<{id:string;from:string;to:string}|null>(null);
 const root=useRef<HTMLDivElement>(null),dialog=useRef<HTMLDialogElement>(null),router=useRouter();
 function persist(id:string,from:string,to:string,reason?:string){
  setNotice("");setFailure(false);
  start(async()=>{try{const r=await moveLead({id,from,to,loss:reason,service});setFailure(!r.ok);setNotice(r.message);if(r.ok)router.refresh();}catch{setFailure(true);setNotice("Falha na comunicação. Tente novamente.");}});
 }
 function move(id:string,to:string){
  const card=cards.find(c=>c.id===id);if(!card||card.stage===to||pending)return;
  if(!service&&card.stage==="convertido"){setFailure(true);setNotice("Matrícula existente: a conversão deve ser preservada.");return;}
  if(!service&&to==="convertido"){
   const wrapper=root.current?.querySelector<HTMLElement>('[data-lead-id="'+id+'"]');
   wrapper?.querySelector<HTMLButtonElement>('button[aria-label="Ver detalhes"]')?.click();
   wrapper?.querySelector<HTMLButtonElement>('button[aria-label="Converter em aluno"]')?.click();
   return;
  }
  if(to==="perdido"){setSelected({id,from:card.stage,to});setLoss("");dialog.current?.showModal();return;}
  persist(id,card.stage,to);
 }
 return <div ref={root} className={s.kanbanRoot} aria-label="Quadro Kanban">
  {notice&&<p className={failure?s.error:s.success} role={failure?"alert":"status"}>{notice}</p>}{pending&&<p role="status" className={s.boardStatus}>Salvando etapa…</p>}
  <div className={s.kanbanBoard} tabIndex={0} aria-label="Colunas do funil, role horizontalmente">
   {Object.entries(labels).map(([key,label])=>{const column=cards.filter(c=>c.stage===key);return <section key={key} className={s.kanbanColumn} data-stage={key} data-over={over===key} onDragOver={e=>{if(drag&&!pending){e.preventDefault();e.dataTransfer.dropEffect="move";setOver(key)}}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setOver(null)}} onDrop={e=>{e.preventDefault();const id=drag;setOver(null);setDrag(null);if(id)move(id,key)}}>
    <header className={s.kanbanHeader}><div><span className={s.kanbanDot}/><h3>{label}</h3><span className={s.kanbanCount}>{column.length}</span></div><small>{money(column.reduce((v,c)=>v+(c.offer??0),0))}</small></header>
    <div className={s.kanbanCards}>{column.map(c=><div className={s.kanbanItem} key={c.id} data-lead-id={c.id} draggable={!pending&&(service||c.stage!=="convertido")} onDragStart={e=>{setDrag(c.id);e.dataTransfer.setData("text/plain",c.id);e.dataTransfer.effectAllowed="move"}} onDragEnd={()=>{setDrag(null);setOver(null)}} data-dragging={drag===c.id}>
      {c.content}
      {(service||c.stage!=="convertido")&&<div className={s.moveBar}><GripVertical size={16} aria-hidden="true"/><ArrowRightLeft size={14} aria-hidden="true"/><select aria-label="Mudar etapa do lead" value="" disabled={pending} onChange={e=>move(c.id,e.target.value)}><option value="" disabled>Mudar etapa</option>{Object.entries(labels).filter(([k])=>k!==c.stage).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>}
    </div>)}{!column.length&&<p className={s.kanbanEmpty}>Nenhum lead</p>}</div>
   </section>})}
  </div>
  <dialog ref={dialog} className={s.crmDialog} onCancel={()=>setSelected(null)}><form className={s.modalBody} onSubmit={e=>{e.preventDefault();if(selected){persist(selected.id,selected.from,selected.to,loss);dialog.current?.close();setSelected(null)}}}><h2>Motivo da perda</h2><label>Informe por que o lead não foi convertido<textarea required maxLength={300} value={loss} onChange={e=>setLoss(e.target.value)}/></label><button disabled={!loss.trim()||pending}>Confirmar mudança</button><button type="button" className={s.crmSecondary} onClick={()=>{dialog.current?.close();setSelected(null)}}>Cancelar</button></form></dialog>
 </div>
}
