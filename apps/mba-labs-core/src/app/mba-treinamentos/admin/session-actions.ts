"use server";
import {getSupabaseServer} from "@/lib/supabase";
import {redirect,RedirectType} from "next/navigation";
export async function signOutTraining(){
 const supabase=await getSupabaseServer();
 const {error}=await supabase.auth.signOut({scope:"local"});
 if(error&&error.name!=="AuthSessionMissingError")redirect("/mba-treinamentos/admin/acesso?motivo=sair",RedirectType.replace);
 redirect("/login?next=%2Fmba-treinamentos%2Fadmin",RedirectType.replace);
}
