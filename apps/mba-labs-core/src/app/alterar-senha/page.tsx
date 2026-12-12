import type { Metadata } from "next";
import {headers} from "next/headers";
import {TrainingAuthShell} from "@/components/TrainingAuthShell";
import Link from "next/link";
import { UpdatePasswordForm } from "@/components/AuthForms";
import { BrandLogo } from "@/components/BrandLogo";
import { getElshadayLoginIdentity } from "@/lib/elshaday-login";
import { ElshadayAuthView } from "../login/ElshadayLoginView";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  if((await headers()).get("x-mba-training-only")==="1")return {title:"Redefinir senha | MBA Treinamentos"};
  const params = await searchParams;
  const appParam = Array.isArray(params.app) ? params.app[0] : params.app;
  return appParam === "elshaday"
    ? { title: "Redefinir senha | Assembleia de Deus Elshaday" }
    : { title: "Redefinir senha | MBA Labs" };
}

export default async function UpdatePasswordPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if((await headers()).get("x-mba-training-only")==="1")return <TrainingAuthShell title="Redefinir senha" description="Crie uma nova senha para sua conta."><UpdatePasswordForm/><Link href="/login" className="text-center text-sm">Voltar para o login</Link></TrainingAuthShell>;
  const params = await searchParams;
  const appParam = Array.isArray(params.app) ? params.app[0] : params.app;

  if (appParam === "elshaday") {
    const identity = await getElshadayLoginIdentity();
    return (
      <ElshadayAuthView
        churchName={identity.churchName}
        location={identity.location}
        subtitle="Crie uma nova senha para sua conta"
        title="Redefinir senha"
      >
        <UpdatePasswordForm variant="elshaday" />
      </ElshadayAuthView>
    );
  }

  return (
    <main className="page-shell grid min-h-screen content-center py-6 sm:py-10">
      <div className="mx-auto grid w-full max-w-md gap-4 sm:gap-6">
        <Link className="w-fit" href="/" aria-label="Voltar para o início da MBA Labs">
          <BrandLogo size="md" />
        </Link>

        <section className="panel grid gap-6 p-6">
          <div className="grid gap-2">
            <p className="eyebrow">Nova senha</p>
            <h1 className="text-3xl font-black">Redefinir senha</h1>
            <p className="text-sm leading-6 text-slate-300">
              Crie uma nova senha para sua conta. A MBA Labs nunca envia sua senha em texto por e-mail.
            </p>
          </div>
          <UpdatePasswordForm />
        </section>

        <Link className="text-center text-sm text-slate-400 transition hover:text-white" href="/login">
          Voltar para o login
        </Link>
      </div>
    </main>
  );
}
