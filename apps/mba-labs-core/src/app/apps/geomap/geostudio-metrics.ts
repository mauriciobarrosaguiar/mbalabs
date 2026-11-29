import type Geometry from 'ol/geom/Geometry.js';
import Polygon from 'ol/geom/Polygon.js';
import LineString from 'ol/geom/LineString.js';
import Point from 'ol/geom/Point.js';
import geodesic from 'geographiclib-geodesic';
const geod=geodesic.Geodesic.WGS84;
export function ringMeasurement(coordinates:number[][],projection='EPSG:3857'){const polygon=geod.Polygon(false);for(const coordinate of coordinates){const [lon,lat]=toLonLat(coordinate,projection);polygon.AddPoint(lat,lon);}const result=polygon.Compute(false,true);return {areaM2:Math.abs(result.area??0),perimeterM:result.perimeter};}
export function pathLength(coordinates:number[][],projection='EPSG:3857'){let length=0;for(let i=1;i<coordinates.length;i++){const a=toLonLat(coordinates[i-1],projection),b=toLonLat(coordinates[i],projection);length+=geod.Inverse(a[1],a[0],b[1],b[0]).s12??0;}return length;}
import {toLonLat,transform} from 'ol/proj.js';
export function geographicCoordinate(coordinate:number[],projection='EPSG:3857'){
 const [longitude,latitude]=toLonLat(coordinate,projection);
 if(!Number.isFinite(longitude)||!Number.isFinite(latitude)||Math.abs(latitude)>90)throw Error('Coordenada inválida');
 const zone=Math.max(1,Math.min(60,Math.floor((longitude+180)/6)+1));
 const epsg=`EPSG:${(latitude<0?32700:32600)+zone}`;
 const utm=latitude>=-80&&latitude<=84?transform([longitude,latitude],'EPSG:4326',epsg):null;
 return {longitude,latitude,zone,epsg,easting:utm?.[0]??null,northing:utm?.[1]??null};
}
export function initialBearing(start:number[],end:number[],projection='EPSG:3857'){
 const a=toLonLat(start,projection),b=toLonLat(end,projection);return ((geod.Inverse(a[1],a[0],b[1],b[0]).azi1??0)+360)%360;
}
export function geometryMeasurement(g:Geometry,projection='EPSG:3857'){
 if(g instanceof Polygon){const rings=g.getCoordinates().map(ring=>ringMeasurement(ring,projection));const areaM2=Math.max(0,rings[0].areaM2-rings.slice(1).reduce((sum,r)=>sum+r.areaM2,0)),perimeterM=rings.reduce((sum,r)=>sum+r.perimeterM,0);return {kind:'polygon',areaM2,perimeterM,label:`Área: ${areaM2.toFixed(2)} m² (${(areaM2/10000).toFixed(4)} ha) · perímetro: ${perimeterM.toFixed(2)} m`};}
 if(g instanceof LineString){const coordinates=g.getCoordinates(),lengthM=pathLength(coordinates,projection),azimuthDeg=coordinates.length>1?initialBearing(coordinates[0],coordinates[1],projection):0;return {kind:'line',lengthM,azimuthDeg,label:`Distância: ${lengthM.toFixed(2)} m · azimute inicial estimado: ${azimuthDeg.toFixed(2)}°`};}
 if(g instanceof Point){const c=geographicCoordinate(g.getCoordinates(),projection);return {kind:'point',...c,label:`Ponto: ${c.latitude.toFixed(7)}, ${c.longitude.toFixed(7)} · ${c.epsg}${c.easting===null?'':` · E ${c.easting.toFixed(2)} / N ${c.northing!.toFixed(2)} m`}`};}
 return {kind:g.getType(),label:g.getType()};
}

