import {requireTrainingAdmin} from "../../access";
import {renderContract} from "../../contract-pdf";
import {contractNumber,type ContractRecord} from "../../contract-model";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
const fail=(s:string,status:number)=>new Response(s,{status,headers});
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
 const {db}=await requireTrainingAdmin(),{id}=await params;
 if(!/^[0-9a-f-]{36}$/i.test(id))return fail("Documento inválido.",400);
 const {data,error}=await db.from("mba_training_contracts").select("*").eq("id",id).maybeSingle();
 if(error||!data)return fail("Documento indisponível.",404);
 const c=data as ContractRecord,q=new URL(request.url).searchParams,rev=Number(q.get("rev")??c.revision),kind=q.get("kind")==="assinado"?"assinado":"original";
 if(!Number.isInteger(rev)||rev<1)return fail("Revisão inválida.",400);
 let bytes:Buffer;
 try{
 if(c.status==="rascunho"&&rev===c.revision&&kind==="original"){
  const t=await db.from("mba_training_contract_templates").select("logo_base64,logo_type,provider").eq("version",c.template_version).single();if(t.error||!t.data)return fail("Modelo indisponível.",404);bytes=await renderContract(c,t.data,true);
 }else{
  const file=await db.from("mba_training_contract_files").select("pdf_base64").eq("contract_id",id).eq("revision",rev).eq("kind",kind).maybeSingle();if(file.error||!file.data)return fail("Arquivo não localizado.",404);bytes=Buffer.from(file.data.pdf_base64,"base64");
 }
 return new Response(new Uint8Array(bytes),{headers:{...headers,"Content-Type":"application/pdf","Content-Disposition":(q.get("download")==="1"?"attachment":"inline")+'; filename="'+contractNumber(c.number)+"-r"+rev+"-"+kind+'.pdf"'}});
 }catch{return fail("Falha ao visualizar documento.",422)}
}
