export type FlightInput={lat:number;lon:number;length:number;width:number;heading:number;altitude:number;sensorWidth:number;focal:number;imageWidth:number;imageHeight:number;front:number;side:number;speed:number};
type XY=[number,number];type LL=[number,number];
const rad=Math.PI/180,R=6371008.8;
export function flightPlan(i:FlightInput){
 const range=(x:number,a:number,b:number)=>Number.isFinite(x)&&x>=a&&x<=b;
 if(!range(i.lat,-75,75)||!range(i.lon,-179.8,179.8)||!range(i.length,1,5000)||!range(i.width,1,5000)||!range(i.heading,0,360)||!range(i.altitude,5,120)||!range(i.sensorWidth,1,60)||!range(i.focal,1,100)||!range(i.imageWidth,100,20000)||!range(i.imageHeight,100,20000)||!Number.isInteger(i.imageWidth)||!Number.isInteger(i.imageHeight)||!range(i.front,50,95)||!range(i.side,50,95)||!range(i.speed,.5,15))throw Error("Confira coordenadas, dimensões, câmera, altitude, sobreposição e velocidade");
 const cross=i.altitude*i.sensorWidth/i.focal,along=cross*i.imageHeight/i.imageWidth;
 const side=cross*(1-i.side/100),front=along*(1-i.front/100);
 const lines=Math.max(1,Math.ceil(Math.max(0,i.width-cross)/side)+1),perLine=Math.max(1,Math.ceil(Math.max(0,i.length-along)/front)+1);
 if(lines>200||lines*perLine>5000)throw Error("Plano acima de 200 faixas ou 5 mil fotos; divida a área");
 const crossSpan=Math.max(0,i.width-cross),alongSpan=Math.max(0,i.length-along);
 const bearing=i.heading*rad,local:XY[][]=[],points:LL[][]=[];
 const ll=(u:number,v:number):LL=>{const east=u*Math.sin(bearing)+v*Math.cos(bearing),north=u*Math.cos(bearing)-v*Math.sin(bearing),dist=Math.hypot(east,north),az=Math.atan2(east,north),phi=i.lat*rad,lam=i.lon*rad,q=dist/R;const lat=Math.asin(Math.sin(phi)*Math.cos(q)+Math.cos(phi)*Math.sin(q)*Math.cos(az));const lon=lam+Math.atan2(Math.sin(az)*Math.sin(q)*Math.cos(phi),Math.cos(q)-Math.sin(phi)*Math.sin(lat));const l=lon/rad;if(Math.abs(l)>180)throw Error("Área cruza antimeridiano; não suportado");return [l,lat/rad];};
 for(let j=0;j<lines;j++){const v=lines===1?0:-crossSpan/2+j*crossSpan/(lines-1),row:XY[]=[];for(let k=0;k<perLine;k++){let u=perLine===1?0:-alongSpan/2+k*alongSpan/(perLine-1);if(j%2)u=-u;row.push([u,v]);}local.push(row);points.push(row.map(([u,v])=>ll(u,v)));}
 let distance=0,previous:XY|undefined;for(const row of local)for(const p of row){if(previous)distance+=Math.hypot(p[0]-previous[0],p[1]-previous[1]);previous=p;}
 const boundary=[[-i.length/2,-i.width/2],[i.length/2,-i.width/2],[i.length/2,i.width/2],[-i.length/2,i.width/2],[-i.length/2,-i.width/2]].map(([u,v])=>ll(u,v));
 return {input:i,local,points,boundary,lines,photos:lines*perLine,footprintCross:cross,footprintAlong:along,gsdCm:cross/i.imageWidth*100,actualSideSpacing:lines>1?crossSpan/(lines-1):0,actualFrontSpacing:perLine>1?alongSpan/(perLine-1):0,photoIntervalSec:perLine>1?alongSpan/(perLine-1)/i.speed:null,distance,travelMinutes:distance/i.speed/60,area:i.width*i.length};
}
export function flightKml(p:ReturnType<typeof flightPlan>){
 const coords=(row:LL[])=>row.map(([lon,lat])=>lon.toFixed(8)+","+lat.toFixed(8)+",0").join(" ");
 const all=p.points.flat();
 return '<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>GeoMap - planejamento conceitual</name><description>Somente visualizacao, nao missao executavel. Altitudes nao exportadas.</description><Placemark><name>Area</name><Polygon><outerBoundaryIs><LinearRing><coordinates>'+coords(p.boundary)+'</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>'+(all.length>1?'<Placemark><name>Trajeto estimado</name><LineString><tessellate>1</tessellate><coordinates>'+coords(all)+'</coordinates></LineString></Placemark>':'')+all.map((point,j)=>'<Placemark><name>Foto '+(j+1)+'</name><Point><coordinates>'+coords([point])+'</coordinates></Point></Placemark>').join("")+'</Document></kml>';
}
