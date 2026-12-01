import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {uploadAgroDocToDrive,sha256File} from "../src/lib/agrodoc-cloud-upload-client.ts";

test("Drive retoma arquivo pendente pela API autenticada sem repetir bloco confirmado",async()=>{
 const original=globalThis.fetch;
 const file=new File([new Uint8Array(6255115)],"Mapa_Alameda_04.png",{lastModified:1});
 const id="11111111-1111-4111-8111-111111111111";
 let position=4194304,completed=false,failedOnce=false;
 const progress=[],sent=[];
 const json=(data,status=200)=>Response.json(data,{status});
 globalThis.fetch=async(url,opts)=>{
   assert.equal(url,"/api/dronegestor/cloud/upload");
   if(opts.method==="POST"){
     const body=JSON.parse(opts.body);
     if(body.action==="start")return json({ok:true,id,status:"pending",duplicate:true});
     assert.equal(body.action,"complete");
     return completed?json({ok:true,id,status:"synced"}):json({ok:false,error:"pendente"},409);
   }
   assert.equal(opts.method,"PUT");
   assert.equal(opts.headers["X-Agrodoc-Document-Id"],id);
   const range=opts.headers["Content-Range"];
   if(range==="bytes */"+file.size)return json({ok:true,position});
   const m=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(range);
   assert.ok(m);
   assert.equal(Number(m[1]),position);
   assert.equal(Number(m[3]),file.size);
   assert.ok(opts.body.size<=1024*1024);
   sent.push(position);
   position=Number(m[2])+1;
   completed=position===file.size;
   if(!failedOnce){failedOnce=true;throw new TypeError("Failed to fetch");}
   return json({ok:true,position});
 };
 try{
   const result=await uploadAgroDocToDrive({file,osId:"test-os",category:"outro",onProgress:p=>progress.push(p)});
   assert.equal(result.status,"synced");
   assert.equal(progress.at(-1),100);
   assert.equal(sent[0],4194304);
   assert.equal(sent.length,new Set(sent).size);
   assert.ok(completed);
 }finally{globalThis.fetch=original;}
});
test("Proxy limita blocos, preserva escopo e não segue redirecionamentos",()=>{
 const source=readFileSync(new URL("../src/app/api/dronegestor/cloud/upload/route.ts",import.meta.url),"utf8");
 const put=source.slice(source.indexOf("export async function PUT"));
 assert.ok(put.includes("await checkUploadPermission(c)"));
 assert.ok(put.includes("await fetchRecord(c,documentId)"));
 assert.ok(put.includes("await checkOs(c,doc.os_id)"));
 assert.ok(put.includes("length>1024*1024"));
 assert.ok(put.includes('redirect:"manual"'));
 assert.ok(put.includes('url.origin!=="https://www.googleapis.com"'));
});

