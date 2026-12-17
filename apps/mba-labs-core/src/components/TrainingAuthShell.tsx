import Link from "next/link";
import type {ReactNode} from "react";
import {trainingBrandLogoPath,trainingBrandLogoWidth,trainingBrandLogoHeight} from "../app/mba-treinamentos/brand";
export function TrainingAuthShell({title,description,children}:{title:string;description:string;children:ReactNode}){
 return <main className="page-shell grid min-h-screen content-center py-8">
  <div className="mx-auto grid w-full max-w-md gap-5">
   <Link href="/mba-treinamentos" className="flex items-center gap-3 text-white" aria-label="Voltar ao site MBA AGRO DRONES"><span className="inline-flex rounded-xl bg-[#f8f7f0] px-3 py-2"><img src={trainingBrandLogoPath} width={trainingBrandLogoWidth} height={trainingBrandLogoHeight} alt="MBA Agro Drones" className="h-auto w-28 object-contain"/></span></Link>
   <section className="panel grid gap-5 p-6"><div className="grid gap-2"><p className="eyebrow">Área administrativa</p><h1 className="text-3xl font-black">{title}</h1><p className="text-sm leading-6 text-slate-300">{description}</p></div>{children}</section>
   <Link href="/mba-treinamentos" className="text-center text-sm text-slate-300">Voltar ao site</Link>
  </div>
 </main>
}
