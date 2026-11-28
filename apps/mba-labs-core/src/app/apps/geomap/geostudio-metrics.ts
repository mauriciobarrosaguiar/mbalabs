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
