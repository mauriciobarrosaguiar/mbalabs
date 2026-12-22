export const UFS=["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"] as const;
export const CIVIL=[["solteiro","Solteiro(a)"],["casado","Casado(a)"],["divorciado","Divorciado(a)"],["viuvo","Viúvo(a)"],["uniao_estavel","União estável"],["separado","Separado(a)"]] as const;
export const PAYMENTS=[["pix","PIX"],["dinheiro","Dinheiro"],["cartao_credito","Cartão de crédito"],["cartao_debito","Cartão de débito"],["boleto","Boleto"],["transferencia","Transferência"],["outro","Outro"],["cortesia","Cortesia"]] as const;
export function normalizeCpf(input:string):string|null{
 if(!/^[0-9.\-\s]+$/.test(input))return null;
 const digits=input.replace(/\D/g,"");
 if(!/^\d{11}$/.test(digits)||/^(\d)\1{10}$/.test(digits))return null;
 const check=(n:number)=>{let sum=0;for(let i=0;i<n;i++)sum+=Number(digits[i])*(n+1-i);const rest=sum*10%11;return rest===10?0:rest;};
 return check(9)===Number(digits[9])&&check(10)===Number(digits[10])?digits:null;
}
export function parsePrice(input:string):number|null {
 const value=input.trim();
 if(!/^\d{1,7}(?:[,.]\d{1,2})?$/.test(value))return null;
 const [whole,decimal=""]=value.replace(",",".").split(".");
 const cents=Number(whole)*100+Number(decimal.padEnd(2,"0"));
 return Number.isSafeInteger(cents)&&cents<=100000000?cents:null;
}
export type StudentDetails={id:string;payer_name?:string|null;payer_document?:string|null;payer_contact?:string|null;ra?:number;rg?:string|null;full_name:string;email:string|null;phone:string|null;cpf?:string|null;birth_date?:string|null;nationality?:string|null;civil_status?:string|null;profession?:string|null;postal_code?:string|null;street?:string|null;address_number?:string|null;complement?:string|null;district?:string|null;municipality?:string|null;state?:string|null};
export function contractIdentityComplete(s:StudentDetails){return Boolean(s.full_name&&s.cpf&&s.birth_date&&s.street&&s.address_number&&s.district&&s.municipality&&s.state&&s.postal_code);}

export function normalizeCnpj(input:string):string|null{
 if(!/^[0-9.\-/\s]+$/.test(input))return null;
 const digits=input.replace(/\D/g,"");
 if(!/^\d{14}$/.test(digits)||/^(\d)\1{13}$/.test(digits))return null;
 const calc=(weights:number[])=>{const rem=weights.reduce((sum,w,i)=>sum+w*Number(digits[i]),0)%11;return rem<2?0:11-rem};
 return calc([5,4,3,2,9,8,7,6,5,4,3,2])===Number(digits[12])&&calc([6,5,4,3,2,9,8,7,6,5,4,3,2])===Number(digits[13])?digits:null;
}
export function maskCpf(value:string){
 const d=value.replace(/\D/g,"").slice(0,11);
 return d.replace(/^(\d{3})(\d)/,"$1.$2").replace(/^(\d{3}\.\d{3})(\d)/,"$1.$2").replace(/(\.\d{3})(\d)/,"$1-$2");
}
export function maskCpfCnpj(value:string){
 const d=value.replace(/\D/g,"").slice(0,14);
 if(d.length<=11)return maskCpf(d);
 return d.replace(/^(\d{2})(\d)/,"$1.$2").replace(/^(\d{2}\.\d{3})(\d)/,"$1.$2").replace(/(\.\d{3})(\d)/,"$1/$2").replace(/(\/\d{4})(\d)/,"$1-$2");
}
export function maskCep(value:string){return value.replace(/\D/g,"").slice(0,8).replace(/^(\d{5})(\d)/,"$1-$2")}

// The explicit self choice clears any previously stored third-party details.
export function studentPayerData(form:FormData,studentCpf:string|null){
 const mode=String(form.get("payer_mode")??"");
 if(mode!==""&&mode!=="self"&&mode!=="other")throw Error("Responsável inválido");
 const empty={payer_name:null,payer_document:null,payer_contact:null};
 if(mode==="self")return empty;
 const name=String(form.get("payer_name")??"").trim(),raw=String(form.get("payer_document")??"").trim(),contact=String(form.get("payer_contact")??"").trim();
 if(name.length>180||raw.length>25||contact.length>400)throw Error("Contratante inválido");
 const document=raw?normalizeCpf(raw)||normalizeCnpj(raw):null;
 if(studentCpf&&document===studentCpf)return empty; // Same tax identifier is not another person.
 if(mode==="other"||name||raw||contact){
  if(!name||!document||!contact)throw Error("Contratante incompleto");
  return {payer_name:name,payer_document:document,payer_contact:contact};
 }
 return empty;
}
