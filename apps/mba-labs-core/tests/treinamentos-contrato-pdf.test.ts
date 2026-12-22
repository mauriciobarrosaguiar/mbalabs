import test from "node:test";
import assert from "node:assert/strict";
import {PDFDocument} from "pdf-lib";
import {renderContract,importSigned} from "../src/app/mba-treinamentos/admin/contract-pdf";
import {fillContract,initialContractBody,contractTitle,contractPartyFields,contractBlank,contractSignatureLabels,type ContractRecord} from "../src/app/mba-treinamentos/admin/contract-model";
import {getTrainingLogo} from "../src/app/mba-treinamentos/admin/training-logo";
import {maskCpf,maskCpfCnpj,maskCep} from "../src/app/mba-treinamentos/admin/student-fields";
import {writeFileSync} from "node:fs";
test("PDF A4, revisão e cláusulas longas paginadas, anexo digital preservado",async()=>{
 const c:ContractRecord={id:"teste",number:1,enrollment_id:"teste",parent_id:null,template_version:1,status:"rascunho",revision:1,title:contractTitle,
 body:fillContract(initialContractBody,{...contractPartyFields({full_name:"Aluno fictício"},{name:"Empresa de teste",document:"",address:"",contact:""},{minor:false,contractor:"",contractorDocument:"",contractorContact:""}),curso:"Piloto de drone agrícola",observacoes:"Texto de teste sem dados pessoais."}),
 finance:{original_price_cents:349700,agreed_price_cents:329700,entry_cents:39700,entry_method:"pix",entry_due_on:"2027-01-01",payment_method:"pix",payment_installments:2,payment_due_on:"2027-01-29",payment_terms:"Teste",payment_plan_version:1,received:39700,deposit_received:39700,seat:"paga"},
 created_at:"",updated_at:"",signed_at:null,generated_at:null,cancelled_at:null};
 const bytes=await renderContract(c,{logo_base64:getTrainingLogo().toString("base64"),logo_type:"image/png",provider:{name:"Empresa teste",document:"",contact:"",address:""}},false);
 const doc=await PDFDocument.load(bytes);assert.ok(doc.getPageCount()>=2);for(const page of doc.getPages()){assert.equal(page.getWidth(),595.28);assert.equal(page.getHeight(),841.89);}
 const file=new File([new Uint8Array(bytes)],"assinado.pdf",{type:"application/pdf"});
 assert.deepEqual(await importSigned([file]),bytes);
 const photos=[new File([new Uint8Array(getTrainingLogo())],"p1.png",{type:"image/png"}),new File([new Uint8Array(getTrainingLogo())],"p2.png",{type:"image/png"})];
 assert.equal((await PDFDocument.load(await importSigned(photos))).getPageCount(),2);
 await assert.rejects(importSigned([file,...photos]),/PDF assinado sozinho/);
 if(process.env.MBA_CONTRACT_PDF_TEST_PATH)writeFileSync(process.env.MBA_CONTRACT_PDF_TEST_PATH,bytes);
});
test("máscaras brasileiras",()=>{assert.equal(maskCpf("52998224725"),"529.982.247-25");assert.equal(maskCpfCnpj("12345678000199"),"12.345.678/0001-99");assert.equal(maskCep("77000000"),"77000-000")});

test("contrato preenche os dados existentes e deixa lacunas editáveis sem dados inventados",()=>{
 const p={name:"MBA Agro Drones",document:"",address:"",contact:""};
 const opts={contractor:"",contractorDocument:"",contractorContact:"",minor:false};
 const f=contractPartyFields({full_name:"Aluno Teste",municipality:"Palmas",state:"TO",phone:"Contato teste",street:"Rua teste"},p,opts);
 assert.equal(f.aluno,"Aluno Teste");assert.equal(f.cpf_aluno,contractBlank);assert.equal(f.documento_contratada,contractBlank);assert.equal(f.contratante,"Aluno Teste");
 assert.match(f.endereco_aluno,/Rua teste, nº SN, Palmas, TO, CEP _+/);
 assert.equal(f.contato_aluno,"Contato teste");
 const minor=contractPartyFields({full_name:"Aluno Teste"},p,{...opts,minor:true});
 assert.equal(minor.contratante,contractBlank);assert.equal(minor.documento_contratante,contractBlank);
 const payer=contractPartyFields({full_name:"Aluno Teste",payer_name:"Responsável Teste",payer_document:"",payer_contact:""},p,opts);
 assert.equal(payer.contratante,"Responsável Teste");assert.equal(payer.documento_contratante,contractBlank);
 const body=fillContract(initialContractBody,{...f,curso:"Piloto de drone agrícola",turma:"Turma Teste",local:"Palmas",datas:"01/01/2099",horas:"24 horas",servicos:"Curso",caar:contractBlank,observacoes:"Sem condições adicionais."});
 assert.ok(!body.includes("{{"));assert.ok(!body.includes("undefined"));assert.ok(body.includes(contractBlank));
});

test("identificação única e assinaturas quando o aluno é o próprio contratante",()=>{
 const provider={name:"Empresa teste",document:"",address:"",contact:""};
 const options={minor:false,contractor:"",contractorDocument:"",contractorContact:""};
 const aluno={full_name:"Aluno teste",cpf:"CPF teste"};
 const body=fillContract(initialContractBody,contractPartyFields(aluno,provider,options));
 assert.equal((body.match(/Aluno teste/g)??[]).length,1);
 assert.deepEqual(contractSignatureLabels(body),["Contratada","Contratante e aluno"]);
 const withPayer=fillContract(initialContractBody,contractPartyFields({...aluno,payer_name:"Empresa responsável",payer_document:"CNPJ teste"},provider,options));
 assert.match(withPayer,/^CONTRATANTE: Empresa responsável,/m);
 assert.match(withPayer,/^ALUNO: Aluno teste,/m);
 assert.equal(contractSignatureLabels(withPayer).length,3);
});
