"use client";
import dynamic from "next/dynamic";
import {PageHeader} from "../components/geo/ui";
const MapWorkspace=dynamic(()=>import("./geostudio-map"),{ssr:false,loading:()=> <p>Carregando visualizador local…</p>});
export function GeoStudioPage(){return <div className="space-y-4"><PageHeader title="GeoStudio" subtitle="Versão experimental · camadas e medições no navegador" demo={false}/><p className="text-sm text-muted-foreground">Importe arquivos do computador. As camadas ficam nesta sessão do navegador; exporte os desenhos antes de sair. Confira os mapas exportados no QGIS. Medições são estimativas geodésicas e não comprovam precisão topográfica.</p><MapWorkspace/></div>;}
