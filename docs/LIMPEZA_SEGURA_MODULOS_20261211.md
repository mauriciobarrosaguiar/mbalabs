# Limpeza controlada — oito módulos
Data: 11/12/2026. Autorização: iniciar limpeza, com backup prévio; preservar todos os dados do Supabase.

## Estado e proteção
- Produção/base main: 356ab708584a45c6ba633241ce035e2c0908fc0a.
- Referência de restauração: backup/pre-limpeza-modulos-20261211 (confirmada no mesmo commit). Não é backup independente, não substitui exportação.
- MBA Treinamentos: feat/mba-treinamentos-validacao, checkpoint f60cc93007e78345204b76e294d5246578b668c4; não modificar essa branch.
- Branch de trabalho: chore/limpeza-segura-modulos-20261211. Não mesclar sem validação.
- Notebook offline durante a auditoria; acesso Git direto do ambiente de trabalho indisponível. Backup independente ainda NÃO realizado.
- Nenhum sistema desativado; nenhum arquivo de produto removido; nenhum dado do Supabase alterado.

## Escopo
LavaGestor, BikeComanda, Portal Associativo, LexGestor, MBA Conteúdo IA, MBA Escola, Elshaday Gestão e Google Empresas.
Preservar MBA Labs Core, MBA Cotações (inclusive legado nesta tarefa), AgroVoo/DroneGestor, GeoMap, AgroMix, MBA Treinamentos e os repositórios separados.

## Inventário de dependências (confirmado por inspeção de código)
| Módulo | Áreas próprias identificadas | Dependências/risco |
|---|---|---|
| LavaGestor | apps/lavagestor; src/lib/lavagestor-*; src/lib/actions/lavagestor-*; rotas e assets | Evolution/WhatsApp, checklists, recibos, vínculos/assinatura |
| BikeComanda | public/bikecomanda-static; rotas bikecomanda e bike-comanda; API e componentes | next.config.ts, catálogo, roteamento |
| Portal Associativo | src/app/portal-associativo; API portal-associativo; libs específicas | banco, documentos e armazenamento externo, assinatura |
| LexGestor | src/app/lexgestor; src/lib/lexgestor; componentes | Dropbox, tribunais, assinatura |
| Conteúdo IA | src/app/conteudo-ia; APIs e componente ConteudoIaStudio | auth/resolve, IA |
| MBA Escola | src/app/mba-escola; PWA; componentes; functions/migrations específicas | escola, documentos, permissões e usuários |
| Elshaday | src/app/elshaday; libs elshaday-*; API, PWA, templates | pagamentos, mídia, autenticação específica |
| Google Empresas | src/app/google-empresas; src/lib/google-empresas; API e componentes | OAuth GOOGLE_BUSINESS_* pode recorrer a GOOGLE_CLIENT_* compartilhadas |

Arquivos compartilhados a revisar sem excluir: app-registry.ts, site-config.ts, core-data.ts, proxy.ts, RouteThemeController.tsx, auth/resolve, next.config.ts, landing page, acesso-bloqueado, selecionar-app, package.json e lockfile. Não apagar migrations históricas nem tipos/shared sem prova de dependências.

## Dados e vínculos
Auditoria agregada: LavaGestor 31 objetos (41.064.614 bytes), Elshaday 5 (7.037.227 bytes), Escola 3 (164.717 bytes). Escola ~258 e Elshaday ~65 registros nas tabelas próprias (estimativas). LavaGestor, LexGestor e Portal Associativo têm assinatura ativa no catálogo; Escola tem dois vínculos ativos e um bloqueado; Elshaday tem um ativo. Não assumir que são testes.
Não executar DROP, DELETE, TRUNCATE, remoção de buckets, alteração de credenciais compartilhadas, revogação global ou exclusão de contas.

## Gate A — backup independente obrigatório
No dispositivo autorizado, guardar em diretório privado fora do clone e fora do GitHub. Fazer clone espelho novo em pasta exclusiva, obter todos os refs acessíveis e executar git bundle create com --all. Conferir git bundle verify dentro do clone, SHA-256 do bundle e restauração de teste em diretório temporário. Preservar também branches não mescladas (especialmente AgroVoo, GeoMap, AgroMix e Treinamentos).
Exportar banco do Supabase por método oficial autorizado, preservar schema, dados e metadados de acesso relevantes. Baixar arquivos dos buckets próprios por canal autenticado, conferir quantidades e checksums. Não armazenar tokens, dados pessoais, documentos ou backups no repositório público. Se plano/permissão não permitir exportação, manter os dados e registrar o bloqueio; não continuar com remoção irreversível.
Registrar local privado, data, tamanhos, hashes e teste de restauração; confirmar usuários/assinaturas vinculados antes de desativar.

## Gate B — inventário reproduzível
Executar: node scripts/audit-retired-modules.mjs HEAD
Somente leitura. O relatório enumera blobs associados por nome, referências externas e arquivos compartilhados a proteger. É uma triagem, não prova de independência, nem cálculo de gigabytes faturados. Revisar chamadas por alias, crons, webhooks, OAuth, pacotes e referências indiretas nas branches ativas e deploys.
Também revisar GitHub Actions caches/artifacts e Vercel usage separadamente; apagar código na árvore não reduz automaticamente o histórico Git.

## Gate C — desativação e remoção em preview
Depois de Gate A: começar BikeComanda e Conteúdo IA; depois Google Empresas (sem remover credenciais compartilhadas); depois Portal Associativo, LexGestor e LavaGestor após verificar vínculos; por último Escola e Elshaday. Bloquear rotas específicas, retirar entradas de catálogo, interromper somente automações exclusivas, remover arquivos exclusivos revisados e limpar dependências não utilizadas. Preservar migrations, contas, dados, arquivos e histórico.
Testar build, typecheck, autenticação, rotas públicas e fluxos de Cotações, AgroVoo, GeoMap, AgroMix e Treinamentos nas suas branches apropriadas. Não publicar se algum teste falhar. Integrar a limpeza com as branches ativas antes de promover. Somente após revisão/aprovação, publicar versão enxuta; rollback pelo checkpoint anterior.

## Atualização de escopo — solicitação posterior
O proprietário dispensou cópias adicionais dos oito sistemas e solicitou sua exclusão. A remoção de código foi iniciada nesta branch: 479 arquivos exclusivos retirados nos commits 4d0e0e8, 373c7cf e ae2ae19; mais um componente exclusivo será retirado neste commit. Migrations históricas, funções de privacidade do banco, templates de autenticação existentes, dados, credenciais e integrações compartilhadas permanecem preservados. Não criar novos backups dos módulos. A referência de restauração criada antes da mudança de escopo continua existente; não houve reescrita de histórico. A publicação depende da verificação do CI e dos fluxos preservados. Não alterar o Supabase nesta fase.
