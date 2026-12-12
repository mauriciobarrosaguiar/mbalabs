"use client";
import {useState} from "react";
import type {FormEvent} from "react";
import {ArrowRight,MessageCircle} from "lucide-react";
import {contactUrl} from "./contact";
import styles from "./landing.module.css";
export default function LeadForm(){
 const [name,setName]=useState(""),[city,setCity]=useState(""),[profile,setProfile]=useState(""),[experience,setExperience]=useState("");
 function send(e:FormEvent<HTMLFormElement>){
 e.preventDefault();
 const n=name.trim(),c=city.trim();if(!n||!c)return;
 const message=["Olá! Tenho interesse no curso de Piloto de Drone Agrícola da MBA.", "Nome: "+n,"Cidade/UF: "+c,"Perfil: "+profile,"Experiência: "+experience,"Gostaria de consultar a próxima turma e as condições de pagamento."].join("\n");
 window.location.assign(contactUrl(message));
 }
 return <form className={styles.leadForm} onSubmit={send}><div><p className={styles.label}>FALE COM A MBA</p><h3>Tenho interesse</h3><p>Preencha os dados para iniciar uma conversa.</p></div>
 <label>Seu nome<input value={name} onChange={e=>setName(e.target.value)} autoComplete="name" placeholder="Nome completo" required maxLength={120}/></label>
 <label>Município/UF<input value={city} onChange={e=>setCity(e.target.value)} autoComplete="address-level2" placeholder="Ex.: Palmas/TO" required maxLength={100}/></label>
 <label>Qual é seu perfil?<select value={profile} onChange={e=>setProfile(e.target.value)} required><option value="">Selecione</option>{["Busco uma nova profissão","Produtor rural","Prestador de serviços","Profissional do agro","Outro"].map(v=><option key={v}>{v}</option>)}</select></label>
 <label>Já pilotou drones?<select value={experience} onChange={e=>setExperience(e.target.value)} required><option value="">Selecione</option><option>Nunca pilotei</option><option>Tenho alguma experiência</option><option>Já opero drones</option></select></label>
 <button className={styles.greenButton} type="submit" disabled={!name.trim()||!city.trim()||!profile||!experience}><MessageCircle size={19}/> Enviar pelo WhatsApp <ArrowRight size={17}/></button>
 <small>Os dados serão inseridos na mensagem do WhatsApp, que você pode revisar antes de enviar. Não há reserva automática de vaga nem cobrança.</small></form>
}
