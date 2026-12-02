# AgroVoo · Homologação multiempresa

Referência de 30/11/2026. A PR #209 e a produção estavam no commit
`d6cf2970bc705bc5d32773e33a5b31f59d1b8730` no início da revisão.

## Evidências desta rodada

| Camada | Resultado |
| --- | --- |
| Interface publicada | A sessão existente da Pulveriza 63 abriu o AgroVoo e exibiu o menu de gestão. |
| Cadastro da Pulveriza 64 | Empresa e vínculo do aplicativo ativos até 30/12/2026. O administrador ainda não constava no Auth nem em `core_usuarios` na leitura do banco. |
| Drive | A Pulveriza 63 tinha conexão ativa, identidade Google e raiz registradas, com ambos os campos de token criptografado preenchidos. A Pulveriza 64 não tinha conexão cadastrada. |
| Armazenamento Supabase | `dronegestor-documentos` e `dronegestor-map-evidence` privados. Os documentos históricos continuam no provedor original. |
| Tabelas Cloud e financeiro | RLS ativo. `anon` e `authenticated` sem privilégios diretos sobre `agrodoc_cloud_connections`, `agrodoc_cloud_files`, `agrovoo_finance_entries` e `agrovoo_finance_audit`. |
| `core_logs` | Quatro políticas restritivas vedam acesso direto a registros AgroVoo pelos papéis de cliente. A suíte executou as políticas em PostgreSQL descartável, com duas empresas, papéis de teste e usuário anônimo. |
| Função financeira | Trigger `agrovoo_finance_record_audit` com `SECURITY INVOKER` e sem execução direta para papéis de cliente. |
| Financeiro | Tabela produtiva vazia na leitura do catálogo. O ensaio SQL descartável aprovou escopo, criação, edição, liquidação, auditoria, idempotência, restrições e rollback, com zero lançamentos após a reversão. |
| Validação | 372 testes AgroVoo passaram, 1 foi ignorado. Build e TypeScript passaram. |
| Sessões reais A/B | Pendente da criação e ativação da conta da Pulveriza 64. O resultado de isolamento entre empresas permanece em aberto. |
| Drive A/B | Pendente da segunda autorização Google pelo proprietário. |
| KMZ | Cobertura automatizada com amostra sintética. O teste individual de interface segue adiado. |

## Retomada de 30/11/2026

A interface publicada estava no commit `d6cf2970bc705bc5d32773e33a5b31f59d1b8730`.
Esta retestagem supre a pendência de acesso da Pulveriza 64 registrada na rodada anterior.

| Funcionalidade | Pulveriza 63 | Pulveriza 64 | Isolamento | Evidência | Status |
| --- | --- | --- | --- | --- | --- |
| Clientes | Pendente | Cadastro concluído | Pendente | Lista inicial vazia, confirmação de cadastro e uma linha persistida | Homologado pela interface na P64 |
| Propriedades e talhões | Pendente | Cadastros concluídos | Pendente | Fazenda vinculada ao cliente e talhão de 2 ha vinculado à fazenda | Homologado pela interface na P64 |
| Aeronaves e equipamentos | Pendente | Dois cadastros concluídos | Pendente | Duas linhas no cadastro compartilhado e no banco | Homologado pela interface na P64 |
| Ordens de serviço | Pendente | OS de teste criada e aberta | Pendente | Listagem exibiu vínculo com cliente, fazenda e talhão | Homologado pela interface na P64 |
| Pilotos | Pendente | Formulário acessível | Pendente | O envio cria credenciais e libera uma conta; envio pendente | Pendente |
| Financeiro e fluxo de caixa | Pendente | Pendente | Pendente | A sessão ficou indisponível antes dos lançamentos fictícios | Bloqueado nesta rodada |
| Outros módulos, perfis, mobile e fluxo completo | Pendente | Pendente | Pendente | Etapas seguintes à validação multiempresa | Pendente |

O catálogo do Supabase confirmou RLS nas seis tabelas com prefixo `agrodoc_` ou `agrovoo_`, ausência de privilégios CRUD diretos para `anon` e `authenticated` nessas tabelas e quatro políticas restritivas do AgroVoo em `core_logs`. Uma consulta administrativa de leitura confirmou seis registros fictícios da P64. A revisão estática das rotas de cadastros e financeiro encontrou filtros derivados da sessão. A eficácia desse escopo pela interface ainda requer comparação nos dois sentidos com as duas contas.

A tela publicada de Ordens de serviço ainda exibia **MBA DroneGestor**. A configuração do acesso ao navegador interrompeu a rodada antes da troca para a P63. Não houve alterações de aplicação, migrações ou promoção de deploy.

## Verificação com as duas contas

Com a interface publicada no commit `d6cf297`, a Pulveriza 63 carregou seus registros após atualização da aba. As buscas na P63 não encontraram o cliente, a fazenda, o talhão, a aeronave ou o equipamento fictícios da P64. A OS fictícia da P64 também não apareceu na lista da P63. Na P63, foi criado o Cliente Teste P63. Após nova troca de sessão e atualização, a P64 exibiu seu próprio cliente e a busca pelo Cliente Teste P63 retornou zero resultados.

Durante a troca da P64 para a P63, uma aba já aberta exibiu informações das duas sessões antes da atualização manual. A correção nesta PR valida a identidade do navegador antes de renderizar o AgroVoo, desmonta a interface obsoleta ao detectar mudança de sessão e impede que uma aba antiga recupere a propriedade dos dados locais. Os testes incluem troca de proprietário em duas abas, restauração de aba obsoleta e retomada offline pelo mesmo proprietário. A confirmação pela interface da versão corrigida segue pendente.

O Financeiro persistente estava desabilitado na publicação. Na simulação da P64, a interface salvou uma receita fictícia de R$ 56,78 e uma despesa fictícia de R$ 12,34, apenas em memória. A validação de escrita persistente entre empresas continua pendente.

A comparação em dois sentidos foi concluída para a listagem de Clientes. Para propriedade, talhão, aeronave, equipamento e OS foi verificada a direção P64 para P63. A rodada não comprova isolamento integral das APIs, dos demais módulos ou dos perfis de piloto, gestor e RT.

## Dependências do nome anterior

| Superfície | Identificadores e dependências |
| --- | --- |
| Navegação | `/apps/agrovoo` é a rota pública. `/apps/dronegestor` ainda é usada em pastas internas, links, permissões, redirecionamentos e rotas antigas. Ver `src/lib/agrovoo-routes.ts`, `src/proxy.ts` e `next.config.ts`. |
| API | Handlers em `src/app/api/dronegestor` atendem clientes atuais e offline. A lista por endpoint pode ser extraída do índice Git. |
| Catálogo e permissões | `core_apps.slug = 'dronegestor'` é usado pelos resolutores de sessão e pelos vínculos de `core_empresa_apps` e `core_usuario_app_permissoes`. A linha do aplicativo e seu ID precisam sobreviver à transição. |
| Operações e logs | `core_logs.app_slug = 'dronegestor'` e ações versionadas dão acesso a cadastros, OS, estado, documentos e outros registros. As políticas `dronegestor_logs_api_*` protegem a leitura e escrita diretas. |
| Buckets | `dronegestor-documentos` e `dronegestor-map-evidence`. As chaves de objeto aparecem nas referências salvas e em URLs temporárias. |
| Drive | `agrodoc_cloud_connections`, `agrodoc_cloud_folders`, `agrodoc_cloud_files` e `agrodoc_cloud_events`, configuração `AGRODOC_*`, callback OAuth, propriedades de arquivos, vínculos de pasta e escopos por conta e empresa. |
| Financeiro | As tabelas já têm prefixo `agrovoo_`. A API conserva o prefixo legado e o acesso real é controlado por `AGROVOO_FINANCE_ENABLED`. |
| Navegador e PWA | Chaves `dronegestor:*` de sessão operacional, cache, cópia local, progresso e fila offline, eventos entre componentes, service worker, manifesto e rotas em atalhos já instalados. |
| Repositório e CI | Namespaces de código, CSS, componentes, testes `dronegestor-*.test.mjs`, workflow `dronegestor-validation.yml`, migrations históricas, scripts, fixtures e evidências versionadas. |

