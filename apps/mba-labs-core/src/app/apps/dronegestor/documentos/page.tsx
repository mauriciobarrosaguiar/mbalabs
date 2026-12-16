import { AgroDocDocuments } from "./AgroDocDocuments";
import { requireAppAccess } from "@/lib/core-data";
import { canManageDroneGestor } from "@/lib/dronegestor-role";
import { DroneSarpasAgriculturalGuard } from "../DroneSarpasAgriculturalGuard";
import { DroneDocumentsCenter } from "./DroneDocumentsCenter";

export const dynamic = "force-dynamic";

export default async function DroneDocumentsPage({searchParams}:{searchParams:Promise<{documento?:string}>}) {
  const current = await requireAppAccess("dronegestor", "/apps/dronegestor/documentos");
  const canManage = canManageDroneGestor({tipo: current.tipo, isAdminMaster: current.isAdminMaster, permissoes: current.permissoes});
  if ((await searchParams).documento === "sarpas_autorizacao") return <DroneDocumentsCenter canManage={canManage} focusedSarpas />;
  return <AgroDocDocuments>
    <DroneSarpasAgriculturalGuard />
    <DroneDocumentsCenter canManage={canManage} />
  </AgroDocDocuments>;
}
