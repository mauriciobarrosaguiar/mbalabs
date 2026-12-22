"use client";
import {useState} from "react";
import {maskCpf,maskCpfCnpj,maskCep} from "./student-fields";
import styles from "./admin.module.css";
export function DocumentInput({name,value="",required=false,company=false}:{name:string;value?:string;required?:boolean;company?:boolean}){
 const format=company?maskCpfCnpj:maskCpf;const [v,setV]=useState(()=>format(value));
 return <input name={name} inputMode="numeric" value={v} onChange={e=>setV(format(e.target.value))} placeholder={company?"CPF ou CNPJ":"000.000.000-00"} required={required} maxLength={company?18:14}/>;
}
export function CepInput({value=""}:{value?:string}){
 const [cep,setCep]=useState(()=>maskCep(value)),[status,setStatus]=useState(""),[busy,setBusy]=useState(false);
 async function lookup(form:HTMLFormElement|null){
  if(!form||cep.replace(/\D/g,"").length!==8)return;
  setBusy(true);setStatus("");
  try{const r=await fetch("https://viacep.com.br/ws/"+cep.replace(/\D/g,"")+"/json/",{signal:AbortSignal.timeout(7000)});if(!r.ok)throw Error();const v=await r.json();if(v.erro)throw Error();for(const [key,field] of [["street","logradouro"],["district","bairro"],["municipality","localidade"],["state","uf"]]){const el=form.elements.namedItem(key);if((el instanceof HTMLInputElement||el instanceof HTMLSelectElement)&&typeof v[field]==="string"&&v[field]&&!el.value)el.value=v[field]}setStatus("CEP encontrado. Confira os dados e complete o número.");}catch{setStatus("CEP indisponível. Preencha o endereço manualmente.")}finally{setBusy(false)}
 }
 return <><input name="postal_code" inputMode="numeric" value={cep} onChange={e=>setCep(maskCep(e.target.value))} placeholder="00000-000" maxLength={9}/><button type="button" disabled={busy||cep.length!==9} onClick={e=>void lookup(e.currentTarget.form)}>{busy?"Consultando…":"Consultar CEP"}</button>{status&&<small role="status">{status}</small>}</>;
}

export function ContractPayerOptions(){
 const [mode,setMode]=useState("registry");
 return <><label className={styles.full}>Contratante / responsável financeiro<select name="payer_mode" value={mode} onChange={e=>setMode(e.target.value)}><option value="registry">Usar cadastro do aluno</option><option value="self">O próprio aluno</option><option value="other">Outra pessoa ou empresa</option></select></label>
 {mode==="other"&&<><label className={styles.full}>Nome ou razão social<input name="contractor" maxLength={180} required/></label><label>CPF/CNPJ<DocumentInput name="contractor_document" company/></label><label>Endereço e contato<input name="contractor_contact" maxLength={400}/></label></>}</>;
}
