"use client";
import {useEffect,useRef,useState} from "react";
import Map from "ol/Map.js";
import View from "ol/View.js";
import GeoTIFF from "ol/source/GeoTIFF.js";
import WebGLTile from "ol/layer/WebGLTile.js";
import VectorLayer from "ol/layer/Vector.js";
import VectorSource from "ol/source/Vector.js";
import BaseLayer from "ol/layer/Base.js";
import Draw from "ol/interaction/Draw.js";
import {defaults as interactions} from "ol/interaction/defaults.js";
import {defaults as controls,ScaleLine} from "ol/control.js";
import GeoJSON from "ol/format/GeoJSON.js";
import KML from "ol/format/KML.js";
import {fromLonLat,toLonLat,transformExtent,getPointResolution} from "ol/proj.js";
import {getArea,getLength} from "ol/sphere.js";
import Polygon from "ol/geom/Polygon.js";
import LineString from "ol/geom/LineString.js";
import {Fill,Stroke,Style,Circle as CircleStyle} from "ol/style.js";
import {register} from "ol/proj/proj4.js";
import proj4 from "proj4";
import JSZip from "jszip";
import {PDFDocument,StandardFonts,rgb} from "pdf-lib";
import {Button} from "../components/ui/button";
import "ol/ol.css";

