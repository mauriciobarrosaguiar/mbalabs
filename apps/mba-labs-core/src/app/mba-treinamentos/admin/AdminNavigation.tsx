"use client";
import Link from "next/link";
import Image from "next/image";
import {useState} from "react";
import {useFormStatus} from "react-dom";
import {Menu,PanelLeftClose,PanelLeftOpen,X,ExternalLink,LogOut,UserRound,KeyRound} from "lucide-react";
import {signOutTraining} from "./session-actions";
import s from "./admin.module.css";
import {trainingBrandLogoPath} from "../brand";
function Logo(){return <span className={s.sidebarLogo}><Image src={trainingBrandLogoPath} width={40} height={24} alt="MBA Agro Drones"/></span>}
function SignOut(){const {pending}=useFormStatus();return <button type="submit" className={s.signOut} title="Encerrar sessão" aria-label="Sair do painel" disabled={pending}><LogOut size={16}/><span>{pending?"Saindo…":"Sair"}</span></button>}
export default function AdminNavigation({profile,children}:{profile:string;children:React.ReactNode}){
 const [collapsed,setCollapsed]=useState(false),[open,setOpen]=useState(false);
 const footer=<div className={s.sidebarFooter}><Link href="/mba-treinamentos" target="_blank" className={s.publicLink} title="Visitar site público"><ExternalLink size={17}/><span>Site público</span></Link><Link href="/mba-treinamentos/admin?tab=senha" className={s.publicLink} title="Minha senha"><KeyRound size={17}/><span>Minha senha</span></Link><div className={s.navAccount}><div className={s.accountAvatar}><UserRound size={17}/></div><div className={s.accountText}><strong>{profile}</strong><small>Sessão ativa</small></div><form action={signOutTraining}><SignOut/></form></div></div>;
 return <>
  <aside className={s.sidebar} data-collapsed={collapsed}>
   <div className={s.sidebarTop}><Logo/><button type="button" className={s.navToggle} aria-label={collapsed?"Expandir menu":"Recolher menu"} title={collapsed?"Expandir menu":"Recolher menu"} onClick={()=>setCollapsed(!collapsed)}>{collapsed?<PanelLeftOpen size={19}/>:<PanelLeftClose size={19}/>}</button></div>
   {children}{footer}
  </aside>
  <div className={s.mobileNavigation}><div className={s.mobileTop}><div className={s.mobileBrand}><Logo/></div><button type="button" className={s.mobileMenuButton} onClick={()=>setOpen(true)} aria-expanded={open}><Menu size={20}/><span>Menu</span></button></div></div>
  {open&&<div className={s.navOverlay} onClick={()=>setOpen(false)}><aside className={s.mobileDrawer} onClick={e=>{e.stopPropagation();if((e.target as HTMLElement).closest("a"))setOpen(false)}} aria-label="Menu administrativo"><div className={s.sidebarTop}><Logo/><button type="button" className={s.navToggle} onClick={()=>setOpen(false)} aria-label="Fechar menu"><X size={22}/></button></div>{children}{footer}</aside></div>}
 </>;
}