Para gerar a lista completa de caminhos versionados, endpoints, chaves e
ocorrências no checkout da revisão, a partir da raiz do repositório:

```sh
git ls-files | rg -i 'dronegestor|agrodoc|agrovoo'
git ls-files apps/mba-labs-core/src/app/api/dronegestor
git grep -il -e dronegestor
git grep -in -E 'dronegestor:|dronegestor-documentos|dronegestor-map-evidence' -- apps/mba-labs-core/src
```

## Transição gradual

1. Em preview, adicionar caminhos públicos e APIs equivalentes de AgroVoo
   apoiados nos mesmos handlers. Testar métodos, parâmetros, status, uploads,
   callbacks e autenticação nos dois caminhos. Manter redirecionamentos dos
   favoritos e do PWA com a query preservada.
2. Resolver os nomes da aplicação para o mesmo ID do catálogo. Preservar
   vínculos empresariais, plano e papéis. Migrar clientes por etapa e acompanhar
   uso dos caminhos legados antes de qualquer desativação.
3. Migrar armazenamento offline somente após conferir conta, empresa e
   identificador de operação. Reutilizar os identificadores de idempotência e
   manter leitura das chaves antigas durante a transição. Sincronizar a fila
   antes de aposentar as chaves antigas.
4. Conservar referências aos objetos existentes. Para novos mapas KML/KMZ
   no Drive, validar os bytes e a integridade no servidor, exigir conexão
   da empresa, confirmar a pasta e o provedor e consumir o documento validado
   no pré-voo, fechamento, resumo e relatórios. Homologar duplicidade, retomada
   e indisponibilidade do Drive com os dois ambientes. Mapas antigos continuam
   acessíveis no bucket original.
5. Uma eventual migração estrutural precisa de autorização própria, backup
   verificável e comparação de contagens, escopos, permissões e referências.
   Se houver necessidade de copiar objetos, validar hash e vinculação de
   cada arquivo antes de trocar as referências. Voltar aos aliases e à
   leitura legada se a conferência falhar.
6. Promover apenas o commit testado nas duas sessões, com preview aprovado,
   sem alterar o ponteiro de produção até completar a homologação.


## Preparação adicional para homologação pelo Codex

### Proteção, integridade e Drive
- Documentos da OS, fotos do mapa e documentos dos pilotos passam por endpoints internos autenticados que revalidam a sessão, escopo e vínculo antes de servir o objeto privado; sem emitir novas URLs assinadas nesses endpoints. Links anteriormente emitidos continuam válidos até expirar; dados já baixados não podem ser revogados. Testar PDF, foto, KML/KMZ e registros legados, sem sessão e A/B.
- O navegador calcula SHA-256 inclusive em arquivos acima de 50 MiB (implementação incremental em blocos de 1 MiB); novos uploads exigem hash. A finalização compara checksum Drive e valida bytes de KML/KMZ até 10 MiB. Testar desempenho em Android, vetores SHA-256, retomada, duplicidade, divergências e arquivos grandes reais. Uploads antigos pendentes sem hash precisam reiniciar; históricos sincronizados sem hash não têm garantia criptográfica retroativa.
- Downloads Drive conferem metadados de proprietário, OS, upload, pasta, tamanho e checksum quando registrado. Testar documentos históricos; metadados antigos ausentes podem exigir procedimento controlado de recuperação.
- OAuth recusa conta Google vinculada a outro escopo e impede mudança de conta com uploads pendentes/sincronizados. É uma checagem de aplicação, não uma constraint transacional; testar concorrência e propor proteção de banco se necessária, sem aplicar migrations. Renovação de token verifica estado e credencial anterior, retomada exige conexão ativa. P64 ainda requer autorização OAuth manual com conta Google distinta. Não revogar autorizações de outras contas.

### Financeiro persistente — somente preview
- A API mantém autorização por perfil e escopo de sessão. Em Vercel Preview, exige que o ID de empresa esteja na variável de servidor AGROVOO_FINANCE_HOMOLOGATION_COMPANY_IDS; a flag global não libera outros tenants no preview. Fora de preview mantém AGROVOO_FINANCE_ENABLED como antes.
- O Codex deve configurar **apenas no ambiente Preview da branch de homologação**: AGROVOO_FINANCE_HOMOLOGATION_COMPANY_IDS=0aceb255-f391-45e0-a3cd-00563a11e818,faaae6cf-30c7-4afe-9dff-d374bc6723d7. Confirmar VERCEL_ENV=preview, confirmar que produção permanece desabilitada, e confirmar que são empresas de teste antes de gravar registros fictícios. Não habilitar flag global em produção. Não criar novo Supabase, não aplicar migrations.
- Com sessões reais separadas, testar receita, despesa, idempotência, edição, recebimento/pagamento, cancelamento, auditoria, OS de outro tenant, acesso por ID externo e concorrência. Verificar estado persistido após reload e invisibilidade A/B. Validar fluxo de caixa e exportação. Registrar os IDs dos registros de teste e o plano de limpeza autorizado.
- Não confundir testes estáticos, testes unitários e preview publicado com homologação funcional. Não promover produção sem aprovação.


## Retomada Codex — validação técnica do ca4f2df

Branch conferida: `feat/agrovoo-homologacao-multiempresa-20261130`; nenhum commit posterior a `ca4f2dfcf26f9825545824dd4730646dec0203ae` na leitura inicial. PRs 208, 209 e 210 consultadas, incluindo discussões retornadas pelo GitHub.

| Verificação desta rodada | Resultado / classificação |
| --- | --- |
| CI original | REPROVADA: job unitário não importava cloudConnection na fixture de OS encerrada; ensaio financeiro PostgreSQL descartável aprovado no run 46518207614. |
| Correção da suíte | CORRIGIDA E RETESTADA: fixture exporta cloudConnection com guarda de efeitos externos; pedidos de teste usam o novo hash obrigatório. Os testes continuam exigindo 409 e zero efeitos externos para OS cancelada/concluída. |
| npm run typecheck | APROVADA EM TESTES AUTOMATIZADOS, exit 0. |
| npm run test:agrodoc | APROVADA EM TESTES AUTOMATIZADOS: 384 casos, 383 aprovados, 0 reprovados, 1 ignorado. |
| Teste ignorado | Exportação com modelo MAPA original depende de DRONE_QA_ORIGINAL_XLSX; permanece PENDENTE. |
| npm run build | APROVADA EM TESTES AUTOMATIZADOS, exit 0; prebuild executou 136 testes Cotações, todos aprovados. Não comprova homologação funcional dos outros aplicativos. |
| SHA-256 acima de 50 MiB | APROVADA EM TESTES AUTOMATIZADOS: Blob sintético com 53.477.513 bytes, hash incremental idêntico a node:crypto SHA-256; duração local 1040 ms. Hash d6ca89104d979e975fd33b331be862d12fd846fcac001442a5ae8902c9c61486. Não mede Android ou pico de memória. |
| Vercel ca4f2df | READY no deployment dpl_CdXEiwGnodkvtMvcsHvt5rTqCkxF, confirmado por metadados da API. |
| Configuração financeira | Allowlist criada apenas para target preview e gitBranch desta homologação, limitada aos IDs P63/P64. Nenhuma flag global foi alterada. A nova configuração exige novo deployment para vigorar; ainda falta confirmar ambiente em execução e bloqueio produtivo antes de escrita. |
| Interface sem sessão | HOMOLOGADA: abertura de /apps/agrovoo no Preview redirecionou para /login com next preservado. |
| Sessões HTTP reais e OAuth P64 | BLOQUEADAS nesta rodada por autenticação manual pendente. Nenhuma escrita financeira de teste realizada. |

