import { requireAppAccess } from "@/lib/core-data";
import { canManageDroneGestor } from "@/lib/dronegestor-role";
import { redirect } from "next/navigation";
import { AgroDocReviewCenter } from "./AgroDocReviewCenter";

export const dynamic = "force-dynamic";
export default async function DroneConferenciaPage(){
  const current = await requireAppAccess("dronegestor","/apps/dronegestor/conferencia");
  if (!canManageDroneGestor({ tipo: current.tipo, isAdminMaster: current.isAdminMaster, permissoes: current.permissoes })) redirect("/apps/agrovoo/historico");
  return <AgroDocReviewCenter/>;
}
