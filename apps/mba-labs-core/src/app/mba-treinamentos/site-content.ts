import "server-only";
import {createClient,type SupabaseClient} from "@supabase/supabase-js";
export const mediaBucket="mba-training-site-media";
export const categories=["capa","instrutor","turmas","campo"] as const;
export const mimeExtensions:Record<string,string>={"image/jpeg":"jpg","image/png":"png","image/webp":"webp","video/mp4":"mp4"};
export const defaultProfile={instructor_name:"Maurício Barros de Aguiar",biography:"Instrutor e piloto de drones agrícolas, formado em Gestão Comercial e cursando Agronomia. Formação de instrutores de 400 horas, CAAR e aprovação na avaliação teórica de piloto de drone da ANAC. Seu foco é unir tecnologia, segurança operacional e aprendizado de campo.",credentials:"Formação de instrutores • 400 horas\nCAAR\nTeoria ANAC aprovada\nGestão Comercial\nAgronomia (em formação)",partner_name:""};
export type Profile=typeof defaultProfile;
export type Media={id:string;category:string;kind:"image"|"video"|"youtube";title:string;caption:string;object_path:string|null;youtube_id:string|null;ready:boolean;published:boolean;position:number;image_fit:"contain"|"cover";image_x:number;image_y:number;url?:string};
export async function getSiteContent(db:SupabaseClient,admin=false){
 const [p,m]=await Promise.all([db.from("mba_training_site_profile").select("instructor_name,biography,credentials,partner_name").eq("id",true).maybeSingle(),(admin?db.from("mba_training_site_media").select("id,category,kind,title,caption,object_path,youtube_id,ready,published,position,image_fit,image_x,image_y"):db.from("mba_training_site_media").select("id,category,kind,title,caption,object_path,youtube_id,ready,published,position,image_fit,image_x,image_y").eq("published",true).eq("ready",true)).order("position").order("created_at",{ascending:false}).limit(admin?150:60)]);
 const items=(m.data??[]) as Media[];
 const paths=items.filter(i=>i.ready&&i.object_path).map(i=>i.object_path!);
 const urls=new Map<string,string>();
 if(paths.length){
  const {data}=await db.storage.from(mediaBucket).createSignedUrls(paths,3600);
  for(const u of data??[]){if(u.path&&u.signedUrl&&!u.error)urls.set(u.path,u.signedUrl);}
 }
 return {profile:(p.data??defaultProfile) as Profile,media:items.map(i=>({...i,url:i.object_path?urls.get(i.object_path):undefined})),error:Boolean(p.error||m.error)};
}
export async function publicSiteContent(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)return {profile:defaultProfile,media:[] as Media[],error:true};
 try{return await getSiteContent(createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>fetch(input,{...init,cache:"no-store"})}}));}
 catch{return {profile:defaultProfile,media:[] as Media[],error:true};}
}
