"use client";
import {useState} from "react";
import { CIVIL,UFS, normalizeCpf, type StudentDetails } from "./student-fields";
import {DocumentInput,CepInput} from "./IdentityInputs";
import {PhoneInput} from "./OperationFields";
import styles from "./admin.module.css";
export default function StudentForm({student,action}:{student?:StudentDetails;action:(data:FormData)=>Promise<void>}){
 const ownCpf=normalizeCpf(student?.cpf??"");
 const payerCpf=normalizeCpf(student?.payer_document??"");
 const [payerMode,setPayerMode]=useState(ownCpf&&payerCpf===ownCpf?"self":student?.payer_name||student?.payer_document||student?.payer_contact?"other":"self");
 return <form action={action} className={styles.form}>
 {student&&<input type="hidden" name="student_id" value={student.id}/>}
 <h3 className={styles.full}>Identificação</h3>
 <label className={styles.full}>Nome completo conforme documento<input name="name" required maxLength={150} defaultValue={student?.full_name} autoComplete="off"/></label>
 <label>CPF<DocumentInput name="cpf" value={student?.cpf??""}/></label>
 <label>RG / documento (opcional)<input name="rg" maxLength={40} defaultValue={student?.rg??""}/></label>
 <label>Data de nascimento<input name="birth_date" type="date" defaultValue={student?.birth_date??""}/></label>
 <label>Nacionalidade (opcional)<input name="nationality" maxLength={60} defaultValue={student?.nationality??""}/></label>
 <label>Estado civil (opcional)<select name="civil_status" defaultValue={student?.civil_status??""}><option value="">Não informado</option>{CIVIL.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
 <label className={styles.full}>Profissão (opcional)<input name="profession" maxLength={120} defaultValue={student?.profession??""}/></label>
 <h3 className={styles.full}>Contato</h3>
 <label>E-mail<input name="email" type="email" maxLength={200} defaultValue={student?.email??""}/></label>
 <label>Celular / WhatsApp<PhoneInput value={student?.phone??""} required={false}/></label>
 <h3 className={styles.full}>Endereço residencial</h3>
 <label>CEP<CepInput value={student?.postal_code??""}/></label>
 <label>UF<select name="state" defaultValue={student?.state??""}><option value="">Selecione</option>{UFS.map(uf=><option key={uf}>{uf}</option>)}</select></label>
 <label className={styles.full}>Logradouro / rua<input name="street" maxLength={180} defaultValue={student?.street??""}/></label>
 <label>Número (ou S/N)<input name="address_number" maxLength={20} defaultValue={student?.address_number??""}/></label>
 <label>Complemento (opcional)<input name="complement" maxLength={100} defaultValue={student?.complement??""}/></label>
 <label>Bairro<input name="district" maxLength={100} defaultValue={student?.district??""}/></label>
 <label>Município<input name="municipality" maxLength={100} defaultValue={student?.municipality??""}/></label>
 <h3 className={styles.full}>Responsável financeiro</h3>
 <label className={styles.full}>Quem é o contratante?<select name="payer_mode" value={payerMode} onChange={e=>setPayerMode(e.target.value)}><option value="self">O próprio aluno</option><option value="other">Outra pessoa ou empresa</option></select></label>
 {payerMode==="other"&&<><label>Nome ou razão social<input name="payer_name" maxLength={180} required defaultValue={student?.payer_name??""}/></label><label>CPF/CNPJ<DocumentInput name="payer_document" value={student?.payer_document??""} company required/></label><label className={styles.full}>Endereço e contato<input name="payer_contact" maxLength={400} required defaultValue={student?.payer_contact??""}/></label></>}
 <button>{student?"Salvar alterações":"Cadastrar aluno"}</button>
 </form>;
}
