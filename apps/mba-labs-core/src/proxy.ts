import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { isTrainingHost,trainingRoute,TRAINING_HOME,TRAINING_ADMIN } from "@/lib/training-only";

export function proxy(request:NextRequest){
 const path=request.nextUrl.pathname;
 const requestHeaders=new Headers(request.headers);
 requestHeaders.set("x-mba-current-path",path+request.nextUrl.search);
 requestHeaders.delete("x-mba-training-only");
 if(isTrainingHost(request.headers.get("host")??request.nextUrl.hostname)){
  requestHeaders.set("x-mba-training-only","1");
  const route=trainingRoute(path);
  if(route!=="allow"){
   if(route==="retired-api"||!["GET","HEAD"].includes(request.method)){
    return NextResponse.json({error:"Sistema desativado neste domínio."},{status:410,headers:{"Cache-Control":"no-store"}});
   }
   const url=request.nextUrl.clone();url.pathname=route==="admin"?TRAINING_ADMIN:TRAINING_HOME;url.search="";
   return NextResponse.redirect(url,307);
  }
 }
 return NextResponse.next({request:{headers:requestHeaders}});
}
export const config={matcher:["/((?!_next/static|_next/image).*)"]};
