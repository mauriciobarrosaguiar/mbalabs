import {trainingBrandLogoPath} from "../brand";
import type {SupabaseClient} from "@supabase/supabase-js";
import Link from "next/link";
import {getProvider,getSignedContracts} from "./contract-storage";
import {contractNumber,statusLabel,contractTitle,initialContractBody,knownProviderName,upgradeStandardBody,type ContractRecord,type ContractTemplate} from "./contract-model";
import ContractTemplateEditor from "./ContractTemplateEditor";
import ContractDraftEditor from "./ContractDraftEditor";
import {contractCommand,createContract,saveTemplate,saveInstitution,updateContractPayment} from "./contract-actions";
import {saveCommercialTerms} from "./actions";
import {DocumentInput,ContractPayerOptions} from "./IdentityInputs";
import PaymentFields from "./PaymentFields";
import {planDescription,money,type PaymentData} from "./payment-plan";
import s from "./admin.module.css";
type E=PaymentData&{id:string;student_id:string;session_id:string;rm:number;seat:string};
type Props={canEditInstitution?:boolean;db:SupabaseClient;enrollments:E[];students:{id:string;full_name:string}[];sessions:{id:string;title:string}[];today:string;params:{doc?:string;model?:string;gerar?:string;editar?:string;status?:string;reason?:string}};
const format=(v:string)=>new Date(v).toLocaleString("pt-BR",{timeZone:"America/Araguaina"});
const href=(id:string)=>"/mba-treinamentos/admin/documento/"+id;
function Command({c,op,children,confirm=false,payerChoice=false}:{c:ContractRecord;op:string;children:React.ReactNode;confirm?:boolean;payerChoice?:boolean}){return <form action={contractCommand} className={s.form}><input type="hidden" name="doc" value={c.id}/><input type="hidden" name="revision" value={c.revision}/><input type="hidden" name="op" value={op}/>{payerChoice&&<label className={s.full}>Contratante / responsável financeiro<select name="payer_mode" defaultValue="registry"><option value="registry">Usar cadastro do aluno</option><option value="self">O próprio aluno</option></select></label>}{confirm&&<label className={s.check+" "+s.full}><input type="checkbox" name="confirm" required/>Confirmo esta operação.</label>}<button>{children}</button></form>}
export default async function ContractsPanel({db,enrollments,students,sessions,today,params,canEditInstitution=false}:Props){
 const [tm,cs,signed]=await Promise.all([db.from("mba_training_contract_templates").select("version,title,body,provider,approved,created_at,logo_type").order("version",{ascending:false}).limit(100),
 db.from("mba_training_contracts").select("id,number,enrollment_id,parent_id,template_version,status,revision,title,body,finance,created_at,updated_at,generated_at,signed_at,cancelled_at").order("number",{ascending:false}).limit(1000),getSignedContracts(db)]);
 if(tm.error||cs.error)return <section className={s.card}><p role="alert">Módulo de contratos indisponível. As vias assinadas anteriores permanecem preservadas.</p>{signed.map(id=><a key={id} href={"/mba-treinamentos/admin/contrato/"+id+"/assinado"}>Contrato assinado anterior</a>)}</section>;
 const templates=tm.data as ContractTemplate[],docs=cs.data as ContractRecord[],latest=templates[0],active=templates.find(t=>t.approved),selected=docs.find(c=>c.id===params.doc),editing=enrollments.find(e=>e.id===params.editar);
 const student=(id:string)=>students.find(v=>v.id===id)?.full_name??"Aluno";
 const session=(id:string)=>sessions.find(v=>v.id===id)?.title??"Turma";
 const message=params.status==="contrato-cadastro-atualizado"?"Dados do aluno e financeiro atualizados. Novo PDF gerado.":params.status==="contrato-gerado"?"Contrato gerado. Você pode baixar, imprimir ou editar.":params.status==="modelo-ok"?"Versão do modelo salva.":params.status==="modelo-erro"?"Não foi possível salvar: confira o documento informado e os campos do modelo.":params.status==="financeiro-atualizado"?"Condições salvas no financeiro. Sincronize o quadro antes de gerar.":params.status==="contrato-erro"?params.reason||"Não foi possível concluir a operação.":params.status?.startsWith("contrato-")?"Operação registrada.":"";
 if(selected){
 const [history,fin,files]=await Promise.all([db.from("mba_training_contract_history").select("id,actor,action,at_time,revision").eq("contract_id",selected.id).order("id",{ascending:false}).limit(100),db.rpc("mba_training_contract_finance",{p_enrollment:selected.enrollment_id}),db.from("mba_training_contract_files").select("revision,kind,created_at").eq("contract_id",selected.id).order("revision",{ascending:false})]);
 const e=enrollments.find(e=>e.id===selected.enrollment_id),editable=selected.status==="rascunho",open=["gerado","aguardando"].includes(selected.status),same=!fin.error&&JSON.stringify(Object.entries(fin.data??{}).sort())===JSON.stringify(Object.entries(selected.finance).sort());
 return <><section className={s.card}><Link href="?tab=contratos">← Todos os contratos</Link><div className={s.directoryHeading}><h2>{contractNumber(selected.number)} • {statusLabel[selected.status]}</h2><span>Modelo {selected.template_version} · revisão {selected.revision}</span></div>{e&&<strong>{student(e.student_id)} • {session(e.session_id)}</strong>}{message&&<p role="status">{message}</p>}
 {selected.parent_id&&<Link href={"?tab=contratos&doc="+selected.parent_id}>Ver contrato original</Link>}
 {(open||selected.status==="assinado"||selected.status==="cancelado")&&files.data?.some(f=>f.revision===selected.revision&&f.kind==="original")&&<div className={s.quickActions}><a href={href(selected.id)} target="_blank" rel="noreferrer">Visualizar / imprimir</a><a href={href(selected.id)+"?download=1"}>Baixar PDF</a>{open&&<Command c={selected} op="reabrir">Editar contrato</Command>}</div>}
 {!selected.parent_id&&(editable||open)&&<div className={s.quickActions}><Command c={selected} op="atualizar-cadastro" payerChoice>Atualizar cadastro e financeiro no PDF</Command>{e&&<Link href={"?tab=alunos&student="+e.student_id}>Ver cadastro do aluno</Link>}</div>}
 </section>
 {editable?<ContractDraftEditor key={selected.id} record={selected}/>:<section className={s.card}><details><summary>Texto do contrato</summary><div className={s.contractText}>{selected.body}</div></details></section>}
 <section className={s.card}><h2>Condições comerciais da versão</h2><div className={s.quickActions}><span>Contratado: {money(selected.finance.agreed_price_cents??0)}</span><span>Entrada prevista: {money(selected.finance.entry_cents)}</span><span>Recebido: {money(selected.finance.received)}</span><span>Saldo a pagar: {money(Math.max(0,(selected.finance.agreed_price_cents??0)-selected.finance.received))}</span></div><span>{planDescription(selected.finance)}</span>
 {editable&&<>{!same&&<p role="alert">O financeiro mudou. Sincronize antes da geração.</p>}<Command c={selected} op="sincronizar">Sincronizar com financeiro</Command>{e&&<details><summary>Alterar condições comerciais no financeiro</summary><form action={updateContractPayment} className={s.form}><input type="hidden" name="doc" value={selected.id}/><input type="hidden" name="revision" value={selected.revision}/><PaymentFields initial={e} today={today}/><label className={s.check+" "+s.full}><input type="checkbox" name="confirm" required/>Confirmo que as condições devem ser atualizadas no financeiro do aluno.</label><button>Confirmar atualização</button></form></details>}</>}
 </section>
 <section className={s.card}><h2>Ações do contrato</h2>{editable&&<><a href={href(selected.id)} target="_blank" rel="noreferrer">Visualizar PDF da edição</a>{same&&<Command c={selected} op="gerar" confirm>Salvar e gerar PDF</Command>}</>}
 {open&&!files.data?.some(f=>f.revision===selected.revision&&f.kind==="original")&&<Command c={selected} op="reabrir">Editar contrato</Command>}{selected.status==="gerado"&&<Command c={selected} op="aguardando">Marcar aguardando assinatura</Command>}
 {open&&<><form action={contractCommand} className={s.form}><input type="hidden" name="doc" value={selected.id}/><input type="hidden" name="revision" value={selected.revision}/><input type="hidden" name="op" value="assinar"/><label className={s.full}>Anexar PDF único ou fotos JPG/PNG (até 4 MB)<input type="file" name="signed" accept="application/pdf,image/jpeg,image/png" multiple/></label><label className={s.full}>Fotografar página (celular)<input type="file" name="photo" accept="image/*" capture="environment"/></label><label className={s.check+" "+s.full}><input type="checkbox" name="confirm" required/>Conferi a versão, as páginas e as assinaturas.</label><button>Arquivar e marcar assinado</button></form></>}
 {files.data?.some(f=>f.kind==="assinado"&&f.revision===selected.revision)&&<><a href={href(selected.id)+"?kind=assinado"} target="_blank" rel="noreferrer">Visualizar contrato assinado</a><a href={href(selected.id)+"?kind=assinado&download=1"}>Baixar contrato assinado</a></>}
 {selected.status==="assinado"&&<form action={createContract} className={s.form}><input type="hidden" name="parent" value={selected.id}/><input type="hidden" name="enrollment" value={selected.enrollment_id}/><label className={s.full}>Condições do aditivo<textarea name="notes" maxLength={1000} required/></label><button>Registrar aditivo</button></form>}
 {selected.status!=="cancelado"&&<details><summary>Cancelar contrato (mantém histórico e arquivos)</summary><Command c={selected} op="cancelado" confirm>Confirmar cancelamento</Command></details>}</section>
 <section className={s.card}><h2>Histórico e revisões</h2>{history.error?<p>Histórico indisponível.</p>:history.data?.map(h=><div key={h.id} className={s.record}><strong>{h.action} • revisão {h.revision}</strong><small>{format(h.at_time)} • Responsável {h.actor}</small></div>)}{files.data?.filter(f=>f.revision!==selected.revision).map(f=><a key={f.revision+f.kind} href={href(selected.id)+"?rev="+f.revision+"&kind="+f.kind} target="_blank" rel="noreferrer">PDF {f.kind} · revisão {f.revision}</a>)}</section></>
 }
 return <>
 <section className={s.card}><div className={s.directoryHeading}><h2>Modelo padrão</h2><Link href={params.model==="1"?"?tab=contratos":"?tab=contratos&model=1"}>{params.model==="1"?"Fechar":"Editar modelo"}</Link></div><span>{active?"Modelo vigente: v"+active.version:"Modelo padrão disponível. Será ativado ao gerar o primeiro contrato."} {latest&&!latest.approved?" Última versão ainda não aprovada.":""}</span>{message&&<p role="status">{message}</p>}
 {params.model==="1"&&<><p>Edite o modelo para os próximos contratos. Alterações não modificam documentos já gerados.</p><form action={saveTemplate} className={s.form}>
 {canEditInstitution&&<Link className={s.full} href="?tab=empresa">Editar dados da empresa e identificação da contratada</Link>}<div><label>Logomarca oficial</label><img src={trainingBrandLogoPath} width={120} height={72} alt="MBA Agro Drones — marca oficial" style={{objectFit:"contain"}}/><small>Incluída automaticamente nas novas versões do modelo.</small></div>
 <ContractTemplateEditor body={upgradeStandardBody(latest?.body??initialContractBody)} title={latest?.title??contractTitle}/><label className={s.check+" "+s.full}><input type="checkbox" name="approve" defaultChecked/>Usar esta versão nos próximos contratos.</label><button>Salvar nova versão</button></form>
 <details><summary>Versões anteriores ({templates.length})</summary>{templates.map(t=><details key={t.version}><summary>v{t.version} · {t.approved?"Aprovada":"Não aprovada"} · {format(t.created_at)}</summary><div className={s.contractText}>{t.body}</div></details>)}</details></>}</section>
 <section className={s.card}><h2>Contratos por matrícula</h2>{editing&&<form action={saveCommercialTerms} className={s.form}><input type="hidden" name="enrollment" value={editing.id}/><strong className={s.full}>{student(editing.student_id)}</strong><PaymentFields initial={editing} today={today}/><button>Salvar condições comerciais</button><Link href="?tab=contratos">Cancelar</Link></form>}
 {[...enrollments].sort((a,b)=>Number(b.id===params.gerar)-Number(a.id===params.gerar)).map(e=>{const records=docs.filter(c=>c.enrollment_id===e.id),hasLegacy=signed.includes(e.id);return <article key={e.id} className={s.record}><strong>{student(e.student_id)}</strong><span>{session(e.session_id)} · RM {String(e.rm).padStart(6,"0")}</span><span>{e.payment_plan_version===1?planDescription(e):"Condições comerciais pendentes"}</span>{records.map(c=><Link key={c.id} href={"?tab=contratos&doc="+c.id}>{contractNumber(c.number)} · {statusLabel[c.status]}{c.parent_id?" · aditivo":""}</Link>)}{hasLegacy&&<a href={"/mba-treinamentos/admin/contrato/"+e.id+"/assinado"}>Baixar via assinada anterior</a>}
 {!hasLegacy&&!records.some(c=>!c.parent_id&&c.status!=="cancelado")&&e.seat!=="cancelada"&&<><form action={createContract} className={s.form}><input type="hidden" name="enrollment" value={e.id}/><details className={s.full}><summary>Condições específicas (opcional)</summary><div className={s.form}><ContractPayerOptions/><label className={s.full}>Instituição CAAR, caso incluído<input name="caar" maxLength={300}/></label><label className={s.full}>Serviços incluídos<textarea name="services" maxLength={1000}/></label><label className={s.full}>Condições especiais<textarea name="notes" maxLength={1000}/></label></div></details><button>Gerar contrato</button></form><Link href={"?tab=contratos&editar="+e.id}>Editar condições comerciais</Link></>}</article>})}{!enrollments.length&&<p>Nenhuma matrícula cadastrada.</p>}</section></>
}