export type VertexRow={polygon:number;ring:number;vertex:number;latitude:number;longitude:number;epsg:string;easting:number|null;northing:number|null;nextVertex:number;distanceM:number;azimuthDeg:number};
export function polygonVertices(geometries:Geometry[],projection="EPSG:3857"){
 const result:VertexRow[]=[];
 let polygon=0;
 for(const g of geometries){
  if(!(g instanceof Polygon))continue;
  polygon++;
  for(const [ring,closed] of g.getCoordinates().entries()){
   const coords=closed.map(c=>toLonLat(c,projection));
   if(coords.length<4||coords.some(c=>!Number.isFinite(c[0])||!Number.isFinite(c[1])||Math.abs(c[0])>180||Math.abs(c[1])>90))throw Error("Anel inválido: confira os vértices no QGIS.");
   const first=coords[0],last=coords[coords.length-1];
   if(first[0]!==last[0]||first[1]!==last[1])throw Error("Anel não fechado.");
   const vertices=coords.slice(0,-1);
   if(new Set(vertices.map(c=>c.slice(0,2).join(","))).size<3)throw Error("Polígono precisa de três vértices distintos.");
   if(result.length+vertices.length>10000)throw Error("Limite de 10 mil vértices por exportação.");
   for(const [i,coord] of vertices.entries()){
    const next=(i+1)%vertices.length,c=geographicCoordinate(coord,"EPSG:4326"),distanceM=pathLength([coord,vertices[next]],"EPSG:4326");
    if(!Number.isFinite(distanceM)||distanceM<0.001)throw Error("Vértices consecutivos coincidentes; corrija o desenho.");
    const azimuthDeg=initialBearing(coord,vertices[next],"EPSG:4326");
    if(!Number.isFinite(azimuthDeg))throw Error("Azimute inválido.");
    result.push({polygon,ring:ring+1,vertex:i+1,latitude:c.latitude,longitude:c.longitude,epsg:c.epsg,easting:c.easting,northing:c.northing,nextVertex:next+1,distanceM,azimuthDeg});
   }
  }
 }
 if(!result.length)throw Error("Desenhe pelo menos um polígono para exportar.");
 return result;
}
const decimal=(v:number|null,digits:number)=>v===null?"":v.toFixed(digits).replace(".",",");
export function verticesCsv(rows:VertexRow[]){
 const header="poligono;anel;vertice;latitude_wgs84;longitude_wgs84;epsg_utm;este_m;norte_m;proximo_vertice;distancia_geodesica_m;azimute_geodesico_graus";
 return "\uFEFF"+[header,...rows.map(r=>[r.polygon,r.ring,r.vertex,decimal(r.latitude,8),decimal(r.longitude,8),r.epsg,decimal(r.easting,3),decimal(r.northing,3),r.nextVertex,decimal(r.distanceM,3),decimal(r.azimuthDeg,4)].join(";"))].join("\r\n")+"\r\n";
}
export function preliminaryDescription(geometries:Geometry[],projection="EPSG:3857"){
 const rows=polygonVertices(geometries,projection);
 const polygons=geometries.filter(g=>g instanceof Polygon);
 const lines=["MBA GeoMap — Memorial descritivo preliminar","DOCUMENTO ESTIMATIVO — NÃO CERTIFICADO","Não constitui demarcação oficial, documento registral, certificação INCRA ou responsabilidade técnica.","Coordenadas WGS 84; UTM por vértice (zona/hemisfério identificados); azimutes iniciais geodésicos, não azimutes de quadrícula.","Áreas e distâncias elipsoidais; topologia, confrontantes e precisão de campo não verificados.",""];
 polygons.forEach((g,i)=>{
  lines.push("Polígono "+(i+1)+" — "+geometryMeasurement(g,projection).label);
  for(const r of rows.filter(r=>r.polygon===i+1)){
   lines.push(`Anel ${r.ring} (${r.ring===1?"externo":"interno"}) V${r.vertex} → V${r.nextVertex}: lat ${decimal(r.latitude,8)}°, lon ${decimal(r.longitude,8)}°; ${r.epsg}; E ${decimal(r.easting,3)||"indisponível"} m / N ${decimal(r.northing,3)||"indisponível"} m; distância ${decimal(r.distanceM,3)} m; azimute ${decimal(r.azimuthDeg,4)}°.`);
  }
  lines.push("");
 });
 return lines.join("\r\n");
}