Preview observado: https://mbalabs-git-feat-agrovoo-h-8ed671-emsgenericosto-3419s-projects.vercel.app

Sem migrations, alterações em dados reais, merge ou promoção de produção. Nenhuma nova vulnerabilidade confirmada nesta etapa; concorrência OAuth, integridade completa em HTTP real, perfis, Android e ciclo operacional continuam pendentes. Não há base para percentual geral confiável: a aprovação técnica inicial não equivale à aprovação das oito prioridades. Recomendação: não promover a produção enquanto os testes autenticados e o financeiro persistente não forem concluídos.


## Sessão real P64 — financeiro persistente

Commit publicado de referência: `992f9b9d942ecfd962a4572928b7839f9a53a9aa`. GitHub Actions run 46519277052 aprovado; Vercel deployment dpl_FifFgW7HJf97neMuU8yMiaE8VcjQ READY. A allowlist de branch está restrita a preview; não foi encontrada variável AGROVOO_FINANCE_ENABLED na listagem de configuração do projeto. O comportamento financeiro habilitado desta revisão decorre do ramo VERCEL_ENV=preview na API; não foi executada escrita na URL de produção.

| Teste real P64 | Evidência | Classificação |
| --- | --- | --- |
| Criação de receita e vínculo de OS | R$ 123,45, OS a6c3349c-d741-4028-a3e3-fbb548de6474 | HOMOLOGADA |
| Persistência após reload | Resumo retornou R$ 123,45 após recarga completa | HOMOLOGADA |
| Edição | Receita passou a R$ 234,56 e centro HOMOLOGACAO FICTICIA | HOMOLOGADA |
| Recebimento | Receita liquidada em 30/11/2026, somente consulta após liquidação | HOMOLOGADA |
| Despesa e pagamento | R$ 34,56 liquidada, somente consulta | HOMOLOGADA |
| Cancelamento | Despesa R$ 10,00 cancelada, preservada no histórico | HOMOLOGADA |
| Filtros | Situação Cancelado e pesquisa CANCELAR retornaram uma linha | HOMOLOGADA |
| Caixa e relatório | Receitas 234,56, despesas 34,56, resultado 200,00; cancelado excluído | HOMOLOGADA |
| Competência e agrupamento OS | Receita na OS e despesa em Sem OS vinculada | HOMOLOGADA |
| Auditoria persistente | Leitura administrativa confirmou sete eventos e os estados anteriores/novos | HOMOLOGADA (interface mais conferência SQL de leitura) |
| PDF financeiro | Ausente na interface original; implementado nesta rodada, testes de arquivo vazio, paginação e Unicode aprovados, extração independente por pdftotext conferiu R$ 234,56 e descrição acentuada | APROVADA EM TESTES AUTOMATIZADOS; download pela interface PENDENTE |
| Drive P64 | Formulário de anexo informa Sem Drive conectado; OS não tem documentos | BLOQUEADA para ensaio Drive até OAuth distinto |
| Excel / CSV reais | Controles disponíveis; downloads ainda não validados | PENDENTE |
| Isolamento A/B financeiro, concorrência e perfis | Necessita sessão P63 e demais perfis | PENDENTE |

Registros fictícios preservados para comparação A/B:
- Receita: abefc28e-3e5a-48c1-b2c3-871833b134a7.
- Despesa liquidada: 5a6b048b-9329-4890-b7cc-93785b97770d.
- Despesa cancelada: 67f05d3f-da11-4765-812e-741800a3593f.

Não excluir estes registros durante os testes; limpeza futura deve manter auditoria e usar fluxo autorizado. Novos testes automatizados: 386 casos, 385 aprovados, 0 reprovados, 1 ignorado (modelo MAPA original). TypeScript e build passaram. Segurança HTTP integral, documentos históricos, OAuth simultâneo, Android e oito fases operacionais não foram homologados por esta etapa. Produção continua sem recomendação de promoção.


## Comparação P63 e correções de sessão/prévia

- HOMOLOGADA pela interface: após login real da P63, financeiro retornou 0 lançamentos e totais zerados, sem os três registros P64. A aba antiga da P64 exibiu somente o aviso A sessão do AgroVoo mudou, com o conteúdo desmontado. Isso comprova a direção P64 para P63 na listagem financeira; não equivale ao teste HTTP de mutação por ID externo.
- HOMOLOGADA com confirmação SQL: receita fictícia P63 de R$ 56,78, ID d9ffe170-6524-4dbc-8f81-52bd19e918ce, pendente. Competência e vencimento efetivamente gravados em 30/11/2026; a tentativa automatizada de alterar datas no formulário não persistiu, portanto datas alternativas/vencidos não foram aprovados nesta rodada.
- REPROVADA na versão anterior: logout no servidor não comunica imediatamente às outras abas. Correção transmite um marcador sem credenciais antes do POST /sair; a guarda oculta o conteúdo no evento storage ou na próxima verificação de 700 ms. Marcador fica fora dos backups e restaurações operacionais; não apaga hectares ou missão. Dois testes comportamentais cobrem evento e recuperação pelo timer. Teste de logout na interface da versão corrigida PENDENTE.
- REPROVADA na versão anterior: iframe de PDF histórico bloqueado. Cabeçalhos globais X-Frame-Options DENY e sandbox impedem o visualizador. Correção autoriza SAMEORIGIN somente em respostas application/pdf de três endpoints autenticados; CSP conserva default-src none, frame-ancestors self, object-src none e base-uri none. Remove sandbox do iframe PDF. Nenhuma política global foi alterada. Reteste funcional no Preview PENDENTE.
- BLOQUEADA: prévia/download do Drive no Preview responde Google Drive não configurado. Metadados Vercel confirmam CLIENT_ID, CLIENT_SECRET e REDIRECT_URI apenas em production, enquanto a chave de criptografia cobre preview e production. Consulta de uma variável sensível retornou apenas metadados, sem valor; não houve exposição ou cópia de segredo. É necessário configurar os três valores diretamente no Vercel para esta branch e revisar redirect URI autorizado antes de testar OAuth P64. Não revogar conexão P63.
- A imagem Mapa_Alameda_04.png apareceu quebrada (naturalWidth=0) por essa falta de configuração; não foi homologada. Cinco arquivos históricos foram listados na OS fictícia P63, mas listagem não comprova download.
- Validação após correções: 390 testes, 389 aprovados, 0 reprovados, 1 ignorado; TypeScript e build aprovados. PDF financeiro continua pendente de download real, embora sua geração esteja aprovada em testes automatizados.

Sem migrations, exclusão de arquivos, mudanças em clientes reais ou promoção produtiva. Isolamento inverso P63 para P64, APIs de escrita com IDs externos e homologação operacional continuam pendentes.


## Retestes publicados do c21077bc

GitHub Actions run 46521872515 aprovado e Vercel dpl_4mP3LfdQkPicD4wLyY9w2HF8aXjC READY. Sem promoção produtiva.

