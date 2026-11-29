"use client";
import {useEffect,useRef,useState} from "react";
import Map from "ol/Map.js";
import View from "ol/View.js";
import GeoTIFF from "ol/source/GeoTIFF.js";
import ImageLayer from "ol/layer/Image.js";
import RasterSource from "ol/source/Raster.js";
import {rasterPixelOperation} from "../../geostudio-raster";
import VectorLayer from "ol/layer/Vector.js";
import VectorSource from "ol/source/Vector.js";
import BaseLayer from "ol/layer/Base.js";
import Modify from "ol/interaction/Modify.js";
import Select from "ol/interaction/Select.js";
import {geometryMeasurement,geographicCoordinate,polygonVertices,verticesCsv,preliminaryDescription} from "../../geostudio-metrics";
import {saveWorkspace,readWorkspace} from "../../geostudio-local-store";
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

type Row={id:number;name:string;layer:BaseLayer;visible:boolean;opacity:number;color:string;kind:"drawings"|"vector"|"raster";file?:Blob};
function rasterLayer(source:GeoTIFF){const raster=new RasterSource({sources:[source],threads:0,operation:rasterPixelOperation});const layer=new ImageLayer({source:raster});layer.set("geomapRasterSource",source);return layer;}
function disposeLayer(layer:BaseLayer){if(layer instanceof ImageLayer){layer.getSource()?.dispose();(layer.get("geomapRasterSource") as GeoTIFF|undefined)?.dispose();}layer.dispose();}
function vectorStyle(color:string){return new Style({stroke:new Stroke({color,width:2}),fill:new Fill({color:color+"26"}),image:new CircleStyle({radius:5,fill:new Fill({color})})});}
const style=new Style({stroke:new Stroke({color:"#00e7b4",width:2}),fill:new Fill({color:"rgba(0,231,180,.15)"}),image:new CircleStyle({radius:5,fill:new Fill({color:"#00e7b4"})})});
function download(blob:Blob,name:string){const u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
export default function MapWorkspace(){
 const target=useRef<HTMLDivElement>(null),map=useRef<Map|null>(null),draw=useRef<Draw|null>(null),drawings=useRef(new VectorSource()),counter=useRef(0);
 const selection=useRef<Select|null>(null),modify=useRef<Modify|null>(null),history=useRef<{past:string[];future:string[]}>({past:[],future:[]});
 const [,setHistoryVersion]=useState(0),[selectedCount,setSelectedCount]=useState(0);
 const [rows,setRows]=useState<Row[]>([]),[message,setMessage]=useState("Importe um arquivo para começar."),[coordinates,setCoordinates]=useState(""),[measurements,setMeasurements]=useState<string[]>([]),[working,setWorking]=useState(false);
 useEffect(()=>{
  for(let zone=18;zone<=25;zone++)proj4.defs(`EPSG:${31960+zone}`,`+proj=utm +zone=${zone} +south +ellps=GRS80 +units=m +no_defs +type=crs`);
  register(proj4);
  const drawingLayer=new VectorLayer({source:drawings.current,style});
  const m=new Map({target:target.current!,layers:[drawingLayer],view:new View({center:fromLonLat([-48.33,-10.18]),zoom:12}),controls:controls().extend([new ScaleLine({units:"metric"})]),interactions:interactions({altShiftDragRotate:false,pinchRotate:false})});
  map.current=m;setRows([{id:++counter.current,name:"Desenhos e medidas",layer:drawingLayer,visible:true,opacity:1,color:"#00e7b4",kind:"drawings"}]);
  const select=new Select({layers:l=>l===drawingLayer});select.setActive(false);m.addInteraction(select);selection.current=select;
  const edit=new Modify({features:select.getFeatures()});edit.setActive(false);m.addInteraction(edit);modify.current=edit;
  const count=()=>setSelectedCount(select.getFeatures().getLength());select.getFeatures().on("add",count);select.getFeatures().on("remove",count);
  edit.on("modifystart",remember);
  const changed=()=>setMeasurements(drawings.current.getFeatures().map(f=>f.getGeometry()).filter(g=>!!g).map(g=>geometryMeasurement(g!).label));
  drawings.current.on("change",changed);
  m.on("pointermove",e=>{const c=geographicCoordinate(e.coordinate,m.getView().getProjection().getCode());setCoordinates(`${c.latitude.toFixed(7)}, ${c.longitude.toFixed(7)} · WGS 84${c.easting===null?"":` · UTM ${c.zone}${c.latitude<0?"S":"N"}: E ${c.easting.toFixed(2)} / N ${c.northing!.toFixed(2)} m`}`);});
  return()=>{drawings.current.un("change",changed);m.setTarget(undefined);m.dispose();map.current=null;selection.current=null;modify.current=null;};
 },[]);
 function snapshotDrawings(){return new GeoJSON().writeFeatures(drawings.current.getFeatures(),{featureProjection:"EPSG:3857",dataProjection:"EPSG:4326"});}
 function remember(){const value=snapshotDrawings();if(value.length>2*1024**2){history.current={past:[],future:[]};setHistoryVersion(v=>v+1);setMessage("Desenho grande demais para histórico; salve o projeto local antes de editar.");return;}history.current.past.push(value);while(history.current.past.length>20||history.current.past.reduce((n,s)=>n+s.length,0)>8*1024**2)history.current.past.shift();history.current.future=[];setHistoryVersion(v=>v+1);}
 function stop(){if(draw.current&&map.current)map.current.removeInteraction(draw.current);draw.current=null;modify.current?.setActive(false);selection.current?.setActive(false);selection.current?.getFeatures().clear();}
 function restoreDrawing(value:string){stop();const features=new GeoJSON().readFeatures(value,{featureProjection:"EPSG:3857"});drawings.current.clear();drawings.current.addFeatures(features);}
 function undo(redo=false){const h=history.current,list=redo?h.future:h.past;if(!list.length)return;const current=snapshotDrawings(),value=list.pop()!;(redo?h.past:h.future).push(current);restoreDrawing(value);setHistoryVersion(v=>v+1);}
 function edit(){stop();selection.current?.setActive(true);modify.current?.setActive(true);setMessage("Selecione um desenho e arraste seus vértices. As camadas importadas são somente leitura nesta etapa.");}
 function removeSelected(){const selected=selection.current?.getFeatures().getArray().slice()??[];if(!selected.length)return;remember();selected.forEach(f=>drawings.current.removeFeature(f));selection.current?.getFeatures().clear();}
 function drawing(type:"Polygon"|"LineString"|"Point"){
  const m=map.current;if(!m)return;stop();const interaction=new Draw({source:drawings.current,type});draw.current=interaction;m.addInteraction(interaction);
  setMessage(type==="Point"?"Toque no mapa para criar o ponto.":"Toque para adicionar vértices. Dê dois toques no último ponto para concluir.");
  interaction.on("drawstart",remember);
  interaction.on("drawend",e=>{const g=e.feature.getGeometry();if(g)setMessage(geometryMeasurement(g).label);setTimeout(stop,0);});
 }
 async function saveLocal(){const m=map.current;if(!m)return;setWorking(true);try{const layers=rows.map(r=>({...{name:r.name,visible:r.visible,opacity:r.opacity,color:r.color,kind:r.kind},...(r.kind==="raster"?{file:r.file}:{geojson:new GeoJSON().writeFeatures((r.layer as VectorLayer<VectorSource>).getSource()!.getFeatures(),{featureProjection:"EPSG:3857",dataProjection:"EPSG:4326"})})}));await saveWorkspace({schemaVersion:1,savedAt:new Date().toISOString(),center:m.getView().getCenter(),zoom:m.getView().getZoom(),layers});setMessage("Projeto salvo neste navegador, incluindo os rasters. Use o mesmo endereço de homologação para recuperá-lo.");}catch(e){setMessage(e instanceof Error?e.message:"Falha ao salvar localmente.");}finally{setWorking(false);}}
 async function recoverLocal(){const m=map.current;if(!m)return;setWorking(true);const prepared:Row[]=[];try{const saved=await readWorkspace();if(!saved){setMessage("Nenhum projeto salvo neste navegador e endereço.");return;}for(const item of saved.layers){let layer:BaseLayer;
   if(item.kind==="raster"){const source=new GeoTIFF({sources:[{blob:item.file!}],convertToRGB:"auto"});const info=await source.getView();layer=rasterLayer(source);if(info.extent&&info.projection)layer.setExtent(transformExtent(info.extent,info.projection,"EPSG:3857"));layer.set("geomapBytes",item.file!.size);}
   else {const features=new GeoJSON().readFeatures(item.geojson!,{featureProjection:"EPSG:3857"});const source=new VectorSource({features});layer=new VectorLayer({source,style:vectorStyle(item.color)});}
   layer.setVisible(item.visible);layer.setOpacity(item.opacity);prepared.push({id:++counter.current,name:item.name,layer,visible:item.visible,opacity:item.opacity,color:item.color,kind:item.kind,file:item.file});
  }
  stop();const drawingRow=rows.find(r=>r.kind==="drawings")!,savedDrawing=prepared.find(r=>r.kind==="drawings")!;
  const features=(savedDrawing.layer as VectorLayer<VectorSource>).getSource()!.getFeatures().map(f=>f.clone());drawings.current.clear();drawings.current.addFeatures(features);
  drawingRow.layer.setVisible(savedDrawing.visible);drawingRow.layer.setOpacity(savedDrawing.opacity);(drawingRow.layer as VectorLayer<VectorSource>).setStyle(vectorStyle(savedDrawing.color));disposeLayer(savedDrawing.layer);
  m.getLayers().clear();const other=prepared.filter(r=>r.kind!=="drawings");other.forEach(r=>m.addLayer(r.layer));m.addLayer(drawingRow.layer);
  rows.filter(r=>r.kind!=="drawings").forEach(r=>disposeLayer(r.layer));setRows([{...savedDrawing,layer:drawingRow.layer},...other]);m.getView().setCenter(saved.center);m.getView().setZoom(saved.zoom);history.current={past:[],future:[]};setHistoryVersion(v=>v+1);setMessage(`Projeto recuperado: ${new Date(saved.savedAt).toLocaleString("pt-BR")}.`);
  }catch(e){prepared.forEach(r=>disposeLayer(r.layer));setMessage(e instanceof Error?e.message:"Falha na recuperação; mantenha a sessão atual.");}finally{setWorking(false);}}
 async function importFile(file?:File){
  const m=map.current;if(!file||!m)return;setWorking(true);setMessage(`Lendo ${file.name}…`);
  let layer:BaseLayer|undefined;
  try{
   if(m.getLayers().getLength()>=32)throw Error("Limite de 32 camadas por sessão. Abra outro projeto local para continuar.");
   if(/\.tiff?$/i.test(file.name)){
    const used=m.getLayers().getArray().reduce((sum,l)=>sum+Number(l.get("geomapBytes")??0),0);if(used+file.size>500*1024**2)throw Error("Limite preventivo: 500 MiB de rasters por sessão.");
    if(file.size>250*1024**2)throw Error("GeoTIFF acima de 250 MiB: abra no QGIS ou gere uma cópia COG menor.");
    const source=new GeoTIFF({sources:[{blob:file}],convertToRGB:"auto"});
    layer=rasterLayer(source);layer.set("geomapBytes",file.size);
    const info=await source.getView();
    if(!info.extent||!info.projection)throw Error("GeoTIFF sem extensão ou SRC reconhecido. Valide no QGIS.");
    layer.setExtent(transformExtent(info.extent,info.projection,"EPSG:3857"));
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
   m.getLayers().insertAt(Math.max(0,m.getLayers().getLength()-1),layer);setRows(old=>[...old,{id:++counter.current,name:file.name.slice(0,160),layer:layer!,visible:true,opacity:1,color:"#00e7b4",kind:/\.tiff?$/i.test(file.name)?"raster":"vector",file:/\.tiff?$/i.test(file.name)?file:undefined}]);setMessage(`${file.name} importado. Legenda: traço verde = vetores e desenhos; raster = imagem original.`);
  }catch(e){if(layer)disposeLayer(layer);setMessage(e instanceof Error?e.message:"Não foi possível importar o arquivo.");}finally{setWorking(false);}
 }
 function exportTopography(kind:"csv"|"memorial"|"kml"){
  try{
   const features=drawings.current.getFeatures();
   if(!features.length)throw Error("Crie um desenho antes de exportar.");
   if(kind==="kml"){
    const value=new KML({writeStyles:false}).writeFeatures(features,{featureProjection:"EPSG:3857",dataProjection:"EPSG:4326"});
    download(new Blob([value],{type:"application/vnd.google-earth.kml+xml;charset=utf-8"}),"geomap-desenhos.kml");
   }else{
    const geometries=features.flatMap(f=>{const g=f.getGeometry();return g?[g]:[];});
    const value=kind==="csv"?verticesCsv(polygonVertices(geometries)):preliminaryDescription(geometries);
    download(new Blob([value],{type:kind==="csv"?"text/csv;charset=utf-8":"text/plain;charset=utf-8"}),kind==="csv"?"geomap-vertices.csv":"geomap-memorial-preliminar.txt");
   }
   setMessage("Arquivo exportado localmente. Medições estimativas, sem certificação de campo.");
  }catch(e){setMessage(e instanceof Error?e.message:"Falha na exportação.");}
 }
 function removeLayer(row:Row){
  if(row.kind==="drawings"||!map.current)return;
  map.current.removeLayer(row.layer);disposeLayer(row.layer);setRows(old=>old.filter(r=>r.id!==row.id));setMessage("Camada retirada da sessão. O arquivo original foi preservado.");
 }
 async function fitLayer(row:Row){const m=map.current;if(!m)return;try{if(row.kind==="raster"){const source=row.layer.get("geomapRasterSource") as GeoTIFF;const info=await source.getView();if(info.extent&&info.projection)m.getView().fit(transformExtent(info.extent,info.projection,m.getView().getProjection()),{padding:[30,30,30,30],maxZoom:23});}else{const extent=(row.layer as VectorLayer<VectorSource>).getSource()?.getExtent();if(extent&&extent.every(Number.isFinite))m.getView().fit(extent,{padding:[30,30,30,30],maxZoom:23});}}catch{setMessage("Não foi possível enquadrar esta camada.");}}
 async function exportMap(pdf:boolean){
  const m=map.current;if(!m)return;setWorking(true);
  try{
   await new Promise<void>((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error("O mapa ainda não terminou de renderizar.")),15000);m.once("rendercomplete",()=>{clearTimeout(timeout);resolve();});m.renderSync();});
   const size=m.getSize()!;const canvas=document.createElement("canvas");canvas.width=size[0];canvas.height=size[1]+100+rows.filter(r=>r.visible).length*22;const ctx=canvas.getContext("2d")!;ctx.fillStyle="#14222b";ctx.fillRect(0,0,canvas.width,canvas.height);
   const viewport=m.getViewport()!,viewportRect=viewport.getBoundingClientRect();
   viewport.querySelectorAll<HTMLCanvasElement>(".ol-layer canvas").forEach(c=>{const parent=c.closest<HTMLElement>(".ol-layer");if(!c.width||!parent||getComputedStyle(parent).display==="none")return;const rect=c.getBoundingClientRect();if(!rect.width||!rect.height)return;ctx.save();const opacity=getComputedStyle(parent).opacity;ctx.globalAlpha=opacity?Number(opacity):1;ctx.drawImage(c,rect.left-viewportRect.left,rect.top-viewportRect.top,rect.width,rect.height);ctx.restore();});
   ctx.fillStyle="white";ctx.font="16px sans-serif";ctx.fillText("N",canvas.width-28,24);ctx.fillRect(canvas.width-24,30,2,32);
   const view=m.getView(),meters=getPointResolution(view.getProjection(),view.getResolution()!,view.getCenter()!,"m")*100;
   ctx.fillRect(20,size[1]-24,100,3);ctx.fillText(`${meters.toFixed(1)} m`,20,size[1]-32);
   ctx.font="14px sans-serif";ctx.fillText(`MBA GeoMap · ${new Date().toLocaleString("pt-BR")}`,16,size[1]+26);ctx.fillText("Elipsoide WGS 84; precisão topográfica não verificada",16,size[1]+50);
   ctx.fillText(`Camadas visíveis: ${rows.filter(r=>r.visible).length} · Vista WGS 84 / Web Mercator`,16,size[1]+74);
   rows.filter(r=>r.visible).forEach((r,i)=>{ctx.fillStyle=r.kind==="raster"?"white":r.color;ctx.fillRect(16,size[1]+91+i*22,12,12);ctx.fillStyle="white";ctx.fillText(r.name,36,size[1]+102+i*22,Math.max(100,size[0]-52));});
   const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("Falha na imagem")),"image/png"));
   if(!pdf){download(blob,"geomap-mapa.png");return;}
   const doc=await PDFDocument.create(),image=await doc.embedPng(await blob.arrayBuffer()),font=await doc.embedFont(StandardFonts.Helvetica);const page=doc.addPage([842,595]);const scale=Math.min(802/image.width,525/image.height);page.drawImage(image,{x:20,y:50,width:image.width*scale,height:image.height*scale});page.drawText("MBA GeoMap - visualizacao local; precisao cartografica nao verificada",{x:20,y:22,size:10,font,color:rgb(.1,.1,.1)});const bytes=await doc.save();download(new Blob([new Uint8Array(bytes)],{type:"application/pdf"}),"geomap-mapa.pdf");
  }catch(e){setMessage(e instanceof Error?e.message:"Falha na exportação.");}finally{setWorking(false);}
 }
 return <div className="space-y-3"><div className="flex flex-wrap items-center gap-2"><label className="max-w-full rounded border p-2 text-sm">Importar GeoTIFF, KML, KMZ ou GeoJSON<input multiple className="mt-1 block max-w-full" type="file" accept=".tif,.tiff,.kml,.kmz,.geojson,.json" disabled={working} onChange={e=>{const files=Array.from(e.target.files??[]);e.target.value="";void (async()=>{for(const f of files)await importFile(f);})();}}/></label><Button variant="outline" onClick={()=>drawing("Point")}>Criar ponto</Button><Button variant="outline" onClick={()=>drawing("LineString")}>Medir distância</Button><Button variant="outline" onClick={()=>drawing("Polygon")}>Delimitar área</Button><Button variant="outline" onClick={stop}>Navegar</Button><Button variant="outline" onClick={edit}>Selecionar / editar desenho</Button><Button variant="outline" disabled={!selectedCount} onClick={removeSelected}>Excluir desenho selecionado</Button><Button variant="outline" disabled={!history.current.past.length} onClick={()=>undo()}>Desfazer desenho</Button><Button variant="outline" disabled={!history.current.future.length} onClick={()=>undo(true)}>Refazer desenho</Button><Button variant="outline" disabled={working} onClick={()=>void saveLocal()}>Salvar projeto local</Button><Button variant="outline" disabled={working} onClick={()=>void recoverLocal()}>Recuperar projeto local</Button><Button variant="outline" disabled={working} onClick={()=>void exportMap(false)}>Exportar PNG</Button><Button disabled={working} onClick={()=>void exportMap(true)}>Gerar PDF</Button><Button variant="outline" onClick={()=>download(new Blob([new GeoJSON().writeFeatures(drawings.current.getFeatures(),{featureProjection:"EPSG:3857",dataProjection:"EPSG:4326"})],{type:"application/geo+json"}),"geomap-desenhos.geojson")}>Salvar desenhos</Button></div><p role="status" className="text-sm">{message}</p><div className="grid gap-3 xl:grid-cols-[1fr_260px]"><div><div ref={target} aria-label="Mapa interativo GeoStudio" className="h-[55vh] min-h-80 w-full overflow-hidden rounded-lg border bg-slate-900"/><p className="mt-1 text-sm">{coordinates||"Coordenadas WGS 84 ao mover o cursor"} · Norte no topo</p></div><aside className="space-y-3 rounded-lg border p-3"><h2 className="font-semibold">Camadas e legenda</h2><p className="text-sm text-muted-foreground">Cores conforme cada camada. Medidas usam o elipsoide WGS 84. Precisão depende dos dados e da validação em campo. Sem mapa de fundo externo.</p>{rows.map(r=><div key={r.id} className="space-y-2 border-b pb-3"><label className="flex gap-2 text-sm"><input type="checkbox" checked={r.visible} onChange={e=>{r.layer.setVisible(e.target.checked);setRows(old=>old.map(o=>o.id===r.id?{...o,visible:e.target.checked}:o));}}/><span className="break-all">{r.name}</span></label><Button variant="outline" size="sm" onClick={()=>void fitLayer(r)}>Enquadrar camada</Button>{r.kind!=="drawings"&&<Button variant="outline" size="sm" disabled={working} onClick={()=>removeLayer(r)}>Retirar camada</Button>}<label className="block text-sm">Nome da camada<input className="mt-1 w-full rounded border bg-background p-1" value={r.name} maxLength={160} onChange={e=>setRows(old=>old.map(o=>o.id===r.id?{...o,name:e.target.value}:o))}/></label>{r.kind!=="raster"&&<label className="flex items-center justify-between text-sm">Cor<input type="color" value={r.color} onChange={e=>{const color=e.target.value;(r.layer as VectorLayer<VectorSource>).setStyle(vectorStyle(color));setRows(old=>old.map(o=>o.id===r.id?{...o,color}:o));}}/></label>}<label className="block text-sm">Opacidade<input aria-label={`Opacidade de ${r.name}`} className="block w-full" type="range" min={0} max={1} step={.05} value={r.opacity} onChange={e=>{r.layer.setOpacity(Number(e.target.value));setRows(old=>old.map(o=>o.id===r.id?{...o,opacity:Number(e.target.value)}:o));}}/></label></div>)}<h2 className="font-semibold">Topografia e exportação</h2><p className="text-sm text-muted-foreground">Vértices e memorial apenas dos polígonos desenhados; KML de todos os desenhos. WGS 84, azimutes geodésicos, sem certificação.</p><div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" disabled={working} onClick={()=>exportTopography("csv")}>Vértices CSV</Button><Button variant="outline" size="sm" disabled={working} onClick={()=>exportTopography("memorial")}>Memorial preliminar TXT</Button><Button variant="outline" size="sm" disabled={working} onClick={()=>exportTopography("kml")}>Exportar KML</Button></div><h2 className="font-semibold">Medições</h2>{measurements.map((v,i)=><p key={i} className="text-sm">{v}</p>)}</aside></div></div>;
}