// Only rendered within the authenticated administrative workspace.
export async function InstitutionPanel({db,status}:{db:SupabaseClient;status?:string}){
 const [current,legacy]=await Promise.all([
  db.from("mba_training_contract_templates").select("provider").eq("approved",true).order("version",{ascending:false}).limit(1).maybeSingle(),
  getProvider(db)
 ]);
 if(current.error)return <section className={s.card}><p role="alert">Não foi possível carregar os dados da empresa. Tente novamente.</p></section>;
 const provider=current.data?.provider??{name:knownProviderName,document:legacy?.provider_cpf??"",address:legacy?.provider_address??"",contact:legacy?.provider_contact??"https://mbaagrodrones.com.br"};
 return <section className={s.card}>
  <div className={s.directoryHeading}><h2>Identificação da contratada</h2><img src={trainingBrandLogoPath} width={100} height={60} alt="MBA Agro Drones" style={{objectFit:"contain"}}/></div>
  {status==="empresa-ok"&&<p className={s.success} role="status">Dados salvos com sucesso.</p>}
  {status==="empresa-erro"&&<p className={s.error} role="alert">Não foi possível salvar. Confira o nome, CPF ou CNPJ e tente novamente.</p>}
  <form action={saveInstitution} className={s.form}>
   <label className={s.full}>Nome completo / razão social<input name="provider_name" defaultValue={provider.name??""} required maxLength={180}/></label>
   <label>CPF ou CNPJ<DocumentInput name="provider_document" value={provider.document??""} required company/></label>
   <label className={s.full}>Endereço completo<input name="provider_address" defaultValue={provider.address??""} maxLength={350} placeholder="Rua, nº (SN se não houver), bairro, cidade, UF, CEP"/></label>
   <label className={s.full}>Contato (telefone, e-mail ou site)<input name="provider_contact" defaultValue={provider.contact??""} maxLength={200}/></label>
   <button>Salvar dados da empresa</button>
  </form>
  <p>Os dados serão preenchidos nos próximos contratos. Contratos já emitidos mantêm suas versões anteriores.</p>
 </section>;
}