| Funcionalidade | Evidência real | Classificação |
| --- | --- | --- |
| Exportação PDF financeira | Download pela interface P63; pdftotext confirmou receita HOMOLOGACAO CODEX P63 RECEITA 20261130 e R$ 56,78 | HOMOLOGADA |
| Exportação Excel financeira | Download real, aberto com ExcelJS: abas Lançamentos e Resumo, linha P63 com valor numérico 56.78 | HOMOLOGADA |
| Exportação CSV financeira | Download real, descrição P63 e 56,78 presentes | HOMOLOGADA |
| Isolamento das três exportações | Nenhum dos arquivos contém HOMOLOGACAO CODEX P64; regime Previsão de vencimentos incluiu somente receita pendente P63 | HOMOLOGADA na direção P64 para P63 |
| OS externa por URL direta | Sessão P63 tentou abrir a6c3349c-d741-4028-a3e3-fbb548de6474 (P64); interface respondeu OS não encontrada ou inativa | HOMOLOGADA na direção P64 para P63 |
| Prévia PDF histórica Supabase | Documento HOMOLOGACAO-PR206-ANEXO-SEM-VALIDADE.pdf renderizou dentro da página; conteúdo fictício legível em screenshot observado | CORRIGIDA E RETESTADA |
| Download PDF histórico | Arquivo baixado e texto extraído: SEM VALIDADE OFICIAL - NAO ENVIAR e OS-20261123-45737 | HOMOLOGADA |
| Logout entre abas | Sair na aba financeira P63 levou ao login; a aba de documentos exibiu somente A sessão do AgroVoo mudou, removendo conteúdo/PDF | CORRIGIDA E RETESTADA |
| Nova consulta ao PDF após logout | URL interna de documento respondeu Autenticação necessária | HOMOLOGADA sem sessão após saída explícita; não simula expiração natural |

Hashes SHA-256 dos exports reais, todos fictícios:
- PDF, 1624 bytes: 85c14f2220fba104f075a3436165e475e19d3f3a80a9b3d919889c681d3112b0.
- XLSX, 8295 bytes: dad6b3a92aa9dcabd154d0be9361d11d577ceb0d818224d2ac8b29a0b78a7ee7.
- CSV, 268 bytes: 013c2ebad3ee8f522519b23e5ad96bba44c4468d5f1943186d6703fc8a40b9f2.

### Proposta estrutural OAuth — NÃO EXECUTADA

Consulta de índices confirmou apenas PK(id) e unicidade(owner_type, owner_id, provider) em agrodoc_cloud_connections. Não existe unicidade da identidade Google entre empresas; duas autorizações simultâneas podem passar pela consulta de aplicação antes de qualquer gravação. Não houve ensaio OAuth real por ausência de configuração no Preview. A publicação comercial deve aguardar proteção transacional e respectivo teste.

Proposta para revisão e autorização de migration: primeiro consultar duplicidades em (provider, account_subject); após resolver qualquer conflito preservando arquivos, criar índice único parcial para (provider, account_subject) WHERE account_subject IS NOT NULL. Isso acompanha a regra atual da aplicação, que recusa conta vinculada a outro escopo inclusive se desconectada. O callback deve tratar SQLSTATE 23505 como conflito de vínculo e apresentar mensagem segura. A criação de pasta antes do upsert ainda deve ser considerada no plano de falha/compensação. Nenhum índice, RPC ou migration foi criado ou aplicado nesta rodada.

A recomendação continua NÃO promover produção. Pendências bloqueantes: Drive no Preview e OAuth P64; corrida OAuth; leitura/escrita HTTP A/B completa, perfis e expiração natural de sessão. Pendente também o teste inverso P63 para P64 com o registro financeiro e documento histórico agora identificados. Não há percentual geral confiável sem completar a matriz de testes da missão.


## Isolamento inverso com sessão real P64

Sessão de adm@pulveriza64.com.br confirmada pelo painel Pulveriza 64. No financeiro, a listagem completa mostrou exatamente os três registros fictícios P64 (receita liquidada R$ 234,56, despesa liquidada R$ 34,56 e despesa cancelada R$ 10,00). A pesquisa HOMOLOGACAO CODEX P63 retornou zero lançamentos, apesar da existência confirmada da receita P63 de R$ 56,78. Junto da rodada anterior, a listagem financeira está HOMOLOGADA nos dois sentidos.

Com essa sessão P64, foi recarregada diretamente a URL autenticada do PDF histórico P63: /api/dronegestor/documentos?osId=45737de4-38ef-4af0-bdd1-ddd5a8ac6c6d&fileId=6e9ff652-3c63-43aa-8e31-d80d2b8a2d46. O endpoint respondeu ok=false e OS não encontrada ou inativa. Classificação: HOMOLOGADA a negação de leitura do arquivo por empresa externa. Não foi emitido link assinado. Não prova negação de todas as outras APIs nem das mutações financeiras por ID externo.

A tentativa de abrir as ferramentas responsivas nativas retornou a mensagem organizacional DevTools not allowed on this page. O aviso foi fechado sem contorno da política; a verificação das seis resoluções permanece BLOQUEADA nesse navegador. Não foi usado esse resultado como evidência de falha da aplicação.

A configuração OAuth continua sem alteração: as três variáveis Google só existem em production e seus valores sensíveis não são recuperáveis pelo conector. Para prosseguir com o Drive, é necessário preencher valores próprios de Preview com escopo de branch, sem modificar os valores produtivos. O callback de Preview precisa ser autorizado no cliente OAuth Google antes de nova autorização P64. A documentação Vercel consultada informa que somente variáveis de Preview podem ter gitBranch; não foi tentada alteração ambígua em variáveis produtivas.

Proposta estrutural revisável em AGROVOO-OAUTH-UNIQUE-PROPOSAL.sql. Arquivo NÃO EXECUTADO; aplicar requer autorização própria e tratamento do conflito 23505 no callback, antes de considerar a corrida OAuth corrigida. A proteção da aplicação atual não é uma garantia transacional.

## Retomada de 01/12/2026 — sessão real P64, sem novo OAuth

Referência publicada testada: ff48653b0664480754bfff7f7ab165d615c860ef,
deployment dpl_EZzKSEtHTofprbRZuYrFeDMasahV (READY). Login
adm@pulveriza64.com.br confirmado pelo painel "Conectado como Pulveriza 64".
As evidências abaixo são novas; os resultados anteriores permanecem históricos.

