import { CIVIL,UFS, type StudentDetails } from "./student-fields";
import styles from "./admin.module.css";
export default function StudentForm({student,action}:{student?:StudentDetails;action:(data:FormData)=>Promise<void>}){
 return <form action={action} className={styles.form}>
 {student&&<input type="hidden" name="student_id" value={student.id}/>}
 <h3 className={styles.full}>Identificação</h3>
 <label className={styles.full}>Nome completo conforme documento<input name="name" required maxLength={150} defaultValue={student?.full_name} autoComplete="off"/></label>
 <label>CPF<input name="cpf" inputMode="numeric" placeholder="000.000.000-00" maxLength={18} defaultValue={student?.cpf??""}/></label>
 <label>RG / documento (opcional)<input name="rg" maxLength={40} defaultValue={student?.rg??""}/></label>
 <label>Data de nascimento<input name="birth_date" type="date" defaultValue={student?.birth_date??""}/></label>
 <label>Nacionalidade (opcional)<input name="nationality" maxLength={60} defaultValue={student?.nationality??""}/></label>
 <label>Estado civil (opcional)<select name="civil_status" defaultValue={student?.civil_status??""}><option value="">Não informado</option>{CIVIL.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
 <label className={styles.full}>Profissão (opcional)<input name="profession" maxLength={120} defaultValue={student?.profession??""}/></label>
 <h3 className={styles.full}>Contato</h3>
 <label>E-mail<input name="email" type="email" maxLength={200} defaultValue={student?.email??""}/></label>
 <label>Celular / WhatsApp<input name="phone" type="tel" maxLength={30} defaultValue={student?.phone??""}/></label>
 <h3 className={styles.full}>Endereço residencial</h3>
 <label>CEP<input name="postal_code" inputMode="numeric" placeholder="00000-000" maxLength={12} defaultValue={student?.postal_code??""}/></label>
 <label>UF<select name="state" defaultValue={student?.state??""}><option value="">Selecione</option>{UFS.map(uf=><option key={uf}>{uf}</option>)}</select></label>
 <label className={styles.full}>Logradouro / rua<input name="street" maxLength={180} defaultValue={student?.street??""}/></label>
 <label>Número (ou S/N)<input name="address_number" maxLength={20} defaultValue={student?.address_number??""}/></label>
 <label>Complemento (opcional)<input name="complement" maxLength={100} defaultValue={student?.complement??""}/></label>
 <label>Bairro<input name="district" maxLength={100} defaultValue={student?.district??""}/></label>
 <label>Município<input name="municipality" maxLength={100} defaultValue={student?.municipality??""}/></label>
 <p className={styles.full}>É possível salvar um cadastro incompleto e completar depois. CPF, nascimento e endereço serão conferidos antes do contrato. Esses dados não aparecem na consulta pública do certificado.</p>
 <button>{student?"Salvar alterações":"Cadastrar aluno"}</button>
 </form>;
}
