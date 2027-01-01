"use client";
import {useEffect,useOptimistic,useRef,useState,useTransition} from "react";
import {createPortal} from "react-dom";
import {useRouter} from "next/navigation";
import {GripVertical} from "lucide-react";
import {stages} from "./operations";
import {money} from "./payment-plan";
import {moveLead} from "./kanban-actions";
import {useKanbanDrag} from "./useKanbanDrag";
import s from "./admin.module.css";
type Card={id:string;stage:string;offer:number|null;content:React.ReactNode};
const labels:Record<string,string>={...stages,contato:"Contato realizado",convertido:"Convertido"};
export default function KanbanBoard({cards,service=false}:{cards:Card[];service?:boolean}){
 const [notice,setNotice]=useState(""),[pending,start]=useTransition(),[failure,setFailure]=useState(false);
 const [loss,setLoss]=useState(""),[selected,setSelected]=useState<{id:string;from:string;to:string}|null>(null);
 const root=useRef<HTMLDivElement>(null),board=useRef<HTMLDivElement>(null),dialog=useRef<HTMLDialogElement>(null),saving=useRef(false),router=useRouter();
 const [visibleCards,optimisticMove]=useOptimistic(cards,(current,{id,to}:{id:string;to:string})=>current.map(c=>c.id===id?{...c,stage:to}:c));
 useEffect(()=>{if(!notice||pending)return;const timer=window.setTimeout(()=>setNotice(""),failure?6500:2800);return ()=>clearTimeout(timer)},[notice,pending,failure]);
 function persist(id:string,from:string,to:string,reason?:string){
  if(saving.current)return;
  saving.current=true;setNotice("");setFailure(false);
  start(async()=>{optimisticMove({id,to});try{const r=await moveLead({id,from,to,loss:reason,service});setFailure(!r.ok);setNotice(r.message);if(r.ok)router.refresh();}catch{setFailure(true);setNotice("Falha na comunicação. Tente novamente.");}finally{saving.current=false;}});
 }
 function move(id:string,to:string){
  const card=cards.find(c=>c.id===id);if(!card||card.stage===to||pending||saving.current)return;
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
 const ghost=useKanbanDrag(board,move,pending||!!selected);
 return <div ref={root} className={s.kanbanRoot} aria-label="Quadro Kanban">
  <div className={s.kanbanHint}><GripVertical size={14} aria-hidden="true"/><span>Segure e arraste o cartão para mudar de etapa</span></div>
  {pending||notice?<div className={s.kanbanToast} data-error={failure&&!pending} role={failure&&!pending?"alert":"status"}>{pending?"Salvando etapa…":notice}</div>:null}
  <div ref={board} className={s.kanbanBoard} tabIndex={0} aria-label="Colunas do funil, role horizontalmente">
   {Object.entries(labels).map(([key,label])=>{const column=visibleCards.filter(c=>c.stage===key);return <section key={key} className={s.kanbanColumn} data-stage={key} data-kanban-stage={key} data-over={ghost?.over===key&&ghost.stage!==key}>
    <header className={s.kanbanHeader}><div><span className={s.kanbanDot}/><h3>{label}</h3><span className={s.kanbanCount}>{column.length}</span></div><small>{money(column.reduce((v,c)=>v+(c.offer??0),0))}</small></header>
    <div className={s.kanbanCards}>{column.map(c=><div className={s.kanbanItem} key={c.id} data-lead-id={c.id} data-kanban-draggable={!pending&&(service||c.stage!=="convertido")} data-dragging={ghost?.id===c.id}>
      {c.content}
      {(service||c.stage!=="convertido")&&<div className={s.moveBar}><span className={s.dragGrip}><GripVertical size={16} aria-hidden="true"/>Arrastar</span><select aria-label="Mudar etapa do lead" value="" disabled={pending} onChange={e=>move(c.id,e.target.value)}><option value="" disabled>Mudar etapa</option>{Object.entries(labels).filter(([k])=>k!==c.stage).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>}
    </div>)}{!column.length&&<p className={s.kanbanEmpty}>Nenhum lead</p>}</div>
   </section>})}
  </div>
  {ghost&&createPortal(<div className={s.kanbanGhost} data-kanban-ghost="true" aria-hidden="true" style={{width:ghost.width,left:Math.max(8,Math.min(ghost.x-ghost.width/2,window.innerWidth-ghost.width-8)),top:Math.max(8,Math.min(ghost.y-48,window.innerHeight-142))}}>
    <div className={s.ghostTitle}><GripVertical size={16}/><strong>{ghost.name}</strong></div>
    <small>{ghost.location}</small>
    <div className={s.ghostInfo}><span>{ghost.interest}</span><b>{ghost.value}</b></div>
    <div className={s.ghostDestination} data-valid={!!ghost.over&&ghost.over!==ghost.stage}>{ghost.over&&ghost.over!==ghost.stage?"Solte em "+labels[ghost.over]:"Arraste para outra etapa"}</div>
  </div>,document.body)}
  <dialog ref={dialog} className={s.crmDialog} onCancel={()=>setSelected(null)}><form className={s.modalBody} onSubmit={e=>{e.preventDefault();if(selected){persist(selected.id,selected.from,selected.to,loss);dialog.current?.close();setSelected(null)}}}><h2>Motivo da perda</h2><label>Informe por que o lead não foi convertido<textarea required maxLength={300} value={loss} onChange={e=>setLoss(e.target.value)}/></label><button disabled={!loss.trim()||pending}>Confirmar mudança</button><button type="button" className={s.crmSecondary} onClick={()=>{dialog.current?.close();setSelected(null)}}>Cancelar</button></form></dialog>
 </div>
}
