"use client";
import {useState} from "react";
import {Menu,PanelLeftClose,PanelLeftOpen,X} from "lucide-react";
import s from "./admin.module.css";
export default function AdminNavigation({current,children}:{current:string;children:React.ReactNode}){
 const [collapsed,setCollapsed]=useState(false),[open,setOpen]=useState(false);
 return <>
  <aside className={s.sidebar} data-collapsed={collapsed}>
   <button className={s.navToggle} aria-label={collapsed?"Expandir menu":"Recolher menu"} title={collapsed?"Expandir menu":"Recolher menu"} onClick={()=>setCollapsed(!collapsed)}>{collapsed?<PanelLeftOpen size={19}/>:<PanelLeftClose size={19}/>}</button>
   {children}
  </aside>
  <div className={s.mobileNavigation}><button className={s.mobileMenuButton} onClick={()=>setOpen(true)} aria-expanded={open}><Menu size={20}/> Menu <span>{current}</span></button></div>
  {open&&<div className={s.navOverlay} onClick={()=>setOpen(false)}><aside className={s.mobileDrawer} onClick={e=>{e.stopPropagation();if((e.target as HTMLElement).closest("a"))setOpen(false)}} aria-label="Menu administrativo"><button className={s.navToggle} onClick={()=>setOpen(false)} aria-label="Fechar menu"><X size={22}/></button>{children}</aside></div>}
 </>;
}
