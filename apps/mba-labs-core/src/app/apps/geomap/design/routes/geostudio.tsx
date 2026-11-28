"use client";
import dynamic from "next/dynamic";
import {PageHeader} from "../components/geo/ui";
const MapWorkspace=dynamic(()=>import("./geostudio-map"),{ssr:false,loading:()=> <p>Carregando visualizador local…</p>});
export function GeoStudioPage(){return <div className="space-y-4"><PageHeader title="GeoStudio" subtitle="Versão experimental · camadas e medições no navegador" demo={false}/><p className="text-sm text-muted-foreground">Importe arquivos do computador. Use Salvar projeto local para preservar camadas e rasters neste navegador. A recuperação depende do mesmo endereço de homologação e da manutenção dos dados do navegador. Confira os mapas exportados no QGIS. Medições são estimativas geodésicas e não comprovam precisão topográfica.</p><MapWorkspace/></div>;}