type Row={id:number;name:string;layer:BaseLayer;visible:boolean;opacity:number};
const style=new Style({stroke:new Stroke({color:"#00e7b4",width:2}),fill:new Fill({color:"rgba(0,231,180,.15)"}),image:new CircleStyle({radius:5,fill:new Fill({color:"#00e7b4"})})});
function download(blob:Blob,name:string){const u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
export default function MapWorkspace(){
 const target=useRef<HTMLDivElement>(null),map=useRef<Map|null>(null),draw=useRef<Draw|null>(null),drawings=useRef(new VectorSource()),counter=useRef(0);
 const [rows,setRows]=useState<Row[]>([]),[message,setMessage]=useState("Importe um arquivo para começar."),[coordinates,setCoordinates]=useState(""),[measurements,setMeasurements]=useState<string[]>([]),[working,setWorking]=useState(false);
 useEffect(()=>{
  for(let zone=18;zone<=25;zone++)proj4.defs(`EPSG:${31960+zone}`,`+proj=utm +zone=${zone} +south +ellps=GRS80 +units=m +no_defs +type=crs`);
  register(proj4);
  const drawingLayer=new VectorLayer({source:drawings.current,style});
  const m=new Map({target:target.current!,layers:[drawingLayer],view:new View({center:fromLonLat([-48.33,-10.18]),zoom:12}),controls:controls().extend([new ScaleLine({units:"metric",bar:true,text:true})]),interactions:interactions({altShiftDragRotate:false,pinchRotate:false})});
  map.current=m;setRows([{id:++counter.current,name:"Desenhos e medidas",layer:drawingLayer,visible:true,opacity:1}]);
  m.on("pointermove",e=>{const [lon,lat]=toLonLat(e.coordinate,m.getView().getProjection());setCoordinates(`${lat.toFixed(7)}, ${lon.toFixed(7)} · WGS 84`);});
  return()=>{m.setTarget(undefined);m.dispose();map.current=null;};
 },[]);
 function stop(){if(draw.current&&map.current)map.current.removeInteraction(draw.current);draw.current=null;}
 function drawing(type:"Polygon"|"LineString"){
  const m=map.current;if(!m)return;stop();const interaction=new Draw({source:drawings.current,type});draw.current=interaction;m.addInteraction(interaction);
  setMessage("Toque para adicionar vértices. Dê dois toques no último ponto para concluir.");
  interaction.on("drawend",e=>{const g=e.feature.getGeometry();if(!g)return;const projection=m.getView().getProjection();let label="";
   if(g instanceof Polygon){const area=getArea(g,{projection}),perimeter=getLength(new LineString(g.getCoordinates()[0]),{projection});label=`Área: ${area.toFixed(2)} m² (${(area/10000).toFixed(4)} ha) · perímetro: ${perimeter.toFixed(2)} m`;}
   else if(g instanceof LineString)label=`Distância: ${getLength(g,{projection}).toFixed(2)} m`;
   setMeasurements(old=>[...old,label]);setMessage(label);setTimeout(stop,0);
  });
 }
 async function importFile(file?:File){
  const m=map.current;if(!file||!m)return;setWorking(true);setMessage(`Lendo ${file.name}…`);
  let layer:BaseLayer|undefined;
  try{
   if(/\.tiff?$/i.test(file.name)){
    if(file.size>250*1024**2)throw Error("GeoTIFF acima de 250 MiB: abra no QGIS ou gere uma cópia COG menor.");
    const source=new GeoTIFF({sources:[{blob:file}],convertToRGB:"auto"});
    layer=new WebGLTile({source});
    const info=await source.getView();
    if(!info.extent||!info.projection)throw Error("GeoTIFF sem extensão ou SRC reconhecido. Valide no QGIS.");
    m.getView().fit(transformExtent(info.extent,info.projection,m.getView().getProjection()),{padding:[30,30,30,30],maxZoom:23});
    source.on("tileloaderror",()=>setMessage("Falha ao renderizar um bloco do GeoTIFF. Confira compressão e integridade no QGIS."));
   }else{
    if(file.size>20*1024**2)throw Error("Vetor acima de 20 MiB: simplifique no QGIS.");
    let text:string;
    if(/\.kmz$/i.test(file.name)){
     const zip=await JSZip.loadAsync(file);const entries=Object.values(zip.files);if(entries.length>256)throw Error("KMZ com arquivos demais.");
     const kml=entries.find(e=>!e.dir&&/\.kml$/i.test(e.name));if(!kml)throw Error("KMZ sem KML.");
     const size=(kml as unknown as {_data?:{uncompressedSize?:number}})._data?.uncompressedSize;
     if(size===undefined||size>20*1024**2)throw Error("KML descompactado excede o limite de segurança.");
     text=await kml.async("string");
    }else text=await file.text();
    if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error("Declarações XML externas não são aceitas.");
    const format=/\.(kml|kmz)$/i.test(file.name)?new KML({extractStyles:false}):new GeoJSON();
    const features=format.readFeatures(text,{dataProjection:"EPSG:4326",featureProjection:m.getView().getProjection()});
    if(!features.length||features.length>50000)throw Error("Vetor vazio ou acima de 50 mil feições.");
    const source=new VectorSource({features});const extent=source.getExtent();if(!extent||!extent.every(Number.isFinite))throw Error("Coordenadas inválidas.");
    layer=new VectorLayer({source,style});m.getView().fit(extent,{padding:[30,30,30,30],maxZoom:20});
   }
   m.getLayers().insertAt(Math.max(0,m.getLayers().getLength()-1),layer);setRows(old=>[...old,{id:++counter.current,name:file.name,layer:layer!,visible:true,opacity:1}]);setMessage(`${file.name} importado. Legenda: traço verde = vetores e desenhos; raster = imagem original.`);
  }catch(e){layer?.dispose();setMessage(e instanceof Error?e.message:"Não foi possível importar o arquivo.");}finally{setWorking(false);}
 }
 async function exportMap(pdf:boolean){
  const m=map.current;if(!m)return;setWorking(true);
  try{
   await new Promise<void>((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error("O mapa ainda não terminou de renderizar.")),15000);m.once("rendercomplete",()=>{clearTimeout(timeout);resolve();});m.renderSync();});
   const size=m.getSize()!;const canvas=document.createElement("canvas");canvas.width=size[0];canvas.height=size[1]+100;const ctx=canvas.getContext("2d")!;ctx.fillStyle="#14222b";ctx.fillRect(0,0,canvas.width,canvas.height);
   m.getViewport()!.querySelectorAll<HTMLCanvasElement>(".ol-layer canvas").forEach(c=>{if(!c.width)return;ctx.save();const opacity=c.parentElement?.style.opacity||c.style.opacity;ctx.globalAlpha=opacity?Number(opacity):1;const transform=c.style.transform;if(transform.startsWith("matrix(")){const values=transform.slice(7,-1).split(",").map(Number);ctx.setTransform(values[0],values[1],values[2],values[3],values[4],values[5]);}ctx.drawImage(c,0,0);ctx.restore();});
   ctx.fillStyle="white";ctx.font="16px sans-serif";ctx.fillText("N",canvas.width-28,24);ctx.fillRect(canvas.width-24,30,2,32);
   const view=m.getView(),meters=getPointResolution(view.getProjection(),view.getResolution()!,view.getCenter()!,"m")*100;
   ctx.fillRect(20,size[1]-24,100,3);ctx.fillText(`${meters.toFixed(1)} m`,20,size[1]-32);
   ctx.font="14px sans-serif";ctx.fillText(`MBA GeoMap · ${new Date().toLocaleString("pt-BR")}`,16,size[1]+26);ctx.fillText("Verde: vetores/desenhos · Medidas estimadas; precisão não verificada",16,size[1]+50);
   ctx.fillText(`Camadas visíveis: ${rows.filter(r=>r.visible).length} · Vista WGS 84 / Web Mercator`,16,size[1]+74);
   const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("Falha na imagem")),"image/png"));
   if(!pdf){download(blob,"geomap-mapa.png");return;}
   const doc=await PDFDocument.create(),image=await doc.embedPng(await blob.arrayBuffer()),font=await doc.embedFont(StandardFonts.Helvetica);const page=doc.addPage([842,595]);const scale=Math.min(802/image.width,525/image.height);page.drawImage(image,{x:20,y:50,width:image.width*scale,height:image.height*scale});page.drawText("MBA GeoMap - visualizacao local; precisao cartografica nao verificada",{x:20,y:22,size:10,font,color:rgb(.1,.1,.1)});const bytes=await doc.save();download(new Blob([new Uint8Array(bytes)],{type:"application/pdf"}),"geomap-mapa.pdf");
  }catch(e){setMessage(e instanceof Error?e.message:"Falha na exportação.");}finally{setWorking(false);}
 }
 return <div className="space-y-3"><div className="flex flex-wrap items-center gap-2"><label className="max-w-full rounded border p-2 text-sm">Importar GeoTIFF, KML, KMZ ou GeoJSON<input className="mt-1 block max-w-full" type="file" accept=".tif,.tiff,.kml,.kmz,.geojson,.json" disabled={working} onChange={e=>{void importFile(e.target.files?.[0]);e.target.value="";}}/></label><Button variant="outline" onClick={()=>drawing("LineString")}>Medir distância</Button><Button variant="outline" onClick={()=>drawing("Polygon")}>Delimitar área</Button><Button variant="outline" onClick={stop}>Navegar</Button><Button variant="outline" disabled={working} onClick={()=>void exportMap(false)}>Exportar PNG</Button><Button disabled={working} onClick={()=>void exportMap(true)}>Gerar PDF</Button><Button variant="outline" onClick={()=>download(new Blob([new GeoJSON().writeFeatures(drawings.current.getFeatures(),{featureProjection:"EPSG:3857",dataProjection:"EPSG:4326"})],{type:"application/geo+json"}),"geomap-desenhos.geojson")}>Salvar desenhos</Button></div><p role="status" className="text-sm">{message}</p><div className="grid gap-3 xl:grid-cols-[1fr_260px]"><div><div ref={target} aria-label="Mapa interativo GeoStudio" className="h-[55vh] min-h-80 w-full overflow-hidden rounded-lg border bg-slate-900"/><p className="mt-1 text-sm">{coordinates||"Coordenadas WGS 84 ao mover o cursor"} · Norte no topo</p></div><aside className="space-y-3 rounded-lg border p-3"><h2 className="font-semibold">Camadas e legenda</h2><p className="text-sm text-muted-foreground">Verde: vetores e desenhos. Não há mapa de fundo externo nesta versão.</p>{rows.map(r=><div key={r.id} className="space-y-2 border-b pb-3"><label className="flex gap-2 text-sm"><input type="checkbox" checked={r.visible} onChange={e=>{r.layer.setVisible(e.target.checked);setRows(old=>old.map(o=>o.id===r.id?{...o,visible:e.target.checked}:o));}}/><span className="break-all">{r.name}</span></label><label className="block text-sm">Transparência<input aria-label={`Opacidade de ${r.name}`} className="block w-full" type="range" min={0} max={1} step={.05} value={r.opacity} onChange={e=>{r.layer.setOpacity(Number(e.target.value));setRows(old=>old.map(o=>o.id===r.id?{...o,opacity:Number(e.target.value)}:o));}}/></label></div>)}<h2 className="font-semibold">Medições</h2>{measurements.map((v,i)=><p key={i} className="text-sm">{v}</p>)}</aside></div></div>;
}
