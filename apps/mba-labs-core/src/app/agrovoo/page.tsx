import type { Metadata } from "next";
import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";

export const metadata: Metadata = {
  title: "AgroVoo | Gestão de operações com drones agrícolas",
  description: "Conheça o AgroVoo, sistema da MBA Labs para organizar operações, equipes e documentos de pulverização agrícola."
};

export default function AgroVooPublicPage() {
  return (
    <main className="min-h-screen">
      <header className="border-b border-white/10 bg-black/20">
        <div className="page-shell flex min-h-16 flex-wrap items-center justify-between gap-4 py-4">
          <Link href="/" aria-label="MBA Labs - início"><BrandLogo size="md" /></Link>
          <Link className="button-secondary" href="/login?app=dronegestor">Entrar no AgroVoo</Link>
        </div>
      </header>
      <section className="page-shell grid gap-8 py-12 md:py-20">
        <div className="max-w-4xl">
          <p className="eyebrow">MBA Labs · Operações agrícolas</p>
          <h1 className="mt-4 text-5xl font-black tracking-tight md:text-7xl">AgroVoo</h1>
          <p className="mt-6 text-2xl font-bold">Sua operação com drones, organizada do planejamento aos documentos.</p>
          <p className="mt-4 max-w-3xl text-base leading-8 text-slate-300">Uma plataforma para pilotos, prestadores de serviços e empresas de pulverização agrícola acompanharem clientes, propriedades, ordens de serviço e evidências de campo.</p>
          <div className="mt-7 flex flex-wrap gap-4">
            <Link className="button-primary" href="/login?app=dronegestor">Acessar minha conta</Link>
            <a className="button-secondary" href="mailto:contato@mbalabs.com.br">Falar com a MBA Labs</a>
          </div>
        </div>
        <div className="grid gap-5 md:grid-cols-3">
          {[
            ["Planejamento e gestão", "Organize clientes, propriedades, talhões, equipe e ordens de serviço em um só lugar."],
            ["Registro da operação", "Acompanhe informações de campo e reúna documentos e evidências associados ao serviço."],
            ["Documentos acessíveis", "Consulte o histórico e disponibilize arquivos aos usuários autorizados da sua operação."]
          ].map(([title, text]) => (
            <section className="panel p-6" key={title}>
              <h2 className="text-xl font-black">{title}</h2>
              <p className="mt-3 text-base leading-7 text-slate-300">{text}</p>
            </section>
          ))}
        </div>
        <section className="panel grid gap-4 p-6 md:p-8" aria-labelledby="drive">
          <h2 id="drive" className="text-3xl font-black">Google Drive, conectado por você</h2>
          <p className="max-w-4xl text-base leading-8 text-slate-300">A integração opcional permite organizar pastas e enviar, visualizar e baixar documentos, fotos e vídeos da operação na conta Google autorizada. A conexão é iniciada pela gestão dentro do AgroVoo.</p>
          <p className="max-w-4xl text-base leading-8 text-slate-300">Usamos a identificação e o e-mail da conta Google e a permissão drive.file, limitada aos arquivos disponíveis ao aplicativo. A MBA Labs não recebe sua senha Google. Os arquivos ficam no Drive conectado e os metadados necessários ficam na plataforma.</p>
          <p className="max-w-4xl text-base leading-8 text-slate-300">Você pode desconectar a integração no AgroVoo ou revogar o acesso na Conta Google. Desconectar preserva os documentos e o histórico; consulte a Política de Privacidade para solicitar exclusão.</p>
          <a className="font-bold text-emerald-300 underline" href="https://myaccount.google.com/connections">Gerenciar acesso na Conta Google</a>
        </section>
        <p className="text-base leading-7 text-slate-300">O AgroVoo auxilia a organização das informações. Autorizações de voo, regularidade documental e decisões técnicas continuam sob responsabilidade dos profissionais e órgãos competentes.</p>
      </section>
      <footer className="border-t border-white/10">
        <nav aria-label="Informações legais" className="page-shell flex flex-wrap gap-6 py-7 text-base">
          <Link className="underline" href="/politica-de-privacidade">Política de Privacidade</Link>
          <Link className="underline" href="/termos-de-uso">Termos de Uso</Link>
          <a className="underline" href="mailto:contato@mbalabs.com.br">contato@mbalabs.com.br</a>
        </nav>
      </footer>
    </main>
  );
}
