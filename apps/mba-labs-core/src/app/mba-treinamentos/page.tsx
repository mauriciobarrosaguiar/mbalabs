import Link from "next/link";
import styles from "./treinamentos.module.css";

const modules = [
  { number: "01", title: "Teoria de campo", duration: "4h", when: "Módulo teórico", detail: "Regulamentação, segurança operacional, planejamento, SARPAS e tecnologia de aplicação." },
  { number: "02", title: "Prática técnica", duration: "8h", when: "Módulo prático", detail: "Inspeção, configuração, baterias, calibração, mapeamento e manutenção preventiva." },
  { number: "03", title: "Prática operacional", duration: "8h", when: "Módulo prático", detail: "Pilotagem supervisionada, missões, aplicação simulada com água e avaliação prática." },
  { number: "04", title: "Estudo dirigido", duration: "20h", when: "Atividades complementares", detail: "Estudo do material didático, exercícios e atividades orientadas, com comprovação individual de conclusão." }
];

export default function TrainingHome() {
  return <main>
    <section className={styles.hero}>
      <div className={styles.heroContent}>
        <p className={styles.eyebrow}>FORMAÇÃO PRESENCIAL • TOCANTINS</p>
        <h1>Conhecimento que<br/> <em>voa mais alto.</em></h1>
        <p>Aprenda a pilotar e operar drones agrícolas com segurança, tecnologia e prática de campo.</p>
        <div className={styles.actions}><a className={styles.primary} href="#curso">Conheça o curso</a><Link className={styles.secondary} href="/mba-treinamentos/validar">Validar certificado</Link></div>
        <div className={styles.heroStats}><div><strong>40h</strong><span>Formação total</span></div><div><strong>16h</strong><span>Práticas</span></div><div><strong>20h</strong><span>Estudo dirigido</span></div></div>
      </div>
      <div className={styles.heroArt} aria-hidden="true">
        <svg viewBox="0 0 560 490" fill="none"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="490" gradientUnits="userSpaceOnUse"><stop stopColor="#d5bb7b"/><stop offset="1" stopColor="#173e32"/></linearGradient></defs><rect width="560" height="490" rx="24" fill="url(#sky)"/><circle cx="403" cy="113" r="65" fill="#f9df9a" opacity=".9"/><path d="M0 244 Q140 173 280 246 Q410 180 560 239 V490 H0Z" fill="#47704a"/><path d="M0 282 Q150 237 280 292 Q420 229 560 280 V490 H0Z" fill="#204a36"/>{Array.from({length:12},(_,i)=><path key={i} d={`M${280+(i-5.5)*8} 280 Q${280+(i-5.5)*36} 370 ${280+(i-5.5)*83} 490`} stroke={i%2?"#76944a":"#d3b35f"} strokeWidth="6" opacity=".7"/>)}<g stroke="#142c24" strokeWidth="9" strokeLinecap="round"><path d="M239 170 L144 133 M321 170 L416 133 M240 184 L157 214 M320 184 L403 214"/><path d="M115 133 H173 M387 133 H445 M128 214 H186 M374 214 H432"/><path d="M248 206 L232 231 H266 M312 206 L328 231 H294"/></g><rect x="237" y="148" width="86" height="62" rx="22" fill="#e9d18a" stroke="#142c24" strokeWidth="6"/><g stroke="#f8ecc6" strokeWidth="2" opacity=".65" strokeDasharray="3 7"><path d="M157 218 L94 320 M157 218 L175 320 M403 218 L385 320 M403 218 L466 320"/></g></svg>
      </div>
    </section>
    <section className={styles.section} id="curso">
      <p className={styles.eyebrow}>DO CONHECIMENTO À OPERAÇÃO</p><h2>Três dias de formação</h2>
      <div className={styles.modules}>{modules.map(m=><article key={m.number} className={styles.module}><div className={styles.moduleTop}><span>{m.number}</span><strong>{m.duration}</strong></div><small>{m.when}</small><h3>{m.title}</h3><p>{m.detail}</p></article>)}</div>
      <p className={styles.note}>Carga horária planejada: 40 horas, sendo 4h de teoria presencial, 16h de prática e 20h de estudo dirigido com comprovação. A certificação depende da frequência, avaliações e requisitos de segurança. As operações práticas dependem de aeronave, local e autorizações compatíveis.</p>
    </section>
    <section className={styles.instructor}>
      <div><p className={styles.eyebrow}>INSTRUTOR RESPONSÁVEL</p><h2>Maurício Barros de Aguiar</h2><p>Formação de instrutores em drones agrícolas (400 horas), CAAR e aprovação na avaliação teórica de piloto de drone da ANAC.</p></div>
      <div className={styles.instructorNote}><h3>Próximas turmas</h3><p>Calendário e inscrições serão divulgados após a confirmação das operações e da estrutura de cada turma.</p></div>
    </section>
    <section className={styles.verifyBanner}><div><h2>Seu certificado, verificável.</h2><p>Consulte a autenticidade de um certificado MBA pelo código individual.</p></div><Link className={styles.primary} href="/mba-treinamentos/validar">Consultar certificado</Link></section>
  </main>;
}
