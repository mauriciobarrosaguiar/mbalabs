import { AgroDocReports } from "./AgroDocReports";
import { requireAppAccess } from "@/lib/core-data";
import { canManageDroneGestor } from "@/lib/dronegestor-role";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function DroneMonthlyReportPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const current = await requireAppAccess("dronegestor", "/apps/dronegestor/relatorio-mensal");
  if (!canManageDroneGestor({ tipo: current.tipo, isAdminMaster: current.isAdminMaster, permissoes: current.permissoes })) redirect("/apps/agrovoo/historico");
  const { month } = await searchParams;
  return <AgroDocReports initialMonth={typeof month === "string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(month) ? month : undefined}/>;
}
