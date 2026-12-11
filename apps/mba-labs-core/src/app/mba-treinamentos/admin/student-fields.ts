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
export type StudentDetails={id:string;ra?:number;rg?:string|null;full_name:string;email:string|null;phone:string|null;cpf?:string|null;birth_date?:string|null;nationality?:string|null;civil_status?:string|null;profession?:string|null;postal_code?:string|null;street?:string|null;address_number?:string|null;complement?:string|null;district?:string|null;municipality?:string|null;state?:string|null};
export function contractIdentityComplete(s:StudentDetails){return Boolean(s.full_name&&s.cpf&&s.birth_date&&s.street&&s.address_number&&s.district&&s.municipality&&s.state&&s.postal_code);}
