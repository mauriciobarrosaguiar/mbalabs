import Link from "next/link";
import { redirect } from "next/navigation";
import { getSupabaseServer } from "@/lib/supabase";
import styles from "../../treinamentos.module.css";

export const dynamic="force-dynamic";
async function switchAccount(){
  "use server";
  const supabase=await getSupabaseServer();
  const {error}=await supabase.auth.signOut({scope:"local"});
  if(error)redirect("/mba-treinamentos/admin/acesso?motivo=sair");
  redirect("/login?next=%2Fmba-treinamentos%2Fadmin");
}
export default async function AccessDenied({searchParams}:{searchParams:Promise<{motivo?:string}>}){
  const {motivo}=await searchParams;
  const auth=await getSupabaseServer();
  const {data:{user}}=await auth.auth.getUser();
  return <main className={styles.verifyPage}><div className={styles.verifyCard}>
    <h1 className={styles.accessTitle}>Acesso restrito</h1>
    <p>Entre com a conta responsável pelos treinamentos no MBA Labs.</p>
    {user?.email&&<p className={styles.note}>Conta atual: <strong>{user.email}</strong></p>}
    {motivo==="config"&&<p role="alert">Configuração administrativa indisponível. Tente novamente após a correção.</p>}
    {motivo==="perfil"&&<p role="alert">Não foi possível confirmar o perfil administrativo ativo.</p>}
    {motivo==="conta"&&<p role="alert">Esta conta não está autorizada para o painel de treinamentos.</p>}
    {motivo==="sair"&&<p role="alert">Não foi possível encerrar a sessão. Tente novamente.</p>}
    <div className={styles.actions} style={{marginTop:20}}>
      {user?<form action={switchAccount}><button type="submit" className={styles.primary}>Trocar de conta</button></form>:<Link href="/login?next=%2Fmba-treinamentos%2Fadmin" className={styles.primary}>Entrar</Link>}
      <Link href="/mba-treinamentos/admin" className={styles.secondary}>Tentar novamente</Link>
      <Link href="/mba-treinamentos" className={styles.secondary}>Voltar ao site</Link>
    </div>
  </div></main>;
}