| Módulo / funcionalidade | Teste realizado | Resultado | Evidência | Correção / reteste | Pendência / risco |
| --- | --- | --- | --- | --- | --- |
| Drive / identidades | Leitura administrativa sem tokens | HOMOLOGADA no catálogo | Duas conexões connected, duas identidades distintas, duas raízes distintas; zero grupos duplicados em todo catálogo | Sem alteração | Não substitui teste HTTP A/B |
| Drive / PDF P64 | Upload pela interface, prévia renderizada e download | HOMOLOGADA | ID 689f2773-131a-4a36-bd17-f47eb1e6ff1f; 1390 bytes; SHA-256 94c3728361a353048913cd20f1119f24da537511f0fdc1286073db1250ab2e3f igual no original, banco e download | Sem alteração | Escopo cruzado deste novo arquivo pendente |
| Drive / fotografia P64 | Upload e imagem renderizada | HOMOLOGADA | ID dcabc795-4c79-4754-98eb-a82fd11ebdd7; naturalWidth 800, naturalHeight 450; status synced | Sem alteração | Download da imagem e imagens antigas P63 pendentes |
| Drive / vídeo acima de 50 MiB | Upload real em blocos, reprodutor e download | HOMOLOGADA | ID f814da82-edfc-4081-ba6a-6397ff2094e8; 53.477.376 bytes; vídeo readyState 4, 320x180, duração 1s, sem erro; SHA-256 09c49610aedddc72c90a53e9256c3e39689a7cb307bba2cb1f6f4be3749225a2 idêntico no original, banco e download | Sem alteração | Não mede Android; retomada após interrupção real pendente. Amostra MP4 válida com átomo free de preenchimento |
| Mapas / KML e KMZ | Upload pela interface e geometria KMZ; download KMZ idêntico | HOMOLOGADA no Supabase | Dois mapas listados; KMZ 363 bytes, SHA-256 7b8a1a6a26b8a33e65d8f7da39a83c217017f3b7523ddacb2bb312530877ef3c; figura "Geometria do anexo, sem mapa base" | Sem alteração | NÃO homologado no Drive: send() exclui mapa_aplicacao do caminho Drive, usando armazenamento legado. Conectar esse caminho requer preservar consumo no fechamento e relatórios |
| Mapas / KML inválido | Arquivo de texto inválido na categoria Mapa | HOMOLOGADA no Supabase | Mensagem "Mapa inválido. Envie uma foto JPG/PNG/WebP do controle ou um arquivo KML/KMZ válido"; contagem permaneceu 4 | Sem alteração | Rejeição na finalização Drive e KMZ corrompido ainda pendentes |
| OAuth / conflito SQLSTATE 23505 | Callback real importado com provedores e banco simulados | CORRIGIDA E RETESTADA em automação | Seis testes: conflito, erro inesperado, conta externa, troca com histórico, troca de sessão e reconexão | Mensagem segura; sem detalhes SQL e sem evento de sucesso quando gravação falha | Índice produtivo NÃO aplicado; corrida produtiva continua aberta |
| OAuth / índice proposto | Ensaio de duas conexões PostgreSQL independentes preparado para CI | PENDENTE de resultado CI | scripts/qa/agrovoo-oauth-concurrency.py exige PGDATABASE=agrovoo_oauth_ci; verifica espera por lock e apenas um vencedor | Executa proposta SQL apenas em banco descartável | Não confundir resultado do índice proposto com proteção já ativa em produção |
| Vercel / redundância Client ID | Metadados e tentativa reversível de arquivamento por renomeação | BLOQUEADA pelo endpoint | API 400: chave de variável Sensitive não pode ser alterada; configuração permaneceu intacta | Nenhuma variável modificada | Remover somente entrada Preview geral wS8CSGqCq4u0QMo3 por ferramenta com DELETE, preservando branch BbQPfQDDtQK95Xwq, produção e criptografia |
| Validação técnica local | Suíte, TypeScript e build | APROVADA EM TESTES AUTOMATIZADOS | 396 testes, 395 aprovados, zero reprovados, um ignorado; TypeScript exit 0 e build exit 0; prebuild 136 testes Cotações | Seis casos novos OAuth | Build não equivale a homologação funcional |
| Modelo MAPA original | Busca de arquivos versionados | PENDENTE | Encontrada apenas HOMOLOGACAO_MAPA_GERADOR_REAL_MODELO_SINTETICO.xlsx; não usar como oficial | Sem substituição | Localizar arquivo original fora do repositório antes de solicitar ao usuário |

Todos os novos arquivos são fictícios, associados à OS
a6c3349c-d741-4028-a3e3-fbb548de6474. Não excluir históricos nem os registros
fictícios anteriores. Não houve migration, novo Supabase, desconexão Google,
merge ou promoção produtiva.

### Limites e continuidade

A missão geral NÃO está concluída. Continuam pendentes: Drive na P63 e documentos
históricos, acesso cruzado HTTP de todos os recursos e mutações, corrupção genérica,
retomada real, matriz de perfis, oito fases completas, financeiro adicional,
seis resoluções e modelo oficial MAPA. Não recomendar prontidão comercial enquanto
essas verificações e a garantia transacional OAuth estiverem abertas.

Rollback da correção de aplicação: reverter o commit desta rodada e publicar
somente Preview da branch; a proposta de índice permanece sem execução.
Eventuais pastas criadas antes de uma disputa OAuth não devem ser apagadas
automaticamente: podem conter históricos ou ser compartilhadas com tentativa
válida. Conflito não grava conexão nem evento de sucesso. Revisão/limpeza de
pastas órfãs exige procedimento separado com verificação de vínculos.

Publicação definitiva: concluir matriz e retestes no SHA exato, obter autorização
específica do índice e validar novamente o catálogo, revisar configuração OAuth
externa/validade dos refresh tokens, obter autorização de merge/promoção e manter
deployment produtivo anterior como retorno. A configuração financeira permanece
restrita ao Preview de P63/P64.

### Financeiro — datas alternativas reproduzidas nesta sessão

A interface mostrou vencimento 15/11/2026 e competência 31/10/2026 antes do
envio. Ao clicar Salvar, os controles voltaram para 01/12/2026 e a listagem
exibiu esse vencimento. Registro fictício de R$ 1,23:
HOMOLOGACAO FICTICIA P64 DATAS VENCIDAS 20261201. Não excluir.

Correção preparada: nomes nos controles de data, captura onInput e leitura
de FormData antes do render de salvamento; validação de datas no servidor
permanece obrigatória. Classificação: CORRIGIDA EM CÓDIGO, reteste de Preview
PENDENTE. Não classificar datas alternativas como homologadas até confirmar
a persistência. O reenvio do PDF P64 manteve uma linha na interface e uma
linha no catálogo (prevenção de duplicidade sequencial HOMOLOGADA; concorrência
de uploads continua pendente).

## Continuação P63 — 01/12/2026

Sessão real adm@pulveriza63.com.br confirmada na interface do commit b7b2da4.
A imagem histórica Mapa_Alameda_04.png carregou (3509x2480) e foi baixada:
6.255.115 bytes, SHA-256
8a3fa633c99b6ee22ee783fe797555a99ef0f5e96989c3d90fb9df061e897d4c,
idêntico ao catálogo. Classificação: CORRIGIDA E RETESTADA após configuração
das credenciais Preview. Não houve novo OAuth nem desconexão.

| Funcionalidade | Teste | Resultado | Evidência / limites |
| --- | --- | --- | --- |
| Drive isolamento inverso | Sessão P63 abriu URLs diretas dos novos PDF, imagem e vídeo P64 (este com download=1) | HOMOLOGADA para esses três recursos | As três respostas foram ok=false / Arquivo não encontrado |
| Datas financeiras alternativas | Edição de 18a40114-ddde-4d8a-b79d-1f3b202b8233 pela interface publicada b7b2da4 | CORRIGIDA E RETESTADA | SQL confirmou due_date=2026-11-15, competence_date=2026-10-31, amount_cents=123; interface mostrou Vencido |
| Logout entre abas | Sair em nova aba para trocar de P64 a P63 | CORRIGIDA E RETESTADA | Aba financeira anterior desmontou dados e exibiu A sessão do AgroVoo mudou |
| Índice OAuth proposto | CI run 46581693261 / job 142417570125 | APROVADA EM TESTES AUTOMATIZADOS | Espera por lock observada; um vencedor e outro 23505; índice produtivo não aplicado |
| Drive no fluxo operacional | Revisão de pré-voo, conclusão, fechamento e pacote PDF | CORRIGIDA EM CÓDIGO; reteste funcional pendente | Esses consumidores só liam core_logs; passam a unir documentos legados com arquivos Drive synced do mesmo escopo e OS |
| Mapas no Drive | Interface preparada para usar Drive conectado também em mapa_aplicacao | PENDENTE de publicação/reteste | Mantém fallback Supabase quando não conectado; limite de mapas 10 MB e validação de bytes no servidor; não migra históricos |

