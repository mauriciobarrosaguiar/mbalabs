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
    then(resolve){return Promise.resolve(read()).then(resolve)},maybeSingle:async()=>read(),single:async()=>read()};
   function read(){
    if(table==="mba_training_contract_templates"){if(inserted){assert.equal(value.approved,true);assert.equal(value.provider.document,"");template={...value,version:1}}return {data:template,error:null}}
    if(table==="mba_training_contracts"){if(inserted){assert.equal(value.template_version,1);contract={...value,id:doc,revision:1,status:"rascunho",number:1}}return {data:contract,error:null}}
    if(table==="mba_training_enrollments")return {data:{id:enrollment,student_id:student,session_id:doc,seat:"pendente",payment_plan_version:1}}
    if(table==="mba_training_students")return {data:{full_name:"Aluno Teste",phone:"Contato teste",municipality:"Palmas",state:"TO"}};
    if(table==="mba_training_sessions")return {data:{title:"Turma teste",city:"Palmas",total_hours:24,starts_on:"2099-01-01",ends_on:"2099-01-03"}};
    if(table==="mba_training_leads")return {data:[{course:"Piloto de drone agrícola + CAAR"}]};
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

test("preenche qualificação, usa apenas lead vinculado e conserva dados do aluno e cláusulas editadas",()=>{
 const provider={name:"Empresa Teste",document:"",address:"",contact:""};
 const options={minor:false,contractor:"",contractorDocument:"",contractorContact:""};
 const student=model.mergeLinkedLead({full_name:"Aluno Teste",cpf:"00000000000",birth_date:"1990-02-15",phone:"telefone cadastro",rg:"RG teste",nationality:"Brasileira",civil_status:"casado",profession:"Operador",street:"Rua teste",address_number:"7",municipality:"Palmas",state:"TO",postal_code:"77000000"},{email:"teste@example.invalid",phone:"telefone incorreto",city:"Outra cidade",uf:"SP"});
 const f=model.contractPartyFields(student,provider,options),body=model.fillContract(model.initialContractBody,{...f});
 assert.match(body,/nascimento 15\/02\/1990, RG RG teste, nacionalidade Brasileira, estado civil Casado\(a\), profissão Operador/);
 assert.match(body,/teste@example.invalid \/ telefone cadastro/);assert.doesNotMatch(body,/telefone incorreto|Outra cidade/);
 const old="1. IDENTIFICAÇÃO DAS PARTES\nCONTRATANTE: Responsável distinto, CPF/CNPJ documento manual, endereço e contato contato manual.\nALUNO: Aluno Teste, CPF ________________, endereço endereço manual, contato contato manual, RG documento antigo.\n\n11. CONDIÇÕES ESPECIAIS\nCláusula digitada pelo administrador.";
 const revised=model.refreshStandardIdentity(old,f,false);
 assert.match(revised,/CPF 00000000000/);assert.match(revised,/Rua teste, nº 7/);
 assert.match(revised,/CONTRATANTE: Responsável distinto, CPF\/CNPJ documento manual, endereço e contato contato manual\./);
 assert.ok(revised.endsWith("Cláusula digitada pelo administrador."));
 const noOptional=model.contractPartyFields({full_name:"Aluno Teste"},provider,options);
 assert.equal(noOptional.qualificacao_aluno,"");
 assert.match(model.refreshStandardIdentity(old,noOptional,false),/endereço manual, contato contato manual, RG documento antigo/);
 assert.throws(()=>model.refreshStandardIdentity("Contrato personalizado",f,false),/Identificação personalizada/);
});
test("atualiza cadastro de contrato emitido, gera revisão e bloqueia assinatura",async()=>{
 const doc="40000000-0000-4000-8000-000000000004",enrollment="10000000-0000-4000-8000-000000000001",owner="20000000-0000-4000-8000-000000000002";
 const finance={agreed_price_cents:329700,received:39700};
 let contract={id:doc,enrollment_id:enrollment,parent_id:null,template_version:1,status:"gerado",revision:1,body:"ALUNO: Aluno Teste, CPF ________________, endereço ________________, contato ________________.\n\nCondição especial negociada.",finance},generated=0;
 const db={from(table){let patch;
  const q={select(){return q},eq(){return q},order(){return q},limit(){return q},update(v){patch=v;return q},single:async()=>read(),maybeSingle:async()=>read(),then(resolve){return Promise.resolve(read()).then(resolve)}};
  function read(){
   if(table==="mba_training_contracts"){if(patch){assert.equal(patch.revision,2);contract={...contract,...patch}}return {data:contract}}
   if(table==="mba_training_enrollments")return {data:{student_id:doc,seat:"reservada"}};
   if(table==="mba_training_students")return {data:{full_name:"Aluno Teste",cpf:"CPF teste",birth_date:"1990-12-12",phone:"telefone teste"}};
   if(table==="mba_training_leads")return {data:[]};
   if(table==="mba_training_contract_templates")return {data:{provider:{name:"Empresa teste",document:"",address:"",contact:""}}};
   throw Error("Unexpected table "+table)
  }return q},
  async rpc(name,args){if(name==="mba_training_contract_finance")return {data:finance};assert.equal(name,"mba_training_contract_finalize");assert.equal(args.p_revision,2);contract.status="gerado";generated++;return {}}
 };
 const actions=moduleWith("contract-actions.ts",{"./access":{requireTrainingAdmin:async()=>({db,userId:owner})},"./training-logo":{},"next/navigation":{redirect:url=>{throw Error("REDIRECT "+url)}},"next/cache":{revalidatePath:()=>{}},"./contract-storage":{},"./contract-model":model,"./student-fields":{},"./payment-plan":{},"./contract-pdf":{renderContract:async(c)=>{assert.match(c.body,/CPF teste/);assert.match(c.body,/nascimento 12\/12\/1990/);assert.ok(c.body.endsWith("Condição especial negociada."));return Buffer.from("%PDF-test")}}});
 const form=new FormData();form.set("doc",doc);form.set("revision","1");form.set("op","atualizar-cadastro");
 await assert.rejects(actions.contractCommand(form),/status=contrato-cadastro-atualizado/);
 assert.equal(contract.status,"gerado");assert.equal(generated,1);
 contract.status="assinado";form.set("revision","2");
 await assert.rejects(actions.contractCommand(form),/status=contrato-erro/);
 assert.equal(contract.status,"assinado");assert.equal(generated,1);
});

test("número ausente usa SN e revisão preenche CPF institucional sem alterar documento existente",()=>{
 const options={minor:false,contractor:"",contractorDocument:"",contractorContact:""};
 const p={name:"Empresa Teste",document:"documento teste",address:"Endereço teste",contact:"Contato teste"};
 const student={full_name:"Aluno Teste",street:"Rua Teste",municipality:"Palmas",state:"TO",postal_code:"77000000"};
 for(const address_number of [undefined,null,"","   "]){
  const fields=model.contractPartyFields({...student,address_number},p,options);
  assert.match(fields.endereco_aluno,/nº SN,/);
  assert.match(fields.contato_contratante,/nº SN,/);
  const body=model.fillContract(model.initialContractBody,{...fields,documento_contratada:model.contractBlank}).replaceAll("nº SN,","nº "+model.contractBlank+",");
  const revised=model.refreshStandardIdentity(body,fields,false);
  assert.match(revised,/CONTRATADA: Empresa Teste, CPF\/CNPJ documento teste,/);
  assert.doesNotMatch(revised,/nº __/);
 }
 assert.match(model.contractAddress({...student,address_number:"12B"}),/nº 12B,/);
});

test("dados institucionais salvam nova versão ativa sem trocar cláusulas ou documentos emitidos",async()=>{
 const actor="20000000-0000-4000-8000-000000000002";
 let inserted=null;
 const active={title:"Modelo atual",body:"Cláusula personalizada",provider:{name:"Pessoa anterior",document:"",address:"",contact:""},logo_base64:"logo-antiga",logo_type:"image/png"};
 const db={from(table){assert.equal(table,"mba_training_contract_templates");
  const q={select(){return q},eq(){return q},order(){return q},limit(){return q},maybeSingle:async()=>({data:active}),insert(v){inserted=v;return Promise.resolve({error:null})}};return q;
 }};
 const actions=moduleWith("contract-actions.ts",{"./access":{requireTrainingAdmin:async()=>({db,userId:actor,owner:actor})},"./training-logo":{},"next/navigation":{redirect:url=>{throw Error("REDIRECT "+url)}},"next/cache":{revalidatePath:()=>{}},"./contract-storage":{},"./contract-model":model,"./student-fields":{normalizeCpf:()=>null,normalizeCnpj:()=> "documento teste"},"./payment-plan":{},"./contract-pdf":{}});
 const form=new FormData();form.set("provider_name","Empresa Teste");form.set("provider_document","documento teste");form.set("provider_address","Rua Teste, nº SN");form.set("provider_contact","contato teste");
 await assert.rejects(actions.saveInstitution(form),/tab=empresa&status=empresa-ok/);
 assert.equal(inserted.approved,true);assert.equal(inserted.body,active.body);assert.equal(inserted.title,active.title);assert.equal(inserted.logo_base64,active.logo_base64);
 assert.deepEqual(inserted.provider,{name:"Empresa Teste",document:"documento teste",address:"Rua Teste, nº SN",contact:"contato teste"});
 assert.equal(active.provider.name,"Pessoa anterior");
});

test("aluno contratante único, cadastro de terceiros opcional e assinaturas proporcionais",()=>{
 const students=moduleWith("student-fields.ts",{});
 const provider={name:"Empresa Teste",document:"",address:"",contact:""};
 const options={minor:false,contractor:"",contractorDocument:"",contractorContact:""};
 const pupil={full_name:"Aluno Teste",cpf:"52998224725",phone:"Contato Teste",birth_date:"1990-01-01"};
 const own=model.contractPartyFields(pupil,provider,options);
 const single=model.fillContract(model.initialContractBody,own);
 assert.equal((single.match(/Aluno Teste/g)||[]).length,1);
 assert.match(single,/^CONTRATANTE E ALUNO: Aluno Teste, CPF /m);
 assert.doesNotMatch(single,/^ALUNO:|^CONTRATANTE:/m);
 assert.deepEqual(model.contractSignatureLabels(single),["Contratada","Contratante e aluno"]);
 const old="CONTRATANTE: Aluno Teste, CPF/CNPJ 529.982.247-25, endereço e contato endereço anterior.\nALUNO: Aluno Teste, CPF 52998224725, endereço endereço anterior, contato contato anterior.\nCláusula personalizada.";
 const refreshed=model.refreshStandardIdentity(old,own,false);
 assert.match(refreshed,/CONTRATANTE E ALUNO:/);
 assert.equal((refreshed.match(/Aluno Teste/g)||[]).length,1);
 assert.ok(refreshed.endsWith("Cláusula personalizada."));
 assert.deepEqual(model.contractSignatureLabels(refreshed),["Contratada","Contratante e aluno"]);
 // Same document with/without formatting is not a third party.
 const duplicate=model.contractPartyFields({...pupil,payer_name:"Aluno Teste",payer_document:"529.982.247-25",payer_contact:"Outro contato"},provider,options);
 assert.equal(duplicate.responsavel_distinto,"nao");
 const other=model.contractPartyFields({...pupil,payer_name:"Empresa pagadora",payer_document:"12345678000199",payer_contact:"Contato da empresa"},provider,options);
 assert.equal(other.responsavel_distinto,"sim");
 const separate=model.fillContract(model.initialContractBody,other);
 assert.match(separate,/^CONTRATANTE: Empresa pagadora,/m);assert.match(separate,/^ALUNO: Aluno Teste,/m);
 assert.equal(model.contractSignatureLabels(separate).length,3);
 const changed=model.refreshStandardIdentity(single,other,true);
 assert.match(changed,/^CONTRATANTE: Empresa pagadora,/m);assert.match(changed,/^ALUNO: Aluno Teste,/m);
 const restored=model.refreshStandardIdentity(changed,own,false,true);
 assert.match(restored,/^CONTRATANTE E ALUNO:/m);assert.doesNotMatch(restored,/Empresa pagadora/);
 const form=new FormData();form.set("payer_mode","self");form.set("payer_name","Antigo responsável");form.set("payer_document","inválido");
 assert.deepEqual(students.studentPayerData(form,pupil.cpf),{payer_name:null,payer_document:null,payer_contact:null});
 form.set("payer_mode","other");assert.throws(()=>students.studentPayerData(form,pupil.cpf),/incompleto/);
 form.set("payer_document","529.982.247-25");assert.deepEqual(students.studentPayerData(form,pupil.cpf),{payer_name:null,payer_document:null,payer_contact:null});
 const minor=model.contractPartyFields(pupil,provider,{...options,minor:true});
 assert.equal(minor.responsavel_distinto,"sim");assert.equal(minor.contratante,model.contractBlank);
});
