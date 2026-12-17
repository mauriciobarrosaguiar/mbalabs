import {requireOperator} from "../../../access";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
 const {db,finance}=await requireOperator(),{id}=await params;
 const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
 if(!finance||!/^[-a-f0-9]{36}$/i.test(id))return new Response("Acesso restrito.",{status:403,headers});
 const {data,error}=await db.from("mba_training_receipt_documents").select("pdf_base64").eq("receipt_id",id).maybeSingle();
 if(error||!data)return new Response("Comprovante não localizado.",{status:404,headers});
 return new Response(new Uint8Array(Buffer.from(data.pdf_base64,"base64")),{headers:{...headers,"Content-Type":"application/pdf","Content-Disposition":'inline; filename="comprovante-'+id+'.pdf"'}});
}