A nova consulta compartilhada não transforma anexo em autorização SARPAS, não
remove verificações oficiais e não altera a regra de fechamento. Ignora envios
pending/failed e referências sem arquivo confirmado. Erros de banco falham
fechados; somente ausência da tabela opcional permite continuar com legados.
Três testes comportamentais adicionais cobrem escopo A/B, escopo pessoal,
estados e erro do banco. Suíte: 399 casos, 398 aprovados, zero reprovados,
um ignorado. Build/TypeScript e publicação dessa continuação devem ser
confirmados no SHA correspondente antes de considerá-la homologada.


## Perfis restantes — 01/12/2026, modo econômico

Escopo encerrado nesta rodada: gestor operacional, responsável técnico e
administrador global. Piloto Pedro, treinamento, Drive A/B, mapas e financeiro
funcional anteriores não foram repetidos. Referência da interface:
`39f2aa2a3bcc023349783667d044de5aec11c8a8`, Preview
`dpl_F2JTqUg32P8mrYDQeyEuZodj1VgD`, READY confirmado por metadados Vercel.
URL: https://mbalabs-git-feat-agrovoo-h-8ed671-emsgenericosto-3419s-projects.vercel.app

| Perfil existente | Interface e acesso autorizado observado | Bloqueios observados na sessão real |
| --- | --- | --- |
| Gestor: e2e.gestor.dronegestor@example.invalid | Identidade HOMOLOGAÇÃO P63 - Gestor operacional; painel com 3 OS, 3 clientes, 2 propriedades e 2 talhões; grupos de menus expandidos; conferência acessível; equipe e pilotos carregados, Pedro/João listados e vínculo de piloto à OS disponível | Financeiro e administração global ausentes do menu; URL financeira redirecionou ao painel; URL administrativa redirecionou para fora da área; GET /api/dronegestor/financeiro retornou Financeiro restrito à administração da empresa; GET /api/dronegestor/administracao retornou Esta área é exclusiva do gestor do sistema |
| RT: e2e.rt.dronegestor@example.invalid | Identidade E2E RT DroneGestor; painel e menus de gestão; conferência carregada, sem operações finalizadas em dezembro; relatório MAPA abriu com 0 operações aprovadas; configurações carregadas | Páginas financeira e global redirecionaram ao painel; mesmas negações nas duas APIs; GET /api/dronegestor/empresa/usuarios recusou cadastro de funcionários |
| Global: mauriciobarrosaguiar@gmail.com | Login confirmou Admin Master; menus Financeiro e Administração do sistema presentes; tela administrativa listou empresas; seleção da P64 carregou vínculo e administrador já existente; GET /api/dronegestor/administracao retornou ok=true | Financeiro retornou disabled=true fora da allowlist Preview; API de funcionários recusou empresa ativa sem liberação do app; OS P63 45737de4-38ef-4af0-bdd1-ddd5a8ac6c6d e seu PDF histórico foram recusados por escopo, inclusive no GET de documentos |

As contas gestor/RT mantêm tipo global usuario e perfil específico do aplicativo,
confirmados por consulta administrativa somente de leitura. Login das três contas
feito pelo formulário seguro, sem criar credenciais nem alterar permissões.
A conta global Hotmail bloqueada não foi usada ou desbloqueada.

Correção limitada ao achado da tela administrativa: textos exibidos passam de
DroneGestor para AgroVoo e retorno aponta para /apps/agrovoo. Endpoints, catálogo,
papéis e registros existentes preservados. Renderização corrigida validada em
automação; o reteste visual da correção no novo Preview fica separado dos
resultados funcionais acima, obtidos no SHA de referência.

Validação direcionada: TypeScript aprovado (npm run typecheck, exit 0);
96 testes aprovados, zero falhas/ignorados, em nove
arquivos de testes de papéis, páginas, empresa, administração, MAPA, inatividade
e financeiro. Os três novos testes executam handlers reais com sessão/banco
simulados: GET/POST/PATCH financeiro recusados para gestor e RT com perfil do app;
sessão ausente/inativa recusada; super_admin não contorna allowlist Preview.
POST/PATCH e efeitos de escrita são aprovação automatizada, não ensaio HTTP
real de mutação. As APIs GET acima foram observadas no navegador autenticado;
seus códigos HTTP não foram capturados, portanto as mensagens não são usadas
como prova independente de status numérico. Evidência da execução em
`docs/evidencias/agrovoo-perfis-20261201/testes-direcionados.txt`.

Não houve escrita de operações, novos usuários, mudanças de acesso/contrato,
migrations, desconexão Drive, merge ou publicação produtiva. Build completo
não repetido: alteração de aplicação limitada a textos e link; teste de
renderização direcionado executado. Não se declara nova homologação de CRUD,
relatório oficial, OAuth, mobile ou de todos os endpoints por esta matriz.
Próxima pendência de permissões: ensaio HTTP real de mutações negativas, com
captura de status e ausência de efeitos, se for solicitado escopo adicional.
As pendências históricas fora desta matriz continuam como registradas.
Não avançar automaticamente para outra fase.


## Segurança HTTP negativa — 01/12/2026

Continuação exclusiva da PR #210, sem auditoria geral. Reteste da administração
no Preview 423ef54 confirmou Administração do AgroVoo, Voltar ao AgroVoo,
Cadastrar empresa no AgroVoo, Acesso ao AgroVoo e, após selecionar P64,
Salvar acesso ao AgroVoo e Cadastrar administrador no AgroVoo. Nenhum formulário
administrativo foi enviado e nenhum nome cadastrado de empresa foi modificado.

Foi adicionado executor parametrizado em /apps/agrovoo/qa-api, fechado no servidor
para VERCEL_ENV=preview, sessão ativa, app liberado e IDs fictícios P63/P64.
Não contém credenciais, proxy privilegiado ou desvio de autorização: o navegador
faz fetch same-origin nas APIs originais, com a sessão real. Só envia fixtures
fixas; interrompe se receber status menor que 400. Produção recebe notFound.
Os testes cobrem essa guarda; não houve visita a produção para ensaiar mutação.

| Conta / direção | Requisições reais | Resultado |
| --- | --- | --- |
| P63 para P64, caef0d0 | 19 | Todas recusadas; 17 com status esperado, duas criações externas responderam 500 |
| P63 para P64, a3c1fa2 | 2 retestes, somente falhas | Criações de fazenda/OS externas passaram a 404 |
| P64 para P63, a3c1fa2 | 19 | Todas com status esperado |
| Gestor P63, a3c1fa2 | 25 | Todas com status esperado, incluindo financeiro e criação/edição de funcionários proibidos |
| RT P63, a3c1fa2 | 25 | Todas com status esperado |
| Piloto Pedro P63, a3c1fa2 | 34 | Todas com status esperado, incluindo cadastros/OS administrativos, regularização, encerramento e anexo em OS de outro responsável |

124 requisições HTTP reais no total; nenhuma aceita. Os dois erros de classificação
500 foram corrigidos e retestados, sem relaxar o escopo. RegistryRelationNotFound
faz vínculos ausentes/inativos/externos retornarem 404; erros inesperados de
banco continuam 500. Nenhum acesso cruzado de escrita foi confirmado.
Preview corrigido: a3c1fa2ae391b8c5065d8e97bf33d759b71f3b7a,
deployment dpl_3g9ZeSGCzMh8s7c5RVTzQ9PbwFrV READY, sem promoção produtiva.

