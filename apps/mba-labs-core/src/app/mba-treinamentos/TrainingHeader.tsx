"use client";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {Menu,X,ScanLine,ArrowUpRight,LogOut} from "lucide-react";
import {useState,useEffect} from "react";
import styles from "./treinamentos.module.css";
import {signOutTraining} from "./admin/session-actions";
import {useFormStatus} from "react-dom";
import {trainingBrandLogoPath,trainingBrandLogoWidth,trainingBrandLogoHeight} from "./brand";
function SignOutButton(){const {pending}=useFormStatus();return <button type="submit" className={styles.signOutButton} disabled={pending} aria-label="Sair do painel" title="Encerrar sessão"><LogOut size={17}/><span>{pending?"Saindo...":"Sair"}</span></button>}
const links=[["curso","O curso"],["caar","CAAR"],["empresas","Para empresas"],["instrutor","Instrutor"],["duvidas","Dúvidas"]];
export default function TrainingHeader(){
 const pathname=usePathname(),admin=pathname.startsWith("/mba-treinamentos/admin");
 const [open,setOpen]=useState(false);
 useEffect(()=>{setOpen(false)},[pathname]);
 useEffect(()=>{if(!admin)return;const recheck=(event:PageTransitionEvent)=>{if(event.persisted)window.location.reload()};window.addEventListener("pageshow",recheck);return ()=>window.removeEventListener("pageshow",recheck)},[admin]);
 return <header className={styles.brandHeader}>
  <div className={styles.brandInner}>
   <Link href={admin?"/mba-treinamentos/admin":"/mba-treinamentos"} className={styles.brandLockup} onClick={()=>setOpen(false)} aria-label="MBA AGRO DRONES — início"><span className={styles.brandMark}><img src={trainingBrandLogoPath} width={trainingBrandLogoWidth} height={trainingBrandLogoHeight} alt="MBA Agro Drones"/></span></Link>
   {admin?<div className={styles.adminHeaderActions}><Link className={styles.adminPublic} href="/mba-treinamentos" target="_blank"><ArrowUpRight size={17}/> <span>Site público</span></Link><form action={signOutTraining}><SignOutButton/></form></div>:<>
   <button type="button" className={styles.menuToggle} aria-expanded={open} aria-controls="mba-main-menu" aria-label={open?"Fechar menu":"Abrir menu"} onClick={()=>setOpen(!open)}>{open?<X size={24}/>:<Menu size={24}/>}</button>
   <nav id="mba-main-menu" className={open?styles.menuOpen:styles.menuClosed} aria-label="Navegação principal"><Link href="/mba-treinamentos/servicos" onClick={()=>setOpen(false)}>Produtos e Serviços</Link>{links.map(([id,label])=><Link key={id} href={"/mba-treinamentos#"+id} onClick={()=>setOpen(false)}>{label}</Link>)}<Link href="/mba-treinamentos/validar" className={styles.verifyNav} onClick={()=>setOpen(false)}><ScanLine size={17}/> Validar certificado</Link><Link href="/mba-treinamentos#inscricao" className={styles.enrollNav} onClick={()=>setOpen(false)}>Inscreva-se <ArrowUpRight size={16}/></Link></nav></>}
  </div>
 </header>
}
