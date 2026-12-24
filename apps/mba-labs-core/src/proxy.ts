import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { isTrainingHost,isAgroDronesHost,isLegacyTrainingHost,agroDronesCutoverEnabled,trainingRoute,TRAINING_HOME,TRAINING_ADMIN } from "@/lib/training-only";

export function proxy(request:NextRequest){
 const path=request.nextUrl.pathname;
 const requestHeaders=new Headers(request.headers);
 requestHeaders.set("x-mba-current-path",path+request.nextUrl.search);
 requestHeaders.delete("x-mba-training-only");
 const host=request.headers.get("host")??request.nextUrl.hostname;
 const readOnly=["GET","HEAD"].includes(request.method);
 // Historical links and QR codes retain their path and query, and are moved
 // only when the verified new public URL is activated in production.
 const cutover=agroDronesCutoverEnabled();
 const legacy=isLegacyTrainingHost(host)||host.toLowerCase().replace(/:\d+$/,"")==="mbalabs.vercel.app";
 if(legacy&&cutover&&(path===TRAINING_HOME||path.startsWith(TRAINING_HOME+"/"))){
  if(!readOnly)return NextResponse.json({error:"Acesse o domínio oficial MBA AGRO DRONES."},{status:410,headers:{"Cache-Control":"no-store"}});
  const target=new URL("https://mbaagrodrones.com.br");
  target.pathname=path;target.search=request.nextUrl.search;
  return NextResponse.redirect(target,307);
 }
 if(isTrainingHost(host)&&(!cutover||isAgroDronesHost(host))){
  requestHeaders.set("x-mba-training-only","1");
  if(isAgroDronesHost(host)){
   // Next.js emits the root file-based favicon for all pages. Serve the
   // Agro Drones asset only on its official host, including the default
   // iOS discovery paths. MBA Labs retains its original files.
   const brandAssets:Record<string,string>={"/favicon.ico":"favicon.ico","/apple-icon":"apple-touch.png","/apple-icon.png":"apple-touch.png","/apple-touch-icon.png":"apple-touch.png","/apple-touch-icon-precomposed.png":"apple-touch.png"};
   if(readOnly&&Object.prototype.hasOwnProperty.call(brandAssets,path)){
    const url=request.nextUrl.clone();url.pathname=TRAINING_HOME+"/brand-v3/"+brandAssets[path];url.search="";
    return NextResponse.rewrite(url,{request:{headers:requestHeaders},headers:{"Cache-Control":"public, max-age=3600"}});
   }
   if(path==="/api/cotacoes/backup/supabase")return NextResponse.json({error:"Sistema indisponível neste domínio."},{status:410,headers:{"Cache-Control":"no-store"}});
   if(readOnly&&["/","/admin","/validar","/servicos"].includes(path)){
    const url=request.nextUrl.clone();
    url.pathname=path==="/"?TRAINING_HOME:path==="/admin"?TRAINING_ADMIN:path==="/servicos"?TRAINING_HOME+"/servicos":TRAINING_HOME+"/validar";
    return path==="/"||path==="/servicos"?NextResponse.rewrite(url,{request:{headers:requestHeaders}}):NextResponse.redirect(url,307);
   }
  }
  const route=trainingRoute(path);
  if(route!=="allow"){
   if(route==="retired-api"||!["GET","HEAD"].includes(request.method)){
    return NextResponse.json({error:"Sistema desativado neste domínio."},{status:410,headers:{"Cache-Control":"no-store"}});
   }
   const url=request.nextUrl.clone();url.pathname=route==="admin"?TRAINING_ADMIN:TRAINING_HOME;url.search="";
   return NextResponse.redirect(url,307);
  }
 }
 // Keep the new public address while the existing authenticated implementation is retained.
 const oldRoot="/apps/dronegestor",newRoot="/apps/agrovoo";
 if(readOnly&&(path===oldRoot||path.startsWith(oldRoot+"/"))){
  const url=request.nextUrl.clone();url.pathname=newRoot+path.slice(oldRoot.length);
  return NextResponse.redirect(url,307);
 }
 if(path===newRoot||path.startsWith(newRoot+"/")){
  const url=request.nextUrl.clone();url.pathname=oldRoot+path.slice(newRoot.length);
  return NextResponse.rewrite(url,{request:{headers:requestHeaders}});
 }
 return NextResponse.next({request:{headers:requestHeaders}});
}
export const config={matcher:["/((?!_next/static|_next/image).*)"]};
