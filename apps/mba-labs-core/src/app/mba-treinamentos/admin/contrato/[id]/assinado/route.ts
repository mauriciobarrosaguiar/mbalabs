import { requireTrainingAdmin } from "../../../access";
import { signedBucket,signedPath } from "../../../contract-storage";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
 const {db}=await requireTrainingAdmin();
 const {id}=await params;
 const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return new Response("Matrícula inválida.",{status:400,headers});
 const {data:e,error:lookup}=await db.from("mba_training_enrollments").select("id").eq("id",id).maybeSingle();
 if(lookup||!e)return new Response("Matrícula não localizada.",{status:404,headers});
 const bucket=await db.storage.getBucket(signedBucket);
 if(bucket.error||!bucket.data||bucket.data.public)return new Response("Arquivo indisponível.",{status:404,headers});
 const {data,error}=await db.storage.from(signedBucket).download(signedPath(id));
 if(error||!data)return new Response("Contrato assinado não localizado.",{status:404,headers});
 return new Response(await data.arrayBuffer(),{headers:{...headers,"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=\"contrato-assinado-mba-"+id+".pdf\""}});
}