test("início, retomada e listagem não devolvem credenciais de upload do Drive", () => {
  const source = readFileSync(new URL("../src/app/api/dronegestor/cloud/upload/route.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /sessionUrl\s*:|status:"pending",sessionUrl/);
  assert.match(source, /upload_session_encrypted:encryptCloud\(sessionUrl\)/);
  assert.match(source, /decryptCloud\(doc\.upload_session_encrypted\)/);
});


test("finalização Drive exige estado pendente, vínculo da OS e checksum quando informado",()=>{
 const source=readFileSync(new URL("../src/app/api/dronegestor/cloud/upload/route.ts",import.meta.url),"utf8");
 const complete=source.slice(source.indexOf('if(body.action==="complete")'),source.indexOf('if(body.action!=="start")'));
 assert.ok(complete.includes('if(doc.status!=="pending")'));
 assert.ok(complete.includes('sha256Checksum'));
 assert.ok(complete.includes('f.appProperties?.agrodocOsId===doc.os_id'));
 assert.ok(complete.includes('String(file.sha256Checksum||"").toLowerCase()!==String(doc.sha256).toLowerCase()'));
 assert.ok(complete.includes('.eq("status","pending").select("id").maybeSingle()'));
 assert.ok(complete.indexOf('if(!confirmed)')<complete.indexOf('await cloudEvent(c,"upload_complete"'));
});
test("reinício não informa sucesso quando outra requisição alterou o estado",()=>{
 const source=readFileSync(new URL("../src/app/api/dronegestor/cloud/upload/route.ts",import.meta.url),"utf8");
 const restart=source.slice(source.indexOf('if(body.action==="restart")'),source.indexOf('if(body.action==="complete")'));
 assert.ok(restart.includes('.eq("status","pending").select("id").maybeSingle()'));
 assert.ok(restart.indexOf('if(!restarted)')<restart.indexOf('await cloudEvent(c,"upload_session_restarted"'));
});


test("documentos da OS usam endpoint autenticado e não entregam URL assinada",()=>{
 const source=readFileSync(new URL("../src/app/api/dronegestor/documentos/route.ts",import.meta.url),"utf8");
 assert.doesNotMatch(source,/createSignedUrl|signedUrl/);
 assert.ok(source.includes('"/api/dronegestor/documentos?osId="'));
 assert.ok(source.includes('"&fileId="'));
 const get=source.slice(source.indexOf("export async function GET"),source.indexOf("export async function POST"));
 const file=get.slice(get.indexOf("if (fileId)"),get.indexOf("let query = admin"));
 assert.ok(get.indexOf("await context()")<get.indexOf("if (fileId)"));
 assert.ok(get.indexOf("await requireDroneOsAccess(admin, current, osId)")<get.indexOf("if (fileId)"));
 assert.ok(file.includes('.eq("id", fileId)'));
 assert.ok(file.includes('.contains("detalhes", { ordemServicoId: osId })'));
 assert.ok(file.includes("scopeDroneOsQuery(fileQuery, current)"));
 assert.ok(file.includes('path.startsWith(owner + "/" + safe(osId) + "/")'));
 assert.ok(file.indexOf("scopeDroneOsQuery(fileQuery, current)")<file.indexOf(".download(path)"));
 assert.ok(file.includes('"Cache-Control": "private, no-store"'));
 assert.ok(file.includes('"X-Content-Type-Options": "nosniff"'));
 assert.ok(file.includes('"Content-Disposition"'));
});


test("SHA-256 incremental confere com Node para tamanhos e bordas de blocos",async()=>{
 for(const size of [0,1,55,56,63,64,65,127,128,129,1025,1048577]){
   const bytes=Uint8Array.from({length:size},(_,i)=>(i*37+13)%256);
   const expected=createHash("sha256").update(bytes).digest("hex");
   assert.equal(await sha256File(new Blob([bytes]),1024),expected,"size="+size);
 }
});
test("proteção de arquivos de mapa e piloto exige escopo antes de download",()=>{
 for(const [route,authorize] of [["mapa","requireDroneOsAccess"],["piloto-documentos","authorizePilot"]]){
   const source=readFileSync(new URL("../src/app/api/dronegestor/"+route+"/route.ts",import.meta.url),"utf8");
   assert.doesNotMatch(source,/createSignedUrl|signedUrl/);
   const get=source.slice(source.indexOf("export async function GET"),source.indexOf("export async function POST"));
   assert.ok(get.indexOf("await "+authorize)<get.indexOf(".download(path)"));
   assert.ok(get.includes('private, no-store'));
   assert.ok(get.includes('nosniff'));
   assert.ok(get.includes('fileId'));
 }
});
test("Drive exige hash e valida geometria antes de confirmar",()=>{
 const source=readFileSync(new URL("../src/app/api/dronegestor/cloud/upload/route.ts",import.meta.url),"utf8");
 assert.ok(source.includes('Hash SHA-256 obrigatório'));
 assert.ok(source.includes('validateMapEvidenceFile(String(doc.original_name),bytes)'));
 assert.ok(source.indexOf('validateMapEvidenceFile(String(doc.original_name),bytes)')<source.indexOf('const {data:confirmed,error}'));
 assert.ok(source.includes('const connection=await cloudConnection(c)'));
 const file=readFileSync(new URL("../src/app/api/dronegestor/cloud/file/route.ts",import.meta.url),"utf8");
 assert.ok(file.includes('provider.appProperties?.agrodocOwnerId!==c.owner_id'));
 assert.ok(file.includes('provider.sha256Checksum'));
});
test("OAuth preserva histórico e impede conta Google já vinculada",()=>{
 const source=readFileSync(new URL("../src/app/api/dronegestor/cloud/google/callback/route.ts",import.meta.url),"utf8");
 assert.ok(source.includes('row.owner_type!==context.owner_type||row.owner_id!==context.owner_id'));
 assert.ok(source.includes('existing.data?.account_subject!==account.sub'));
 assert.ok(source.indexOf('if(files?.length)')<source.indexOf('const root=await ensureDriveFolder'));
});
test("financeiro de preview usa allowlist de empresas sem habilitar produção",()=>{
 const source=readFileSync(new URL("../src/app/api/dronegestor/financeiro/route.ts",import.meta.url),"utf8");
 assert.ok(source.includes('AGROVOO_FINANCE_HOMOLOGATION_COMPANY_IDS'));
 assert.ok(source.includes('process.env.VERCEL_ENV==="preview" ? !previewOnly : process.env.AGROVOO_FINANCE_ENABLED!=="true"'));
 assert.ok(source.includes('.includes(s.profile.empresa_id!)'));
});

for(const status of [401,403,404,422]){
 test(`Drive interrompe HTTP ${status} preservando erro e envio em cada fase`,async()=>{
  const original=globalThis.fetch;
  const file=new File([new Uint8Array(128)],"evidencia.pdf",{lastModified:1});
  for(const phase of ["chunk","probe","duplicate","complete","restart"]){
   const calls=[];
   const message=`Recusa ${status} em ${phase}`;
   globalThis.fetch=async(_url,opts)=>{
    const body=opts.method==="POST"?JSON.parse(opts.body):null;
    const action=body?.action||(opts.headers["Content-Range"].startsWith("bytes */")?"probe":"chunk");
    calls.push(action);
    if(action==="start")return Response.json({ok:true,id:"11111111-1111-4111-8111-111111111111",status:"pending",duplicate:["probe","duplicate","restart"].includes(phase)});
    if(action==="complete" && ["probe","restart"].includes(phase) && calls.filter(x=>x==="complete").length===1)
     return Response.json({ok:false,error:"Ainda pendente"},{status:409});
    if(action==="probe" && phase==="restart")return Response.json({ok:true,expired:true});
    if((action==="chunk" && phase==="chunk") || (action==="probe" && phase==="probe") ||
       (action==="complete" && ["duplicate","complete","restart"].includes(phase)))
     return Response.json({ok:false,error:message},{status});
    if(action==="chunk")return Response.json({ok:true,position:file.size});
    assert.fail(`Requisição inesperada após recusa: ${phase}/${action}`);
   };
   try{
    await assert.rejects(uploadAgroDocToDrive({file,osId:"test-os",category:"outro"}),e=>e.message===message);
    const expected={chunk:["start","chunk"],probe:["start","complete","probe"],duplicate:["start","complete"],complete:["start","chunk","complete"],restart:["start","complete","probe","complete"]};
    assert.deepEqual(calls,expected[phase],phase);
   }finally{globalThis.fetch=original;}
  }
 });
}
