"use client";
import {useActionState,useState} from "react";
import {changeOwnPassword,manageStaffPassword,type PasswordResult} from "./password-actions";
import s from "./admin.module.css";
const initial:PasswordResult={ok:false,message:""};
export function OwnPassword(){
 const [state,action,pending]=useActionState(changeOwnPassword,initial);
 return <section className={s.card}><form action={action} className={s.form}>
  <label className={s.full}>Senha atual<input type="password" name="current" autoComplete="current-password" required maxLength={256}/></label>
  <label>Nova senha<input type="password" name="password" autoComplete="new-password" minLength={12} maxLength={128} required/></label>
  <label>Confirme a nova senha<input type="password" name="confirmPassword" autoComplete="new-password" minLength={12} maxLength={128} required/></label>
  {state.message&&<p className={state.ok?s.success:s.error} role="status">{state.message}</p>}
  <button disabled={pending}>{pending?"Salvando…":"Alterar minha senha"}</button>
 </form><a href="/recuperar-senha">Esqueci minha senha</a></section>;
}
export function StaffPassword({id,canGenerate}:{id:string;canGenerate:boolean}){
 const [state,action,pending]=useActionState(manageStaffPassword,initial);
 const [hidden,setHidden]=useState(false),[copied,setCopied]=useState(false);
 return <div className={s.passwordControls}>
  <form action={action} className={s.form} onSubmit={()=>{setHidden(false);setCopied(false)}}>
   <input type="hidden" name="member" value={id}/><button className={s.secondaryAction} name="mode" value="reset" disabled={pending}>Enviar link de senha</button>
   {canGenerate&&<><label className={s.check}><input type="checkbox" name="confirmReset"/> Entendi que gerar uma nova senha substitui a anterior, inclusive em outros sistemas MBA que utilizam esta conta.</label><button name="mode" value="initial" disabled={pending}>Gerar senha inicial</button></>}
  </form>
  {state.message&&<p className={state.ok?s.success:s.error} role="status">{state.message}</p>}
  {state.password&&!hidden&&<div className={s.passwordReveal}><label>Senha (exibida somente aqui)<input readOnly value={state.password} aria-label="Senha inicial gerada" autoComplete="off"/></label><div className={s.actionBar}><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(state.password!);setCopied(true)}catch{setCopied(false)}}}>{copied?"Copiada":"Copiar"}</button><button type="button" onClick={()=>setHidden(true)}>Ocultar</button></div></div>}
 </div>;
}
