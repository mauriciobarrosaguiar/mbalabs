import type { Metadata } from "next";
import Link from "next/link";
import styles from "./treinamentos.module.css";

export const metadata: Metadata = {
  title: { default: "MBA | Treinamentos em Drones Agrícolas", template: "%s | MBA Treinamentos" },
  description: "Formação teórica e prática em pilotagem e operação de drones agrícolas."
};

export default function TrainingLayout({ children }: { children: React.ReactNode }) {
  return <div className={styles.site}>
    <header className={styles.header}>
      <Link href="/mba-treinamentos" className={styles.brand} aria-label="MBA Treinamentos — início">
        <svg width="58" height="40" viewBox="0 0 100 68" fill="none" aria-hidden="true">
          <path d="M11 32 Q50 -8 89 32" stroke="#b08a3c" strokeWidth="4"/>
          <path d="M9 41 Q29 24 50 46 Q72 24 91 41 M8 53 Q29 35 50 57 Q70 35 92 53 M12 64 Q32 49 50 64 Q70 49 88 64" stroke="#194936" strokeWidth="6" strokeLinecap="round"/>
          <path d="M42 17 H58 V25 H42 Z M42 19 L24 12 M58 19 L76 12 M42 24 L26 31 M58 24 L74 31 M17 12 H31 M69 12 H83" stroke="#194936" strokeWidth="3" strokeLinecap="round"/>
        </svg>
        <span><strong>MBA</strong><small>Treinamentos em drones agrícolas</small></span>
      </Link>
      <nav aria-label="Navegação principal"><Link href="/mba-treinamentos#curso">O curso</Link><Link href="/mba-treinamentos#caar">CAAR</Link><Link href="/mba-treinamentos#instrutor">Instrutor</Link><Link href="/mba-treinamentos#duvidas">Dúvidas</Link><Link href="/mba-treinamentos#inscricao">Inscrição</Link><Link className={styles.navButton} href="/mba-treinamentos/validar">Validar certificado</Link></nav>
    </header>
    {children}
    <footer className={styles.footer}><strong>MBA • Treinamentos em Drones Agrícolas</strong><span>Formação MBA de curso livre e opção de CAAR em parceria, conforme requisitos aplicáveis.</span><span>Tocantins • Brasil</span><Link href="/mba-treinamentos/admin" style={{color:"#173e32",fontWeight:700}}>Acesso administrativo</Link></footer>
  </div>;
}
