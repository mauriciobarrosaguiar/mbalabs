import { AgroDocOperations } from "../AgroDocOperations";
import { requireAppAccess } from "@/lib/core-data";
import { canManageDroneGestor } from "@/lib/dronegestor-role";
import { DroneGestaoClientV3 } from "./DroneGestaoClientV3";
import { NovaOS } from "./NovaOS";
import { DroneOsPilotStep } from "./DroneOsPilotStep";

export const dynamic = "force-dynamic";

export default async function DroneGestorGestaoPage({searchParams}:{searchParams:Promise<{nova?:string}>}) {
  const current = await requireAppAccess("dronegestor", "/apps/dronegestor/gestao");
  const canManage = canManageDroneGestor({ tipo: current.tipo, isAdminMaster: current.isAdminMaster, permissoes: current.permissoes });
  if (canManage && (await searchParams).nova === "1") return <NovaOS />;
  return <AgroDocOperations canManage={canManage}>
    <DroneOsPilotStep canManage={canManage} />
    <div id="drone-os-management"><DroneGestaoClientV3 canManage={canManage} currentUserId={current.usuario.id} currentUserName={current.usuario.nome || "Operador"} /></div>
  </AgroDocOperations>;
}
