import type {Grid} from "./analysis-metrics";
export type Vertex=[number,number];
const cross=(a:Vertex,b:Vertex,c:Vertex)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const on=(a:Vertex,b:Vertex,p:Vertex)=>Math.abs(cross(a,b,p))<1e-8&&p[0]>=Math.min(a[0],b[0])-1e-8&&p[0]<=Math.max(a[0],b[0])+1e-8&&p[1]>=Math.min(a[1],b[1])-1e-8&&p[1]<=Math.max(a[1],b[1])+1e-8;
function intersects(a:Vertex,b:Vertex,c:Vertex,d:Vertex){
 return on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b)||(cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0);
}
export function validateRegion(g:Grid,p:Vertex[]){
 if(p.length<3||p.length>128||p.some(([x,y])=>!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>g.width||y>g.height))throw Error("Delimite de 3 a 128 vértices dentro da grade");
 if(new Set(p.map(v=>v.join(","))).size!==p.length)throw Error("Vértices repetidos");
 let area=0;
 for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];area+=a[0]*b[1]-b[0]*a[1];for(let j=i+1;j<p.length;j++){if(j===i+1||(i===0&&j===p.length-1))continue;if(intersects(a,b,p[j],p[(j+1)%p.length]))throw Error("Polígono cruza a si mesmo");}}
 if(Math.abs(area)<1e-8)throw Error("Polígono sem área");
}
export function contains(p:Vertex[],x:number,y:number){let inside=false;const q:Vertex=[x,y];for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[j],b=p[i];if(on(a,b,q))return true;if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;}return inside;}
export function sameGrid(a:Grid,b:Grid){
 const near=(x:number,y:number,t:number)=>Math.abs(x-y)<=t;
 // Do not compare a generic or unknown CRS, even if the labels happen to match.
 return /^(EPSG:)?[0-9]{4,6}$/.test(a.crs)&&a.crs.replace(/^EPSG:/,"")===b.crs.replace(/^EPSG:/,"")&&a.width===b.width&&a.height===b.height&&a.unit===b.unit&&a.method===b.method&&near(a.dx,b.dx,Math.min(a.dx,b.dx)*1e-9)&&near(a.dy,b.dy,Math.min(a.dy,b.dy)*1e-9)&&near(a.x0,b.x0,a.dx*1e-7)&&near(a.y0,b.y0,a.dy*1e-7);
}
export function regionalVolume(g:Grid,p:Vertex[],reference:number|Grid){
 validateRegion(g,p);
 if(typeof reference==="number"){if(!Number.isFinite(reference)||Math.abs(reference)>=1e6)throw Error("Cota de referência inválida");}
 else if(!sameGrid(g,reference))throw Error("Grades incompatíveis: alinhe CRS, extensão, resolução e dimensões no QGIS. Confira também o datum vertical.");
 let selected=0,valid=0,positive=0,negative=0,min=Infinity,max=-Infinity;
 const cellArea=g.dx*g.dy,delta:(number|null)[]=Array(g.values.length).fill(null);
 for(let y=0;y<g.height;y++)for(let x=0;x<g.width;x++){if(!contains(p,x+.5,y+.5))continue;selected++;const i=y*g.width+x,z=g.values[i],r=typeof reference==="number"?reference:reference.values[i];if(z===null||r===null)continue;const d=z-r;delta[i]=d;valid++;min=Math.min(min,d);max=Math.max(max,d);if(d>0)positive+=d*cellArea;else negative-=d*cellArea;}
 if(!selected||!valid)throw Error("Área sem células válidas em comum");
 return {selected,valid,excluded:selected-valid,coverage:valid/selected,areaSelected:selected*cellArea,areaValid:valid*cellArea,positive,negative,net:positive-negative,min,max,mean:(positive-negative)/(valid*cellArea),delta};
}
export const SLOPE_BOUNDS=[3,8,20,45,75] as const;
export const SLOPE_LABELS=["0–3%","3–8%","8–20%","20–45%","45–75%","≥75%"];
export function slopeClasses(g:Grid){
 const classes:(number|null)[]=Array(g.values.length).fill(null),counts=Array(6).fill(0) as number[];
 for(let y=1;y<g.height-1;y++)for(let x=1;x<g.width-1;x++){const n:(number|null)[]=[];for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)n.push(g.values[(y+j)*g.width+x+i]);if(n.some(z=>z===null))continue;const [a,b,c,d,,f,h,i,j]=n as number[];
 const sx=(c+2*f+j-a-2*d-h)/(8*g.dx),sy=(h+2*i+j-a-2*b-c)/(8*g.dy),percent=Math.hypot(sx,sy)*100;
 const k=SLOPE_BOUNDS.findIndex(v=>percent<v),category=k<0?5:k;classes[y*g.width+x]=category;counts[category]++;
 }
 const valid=counts.reduce((a,b)=>a+b,0);return {classes,counts,valid,excluded:g.values.length-valid,areas:counts.map(n=>n*g.dx*g.dy)};
}
