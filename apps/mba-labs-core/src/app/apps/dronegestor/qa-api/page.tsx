import {notFound,redirect} from 'next/navigation';
import {getSessionProfile} from '@/lib/core-data';
import {droneGestorRole} from '@/lib/dronegestor-role';
import {qaCompanies} from '@/lib/agrovoo-qa-negative-cases';
import {NegativeApiRunner} from './runner';
export const dynamic='force-dynamic';
export default async function Page(){
  if(process.env.VERCEL_ENV!=='preview')notFound();
  const s=await getSessionProfile();
  if(!s.user||!s.profile)redirect('/login?next=%2Fapps%2Fagrovoo%2Fqa-api');
  const company=s.profile.empresa_id||'';
  if(s.profile.status!=='ativo'||!Object.values(qaCompanies).some(c=>c.company===company)||!(s.appsLiberados??[]).some(a=>a.slug==='dronegestor'&&a.canAccess))notFound();
  return <NegativeApiRunner company={company} role={droneGestorRole({tipo:s.profile.tipo,permissoes:s.permissoes})} email={s.profile.email}/>;
}
