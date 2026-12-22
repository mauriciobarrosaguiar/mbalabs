import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const source=new URL("../src/app/mba-treinamentos/admin/",import.meta.url);
function moduleWith(filename,deps){
 const code=ts.transpileModule(readFileSync(new URL(filename,source),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const exports={};new Function("exports","require",code)(exports,n=>{if(!(n in deps))throw Error("Unexpected import "+n);return deps[n]});return exports;
}
const model=moduleWith("contract-model.ts",{});
test("um clique com cadastro incompleto ativa o modelo, grava e gera PDF, sem duplicação",async()=>{
 const enrollment="10000000-0000-4000-8000-000000000001",owner="20000000-0000-4000-8000-000000000002",student="30000000-0000-4000-8000-000000000003",doc="40000000-0000-4000-8000-000000000004";
 let template=null,contract=null,finalized=0;
 const finance={agreed_price_cents:329700,entry_cents:39700,received:0,deposit_received:0,seat:"pendente",payment_plan_version:1};
 const db={
  from(table){
   let value,inserted=false;
   const q={select(){return q},eq(){return q},is(){return q},neq(){return q},order(){return q},limit(){return q},
    insert(v){value=v;inserted=true;return q},
    maybeSingle:async()=>read(),single:async()=>read()};
   function read(){
    if(table==="mba_training_contract_templates"){if(inserted){assert.equal(value.approved,true);assert.equal(value.provider.document,"");template={...value,version:1}}return {data:template,error:null}}
    if(table==="mba_training_contracts"){if(inserted){assert.equal(value.template_version,1);contract={...value,id:doc,revision:1,status:"rascunho",number:1}}return {data:contract,error:null}}
    if(table==="mba_training_enrollments")return {data:{id:enrollment,student_id:student,session_id:doc,seat:"pendente",payment_plan_version:1}}
    if(table==="mba_training_students")return {data:{full_name:"Aluno Teste",phone:"Contato teste",municipality:"Palmas",state:"TO"}};
    if(table==="mba_training_sessions")return {data:{title:"Turma teste",city:"Palmas",total_hours:24,starts_on:"2099-01-01",ends_on:"2099-01-03"}};
    if(table==="mba_training_leads")return {data:{course:"Piloto de drone agrícola + CAAR"}};
    throw Error("Unexpected table "+table)
   }return q;
  },
  async rpc(name,args){if(name==="mba_training_contract_finance")return {data:finance};assert.equal(name,"mba_training_contract_finalize");assert.equal(args.p_id,doc);assert.equal(args.p_revision,1);assert.ok(args.p_pdf);contract.status="gerado";finalized++;return {error:null}}
 };
 const actions=moduleWith("contract-actions.ts",{"./access":{requireTrainingAdmin:async()=>({db,userId:owner})},"./training-logo":{getTrainingLogo:()=>Buffer.from("logo teste")},
 "next/navigation":{redirect:url=>{throw new Error("REDIRECT "+url)}},"next/cache":{revalidatePath:()=>{}},
 "./contract-storage":{getProvider:async()=>null,getSignedContracts:async()=>[]},"./contract-model":model,
 "./student-fields":{normalizeCpf:()=>null,normalizeCnpj:()=>null},"./payment-plan":{},"./contract-pdf":{renderContract:async(c,t,draft)=>{assert.equal(draft,false);assert.match(c.body,/Aluno Teste/);assert.match(c.body,/CPF __/);assert.ok(!c.body.includes("{{"));return Buffer.from("%PDF-test")}}});
 const f=new FormData();f.set("enrollment",enrollment);
 await assert.rejects(actions.createContract(f),/doc=40000000-0000-4000-8000-000000000004&status=contrato-gerado/);
 assert.equal(contract.status,"gerado");assert.equal(finalized,1);
 await assert.rejects(actions.createContract(f),/doc=40000000-0000-4000-8000-000000000004/);
 assert.equal(finalized,1);
});
