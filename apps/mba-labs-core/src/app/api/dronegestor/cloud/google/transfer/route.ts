import { oauthDestructiveActionsEnabled, OAUTH_TRANSITION_MESSAGE } from "@/lib/agrodoc-oauth-transition";
import { NextRequest, NextResponse } from "next/server";
import { cloudContext, cloudDb, cloudScope, decryptCloud, encryptCloud, requireCloudManager } from "@/lib/agrodoc-cloud";
import { validateTransferGrant } from "@/lib/agrodoc-cloud-transfer";
export const runtime="nodejs";
export async function POST(request:NextRequest){
  try {
    if(request.headers.get("origin")!==new URL(request.url).origin) return NextResponse.json({ok:false},{status:403});
    const c=await cloudContext(); requireCloudManager(c);
    if(!oauthDestructiveActionsEnabled()) return NextResponse.json({ok:false,error:OAUTH_TRANSITION_MESSAGE},{status:503,headers:{"Cache-Control":"no-store"}});
    const body=await request.json();
    if(body.action==="authorize"){
      if(!["empresa","usuario"].includes(body.targetOwnerType) ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.targetOwnerId||"")) throw Error();
      const {data,error}=await cloudScope(cloudDb().from("agrodoc_cloud_connections").select("id,account_subject,updated_at"),c)
        .eq("provider","google_drive").maybeSingle();
      if(error||!data?.account_subject)throw Error();
      const grant={purpose:"google-identity-transfer",sourceId:data.id,subject:data.account_subject,sourceVersion:data.updated_at,
        sourceOwnerType:c.owner_type,sourceOwnerId:c.owner_id,targetOwnerType:body.targetOwnerType,
        targetOwnerId:body.targetOwnerId,actorId:c.user_id,expires:Date.now()+600000};
      validateTransferGrant(grant,{owner_type:body.targetOwnerType,owner_id:body.targetOwnerId});
      return NextResponse.json({ok:true,authorization:encryptCloud(JSON.stringify(grant))},{headers:{"Cache-Control":"no-store"}});
    }
    if(body.action!=="accept" || typeof body.authorization!=="string" || body.authorization.length>8192)throw Error();
    validateTransferGrant(JSON.parse(decryptCloud(body.authorization)),c);
    const response=NextResponse.json({ok:true},{headers:{"Cache-Control":"no-store"}});
    response.cookies.set("agrodoc_drive_transfer",body.authorization,{httpOnly:true,secure:true,sameSite:"strict",path:"/api/dronegestor/cloud/google",maxAge:600});
    return response;
  }catch {return NextResponse.json({ok:false,error:"Não foi possível autorizar a transferência."},{status:409});}
}
