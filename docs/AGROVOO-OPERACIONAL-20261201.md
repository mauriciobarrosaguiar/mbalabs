# Fluxo operacional persistente — 01/12/2026

Base: PR #210, ce3a622. Estado inicial limpo; ambiente anterior não reteve checkout, recuperado o mesmo head remoto. Um único agente. Sem retomada do treinamento/simulação didática do piloto, sem repetir suítes aprovadas, sem mudanças em OAuth, produção, variáveis, conexões Google ou migrations.

## Método e classificação

Reutilizado o ponto de injeção dos testes de rotas (`registerHooks`, sessão e identidades rt-A/pedro/company-A/cliente-1/fazenda-1/talhao-1/drone-1 dos fixtures existentes). Em vez do banco em memória JavaScript anterior, novo adaptador de testes envia filtros, JSONB, inserts e compare-and-set para PGlite persistente em diretório temporário. Chamados handlers reais de cadastros, planejamento, state, preflight, execução parcial, fechamento e pacote PDF, com suas verificações reais de acesso. A base é fechada/reaberta entre fases para comprovar recuperação de dados gravados.

Sessão/autenticação e transporte Supabase são injetados; isso não é teste HTTP autenticado nem prova de RLS/PostgREST/interface. Fetch externo é bloqueado. Nenhum token/chave é utilizado. A fixture de tabelas é criada apenas na base descartável, sem execução de migration do repositório. Todos os dados/registros regulatórios são explícitos HOMOLOGACAO-SEM-VALIDADE; anexos são somente metadados de teste, nenhum SISANT/SARPAS/receituário oficial foi fabricado. Nenhum fluxo de proteção foi substituído por mock.

## Falha comprovada e correção exclusiva

Na referência ce3a622, preflight devolveu drone.ok=false/ready=false para o drone e registro ANAC HOMOLOGACAO. Entretanto, cadastros PATCH em_execucao aceitou esse mesmo drone/registro. O ensaio prosseguiu na base descartável, reproduzindo persistência parcial, complementação e fechamento, mas esse resultado **não aprova a liberação contínua**, pois o início deveria ter sido negado.

Correção única de aplicação: `cadastros/route.ts` reaproveita `hasNonPlaceholderAnacId` e `isExplicitHomologationPlaceholder`, já usados no preflight, verificando nome/registro da missão e registro do equipamento persistido. A recusa retorna 409, preservando a OS. Não foi criado modo QA que libere o bloqueio, não foram trocados identificadores para parecer oficiais e não foram relaxados critérios de segurança.

Após a correção, o teste exige ready=false, HTTP 409 no início e igualdade integral da OS antes/depois; exige zero operação finalizada e recusa do pacote PDF com 409. A partir dessa barreira o ensaio atual para: **não houve manipulação de status para seguir adiante**.

## Oito etapas e limites

| Etapa | Evidência nesta missão | Classificação |
| --- | --- | --- |
| 1. OS | API cria aberta, atribui piloto ativo da própria empresa e persiste relações | Aprovada em automação SQL descartável |
| 2. Planejamento | RT salva plano; após fechar/reabrir base, GET recupera 10 L/ha e capacidade 40 L | Aprovada em automação SQL descartável |
| 3. Documentação | Consumidor real lê categorias do catálogo Drive synced desta OS; anexos não criam autorização SARPAS por si | Integração de metadados aprovada, provedor real não testado |
| 4. Segurança no local | Clima, risco e coordenadas simulados persistem em state | Persistência aprovada; sem prova de medição/GPS físico |
| 5. Equipamento/calibração | Parâmetros/checklist/calibração salvos; identificação fictícia corretamente impede início após correção | Persistência aprovada; liberação real bloqueada |
| 6. Preparo da calda | Plano persistido: 20 ha, 10 L/ha, tanque 40 L; dados recuperados nas rotas | Persistência dos parâmetros aprovada; sem preparo físico |
| 7. Aplicação | Antes da correção: parcial 12/20, 8 restantes, recuperação após reabrir, nova conferência e complementação até 20 ha/200 L, cinco cargas de 4 ha/40 L preservadas | Reprodução descartável pré-correção; continuidade no código corrigido bloqueada pela identificação fictícia, não homologada integralmente |
| 8. Pós-operação | Antes da correção: campo_concluido, fechamento pelo RT para concluida, reabertura confirma estado e pacote PDF real gerado em memória | Reprodução descartável pré-correção; no código corrigido exige campo sincronizado, pacote nega com 409; não homologada integralmente |

A cobertura anterior de parcial/complementação não foi repetida como suíte; o ensaio novo compôs as rotas para observar sua integração. Resultados pré-correção são preservados como reprodução, não como aprovação comercial. Nenhum pacote PDF gerado no ensaio foi publicado, anexado à OS real ou usado como documento oficial. Exportação MAPA no modelo oficial e protocolo continuam pendentes; não foi fabricado modelo/documento para aprová-los.

## Testes direcionados e evidências

`node --experimental-transform-types --test tests/dronegestor-operational-persistence.test.mjs`: 1 cenário integrado aprovado após a correção. Usa transformação TypeScript porque a rota PDF existente contém parameter properties; strip-only não executa essa rota. `npm run typecheck --workspace=mba-labs-core`: aprovado. Suíte geral/build, 15 testes OAuth, concorrência OAuth e treinamento do piloto não repetidos.

- `docs/evidencias/agrovoo-operational-20261201/reproduction-before-fix.json`: sequência pré-correção, explicitamente marcada como reprodução da falha de início.
- `docs/evidencias/agrovoo-operational-20261201/operational-results.json`: cenário após correção; oito etapas classificadas e barreira preservada.
- Banco temporário removido ao final; nenhum artefato contém credenciais ou dados externos.

## Preview e continuidade

Esta execução não autentica nem escreve no Preview que compartilha dados com ambientes existentes. Não se declara homologação pela interface publicada, upload/download real Drive, recuperação real entre aparelhos, autorização física/oficial ou ciclo comercial completo. A nova RPC OAuth segue proposta conforme checkpoint anterior; não foi provisionada, chamada, contornada ou substituída nesta missão. Não foi observado novo bloqueio de Preview causado por ela, pois não houve tentativa de nova conexão OAuth.

Próximo passo comprovadamente pendente: validar o ciclo contínuo com documentos/identificação e autorizações legítimos em ambiente autorizado e isolado, preservando o bloqueio a placeholders. Publicação do código desta correção depende da autorização apropriada; sem merge ou promoção produtiva nesta missão. As propostas de função/índice OAuth e a sequência de implantação anterior permanecem intactas e fora deste escopo.