Cobertura: criação com relacionamento externo, edição/inativação de cliente e
OS, dados complementares de OS, POST multipart de documento, início/reinício/
confirmação/chunk de upload externo, criação financeira com OS externa, edição
e cancelamento financeiro por ID externo; restrições adicionais de papéis.
PATCH/DELETE de documentos e DELETE físico financeiro/arquivo Drive retornaram
405 porque esses métodos não estão implementados. Isso é método indisponível,
não prova de uma regra de autorização por perfil. O cancelamento lógico
financeiro foi testado por PATCH. Não se declara cobertura de todo endpoint,
concorrência, acesso direto a bytes no provedor ou exclusão física implementada.

Antes, após o primeiro lote e depois de todos os lotes: contagens e MD5 do
conteúdo JSONB integral das oito tabelas do escopo P63/P64 permaneceram iguais:
core_logs 84, cloud_files 10, cloud_folders 14, cloud_events 24,
finance_entries 6, finance_audit 11, core_usuarios 6, permissões 6.
Isso confirma ausência de alterações persistidas nessas tabelas durante as
tentativas; não é inspeção independente dos bytes no Google Drive/Supabase.

Evidências em docs/evidencias/agrovoo-api-20261201/: http-results.json registra
conta, SHA, caso, status e resposta HTTP real; before.json e after.json guardam
contagens/hashes; snapshot.sql reproduz a consulta somente de leitura.
A definição de cada requisição está em src/lib/agrovoo-qa-negative-cases.ts.
Validação local: 22 testes direcionados aprovados, zero falhas/ignorados;
TypeScript aprovado. Não repetido build local completo; Vercel compilou apenas
os Previews necessários ao executor e à correção. Etapa encerrada. Não avançar
para OAuth. Sem migrations, novo Supabase, credenciais novas, mudança em dados
reais, desconexão Drive, merge ou publicação produtiva.

## Retomada — uploads interrompidos, 01/12/2026

Estado inicial conferido no GitHub e no checkout limpo: PR #210 aberta, draft,
sem merge; branch feat/agrovoo-homologacao-multiempresa-20261130,
HEAD 348be32fc2aad44d766e8b5b5501392397bac137. O último commit já tratava
invalid_grant e preservação de refresh token rotacionado, mas ainda não tinha
checkpoint nesta matriz. Não foram repetidas as 124 requisições reais anteriores.
Nenhum AGENTS.md encontrado no caminho da aplicação; o AGENTS.md de Cotações
está fora do escopo alterado.

Achado reproduzível em código: o cliente de upload descartava o status HTTP
nos erros e capturava recusas permanentes como falha de transporte. Em particular,
401/403/404/422 durante bloco, consulta de posição ou confirmação podiam disparar
novas confirmações/consultas e ocultar a mensagem original. A correção preserva o
status e interrompe tentativas para erros 4xx, exceto 408/409/429. Estes últimos
continuam no fluxo limitado existente para timeout, estado ainda pendente e
limitação temporária. Nenhum arquivo, vínculo, token ou registro é excluído.

| Camada | Resultado desta retomada |
| --- | --- |
| Automação do cliente | 15 testes aprovados; quatro novos casos percorrem cinco fases cada (20 combinações de 401/403/404/422 em bloco, consulta, duplicado, confirmação e sessão expirada); verificam mensagem original e sequência exata sem reinício posterior |
| Retomada de rede | Teste existente aprovado: resposta perdida após bloco recebido consulta posição e não repete bloco confirmado |
| Renovação de token do HEAD anterior | Seis testes direcionados aprovados, incluindo invalid_grant, indisponibilidade temporária, compare-and-set e rotação; provedor e banco simulados |
| TypeScript | npm run typecheck aprovado, exit 0 |
| Interface desta correção | PENDENTE; Preview abriu /login?next=%2Fapps%2Fagrovoo, sem sessão nesta execução |
| Produção e banco | Nenhuma migration, DML, novo Supabase, autorização Google, mudança de permissões, merge ou promoção produtiva |

Total direcionado: 21 testes, zero falhas, zero ignorados. Build completo e
suíte geral não repetidos. Os resultados automatizados não homologam perda
real de conexão, troca de aparelho, Android ou bytes no provedor.

Próxima ação exata: confirmar o deployment Preview do commit que contém esta
seção; autenticar adm@pulveriza63.com.br no Preview e usar somente uma OS fictícia
já registrada para retestar upload interrompido/retomada. Não provocar revogação
Google ou alterar permissões para produzir um erro. Continuar pelos ensaios
independentes de interface disponíveis, preservando históricos. Fluxo persistente
continua bloqueado nas exigências reais documentadas; não fabricar registro de
aeronave, GPS, inspeção física ou autorização SARPAS. OAuth transacional permanece
sem índice aplicado e fora do escopo desta correção. Homologação geral aberta.


## Google OAuth — 01/12/2026, continuação exclusiva do e20cc9e

| Item | Evidência desta rodada | Classificação |
| --- | --- | --- |
| P63 | Testar conexão respondeu Google Drive acessível, sem reconexão; last_tested_at=2026-12-01T12:46:25.649Z. Access token antes expirava 12:27:41.315Z; depois 13:46:24.432Z; refresh continua presente | RENOVAÇÃO REAL CONFIRMADA, sob demanda |
| P64 | Catálogo connected, identidade e refresh presentes; access token expirava 06:07:05.660Z; last_tested_at=02:50:15.113Z | VALIDADE ATUAL NO GOOGLE PENDENTE: formulário seguro expirou sem sessão confirmada; aba nova voltou ao login |
| Audience Google | console.cloud.google.com/auth/audience mostrou Site Unavailable / Unable to access this site; capability report registrou HTTP 403; uma recarga não resolveu | BLOQUEADO confirmar External/Internal/Personal e Testing/Production |
| Identidade exclusiva | Zero grupos duplicados no catálogo; identidades P63/P64 distintas; callback consulta provider/account_subject antes de pasta e upsert, preserva conta original com histórico e trata 23505 | GUARDA DE APLICAÇÃO CONFIRMADA; garantia transacional ainda PENDENTE |
| Índice proposto | Somente PK e unique(owner_type,owner_id,provider) presentes; docs/AGROVOO-OAUTH-UNIQUE-PROPOSAL.sql continua proposta | NÃO APLICADO; ensaio concorrente descartável anterior preservado, sem repetição |
| Vercel | Client ID Preview geral wS8CSGqCq4u0QMo3 e override da branch BbQPfQDDtQK95Xwq continuam cadastrados; secret/redirect Preview da branch e entradas Production presentes | REDUNDÂNCIA CONFIRMADA POR METADADOS; nenhum valor sensível solicitado ou exposto e nenhuma variável alterada |

O vencimento token_expires_at refere-se ao ACCESS token, não ao refresh token.
Não existe campo persistido com vencimento do refresh, nem evidência suficiente
para calcular uma data exata por empresa. A documentação oficial do Google informa
que projetos External em Testing, solicitando drive.file além de identidade,
recebem refresh tokens com expiração de sete dias a partir do consentimento;
isso é CONDICIONAL, não confirmação do modo deste projeto. Production também
não garante validade ilimitada: revogação e políticas podem invalidar tokens.
Fontes oficiais:
https://developers.google.com/identity/protocols/oauth2
https://support.google.com/cloud/answer/15549945?hl=en

