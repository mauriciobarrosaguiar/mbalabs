export type Grid={kind:"geomap-elevation-grid";version:1;width:number;height:number;x0:number;y0:number;dx:number;dy:number;crs:string;unit:"m";method:"nearest";values:(number|null)[]};
export type Point3=[number,number,number];
export const MAX_GRID=384*384;
export function parseGrid(value:unknown):Grid{
 if(!value||typeof value!=="object")throw Error("Grade inválida");
 const g=value as Grid;
 if(g.kind!=="geomap-elevation-grid"||g.version!==1||g.unit!=="m"||g.method!=="nearest"||!Number.isInteger(g.width)||!Number.isInteger(g.height)||g.width<1||g.height<1||g.width>384||g.height>384||!Number.isFinite(g.x0)||!Number.isFinite(g.y0)||!Number.isFinite(g.dx)||!Number.isFinite(g.dy)||g.dx<=0||g.dy<=0||!Number.isFinite(g.dx*g.dy)||typeof g.crs!=="string"||!g.crs.trim()||g.crs.length>120||!Array.isArray(g.values)||g.values.length!==g.width*g.height||!g.values.every(v=>v===null||(typeof v==="number"&&Number.isFinite(v)&&Math.abs(v)<1000000))||!g.values.some(v=>v!==null))throw Error("Grade incompatível ou sem cotas válidas");
 return g;
}
export function gridStats(g:Grid){let min=Infinity,max=-Infinity,valid=0;for(const z of g.values)if(z!==null){min=Math.min(min,z);max=Math.max(max,z);valid++;}return {min,max,valid,coverage:valid/g.values.length,area:valid*g.dx*g.dy};}
export function volume(g:Grid,base:number){
 if(!Number.isFinite(base)||Math.abs(base)>=1000000)throw Error("Cota de referência inválida");
 const area=g.dx*g.dy;let cut=0,fill=0;for(const z of g.values){if(z===null)continue;const v=(z-base)*area;if(v>0)cut+=v;else fill-=v;}
 return {...gridStats(g),cut,fill,net:cut-fill,base};
}
export type Cell=[number,number];
export function profile(g:Grid,start:Cell,end:Cell){
 for(const [x,y] of [start,end])if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=g.width||y>=g.height)throw Error("Ponto fora da grade");
 const distance=Math.hypot((end[0]-start[0])*g.dx,(end[1]-start[1])*g.dy);
 if(distance===0)throw Error("Escolha dois pontos diferentes");
 const count=Math.max(1,Math.ceil(Math.hypot(end[0]-start[0],end[1]-start[1])*2));
 const samples=Array.from({length:count+1},(_,i)=>{const t=i/count,x=Math.round(start[0]+(end[0]-start[0])*t),y=Math.round(start[1]+(end[1]-start[1])*t);return {distance:distance*t,z:g.values[y*g.width+x]};});
 let ascent=0,descent=0;for(let i=1;i<samples.length;i++){const a=samples[i-1].z,b=samples[i].z;if(a===null||b===null)continue;const d=b-a;if(d>0)ascent+=d;else descent-=d;}
 const first=samples[0].z,last=samples[samples.length-1].z;
 return {samples,distance,ascent,descent,net:first===null||last===null?null:last-first,missing:samples.filter(p=>p.z===null).length};
}
export function parseCloud(s:string):Point3[]{
 const lines=s.trim().split(/\r?\n/);if(lines.length>80001)throw Error("Limite de 80 mil pontos");
 const points:Point3[]=[];
 for(let i=0;i<lines.length;i++){const line=lines[i].trim();if(!line)continue;const cols=line.replace(/"/g,"").split(/[,;\s]+/);if(i===0&&cols.join(",").toUpperCase()==="X,Y,Z")continue;
 if(cols.length!==3||cols.some(v=>!v.length))throw Error("CSV/XYZ deve conter X,Y,Z");const p=cols.map(Number);if(!p.every(v=>Number.isFinite(v)&&Math.abs(v)<1e9))throw Error("Ponto inválido");points.push(p as Point3);}
 if(!points.length)throw Error("Nuvem vazia");return points;
}
export function rgbIndex(r:number,g:number,b:number,kind:"ExG"|"VARI"):number|null{
 if(![r,g,b].every(v=>Number.isFinite(v)&&v>=0&&v<=255))return null;
 if(kind==="ExG"){const s=r+g+b;return s===0?null:(2*g-r-b)/s;}
 const d=g+r-b;return Math.abs(d)<1?null:(g-r)/d;
}
export function csvProfile(samples:{distance:number;z:number|null}[]){return "distancia_m;cota_m\r\n"+samples.map(p=>p.distance.toFixed(3).replace(".",",")+";"+(p.z===null?"":p.z.toFixed(3).replace(".",","))).join("\r\n");}
