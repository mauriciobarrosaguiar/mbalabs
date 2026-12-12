"use server";
import {randomUUID} from "node:crypto";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import {requireTrainingAdmin} from "./access";
import {categories,mediaBucket,mimeExtensions} from "../site-content";
const panel="/mba-treinamentos/admin?tab=site";
function field(form:FormData,key:string,max:number,optional=false){const value=String(form.get(key)??"").trim();if((!optional&&!value)||value.length>max)throw Error("Campo inválido");return value;}
function itemId(value:string){if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))throw Error("Identificador inválido");return value;}
function details(form:FormData){
 const category=field(form,"category",20),title=field(form,"title",150),caption=field(form,"caption",500,true);
 if(!categories.some(c=>c===category)||form.get("rights")!=="on")throw Error("Confirme a autorização de uso de imagem.");
 return {category,title,caption,rights_confirmed:true};
}
function refresh(){revalidatePath("/mba-treinamentos");revalidatePath("/mba-treinamentos/admin");}
export async function saveSiteProfile(form:FormData){
 const {db,userId}=await requireTrainingAdmin();let ok=false;
 try{const {error}=await db.from("mba_training_site_profile").upsert({id:true,instructor_name:field(form,"instructor_name",150),biography:field(form,"biography",2500),credentials:field(form,"credentials",1200,true),partner_name:field(form,"partner_name",180,true),updated_by:userId,updated_at:new Date().toISOString()});ok=!error;}catch{}
 refresh();redirect(panel+"&view=perfil&status="+(ok?"ok":"erro"));
}
export async function reserveMedia(form:FormData){
 const {db,userId}=await requireTrainingAdmin();
 try{
  const d=details(form),mime=field(form,"mime",40),size=Number(field(form,"size",12));
  const ext=mimeExtensions[mime],kind=mime==="video/mp4"?"video":"image";
  if(!ext||!Number.isSafeInteger(size)||size<10||size>(kind==="video"?25:5)*1024*1024||(kind==="video"&&["capa","instrutor"].includes(d.category)))throw Error("Formato ou tamanho inválido");
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if(!url||!key)throw Error("Configuração de envio indisponível");
  let bucket=await db.storage.getBucket(mediaBucket);
  if(bucket.error){const created=await db.storage.createBucket(mediaBucket,{public:false,fileSizeLimit:25*1024*1024,allowedMimeTypes:Object.keys(mimeExtensions)});if(created.error)throw created.error;bucket=await db.storage.getBucket(mediaBucket);}
  if(bucket.error||!bucket.data||bucket.data.public)throw Error("Armazenamento indisponível");
  const id=randomUUID(),path=id+"."+ext;
  const {data,error}=await db.storage.from(mediaBucket).createSignedUploadUrl(path);
  if(error||!data)throw Error("Não foi possível iniciar envio");
  const {error:insert}=await db.from("mba_training_site_media").insert({...d,id,kind,object_path:path,created_by:userId});
  if(insert)throw insert;
  return {ok:true as const,id,path,token:data.token,url,key};
 }catch{return {ok:false as const,message:"Não foi possível iniciar o envio. Confira o formato, tamanho e autorização."};}
}
export async function finishMedia(id:string){
 const {db}=await requireTrainingAdmin();
 try{
  const {data:r,error}=await db.from("mba_training_site_media").select("object_path,kind,ready").eq("id",itemId(id)).single();
  if(error||!r?.object_path||r.kind==="youtube")throw Error("Registro inválido");
  const {data:files,error:listError}=await db.storage.from(mediaBucket).list("",{search:r.object_path,limit:10});
  const file=files?.find(f=>f.name===r.object_path&&f.id);
  if(listError||!file||!file.metadata)throw Error("Arquivo não encontrado");
  const mime=String(file.metadata.mimetype??""),size=Number(file.metadata.size);
  if(!mimeExtensions[mime]||!r.object_path.endsWith("."+mimeExtensions[mime])||!Number.isFinite(size)||size<10||size>(r.kind==="video"?25:5)*1024*1024)throw Error("Arquivo inválido");
  const {error:up}=await db.from("mba_training_site_media").update({ready:true}).eq("id",id);
  if(up)throw up;
  refresh();return {ok:true as const};
 }catch{return {ok:false as const,message:"Arquivo não confirmado. Não será exibido no site."};}
}
function youtubeId(value:string){
 try{const u=new URL(value);if(u.protocol!=="https:"||u.username||u.password)return null;
 const id=u.hostname==="youtu.be"?u.pathname.split("/")[1]:["youtube.com","www.youtube.com","m.youtube.com"].includes(u.hostname)?(u.pathname==="/watch"?u.searchParams.get("v"):u.pathname.match(/^\/(?:shorts|embed)\/([^/]+)$/)?.[1]):null;
 return id&&/^[A-Za-z0-9_-]{11}$/.test(id)?id:null;}catch{return null;}
}
export async function addYoutube(form:FormData){
 const {db,userId}=await requireTrainingAdmin();let ok=false;
 try{const d=details(form),id=youtubeId(field(form,"youtube_url",500));if(!id||["instrutor","capa"].includes(d.category))throw Error("Vídeo inválido");
 const {error}=await db.from("mba_training_site_media").insert({...d,kind:"youtube",youtube_id:id,ready:true,created_by:userId});ok=!error;}catch{}
 refresh();redirect(panel+"&status="+(ok?"ok":"erro"));
}
export async function updateMedia(form:FormData){
 const {db}=await requireTrainingAdmin();let ok=false,view="rascunhos",status="midia-salvar-erro";
 try{const id=itemId(field(form,"id",36)),position=Number(field(form,"position",4));if(!Number.isInteger(position)||position<0||position>9999)throw Error("Ordem inválida");
 const {data:r,error}=await db.from("mba_training_site_media").select("ready,kind,published").eq("id",id).single();if(error||!r)throw Error("Registro inválido");
 view=r.published?"publicados":"rascunhos";
 const published=form.get("published")==="on";if(published&&!r.ready)throw Error("Arquivo pendente");
 const framing:Record<string,string|number>={};
 if(r.kind==="image"){
  const fit=field(form,"image_fit",7),x=Number(field(form,"image_x",3)),y=Number(field(form,"image_y",3));
  if(!["contain","cover"].includes(fit)||![x,y].every(v=>Number.isInteger(v)&&v>=0&&v<=100))throw Error("Enquadramento inválido");
  Object.assign(framing,{image_fit:fit,image_x:x,image_y:y});
 }
 const {data:updated,error:up}=await db.from("mba_training_site_media").update({title:field(form,"title",150),caption:field(form,"caption",500,true),position,published,...framing}).eq("id",id).select("id").single();ok=!up&&Boolean(updated);if(ok){view=published?"publicados":"rascunhos";status=published&&!r.published?"midia-publicada":!published&&r.published?"midia-retirada":"midia-salva";}}catch{}
 refresh();redirect(panel+"&view="+view+"&status="+status);
}

