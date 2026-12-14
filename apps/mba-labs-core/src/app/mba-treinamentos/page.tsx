import type {Metadata} from "next";
import Link from "next/link";
import {ArrowRight,ArrowDown,BookOpen,ShieldCheck,MapPin,GraduationCap,ScanLine,Users,Target,Tractor,Briefcase,Compass,MessageCircle,CheckCircle2,CalendarDays} from "lucide-react";
import LeadForm from "./LeadForm";
import styles from "./landing.module.css";
import {contactUrl} from "./contact";
import {publicSiteContent} from "./site-content";
export const dynamic="force-dynamic";

export const metadata:Metadata={
 title:"Curso de Piloto de Drone Agrícola no Tocantins",
 description:"Aprenda pilotagem e operação de drones agrícolas. Formação de 24 horas com prática supervisionada de voo e certificado verificável. Consulte as próximas turmas MBA.",
 openGraph:{title:"MBA Treinamentos | Do solo ao céu",description:"Formação de pilotos de drones agrícolas: 24 horas de aprendizado e prática supervisionada.",images:[{url:"/mba-treinamentos/drone-field.webp",width:565,height:212,alt:"Drone agrícola em lavoura ao entardecer"}]}
};
const modules=[
 {n:"01",title:"Fundamentos e teoria",hours:"8h",detail:"Legislação, segurança operacional, planejamento, SARPAS e tecnologia de aplicação.",icon:BookOpen},
 {n:"02",title:"Prática técnica",hours:"8h",detail:"Inspeção, rádio controle, baterias, configuração, mapeamento, calibração e manutenção.",icon:Target},
 {n:"03",title:"Prática operacional / voo",hours:"8h",detail:"Pilotagem supervisionada, comandos manuais e automáticos, missões, aplicação simulada com água e avaliação.",icon:Compass}
];
const audiences=[
 {title:"Quem está começando",detail:"Aprenda os fundamentos mesmo sem experiência prévia com drones.",icon:Users},
 {title:"Produtores rurais",detail:"Entenda a tecnologia e sua aplicação na rotina da propriedade.",icon:Tractor},
 {title:"Prestadores de serviços",detail:"Desenvolva conhecimentos para planejar e executar operações com segurança.",icon:Briefcase},
 {title:"Profissionais do agro",detail:"Amplie seu repertório de tecnologias e procedimentos de campo.",icon:Target}
];
const faq=[
 ["Preciso saber pilotar antes?","Não. O programa começa pelos fundamentos e avança para exercícios supervisionados. Consulte os requisitos de participação antes da matrícula."],
 ["Qual é a carga horária?","São 24 horas: 8h de aula teórica, 8h de prática técnica e 8h de prática operacional / voo."],
 ["Como funciona a prática?","As atividades são orientadas pelo instrutor e podem incluir configuração, planejamento, pilotagem e aplicação simulada com água, respeitando o clima, a segurança e as autorizações aplicáveis."],
 ["Posso realizar a formação com CAAR?","Você pode consultar a formação com CAAR junto à MBA. A disponibilidade depende da confirmação da turma homologada e da instituição de ensino registrada no MAPA. Os dados da instituição, condições e certificação serão informados antes da matrícula. O CAAR possui certificação distinta do curso de pilotagem de 24 horas."],
 ["Como posso pagar?","Consulte o valor da turma e as opções disponíveis. As condições combinadas, incluindo entrada e parcelamento quando aplicável, constarão no contrato."],
 ["Onde serão as próximas turmas?","O treinamento tem foco no Tocantins. Envie sua cidade no formulário para consultar datas, locais, disponibilidade e condições de inscrição."]
];
export default async function TrainingHome(){
 const {profile,media}=await publicSiteContent();
 const portrait=media.find(m=>m.category==='instrutor'&&m.kind==='image'&&m.url);
 const cover=media.find(m=>m.category==='capa'&&m.kind==='image'&&m.url);
 const gallery=media.filter(m=>['turmas','campo'].includes(m.category)&&(m.url||m.youtube_id));
 return <main className={styles.landing}>
  <section className={styles.hero}>
   <div className={styles.heroImage} aria-hidden="true" style={cover?.url?{backgroundImage:"linear-gradient(90deg,#102f24f5 5%,#102f24d0 35%,#102f2440 100%),url("+JSON.stringify(cover.url)+")",backgroundPosition:"center,"+cover.image_x+"% "+cover.image_y+"%",backgroundSize:"cover,"+cover.image_fit}:undefined}/>
   <div className={styles.heroInner}>
    <div className={styles.heroCopy}>
     <p className={styles.kicker}><span/> FORMAÇÃO EM TECNOLOGIA AGRÍCOLA</p>
     <h1>O futuro do agro<br/> está <em>em suas mãos.</em></h1>
     <p>Curso de Pilotagem e Operação de Drones Agrícolas. Aprenda os fundamentos, desenvolva habilidades de campo e prepare-se para novas oportunidades.</p>
     <div className={styles.actions}><a href="#inscricao" className={styles.goldButton}>Quero ser piloto <ArrowRight size={20}/></a><a href="#curso" className={styles.outlineButton}>Conhecer a formação <ArrowDown size={17}/></a></div>
     <div className={styles.heroFacts}><span><CheckCircle2 size={17}/> Prática supervisionada</span><span><CheckCircle2 size={17}/> Certificado verificável</span><span><CheckCircle2 size={17}/> Opção de formação com CAAR</span></div>
    </div>
    <div className={styles.heroTag}><MapPin size={18}/><span>TOCANTINS • BRASIL<br/><strong>Do conhecimento ao campo.</strong></span></div>
   </div>
   <span className={styles.imageNote}>{cover?cover.title:"Imagem ilustrativa de operação agrícola."}</span>
  </section>
  <div className={styles.statStrip}><div><strong>24h</strong><span>Carga horária total</span></div><div><strong>16h</strong><span>Atividades práticas</span></div><div><strong>8h</strong><span>Prática operacional / voo</span></div><div><ScanLine size={30}/><span>Certificado com QR Code</span></div></div>
  <section className={styles.section} id="curso">
   <div className={styles.sectionHead}><div><p className={styles.label}>O PROGRAMA</p><h2>Aprenda com método.<br/>Evolua na prática.</h2></div><p>Uma formação organizada em três módulos, da preparação da aeronave à execução de missões e à avaliação da aprendizagem.</p></div>
   <div className={styles.moduleGrid}>{modules.map(m=><article className={styles.module} key={m.n}><div className={styles.moduleTop}><m.icon size={27} strokeWidth={1.7}/><span>{m.hours}</span></div><small>MÓDULO {m.n}</small><h3>{m.title}</h3><p>{m.detail}</p></article>)}</div>
   <p className={styles.small}>As 8 horas de prática operacional são supervisionadas e registradas por aluno. A carga de atividades operacionais não equivale automaticamente ao tempo individual efetivo de pilotagem. A realização depende de condições operacionais e autorizações aplicáveis.</p>
  </section>
  <section className={styles.section} id="caar"><div className={styles.caarFeature}><div><p className={styles.label}>FORMAÇÃO COMPLEMENTAR</p><h2>Pilotagem agrícola + CAAR</h2><p>Amplie sua qualificação com o Curso para Aplicação Aeroagrícola Remota (CAAR). Consulte a MBA sobre disponibilidade, próximas turmas e condições de inscrição.</p><a className={styles.greenButton} href={contactUrl("Olá! Gostaria de informações sobre a formação em pilotagem agrícola e CAAR.")}>Consultar formação com CAAR <ArrowRight size={18}/></a></div><div className={styles.caarDetails}><ShieldCheck size={46}/><h3>Dois percursos de formação</h3><p>Curso de pilotagem MBA: 24h, com certificado próprio e QR Code.</p><p>CAAR: formação com certificação própria do curso, por instituição de ensino registrada no MAPA, mediante confirmação da turma homologada. Informações da instituição, carga horária, calendário e investimento antes da matrícula.</p></div></div></section>
  <section className={styles.fieldSection}><div className={styles.fieldPhoto} role="img" aria-label="Imagem ilustrativa de lavoura"/><div className={styles.fieldCopy}><p className={styles.kicker}>O JEITO MBA DE ENSINAR</p><h2>Mais que pilotar.<br/>Entender a operação.</h2><p>Segurança, planejamento e tomada de decisão fazem parte da rotina de quem trabalha com tecnologia no campo.</p><div className={styles.checks}><span><ShieldCheck/> Segurança e procedimentos operacionais</span><span><Target/> Configuração e planejamento de missões</span><span><BookOpen/> Aprendizado orientado e material didático</span><span><GraduationCap/> Avaliação teórica e prática</span></div><a className={styles.goldButton} href="#inscricao">Quero participar <ArrowRight size={19}/></a></div></section>
  <section className={styles.section} id="publico"><div className={styles.sectionHead}><div><p className={styles.label}>PARA QUEM É</p><h2>Seu próximo passo<br/> no agronegócio.</h2></div><p>Para quem deseja conhecer a tecnologia dos drones agrícolas, iniciar uma nova trajetória ou aprimorar conhecimentos.</p></div><div className={styles.audienceGrid}>{audiences.map(a=><article className={styles.audience} key={a.title}><a.icon size={28} strokeWidth={1.7}/><h3>{a.title}</h3><p>{a.detail}</p></article>)}</div></section>
  <section className={styles.section} id="empresas">
   <div className={styles.sectionHead}><div><p className={styles.label}>MBA TREINAMENTOS IN COMPANY</p><h2>Capacite sua equipe<br/> dentro da sua fazenda.</h2></div><p>Treinamento exclusivo para fazendas, empresas agrícolas, cooperativas e prestadores de serviços. Turmas fechadas com teoria, prática supervisionada e certificação individual conforme os critérios do curso.</p></div>
   <div className={styles.corporateGrid}>{[{n:4,title:"Essencial"},{n:6,title:"Profissional"},{n:8,title:"Empresarial"},{n:10,title:"Corporativo"}].map(({n,title})=><article className={styles.corporatePlan} key={n}><Users size={28} strokeWidth={1.7}/><small>{title.toUpperCase()}</small><h3>Até {n} participantes</h3><p>Turma exclusiva para sua equipe. Opção de formação com CAAR mediante confirmação.</p><strong>Preço sob consulta</strong><a className={styles.greenButton} href={contactUrl("Olá! Gostaria de solicitar uma proposta de treinamento corporativo MBA In Company para até "+n+" participantes.")}>Solicitar orçamento <ArrowRight size={17}/></a></article>)}</div>
   <p className={styles.small}>O orçamento considera o pacote contratado, os participantes do CAAR e as despesas de deslocamento, hospedagem e alimentação. Para equipes maiores, consulte condições personalizadas.</p>
  </section>
  <section className={styles.instructorSection} id="instrutor">{portrait?.url?<img className={styles.portrait} src={portrait.url} alt={profile.instructor_name} loading="lazy" style={{objectFit:portrait.image_fit,objectPosition:portrait.image_x+"% "+portrait.image_y+"%"}}/>:<div className={styles.instructorBadge}><GraduationCap size={66} strokeWidth={1.25}/><span>MBA</span><small>FORMAÇÃO E CAMPO</small></div>}<div className={styles.instructorCopy}><p className={styles.label}>CONHEÇA SEU INSTRUTOR</p><h2>{profile.instructor_name}</h2><p className={styles.biography}>{profile.biography}</p><div className={styles.credentials}>{profile.credentials.split("\n").map(s=>s.trim()).filter(Boolean).map((s,i)=><span key={i}>{s}</span>)}</div></div></section>
  {gallery.length>0&&<section className={styles.section} id="galeria"><div className={styles.sectionHead}><div><p className={styles.label}>NA PRÁTICA</p><h2>Experiências reais em campo.</h2></div><p>Conheça registros das aulas, turmas e operações compartilhados pela MBA.</p></div><div className={styles.gallery}>{gallery.map(m=><article key={m.id} className={styles.galleryItem}>{m.kind==="image"&&m.url?<a href={m.url} target="_blank" rel="noreferrer"><img src={m.url} alt={m.title} loading="lazy" style={{objectFit:m.image_fit,objectPosition:m.image_x+"% "+m.image_y+"%"}}/></a>:m.kind==="video"&&m.url?<video src={m.url} controls preload="metadata" playsInline aria-label={m.title}/>:m.youtube_id?<iframe src={"https://www.youtube-nocookie.com/embed/"+m.youtube_id} title={m.title} loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/>:null}<div><small>{m.category==="turmas"?"ALUNOS E TURMAS":"OPERAÇÕES EM CAMPO"}</small><h3>{m.title}</h3>{m.caption&&<p>{m.caption}</p>}</div></article>)}</div></section>}
  <section className={styles.section} id="certificado"><div className={styles.certificate}><figure className={styles.certificateSample}><a href="/mba-treinamentos/certificado-frente-24h.svg" target="_blank" rel="noopener noreferrer" aria-label="Ampliar a frente do certificado"><img src="/mba-treinamentos/certificado-frente-24h.svg" width={1072} height={745} loading="lazy" alt="Frente do certificado original MBA, com dados anonimizados e tarja sem validade"/></a><figcaption>Modelo original • sem validade documental</figcaption><details className={styles.certificateBack}><summary>Ver verso e conteúdo programático</summary><a href="/mba-treinamentos/certificado-verso-24h.svg" target="_blank" rel="noopener noreferrer" aria-label="Ampliar o verso do certificado"><img src="/mba-treinamentos/certificado-verso-24h.svg" width={1072} height={760} loading="lazy" alt="Verso original do certificado com conteúdo programático e dados do aluno ocultos"/></a></details></figure><div><p className={styles.label}>SEU APRENDIZADO REGISTRADO</p><h2>Certificado de conclusão com autenticidade verificável.</h2><p>Após cumprir a carga horária, a frequência, as avaliações e os critérios de segurança, o aluno recebe seu certificado de curso livre com registro único.</p><Link href="/mba-treinamentos/validar" className={styles.greenButton}><ScanLine size={19}/> Validar certificado</Link><p className={styles.small}>O certificado MBA de pilotagem é distinto do certificado CAAR. Consulte os requisitos e autorizações aplicáveis à operação.</p></div></div></section>
  <section className={styles.enrollment} id="inscricao"><div className={styles.enrollmentInner}><div><p className={styles.kicker}>PRÓXIMAS TURMAS</p><h2>Pronto para decolar?</h2><p>Conte para nós de onde você é. Consulte a agenda, o investimento e as condições para participar da próxima turma.</p><div className={styles.checks}><span><CalendarDays/> Datas e locais sob consulta</span><span><MapPin/> Atendimento no Tocantins</span><span><MessageCircle/> Conversa direta pelo WhatsApp</span></div><a className={styles.outlineButton} href={contactUrl("Olá! Gostaria de saber sobre as próximas turmas de piloto de drone agrícola da MBA.")}>Falar com o instrutor <ArrowRight size={18}/></a></div><LeadForm/></div></section>
  <section className={styles.section} id="duvidas"><div className={styles.sectionHead}><div><p className={styles.label}>PERGUNTAS FREQUENTES</p><h2>Tire suas dúvidas.</h2></div><p>Informações importantes para decidir com segurança antes de se matricular.</p></div><div className={styles.faq}>{faq.map(([q,a])=><details key={q}><summary>{q}<span aria-hidden="true">+</span></summary><p>{a}</p></details>)}</div></section>
  <section className={styles.closing}><h2>Conhecimento que voa mais alto.</h2><p>Comece sua formação com a MBA Treinamentos em Drones Agrícolas.</p><a href="#inscricao" className={styles.goldButton}>Tenho interesse na próxima turma <ArrowRight size={18}/></a></section>
  <a className={styles.whatsapp} href={contactUrl("Olá! Tenho interesse no curso de piloto de drone agrícola da MBA.")} aria-label="Conversar com MBA Treinamentos pelo WhatsApp"><MessageCircle size={24}/><span>WhatsApp</span></a>
 </main>
}
