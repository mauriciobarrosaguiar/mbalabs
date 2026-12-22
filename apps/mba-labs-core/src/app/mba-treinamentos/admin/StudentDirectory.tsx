"use client";
import {useMemo,useState} from "react";
import {Plus,Search,Users,ChevronDown,X} from "lucide-react";
import StudentForm from "./StudentForm";
import {contractIdentityComplete,type StudentDetails} from "./student-fields";
import styles from "./admin.module.css";
type Session={id:string;title:string;city:string;starts_on:string};
type Enrollment={student_id:string;session_id:string};
type Action=(form:FormData)=>Promise<void>;
const normalized=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR").trim();
const digits=(s:string)=>s.replace(/\D/g,"");
const date=(s:string)=>s.slice(0,10).split("-").reverse().join("/");
export default function StudentDirectory({students,sessions,enrollments,createAction,updateAction,initiallyOpen=false,initialStudent}:{students:StudentDetails[];sessions:Session[];enrollments:Enrollment[];createAction:Action;updateAction:Action;initiallyOpen?:boolean;initialStudent?:string}){
 const [query,setQuery]=useState(""),[session,setSession]=useState(""),[creating,setCreating]=useState(initiallyOpen),[editing,setEditing]=useState<string|null>(initialStudent??null);
 const sessionMap=useMemo(()=>new Map(sessions.map(s=>[s.id,s])),[sessions]);
 const studentSessions=useMemo(()=>{const map=new Map<string,Session[]>();for(const e of enrollments){const s=sessionMap.get(e.session_id);if(s){const list=map.get(e.student_id)??[];if(!list.some(v=>v.id===s.id))list.push(s);map.set(e.student_id,list)}}return map},[enrollments,sessionMap]);
 const results=useMemo(()=>students.filter(s=>{const groups=studentSessions.get(s.id)??[];if(session&&!groups.some(g=>g.id===session))return false;const q=normalized(query);if(!q)return true;const cpf=digits(query);const numeric=/^[\d.\-\s]+$/.test(query)&&cpf.length>0;return normalized(s.full_name).includes(q)||(numeric&&(digits(s.cpf??"").includes(cpf)||digits(s.phone??"").includes(cpf)))||groups.some(g=>normalized(g.title+" "+g.city+" "+date(g.starts_on)).includes(q))}),[students,studentSessions,query,session]);
 return <>
 <section className={styles.card}>
  <div className={styles.directoryHeading}><div><h2>Alunos cadastrados</h2><p>Consulte e gerencie os cadastros.</p></div><button type="button" className={styles.directoryPrimary} aria-expanded={creating} aria-controls="new-student" onClick={()=>{setCreating(v=>!v);setEditing(null)}}>{creating?<X size={17}/>:<Plus size={17}/>} {creating?"Fechar":"Cadastrar aluno"}</button></div>
  <div className={styles.directoryFilters}><label>Buscar aluno<div className={styles.searchField}><Search size={18}/><input type="search" placeholder="Nome, CPF, telefone ou turma" value={query} onChange={e=>setQuery(e.target.value)} autoComplete="off"/></div></label><label>Turma<select value={session} onChange={e=>setSession(e.target.value)}><option value="">Todas as turmas</option>{sessions.map(s=><option key={s.id} value={s.id}>{s.city} — {date(s.starts_on)} — {s.title}</option>)}</select></label>{(query||session)&&<button type="button" className={styles.clearFilters} onClick={()=>{setQuery("");setSession("")}}>Limpar filtros</button>}</div>
  <p className={styles.directoryCount} aria-live="polite">{results.length} de {students.length} aluno(s)</p>
 </section>
 {creating&&<section className={styles.card} id="new-student"><div className={styles.directoryHeading}><h2>Novo aluno</h2><button type="button" className={styles.clearFilters} onClick={()=>setCreating(false)}>Cancelar</button></div><StudentForm action={createAction}/></section>}
 <section className={styles.card}><h2>Resultados</h2>{results.length===0?<div className={styles.emptyState}>{students.length?"Nenhum aluno encontrado. Revise os filtros.":"Nenhum aluno cadastrado."}</div>:<div className={styles.directoryList}>{results.map(s=>{const groups=studentSessions.get(s.id)??[];const opened=editing===s.id;return <article key={s.id} className={styles.record}><div className={styles.studentRow}><div className={styles.studentAvatar}><Users size={20}/></div><div className={styles.studentSummary}><strong>{s.full_name}</strong><span>RA: {String(s.ra??"").padStart(6,"0")} • {contractIdentityComplete(s)?"Cadastro completo":"Cadastro incompleto"}</span><span>{groups.length?groups.map(g=>g.city+" — "+date(g.starts_on)).join(" · "):"Sem turma vinculada"}</span></div></div><button type="button" className={styles.studentEdit} aria-expanded={opened} aria-controls={"student-"+s.id} onClick={()=>{setEditing(opened?null:s.id);setCreating(false)}}>{opened?"Fechar cadastro":"Ver / editar cadastro"}<ChevronDown size={16}/></button>{opened&&<div id={"student-"+s.id}><div className={styles.quickActions}><a href={"?tab=matriculas&student="+s.id}>Matrículas</a><a href={"?tab=contratos&student="+s.id}>Contratos</a><a href={"?tab=caixa&student="+s.id}>Financeiro</a><a href={"?tab=certificados&student="+s.id}>Certificados</a></div><div className={styles.quickActions}><a href={"?tab=crm&q="+encodeURIComponent(s.full_name)}>Histórico comercial</a></div><StudentForm student={s} action={updateAction}/></div>}</article>})}</div>}</section>
 </>
}
