"use client";
import {useRef,useState} from "react";
import type {FormEvent} from "react";
import {ArrowRight,MessageCircle} from "lucide-react";
import {contactUrl} from "./contact";
import {captureLead} from "./capture-lead";
import {UFS} from "./admin/student-fields";
import {formatPhoneBR} from "./admin/operations";
import styles from "./landing.module.css";
export default function LeadForm(){
 const running=useRef(false);const [phone,setPhone]=useState("");const [pending,setPending]=useState(false),[error,setError]=useState("");
 async function send(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(running.current)return;
  const data=new FormData(e.currentTarget);running.current=true;setPending(true);setError("");
  try{const result=await captureLead(data);if(!result.ok){setError(result.message??"Não foi possível registrar. Tente novamente.");return}
   const message=["Olá! Tenho interesse no curso da MBA Agro Drones.","Curso: "+data.get("course"),"Nome: "+data.get("name"),"WhatsApp: "+data.get("phone"),"Cidade/UF: "+data.get("city")+"/"+data.get("uf"),"Perfil: "+data.get("profile"),"Experiência: "+data.get("experience"),"Gostaria de consultar a próxima turma e as condições de pagamento."].join("\n");
   window.location.assign(contactUrl(message));
  }catch{setError("Não foi possível registrar seu interesse. Verifique a conexão e tente novamente.")}finally{running.current=false;setPending(false)}
 }
 return <form className={styles.leadForm} onSubmit={send}><div><p className={styles.label}>FALE COM A MBA</p><h3>Tenho interesse</h3><p>Preencha os dados para iniciar uma conversa.</p></div>
 <label>Seu nome<input name="name" autoComplete="name" placeholder="Nome completo" required minLength={2} maxLength={150}/></label>
 <label>WhatsApp com DDD<input name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="(63) 99999-9999" required maxLength={18} value={phone} onChange={e=>setPhone(formatPhoneBR(e.target.value))}/></label>
 <label>Município<input name="city" autoComplete="address-level2" placeholder="Ex.: Palmas" required minLength={2} maxLength={100}/></label>
 <label>UF<select name="uf" defaultValue="TO" required>{UFS.map(v=><option key={v}>{v}</option>)}</select></label>
 <label>Curso de interesse<select name="course" required defaultValue="Piloto de drone agrícola">{["Piloto de drone agrícola","Piloto de drone agrícola + CAAR","Treinamento corporativo"].map(v=><option key={v}>{v}</option>)}</select></label>
 <label>Qual é seu perfil?<select name="profile" required><option value="">Selecione</option>{["Busco uma nova profissão","Produtor rural","Prestador de serviços","Profissional do agro","Outro"].map(v=><option key={v}>{v}</option>)}</select></label>
 <label>Já pilotou drones?<select name="experience" required><option value="">Selecione</option><option>Nunca pilotei</option><option>Tenho alguma experiência</option><option>Já opero drones</option></select></label>
 <div hidden aria-hidden="true"><input name="website" tabIndex={-1} autoComplete="off"/></div>
 <label style={{display:"flex",alignItems:"flex-start",gap:8}}><input type="checkbox" name="consent" required style={{width:18,minHeight:18,flexShrink:0}}/><small>Estou ciente de que a MBA Agro Drones registrará meus dados para atender este pedido e poderá entrar em contato sobre o curso. Posso solicitar a correção ou exclusão pelo canal de atendimento. Não há reserva de vaga nem cobrança automática.</small></label>
 {error&&<p role="alert">{error}</p>}
 <button className={styles.greenButton} type="submit" disabled={pending}><MessageCircle size={19}/> {pending?"Registrando interesse…":"Registrar e abrir WhatsApp"} <ArrowRight size={17}/></button><small>Seu interesse será registrado antes de abrir o WhatsApp. Você poderá revisar a mensagem antes de enviá-la.</small></form>
}
