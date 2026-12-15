import { requireAppAccess } from '@/lib/core-data';
import { CalculationCenter } from './CalculationCenter';
export const dynamic = 'force-dynamic';
export default async function Page({searchParams}: { searchParams: Promise<{ ferramenta?: string }> }) {
  await requireAppAccess('dronegestor', '/apps/dronegestor/ferramentas');
  const params = await searchParams;
  return <CalculationCenter initialTool={params.ferramenta === 'custos' ? 'custos' : 'misturador'} />;
}
