import type { Metadata } from "next";
import Link from "next/link";
import styles from "./treinamentos.module.css";
import TrainingHeader from "./TrainingHeader";

export const metadata: Metadata = {
  title: { default: "MBA | Treinamentos em Drones Agrícolas", template: "%s | MBA Treinamentos" },
  description: "Formação teórica e prática em pilotagem e operação de drones agrícolas."
};

export default function TrainingLayout({ children }: { children: React.ReactNode }) {
  return <div className={styles.site}>
    <TrainingHeader/>
    {children}
    <footer className={styles.footer}><strong>MBA • Treinamentos em Drones Agrícolas</strong><span>Formação em pilotagem agrícola e opção de qualificação com CAAR, conforme requisitos aplicáveis.</span><span>Tocantins • Brasil</span><Link href="/mba-treinamentos/admin" style={{color:"#173e32",fontWeight:700}}>Acesso administrativo</Link></footer>
  </div>;
}
