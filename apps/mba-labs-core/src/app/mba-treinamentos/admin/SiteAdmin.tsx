import type {SupabaseClient} from "@supabase/supabase-js";
import {getSiteContent,type Media} from "../site-content";
import {saveSiteProfile,addYoutube,updateMedia,deleteMedia} from "./site-actions";
import MediaUpload from "./MediaUpload";
import MediaFraming from "./MediaFraming";
import Link from "next/link";
import styles from "./admin.module.css";
const names:Record<string,string>={capa:"Capa do site",instrutor:"Instrutor",turmas:"Alunos e turmas",campo:"Operações em campo"};
function MediaCard({m}:{m:Media}){
 return <article className={styles.mediaCard}>
  <div className={styles.mediaTop}>
   <div className={styles.mediaThumb}>{m.kind==="image"&&m.url?<img src={m.url} alt={m.title} loading="lazy"/>:m.kind==="video"&&m.url?<video src={m.url} controls preload="none"/>:<span>{m.kind==="youtube"?"YouTube":"Arquivo pendente"}</span>}</div>
   <div className={styles.mediaInfo}><small>{names[m.category]}</small><strong>{m.title}</strong><span className={m.published?styles.stateLive:styles.stateDraft}>{m.published?"Publicado":m.ready?"Rascunho":"Envio incompleto"}</span><small>Ordem: {m.position}</small>{m.kind==="youtube"&&m.youtube_id&&<a href={"https://www.youtube.com/watch?v="+m.youtube_id} target="_blank" rel="noreferrer">Ver vídeo</a>}</div>
  </div>
  <details className={styles.mediaEdit}><summary>{m.published?"Editar publicação":"Revisar e publicar"}</summary>
   <form className={styles.form} action={updateMedia}><input type="hidden" name="id" value={m.id}/>
   <label>Título<input name="title" defaultValue={m.title} maxLength={150} required/></label><label>Ordem de exibição<input name="position" type="number" defaultValue={m.position} min={0} max={9999} required/></label>
   <label className={styles.full}>Legenda<textarea name="caption" defaultValue={m.caption} maxLength={500}/></label>
   {m.kind==="image"&&<MediaFraming url={m.url} title={m.title} category={m.category} fit={m.image_fit} x={m.image_x} y={m.image_y}/>}
   <label className={styles.check}><input type="checkbox" name="published" defaultChecked={m.published} disabled={!m.ready}/> Exibir no site público</label><button>{m.published?"Salvar alterações":"Salvar e atualizar publicação"}</button></form>
  </details>
  <details className={styles.mediaDelete}><summary>Excluir mídia</summary><form className={styles.form} action={deleteMedia}><input type="hidden" name="id" value={m.id}/><p className={styles.full}>Remove apenas esta mídia da galeria e do site. Arquivos enviados serão excluídos; vídeos do YouTube serão desvinculados.</p><label className={styles.check}><input type="checkbox" name="confirm" required/> Confirmo a exclusão definitiva.</label><button className={styles.danger}>Excluir definitivamente</button></form></details>
 </article>
}
export default async function SiteAdmin({db,view}:{db:SupabaseClient;view?:string}){
 const {profile,media,error}=await getSiteContent(db,true);
 if(error)return <section className={styles.card}><h2>Conteúdo do site</h2><p role="alert">Configuração indisponível. Tente novamente.</p></section>;
 const current=["perfil","enviar","publicados","rascunhos"].includes(view??"")?view:"rascunhos";
 const drafts=media.filter(m=>!m.published),published=media.filter(m=>m.published);
 const tabs=[["rascunhos","Rascunhos ("+drafts.length+")"],["publicados","Publicados ("+published.length+")"],["enviar","Adicionar mídia"],["perfil","Instrutor e CAAR"]];
 const items=current==="publicados"?published:drafts;
 return <>
  <section className={styles.card}><div className={styles.siteHeading}><div><h2>Conteúdo do site</h2><p>Gerencie a presença digital da MBA.</p></div><Link className={styles.visitSite} href="/mba-treinamentos" target="_blank">Ver site ↗</Link></div><div className={styles.mediaStats}><div><small>Publicados</small><strong>{published.length}</strong></div><div><small>Rascunhos</small><strong>{drafts.length}</strong></div></div><nav className={styles.contentTabs} aria-label="Conteúdo do site">{tabs.map(([id,label])=><Link key={id} href={"?tab=site&view="+id} aria-current={current===id?"page":undefined}>{label}</Link>)}</nav></section>
  {current==="perfil"&&<section className={styles.card}><h2>Apresentação do instrutor e CAAR</h2><p>Atualize as credenciais e o texto institucional exibidos no site.</p><form className={styles.form} action={saveSiteProfile}><label>Nome do instrutor<input name="instructor_name" defaultValue={profile.instructor_name} maxLength={150} required/></label><label>Instituição parceira do CAAR (quando confirmada)<input name="partner_name" defaultValue={profile.partner_name} maxLength={180}/></label><label className={styles.full}>Biografia profissional<textarea name="biography" defaultValue={profile.biography} required maxLength={2500} rows={6}/></label><label className={styles.full}>Qualificações (uma por linha)<textarea name="credentials" defaultValue={profile.credentials} maxLength={1200} rows={5}/></label><p className={styles.full}>Informe a instituição somente após conferir seu registro e a oferta homologada do CAAR.</p><button>Salvar apresentação</button></form></section>}
  {current==="enviar"&&<><section className={styles.card}><h2>Adicionar fotos e vídeos reais</h2><p>Os arquivos ficam privados até você publicar. Use fotos da turma, das aulas e das operações, sem documentos ou dados pessoais visíveis.</p><MediaUpload/></section><section className={styles.card}><h2>Adicionar vídeo do YouTube</h2><form className={styles.form} action={addYoutube}><label>Local<select name="category"><option value="turmas">Alunos e turmas</option><option value="campo">Operações em campo</option></select></label><label>Título<input name="title" maxLength={150} required/></label><label className={styles.full}>Link do vídeo<input name="youtube_url" type="url" maxLength={500} required placeholder="https://www.youtube.com/watch?v=..."/></label><label className={styles.full}>Legenda<textarea name="caption" maxLength={500}/></label><label className={styles.check}><input type="checkbox" name="rights" required/> Tenho autorização para divulgar este vídeo.</label><button>Adicionar vídeo</button></form></section></>}
  {(current==="publicados"||current==="rascunhos")&&<section className={styles.card}><h2>{current==="publicados"?"Mídias publicadas":"Mídias aguardando publicação"}</h2><p>{current==="publicados"?"As mídias abaixo já estão visíveis no site. Edite apenas quando precisar.":"Revise os novos arquivos e escolha quais serão exibidos no site."}</p>{items.length?<div className={styles.mediaGrid}>{items.map(m=><MediaCard key={m.id} m={m}/>)}</div>:<div className={styles.emptyState}>{current==="publicados"?"Nenhuma mídia publicada.":"Tudo em dia! Nenhum rascunho pendente."}<Link href="?tab=site&view=enviar">Adicionar mídia</Link></div>}</section>}
 </>
}
