/** Read only confirmed Drive attachments after the caller has authorized the OS.
 * An attachment never represents an official authorization by itself.
 */
export async function agroVooCloudDocuments(
  admin: any,
  context: { empresaId: string | null; userId: string },
  osId: string,
): Promise<Array<{ id: string; tipo: string; nome: string; ordemServicoId: string; uploadedAt: string }>> {
  let query=admin.from("agrodoc_cloud_files")
    .select("id,category,original_name,os_id,created_at,provider_file_id")
    .eq("provider","google_drive").eq("status","synced").eq("os_id",osId);
  query=context.empresaId
    ?query.eq("owner_type","empresa").eq("owner_id",context.empresaId)
    :query.eq("owner_type","usuario").eq("owner_id",context.userId);
  const {data,error}=await query.limit(500);
  if(error){
    // Preserve legacy installations that do not have the optional cloud tables.
    if(["42P01","PGRST205"].includes(String(error.code)))return [];
    throw error;
  }
  return (data||[]).filter((row:any)=>row.provider_file_id).map((row:any)=>({
    id:String(row.id),tipo:String(row.category),nome:String(row.original_name),
    ordemServicoId:String(row.os_id),uploadedAt:String(row.created_at),
  }));
}
