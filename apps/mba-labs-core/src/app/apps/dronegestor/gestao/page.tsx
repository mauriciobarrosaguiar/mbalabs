import { AgroDocOperations } from "../AgroDocOperations";
import { requireAppAccess } from "@/lib/core-data";
import { canManageDroneGestor } from "@/lib/dronegestor-role";
import { DroneGestaoClientV3 } from "./DroneGestaoClientV3";
import { NovaOS } from "./NovaOS";
import { DroneOsPilotStep } from "./DroneOsPilotStep";

export const dynamic = "force-dynamic";

export default async function DroneGestorGestaoPage({searchParams}:{searchParams:Promise<{nova?:string;osId?:string}>}) {
  const current = await requireAppAccess("dronegestor", "/apps/dronegestor/gestao");
  const canManage = canManageDroneGestor({ tipo: current.tipo, isAdminMaster: current.isAdminMaster, permissoes: current.permissoes });
  const params = await searchParams;
  if (canManage && params.nova === "1") return <NovaOS />;
  if (!canManage && params.osId !== undefined) {
    const osId = typeof params.osId === "string" ? params.osId : "";
    return <DroneGestaoClientV3 key={osId} selectedId={osId} canManage={false} />;
  }
  return <AgroDocOperations canManage={canManage}>
    <DroneOsPilotStep canManage={canManage} />
    <div id="drone-os-management"><DroneGestaoClientV3 canManage={canManage} currentUserId={current.usuario.id} currentUserName={current.usuario.nome || "Operador"} /></div>
  </AgroDocOperations>;
}
