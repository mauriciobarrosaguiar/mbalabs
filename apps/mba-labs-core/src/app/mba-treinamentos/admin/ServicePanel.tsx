import Link from "next/link";
import {Plus,MessageCircle,ChevronRight,CalendarClock} from "lucide-react";
import {requireOperator} from "./access";
import {activeLead,leadPriority,leadPriorityLabel,stages} from "./operations";
import {money} from "./payment-plan";
import {serviceNames,type ServiceLead} from "./service-model";
import ServiceForm from "./ServiceForm";
import AdminModal from "./AdminModal";
import KanbanBoard from "./KanbanBoard";
import s from "./admin.module.css";
type Filters={q?:string;stage?:string;service?:string;view?:string;serviceLead?:string};
const date=(v:string)=>new Date(v).toLocaleString("pt-BR",{timeZone:"America/Araguaina",dateStyle:"short",timeStyle:"short"});
export default async function ServicePanel({tab,filters,today}:{tab:string;filters:Filters;today:string}){
 const {db,userId,owner,crm,admin,all}=await requireOperator();
 if(!crm)return <p role="alert">Acesso não autorizado.</p>;
 let query=db.from("mba_agro_service_leads").select("*").order("created_at",{ascending:false});
 if(!all)query=query.eq("agent",userId);
 const [leads,staff]=await Promise.all([query,admin?db.from("mba_training_staff").select("id,name,rights,profile,enabled").eq("enabled",true):Promise.resolve({data:[],error:null})]);
 if(leads.error||!leads.data||leads.data.length>=1000||staff.error)return <p role="alert">Não foi possível consultar todos os serviços. Atualize o painel antes de prosseguir.</p>;
 const rows=(leads.data as ServiceLead[]).filter(l=>(!filters.q||[l.name,l.city,l.phone,l.farm].join(" ").toLocaleLowerCase("pt-BR").includes(filters.q.toLocaleLowerCase("pt-BR")))&&(!filters.service||l.service===filters.service)&&(!filters.stage||l.stage===filters.stage)&&(!filters.serviceLead||l.id===filters.serviceLead)).sort((a,b)=>leadPriority(a,Date.now(),today)-leadPriority(b,Date.now(),today));
 const ids=rows.map(l=>l.id);
 const [quotes,history]=ids.length?await Promise.all([db.from("mba_agro_service_quotes").select("*").in("lead_id",ids).order("created_at",{ascending:false}),db.from("mba_training_events").select("actor,target,at_time,detail,action").in("target",ids).in("action",["service_create","service_edit","service_quote","service_stage_move"]).order("at_time",{ascending:false})]):[{data:[],error:null},{data:[],error:null}];
 if(quotes.error||history.error||!quotes.data||!history.data||quotes.data.length>=1000||history.data.length>=1000)return <p role="alert">Não foi possível consultar os orçamentos e históricos completos.</p>;
 const agents=admin?[{id:owner,name:"Administrador responsável"},...(staff.data??[]).filter(a=>a.id!==owner&&(a.profile==="admin"||a.rights.includes("crm"))).map(a=>({id:a.id,name:a.name}))]:[];
 const view=filters.view==="lista"?"lista":"kanban",isQuote=tab==="servico-orcamentos";
 const href=(v:string)=>{const p=new URLSearchParams({tab,view:v});for(const k of ["q","stage","service","serviceLead"] as const)if(filters[k])p.set(k,filters[k]!);return "?"+p};
 const card=(l:ServiceLead)=>{
  const priority=leadPriority(l,Date.now(),today),label=serviceNames[l.service];
  return <article className={s.crmLead} key={l.id}>
   <div className={s.leadTop}><div className={s.leadAvatar}>{l.name.slice(0,2).toUpperCase()}</div><div className={s.leadIdentity}><strong data-lead-name>{l.name}</strong><small data-lead-location>{l.city} / {l.uf}{l.farm?" · "+l.farm:""}</small></div></div>
   <div className={s.leadStage}><span className={s.stageBadge} data-stage={l.stage}>{l.stage==="convertido"?"Convertido":stages[l.stage as keyof typeof stages]}</span></div>
   <div className={s.leadOpportunity}><div className={s.leadCourse}><span data-lead-interest>{label}</span><small>{l.source}</small></div><div className={s.leadReturn} data-late={priority===0}><CalendarClock size={14}/>{l.follow_up&&activeLead(l)?date(l.follow_up):activeLead(l)?"Sem retorno":"Encerrado"} {priority<=1&&leadPriorityLabel(priority)}</div><b data-lead-value className={s.leadValue}>{l.offer===null?"Sem orçamento":money(l.offer)}</b></div>
   <div className={s.leadActions}><a className={s.crmSecondary} href={"https://wa.me/"+l.phone} target="_blank" rel="noreferrer" aria-label="WhatsApp"><MessageCircle size={17}/><span className={s.actionText}>WhatsApp</span></a><AdminModal title={l.name} label="Ver detalhes" trigger={<><span className={s.actionText}>Detalhes</span><ChevronRight size={18}/></>} drawer>
    <p>{label} · {l.phone}</p><ServiceForm lead={l} agents={agents}/><AdminModal primary title="Novo orçamento agrícola" trigger={<><Plus size={16}/> Novo orçamento</>}><ServiceForm lead={l} quote/></AdminModal>
    <h3>Orçamentos salvos</h3>{quotes.data!.filter(q=>q.lead_id===l.id).map(q=><article className={s.record} key={q.id}><strong>{money(q.total)} · {serviceNames[q.service as keyof typeof serviceNames]}</strong><span>{q.area} ha × {money(q.rate)}/ha + {money(q.fixed)} · {date(q.created_at)}</span>{q.notes&&<p>{q.notes}</p>}</article>)}{!quotes.data!.some(q=>q.lead_id===l.id)&&<p>Nenhum orçamento.</p>}
    <div className={s.leadHistory}><h3>Histórico</h3>{history.data!.filter(h=>h.target===l.id).map((h,i)=><p key={i}>{date(h.at_time)} · {h.actor===userId?"Eu":agents.find(a=>a.id===h.actor)?.name??"Equipe"} · {h.action==="service_stage_move"?((stages[h.detail.previous_stage as keyof typeof stages]??h.detail.previous_stage)+" → "+(stages[h.detail.stage as keyof typeof stages]??h.detail.stage)):h.action==="service_create"?"Cadastro":h.action==="service_edit"?"Edição":"Orçamento"} {h.detail.reason??""}</p>)}</div>
   </AdminModal></div>
  </article>;
 };
 return <section className={s.crmArea}>
  <div className={s.boardToolbar}><div className={s.viewSwitch}><Link href="?tab=crm">Cursos</Link><Link href="?tab=servicos-crm" aria-current={!isQuote?"page":undefined}>Serviços agrícolas</Link><Link href="?tab=servico-orcamentos" aria-current={isQuote?"page":undefined}>Orçamentos</Link></div><AdminModal title="Novo lead de serviço" primary trigger={<><Plus size={17}/> Novo lead</>}><ServiceForm agents={agents}/></AdminModal></div>
  <form className={s.card+" "+s.crmFilters}><input type="hidden" name="tab" value={tab}/><input type="hidden" name="view" value={view}/><label>Buscar<input name="q" defaultValue={filters.q} placeholder="Cliente, cidade ou fazenda"/></label><label>Serviço<select name="service" defaultValue={filters.service??""}><option value="">Todos</option>{Object.entries(serviceNames).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>Etapa<select name="stage" defaultValue={filters.stage??""}><option value="">Todas</option>{Object.entries(stages).map(([k,v])=><option key={k} value={k}>{k==="convertido"?"Convertido":v}</option>)}</select></label><div className={s.crmFilterActions}><button className={s.crmPrimary}>Filtrar</button><Link className={s.crmSecondary} href={"?tab="+tab}>Limpar</Link></div></form>
  {isQuote?<><p>{quotes.data.length} orçamento(s) · valores comerciais, sem lançamento financeiro</p><div className={s.serviceQuoteGrid}>{rows.map(l=><article key={l.id} className={s.card}><strong>{l.name} · {serviceNames[l.service]}</strong><small>{l.city} · {l.farm||"Propriedade não informada"}</small><AdminModal title={"Orçamento: "+l.name} primary trigger={<><Plus size={16}/> Novo orçamento</>}><ServiceForm lead={l} quote/></AdminModal>{quotes.data.filter(q=>q.lead_id===l.id).map(q=><div key={q.id} className={s.record}><strong>{money(q.total)}</strong><span>{serviceNames[q.service as keyof typeof serviceNames]} · {q.area} ha · {money(q.rate)}/ha</span><small>Extras: {money(q.fixed)} · {date(q.created_at)}</small>{q.notes&&<p>{q.notes}</p>}</div>)}</article>)}</div>{!rows.length&&<p>Nenhum lead de serviço. Cadastre o cliente para criar um orçamento.</p>}</>:<><div className={s.boardToolbar}><p>{rows.length} leads encontrados</p><div className={s.viewSwitch}><Link href={href("kanban")} aria-current={view==="kanban"?"page":undefined}>Kanban</Link><Link href={href("lista")} aria-current={view==="lista"?"page":undefined}>Lista</Link></div></div>{view==="kanban"?<KanbanBoard service cards={rows.map(l=>({id:l.id,stage:l.stage,offer:l.offer,content:card(l)}))}/>:<div className={s.crmGrid}><div className={s.crmTableHead}><span>Contato</span><span>Serviço</span><span>Etapa</span><span>Retorno</span><span>Orçamento</span><span>Ações</span></div>{rows.map(card)}</div>}</>}
 </section>
}
