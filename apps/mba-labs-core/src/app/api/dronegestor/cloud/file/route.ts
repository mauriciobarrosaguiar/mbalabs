import { agroVooPdfHeaders } from "@/lib/agrovoo-file-security";
import { NextRequest, NextResponse } from "next/server";
import { cloudContext, cloudDb, cloudScope, CloudError, driveCall, googleAccessToken } from "@/lib/agrodoc-cloud";
import { requireDroneOsAccess,droneOsErrorResponse } from "@/lib/dronegestor-os-access";

export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function GET(request:NextRequest){
  try{
    const c=await cloudContext();
    const id=String(request.nextUrl.searchParams.get("id")||"");
    const {data,error}=await cloudScope(cloudDb().from("agrodoc_cloud_files")
      .select("id,os_id,provider_file_id,provider_folder_id,original_name,mime_type,size_bytes,sha256,status"),c).eq("id",id).maybeSingle();
    if(error)throw error;
    if(!data||data.status!=="synced"||!data.provider_file_id)throw new CloudError("Arquivo não encontrado.",404);
    await requireDroneOsAccess(cloudDb(),{
      userId:c.user_id,empresaId:c.owner_type==="empresa"?c.owner_id:null,canManage:c.can_manage
    },String(data.os_id));
    const {token}=await googleAccessToken(c);
    const metadata=await driveCall(token,"files/"+encodeURIComponent(data.provider_file_id)+"?fields=id,trashed,parents,size,sha256Checksum,appProperties");
    const provider=await metadata.json() as {trashed?:boolean;parents?:string[];size?:string;sha256Checksum?:string;appProperties?:Record<string,string>};
    if(provider.trashed||provider.appProperties?.agrodocUploadId!==String(data.id)||
      provider.appProperties?.agrodocOwnerId!==c.owner_id||provider.appProperties?.agrodocOsId!==String(data.os_id)||
      !provider.parents?.includes(data.provider_folder_id)||String(provider.size)!==String(data.size_bytes)||
      (data.sha256&&String(provider.sha256Checksum||"").toLowerCase()!==String(data.sha256).toLowerCase()))
      throw new CloudError("O arquivo mudou de pasta, vínculo ou conteúdo no Drive. Revise a evidência.",409);
    const range = request.headers.get("range");
    if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range)) {
      return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${data.size_bytes}` } });
    }
    const path = "files/" + encodeURIComponent(data.provider_file_id) + "?alt=media";
    const file = await driveCall(token, path, range ? { headers: { Range: range } } : {}, [416]);
    const disposition = request.nextUrl.searchParams.get("download") === "1" ? "attachment" : "inline";
    const encodedName = encodeURIComponent(String(data.original_name)).replace(/['()*]/g, char =>
      "%" + char.charCodeAt(0).toString(16).toUpperCase());
    const headers = new Headers({
      "Content-Type": data.mime_type,
      "Content-Disposition": `${disposition}; filename*=UTF-8''${encodedName}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      ...agroVooPdfHeaders(data.mime_type),
    });
    for (const name of ["Accept-Ranges", "Content-Range", "Content-Length"]) {
      const value = file.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new NextResponse(file.body, { status: file.status, headers });
  }catch(error){
    const os=droneOsErrorResponse(error);
    return NextResponse.json({ok:false,error:os?.message||(error instanceof CloudError?error.message:"Não foi possível abrir este arquivo. Tente novamente.")},
      {status:os?.status||(error instanceof CloudError?error.status:500)});
  }
}
