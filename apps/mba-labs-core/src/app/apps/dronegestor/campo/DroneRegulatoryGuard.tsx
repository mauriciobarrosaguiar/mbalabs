"use client";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { getRulesForUf } from "@/lib/dronegestor-regulations";
type Mission={uf?:string;distanciaSensivel?:number|null;semAreaSensivel?:boolean};
type Settings={margemPreventiva?:number;bloquearMargemPreventiva?:boolean};
const VIEWS=new Set(["estrategia","seguranca"]);
export function DroneRegulatoryGuard({canManage: _canManage=false}:{canManage?:boolean}){
  const [mission,setMission]=useState<Mission>({}),[view,setView]=useState("inicio"),[settings,setSettings]=useState<Settings>({});
  useEffect(()=>{const sync=()=>{try {setMission(JSON.parse(localStorage.getItem("dronegestor:mission:v2")||"{}")||{});setView(localStorage.getItem("dronegestor:view:v3")||"inicio");setSettings(JSON.parse(localStorage.getItem("dronegestor:settings:v2")||"{}")||{})}catch{}};sync();const timer=window.setInterval(sync,450);return()=>window.clearInterval(timer)},[]);
  if(!VIEWS.has(view))return null;
  const rules=getRulesForUf(mission.uf);
  const distance=mission.distanciaSensivel;
  const legalProblem=!mission.semAreaSensivel&&distance!=null&&distance<rules.federalMinimumM;
  const internalProblem=!mission.semAreaSensivel&&distance!=null&&settings.bloquearMargemPreventiva!==false&&distance<(settings.margemPreventiva??90);
  const goReview=rules.uf==="GO"&&rules.state.some(rule=>rule.applicability==="review");
  if(!legalProblem&&!internalProblem&&!goReview)return null;
  return <section className="mx-auto max-w-3xl px-3 py-1"><div role="alert" className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950"><TriangleAlert size={18} className="shrink-0"/><div>{legalProblem?<p>Distância abaixo da referência cadastrada. Confira a regra aplicável antes de prosseguir.</p>:internalProblem?<p>Distância abaixo do padrão de segurança configurado pela empresa.</p>:null}{goReview&&<p>Confirme a regra estadual aplicável com o RT.</p>}<Link href="/apps/agrovoo/regulacao" className="font-bold underline">Consultar regras e fontes</Link></div></div></section>;
}
