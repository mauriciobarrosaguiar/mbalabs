// Isolated rendering only. No auth credentials or connection to an application server.
import React from 'react';
import {createRoot} from 'react-dom/client';
import {AgroVooAdminShell} from '../../../src/app/apps/dronegestor/agrovoo/AgroVooAdminShell';
import {AgroVooPilotShell} from '../../../src/app/apps/dronegestor/agrovoo/AgroVooPilotShell';
import {AgroVooRegistryClient} from '../../../src/app/apps/dronegestor/agrovoo/cadastros/[tipo]/AgroVooRegistryClient';
import {AgroVooPilotHome} from '../../../src/app/apps/dronegestor/agrovoo/piloto/AgroVooPilotHome';
const pilot=location.search.includes('role=pilot');
const user='HOMOLOGAÇÃO Usuário com nome extenso para leitura no celular';
createRoot(document.getElementById('root')!).render(pilot
 ?<AgroVooPilotShell userName={user}><AgroVooPilotHome userId="pedro" userName={user} deviceOwner="company-A:pedro"/></AgroVooPilotShell>
 :<AgroVooAdminShell userName={user} canAdministerCompany={true} isSystemAdmin={false}><AgroVooRegistryClient kind="clientes"/></AgroVooAdminShell>);