export async function deleteMedia(form:FormData){
 const {db}=await requireTrainingAdmin();let ok=false;
 try{
  const id=itemId(field(form,"id",36));
  if(form.get("confirm")!=="on")throw Error("Confirme a exclusão");
  const {data:r,error}=await db.from("mba_training_site_media").select("id,kind,object_path").eq("id",id).maybeSingle();
  if(error)throw error;
  if(!r){ok=true;}else{
   // Only remove the object's own path, never a path supplied by the browser.
   if(r.kind!=="youtube"&&(!r.object_path||!["jpg","png","webp","mp4"].some(ext=>r.object_path===id+"."+ext)))throw Error("Arquivo inválido");
   const {error:hide}=await db.from("mba_training_site_media").update(r.kind==="youtube"?{published:false}:{published:false,ready:false}).eq("id",id);
   if(hide)throw hide;
   if(r.kind!=="youtube"){
    const {error:removeError}=await db.storage.from(mediaBucket).remove([r.object_path]);
    if(removeError)throw removeError;
   }
   const {error:removeRow}=await db.from("mba_training_site_media").delete().eq("id",id);
   if(removeRow)throw removeRow;
   ok=true;
  }
 }catch{}
 refresh();redirect(panel+"&status="+(ok?"midia-excluida":"midia-exclusao-erro"));
}
