"use client";
import {useId} from "react";

const format=new Intl.NumberFormat("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});
type Props={value:string;onChange:(value:string)=>void;onBlur?:()=>void;name?:string;required?:boolean;maxCents?:number;placeholder?:string};
export default function MoneyInput({value,onChange,onBlur,name,required,maxCents=100000000,placeholder="0,00"}:Props){
 const id=useId();
 const amount=value.trim()===""?null:Number(value.replace(",","."));
 const display=amount===null||!Number.isFinite(amount)?"":format.format(amount);
 return <>
  <input id={id} type="text" inputMode="numeric" autoComplete="off" value={display} placeholder={placeholder} required={required} onFocus={e=>{if(amount===0)e.currentTarget.select();}} onChange={e=>{
   const digits=e.currentTarget.value.replace(/[^0-9]/g,"").replace(/^0+(?=\d)/,"");
   if(!digits){onChange("");return;}
   const cents=Number(digits);
   if(!Number.isSafeInteger(cents)||cents>maxCents)return;
   onChange((cents/100).toFixed(2));
  }} onBlur={onBlur}/>
  {name&&<input type="hidden" name={name} value={amount===null||!Number.isFinite(amount)?"":amount.toFixed(2)}/>}
 </>;
}
