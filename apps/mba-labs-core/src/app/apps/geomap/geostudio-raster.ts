// GeoTIFF's normalize=true provides byte-scaled samples. The operation is
// self-contained because OpenLayers serializes raster operations.
export function rasterPixelOperation(pixels:number[][]|ImageData[]):number[]{
 const p=Array.isArray(pixels[0])?pixels[0]:[];const byte=(n:number)=>Number.isFinite(n)?Math.max(0,Math.min(255,n)):0;
 const gray=p.length<3,alpha=p.length===2?p[1]:p.length>=4?p[p.length-1]:255;
 return [byte(p[0]),byte(gray?p[0]:p[1]),byte(gray?p[0]:p[2]),byte(p.length>=5?Math.min(p[3],alpha):alpha)];
}
