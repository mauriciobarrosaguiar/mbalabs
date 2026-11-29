import type {Grid} from "./analysis-metrics";
export type MeshInput={kind:"geomap-textured-terrain";version:1;grid:Grid;rgba:number[]};
export function meshVertices(g:Grid){
 if(g.width>192||g.height>192||g.width<2||g.height<2)throw Error("Grade da malha deve ter 2 a 192 células por eixo");
 let min=Infinity,max=-Infinity;
 for(const z of g.values)if(z!==null){min=Math.min(min,z);max=Math.max(max,z);}
 const span=Math.max(g.width*g.dx,g.height*g.dy,max-min,1e-9),center=(min+max)/2;
 const positions:number[]=[];
 function triangle(ids:number[]){
  if(ids.some(i=>g.values[i]===null))return;
  for(const i of ids){const x=i%g.width,y=Math.floor(i/g.width);positions.push(((x+.5)*g.dx-g.width*g.dx/2)/span,(g.height*g.dy/2-(y+.5)*g.dy)/span,(g.values[i]!-center)/span,(x+.5)/g.width,(y+.5)/g.height,(g.values[i]!-min)/Math.max(1e-9,max-min));}
 }
 for(let y=0;y<g.height-1;y++)for(let x=0;x<g.width-1;x++){const a=y*g.width+x,b=a+1,c=a+g.width,d=c+1;triangle([a,c,b]);triangle([b,c,d]);}
 if(!positions.length)throw Error("Nenhum triângulo com três cotas válidas");
 return {vertices:new Float32Array(positions),triangles:positions.length/18,min,max};
}
export function validateTexture(g:Grid,rgba:unknown){
 if(!Array.isArray(rgba)||rgba.length!==g.width*g.height*4||!rgba.every(v=>typeof v==="number"&&Number.isInteger(v)&&v>=0&&v<=255))throw Error("Textura RGBA incompatível");
 return new Uint8Array(rgba);
}
