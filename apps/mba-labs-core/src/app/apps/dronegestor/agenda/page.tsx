import { requireAppAccess } from "@/lib/core-data";
import { canManageDroneGestor } from "@/lib/dronegestor-role";
import { DroneAgenda } from "./DroneAgenda";
export const dynamic = "force-dynamic";
export default async function AgendaPage() {
  const current = await requireAppAccess("dronegestor", "/apps/agrovoo/agenda");
  return <DroneAgenda canManage={canManageDroneGestor({ tipo: current.tipo, isAdminMaster: current.isAdminMaster, permissoes: current.permissoes })}/>;
}
