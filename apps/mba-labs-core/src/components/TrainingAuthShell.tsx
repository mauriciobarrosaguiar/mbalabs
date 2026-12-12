import Link from "next/link";
import type {ReactNode} from "react";
export function TrainingAuthShell({title,description,children}:{title:string;description:string;children:ReactNode}){
 return <main className="page-shell grid min-h-screen content-center py-8">
  <div className="mx-auto grid w-full max-w-md gap-5">
   <Link href="/mba-treinamentos" className="flex items-center gap-3 text-white" aria-label="Voltar ao site MBA Treinamentos"><span className="rounded-lg bg-[#173e32] px-4 py-3 text-xl font-black text-[#e4c781]">MBA</span><span className="font-bold leading-tight">Treinamentos<br/><span className="text-sm font-medium">em drones agrícolas</span></span></Link>
   <section className="panel grid gap-5 p-6"><div className="grid gap-2"><p className="eyebrow">Área administrativa</p><h1 className="text-3xl font-black">{title}</h1><p className="text-sm leading-6 text-slate-300">{description}</p></div>{children}</section>
   <Link href="/mba-treinamentos" className="text-center text-sm text-slate-300">Voltar ao site</Link>
  </div>
 </main>
}
