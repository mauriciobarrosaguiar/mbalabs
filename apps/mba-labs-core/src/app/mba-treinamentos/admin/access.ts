import { getSessionProfile, isSuperAdminType } from "@/lib/core-data";
import { createClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";

export async function requireTrainingAdmin() {
  const session = await getSessionProfile();
  if (!session.user) redirect("/login?next=%2Fmba-treinamentos%2Fadmin");
  const owner = process.env.MBA_TRAINING_OWNER_USER_ID?.trim();
  if (!owner || session.user.id !== owner || !session.profile || session.profile.status !== "ativo" || !isSuperAdminType(session.profile.tipo)) {
    redirect("/mba-treinamentos/admin/acesso");
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Banco de treinamento não configurado.");
  return { userId: session.user.id, db: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) } }) };
}
