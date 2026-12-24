import type {Metadata} from "next";
import Link from "next/link";
import {ArrowRight,GraduationCap,Tractor,Compass,ShieldCheck,MessageCircle} from "lucide-react";
import {contactUrl} from "../contact";
import styles from "./services.module.css";
export const metadata:Metadata={title:"Produtos e Serviços",description:"Cursos de pilotagem de drones agrícolas, pulverização e dispersão de sólidos, e plataforma MBA AgroMap no Tocantins."};
const agroUrl=process.env.MBA_AGROMAP_PUBLIC_URL==="https://agromap.mbaagrodrones.com.br"?"https://agromap.mbaagrodrones.com.br":null;
export default function ServicesPage(){
 return <main className={styles.main}>
 <section className={styles.hero}><div><p>FORMAÇÃO • APLICAÇÃO • TECNOLOGIA</p><h1>Produtos e serviços</h1><p>Conheça as soluções da MBA Agro Drones para sua formação, propriedade e operação agrícola.</p></div></section>
 <section className={styles.grid} aria-label="Soluções MBA Agro Drones">
 <article className={styles.card}><img src="/mba-treinamentos/drone-field.webp" alt="Drone agrícola sobre a lavoura" className={styles.photo}/><div className={styles.content}><GraduationCap size={30}/><h2>Cursos e treinamentos</h2><p>Formação de piloto de drone agrícola, teoria, prática supervisionada e opção de qualificação com CAAR.</p><Link href="/mba-treinamentos#curso" className={styles.button}>Conhecer o curso <ArrowRight size={18}/></Link></div></article>
 <article className={styles.card}><img src="/mba-treinamentos/field.webp" alt="Lavoura agrícola" className={styles.photo}/><div className={styles.content}><Tractor size={30}/><h2>Aplicações agrícolas</h2><p>Pulverização de defensivos e dispersão de sólidos e sementes com drones agrícolas. Consulte disponibilidade e orçamento para sua área.</p><a href={contactUrl("Olá! Gostaria de solicitar um orçamento de aplicação agrícola com drone.")} className={styles.button}>Solicitar orçamento <MessageCircle size={18}/></a></div></article>
 <article className={styles.card}><div className={styles.mapCover}><Compass size={66} strokeWidth={1.25}/><strong>MBA AgroMap</strong><span><ShieldCheck size={14}/> Acesso restrito</span></div><div className={styles.content}><Compass size={30}/><h2>MBA AgroMap</h2><p>Plataforma de mapeamento e gestão de projetos agrícolas. Acesso exclusivo para usuários autorizados por e-mail e senha.</p>{agroUrl?<a href={agroUrl} className={styles.button}>Acessar AgroMap <ShieldCheck size={18}/></a>:<><span className={styles.notice}>Portal web em implantação</span><a href={contactUrl("Olá! Gostaria de solicitar acesso ao MBA AgroMap.")} className={styles.button}>Solicitar acesso <ArrowRight size={18}/></a></>}</div></article>
 </section><div className={styles.contact}><h2>Precisa de uma solução para sua propriedade?</h2><a href={contactUrl("Olá! Gostaria de conhecer os produtos e serviços da MBA Agro Drones.")}>Falar com a MBA Agro Drones <ArrowRight size={18}/></a></div>
 </main>
}
