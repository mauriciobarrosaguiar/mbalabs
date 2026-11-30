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
