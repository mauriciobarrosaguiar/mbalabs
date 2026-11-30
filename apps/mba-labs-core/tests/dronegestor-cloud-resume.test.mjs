import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {uploadAgroDocToDrive} from "../src/lib/agrodoc-cloud-upload-client.ts";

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