Renovação atual é sob demanda: reutiliza access token quando faltam mais de
90 segundos; caso contrário usa refresh_token. Não há promessa de cron/background.
A gravação revalida ID, proprietário, status connected e refresh anterior; se
o vínculo mudar, rejeita a resposta. Não forçamos revogação, expiração ou rotação
nas conexões reais. O teste P63 atualizou somente credencial de acesso e metadados
de saúde normais da conexão fictícia; nenhuma operação/documento foi alterado.

Falhas demonstradas em testes com provedor/banco simulados: invalid_grant de
refresh devolvia 502 genérico e eventual refresh_token rotacionado era descartado.
Correção 348be32fc2aad44d766e8b5b5501392397bac137 retorna 401 com orientação para
reconectar a conta original, sem apagar/revogar credenciais ou vazar erro bruto,
e salva refresh novo cifrado na mesma atualização com compare-and-set.
Erros temporários continuam 502 e não são classificados como revogação.
Se não vier refresh novo, preserva o anterior. Antes: 4/6 testes novos aprovados,
duas falhas reproduzidas; depois: 12/12 (seis de renovação e seis de callback),
zero falhas/ignorados; TypeScript aprovado. Não repetidos uploads/downloads,
integridade, isolamento, concorrência SQL ou build local completo.
Preview da correção READY: dpl_gTcEkg2LDYT2t4pkY8ssHwsf9XaH. P63 foi observada
antes de sua disponibilidade; tratamentos excepcionais e rotação corrigidos
estão aprovados em automação, não em revogação/rotação reais.

Evidências: docs/evidencias/agrovoo-oauth-20261201/oauth-review.json e
testes-direcionados.txt. Não incluídos tokens, ciphertexts, segredos ou valores
das variáveis. O ensaio SQL anterior não substitui unicidade ativa no banco.

Para fechar a parte bloqueada: autenticar P64 pelo formulário seguro e fornecer
uma captura sem segredos de Google Auth Platform → Audience, no projeto do
client ID utilizado, para identificar tipo e publishing status.
Dependem de autorização própria: aplicar o índice proposto (com nova conferência
de duplicidades e implantação controlada); remover apenas o Client ID Preview
geral redundante, preservando override da branch e Production; qualquer mudança
de modo de publicação/configuração OAuth no Google. Nenhuma dessas ações foi
executada. Sem migrations, desconexão/reautorização, novos usuários, mudanças
em dados operacionais, merge ou promoção produtiva. Etapa encerrada com esses
bloqueios explícitos; não declarar OAuth comercial integralmente homologado.

## Fluxo operacional persistente — 01/12/2026, continuação do ce3a622

Ensaio novo de integração com handlers reais e PGlite em disco, sessão/transporte
injetados, sem rede, migrations ou produção. Referência e evidências sanitizadas
em `docs/AGROVOO-OPERACIONAL-20261201.md` e
`docs/evidencias/agrovoo-operational-20261201/`.

Falha comprovada: preflight recusava identificação fictícia, mas PATCH de início
aceitava o mesmo drone/registro. Corrigida somente essa divergência: início agora
reaproveita a validação existente e retorna 409 sem alterar OS. Teste integrado
novo aprovado e TypeScript aprovado; nenhuma suíte anterior foi repetida.

OS, plano, rascunho e parâmetros recuperados após reabrir a base; consumidores
Drive leram metadados isolados. No ensaio pré-correção, parcial 12/20, retomada,
complementação de 8 ha, 20 ha/200 L e fechamento/pacote PDF persistiram, mas esse
resultado é reprodução, não aprovação do início indevido. Após correção, ensaio
para no bloqueio à identificação fictícia, sem trocar IDs, alterar status para
seguir ou substituir guardas. Continuidade completa/UI/Drive real/MAPA oficial
permanecem não homologados. Não repetido treinamento do piloto. OAuth intacto;
nenhuma nova conexão, RPC, variável, merge ou publicação produtiva.

## Responsividade e estabilidade — 01/12/2026, continuação do 347d5ee

Matriz final local automatizada: administrador/piloto, larguras 360, 390, 768,
1024, 1366 e 1920; dois contextos Chromium reutilizados; 80 verificações,
zero erros e zero requisições de escrita. Componentes e CSS reais, respostas
HTTP/Next adapters de fixture, sem sessão real ou backend conectado. Testados
encaixe/rolagem, menu móvel, formulário de cliente, modal cancelado, tabela,
abas/seletor de OS, offline/online, reload/localStorage e 401 simulado/retomada.

Falha visual comprovada e única correção: cabeçalho do piloto em 360 px
sobrepunha Piloto e Online. Nome visual da conta oculto abaixo de 390 px,
preservado em aria-label. Regressão da matriz com medição passou. Demais
suítes aprovadas, operacional, financeiro e OAuth não repetidos.

Detalhes e limites: docs/AGROVOO-RESPONSIVIDADE-20261201.md; evidências em
agrovoo-responsive-20261201 e agrovoo-responsive-before-fix-20261201 sob
docs/evidencias. Não equivale a Preview autenticado, expiração real de token,
cache/PWA offline, todos os módulos ou aparelho físico. Nenhum banco,
migration, credencial, variável, conexão OAuth, merge ou produção alterados.


## Regressão final — 01/12/2026, referência e5b2c6f

TypeScript e build aprovados. Automação consolidada sem OAuth: 405 aprovados,
zero falhas funcionais pendentes, um ignorado por ausência do modelo MAPA original.
Prebuild: 136 testes Cotações aprovados. Corrigido somente o executor test:agrodoc
para transform-types: strip-only não suportava a rota do teste operacional;
reexecutado apenas esse teste (1/1 aprovado), sem repetir a suíte ampla.
Preview da branch redirecionou para login; sessões administrador/piloto ausentes,
logo 360/1366 px, cabeçalho, navegação e recuperação reais NÃO homologados.
Não repetidos 80 testes visuais, 124 requisições ou OAuth. Sem alterações de banco,
migrations, credenciais ou produção. Impedimentos comerciais e limites detalhados
em docs/AGROVOO-REGRESSAO-FINAL-20261201.md. Sem merge/promoção.


## Homologação funcional no navegador — P63 — 01/12/2026

Rodada real com login seguro de Administrador da empresa P63. Base 082e205,
Preview inicial READY e SHA exato confirmados pelo provedor. Matriz granular em
[AGROVOO-UI-P63-20261201.md](AGROVOO-UI-P63-20261201.md).
CRUD de cliente, criação integrada propriedade/talhão/OS, cancelamento da OS
sem execução, despesa R$1,23 criada/editada/liquidada, relatórios e arquivos
CSV/XLSX/PDF com conteúdo conferido; PDF fictício enviado/baixado com SHA-256
idêntico; imagem histórica carregada; calculadoras e preferências Piloto Pro
comprovados pela UI. Não equivale à homologação integral/comercial do perfil.
Correções exclusivamente textuais comprovadas em Gestão/Histórico/Fichas/Ajuda,
commit 38556b4, deployment dpl_6mWwA7zGtwivwHxfSy5XBFESm9PF READY, SHA confirmado,
quatro telas retestadas no navegador autenticado. Mobile sem controle de viewport,
fluxos sem operações elegíveis e demais ações não exercitadas permanecem
bloqueados/pendentes na matriz. Modelo MAPA informado pela UI, não exportado nem
validado como autêntico; proibição de fabricar documento oficial preservada.
Somente P63, sem outro perfil, SQL, produção, migrations, OAuth, credenciais,
merge ou repetição de suítes/build local; deploy automático somente do Preview.
