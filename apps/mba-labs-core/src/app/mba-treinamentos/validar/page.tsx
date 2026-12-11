import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";
import Link from "next/link";
import styles from "../treinamentos.module.css";
import CertificateScanner from "./CertificateScanner";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Validar certificado",
  robots: { index: false, follow: false },
  referrer: "no-referrer"
};

type Certificate = { public_name: string; course_title: string; theory_hours: number; practice_hours: number; completed_on: string; city: string; aircraft_model: string | null; instructor: string; status: "issued" | "revoked" };
type Lookup = { kind: "idle" | "invalid" | "missing" | "unavailable" | "revoked" | "pending" } | { kind: "valid"; certificate: Certificate };

async function lookup(value: string): Promise<Lookup> {
  if (!value) return { kind: "idle" };
  const code = value.trim().toUpperCase();
  if (!/^MBA-[A-F0-9]{32}$/.test(code)) return { kind: "invalid" };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { kind: "unavailable" };
  try {
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) } });
    const { data, error } = await client.from("mba_training_certificates")
      .select("public_name,course_title,theory_hours,practice_hours,completed_on,city,aircraft_model,instructor,status")
      .eq("verification_code", code).maybeSingle();
    if (error) return { kind: "unavailable" };
    if (!data) { const {data:reserved,error:reservationError}=await client.from("mba_training_enrollments").select("certificate_preview_code").eq("certificate_preview_code",code).maybeSingle(); if(reservationError)return {kind:"unavailable"}; return {kind:reserved?"pending":"missing"}; }
    const certificate = data as Certificate;
    if (certificate.status === "revoked") return { kind: "revoked" };
    if (certificate.status !== "issued") return { kind: "missing" };
    return { kind: "valid", certificate };
  } catch { return { kind: "unavailable" }; }
}
const messages = { pending: "Registro preparado para impressão. A conclusão do curso ainda não foi confirmada pelo instrutor.", invalid: "Formato de código inválido. Confira o código impresso no certificado.", missing: "Nenhum certificado localizado para esse código.", unavailable: "Consulta temporariamente indisponível. Tente novamente mais tarde.", revoked: "Este certificado foi revogado. Entre em contato com o emissor." };

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ codigo?: string | string[] }> }) {
  const params = await searchParams;
  const raw = typeof params.codigo === "string" ? params.codigo.slice(0, 80) : "";
  const result = await lookup(raw);
  const c = result.kind === "valid" ? result.certificate : null;
  return <main className={styles.verifyPage}>
    <Link href="/mba-treinamentos" className={styles.back}>← Voltar ao início</Link>
    <div className={styles.verifyCard}>
      <p className={styles.eyebrow}>REGISTRO DE CERTIFICADOS</p><h1>Validação de autenticidade</h1>
      <p>Digite o código individual do certificado ou acesse esta página pelo QR Code.</p>
      <CertificateScanner/>
      <form method="get" action="/mba-treinamentos/validar" className={styles.form}>
        <label htmlFor="codigo">Código do certificado</label>
        <input id="codigo" name="codigo" defaultValue={raw} placeholder="MBA-…" required maxLength={36} autoComplete="off" spellCheck={false} autoCapitalize="characters"/>
        <button className={styles.primary} type="submit">Validar certificado</button>
      </form>
      {c ? <div className={styles.valid} role="status">
        <h2>✓ Certificado válido</h2>
        <dl>{[
          ["Aluno",c.public_name],["Curso",c.course_title],["Carga horária",`${c.theory_hours+c.practice_hours}h (${c.theory_hours}h teóricas e ${c.practice_hours}h práticas)`],["Conclusão",c.completed_on.split("-").reverse().join("/")],["Município",c.city],["Aeronave",c.aircraft_model || "Não informada"],["Instrutor",c.instructor]
        ].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        <p>A consulta comprova o registro emitido pela MBA; não substitui o CAAR nem requisitos da ANAC.</p>
      </div> : result.kind !== "idle" && result.kind !== "valid" ? <p role="status" className={styles.alert}>{messages[result.kind]}</p> : null}
      <p className={styles.note}>A consulta pública não divulga CPF, telefone, e-mail ou documentos pessoais. Compare os dados exibidos com o certificado original.</p>
    </div>
  </main>;
}
