import type { Metadata } from "next";
import Link from "next/link";
import styles from "./treinamentos.module.css";
import TrainingHeader from "./TrainingHeader";

export const metadata: Metadata = {
  title: { default: "MBA AGRO DRONES", template: "%s | MBA AGRO DRONES" },
  description: "Formação teórica e prática em pilotagem e operação de drones agrícolas.",
  applicationName: "MBA AGRO DRONES",
  icons: {icon:[{url:"/mba-treinamentos/brand-v2/favicon.png",type:"image/png",sizes:"48x48"},{url:"/mba-treinamentos/brand-v2/icon-192.png",type:"image/png",sizes:"192x192"}],shortcut:"/mba-treinamentos/brand-v2/favicon.ico",apple:[{url:"/mba-treinamentos/brand-v2/apple-touch.png",sizes:"180x180",type:"image/png"}]},
  appleWebApp:{title:"MBA AGRO DRONES",capable:true,statusBarStyle:"default"}
};

export default function TrainingLayout({ children }: { children: React.ReactNode }) {
  return <div className={styles.site}>
    <TrainingHeader/>
    {children}
    <footer className={styles.footer}><strong>MBA AGRO DRONES</strong><span>Formação em pilotagem agrícola e opção de qualificação com CAAR, conforme requisitos aplicáveis.</span><span>Tocantins • Brasil</span><Link href="/mba-treinamentos/admin" style={{color:"#173e32",fontWeight:700}}>Acesso administrativo</Link></footer>
  </div>;
}
