# MBA Agro Drones — fase 1 em homologação

Base 969b02f, PR 242. A migration versionada em docs/mba-treinamentos-20261216-operacao.sql depende do esquema acadêmico e de payment-plan já presentes. Executar uma única vez em transação pelo migrador. A PR não aplica SQL automaticamente.

## Ordem de implantação

1. Conferir a identidade do projeto, permissões de execução das funções, disponibilidade de backup, registros e capacidade atuais. Validar primeiro em banco isolado com o esquema completo e usuários de teste. Não copiar dados pessoais para os testes.
2. Testar dois pagamentos simultâneos para a última vaga em conexões independentes. Conferir lançamento único, bloqueio de acesso direto, vínculos dos colaboradores e preservação de documentos.
3. Na janela de implantação, suspender gravações de treinamentos, aplicar a migration e validar a prévia com o proprietário. A migração classifica as matrículas anteriores como vagas já ocupadas. Conferir saldos anteriores manualmente antes de qualquer cobrança. Não importar entradas contratadas como recebidas.
4. Só promover após validar o fluxo completo, as permissões e os PDFs. Conferir o domínio e liberar gravações. A redação de reserva precisa de revisão jurídica. A cláusula de desistência preexistente não cria retenção automática no caixa.

## Reversão

Antes do commit SQL, abortar a transação em caso de falha. Após o commit, pausar gravações do módulo e reverter o deployment para a versão anterior validada. Revogar EXECUTE de service_role na nova função mba_training_command(uuid,uuid,uuid,text,uuid,jsonb) enquanto a fase ficar desativada. Preservar todas as tabelas, comprovantes, documentos e eventos. Manter a proteção contra alteração de preço após recebimento. A versão anterior conta todas as matrículas, inclusive pendentes e canceladas, e não conhece o caixa. Conferir reservas e saldos antes de reabrir. Não apagar históricos nem restaurar o banco compartilhado sobre operações de outros módulos.

## Testes reproduzíveis

- Na raiz, com @electric-sql/pglite instalado em um prefixo temporário e NODE_PATH apontando para seu node_modules, executar node apps/mba-labs-core/tests/treinamentos-operacao.mjs. O teste usa um esquema mínimo em memória com a função de pagamento do repositório.
- Em apps/mba-labs-core executar node --test tests/treinamentos-*.test.mjs, npm run typecheck, npx eslint src/app/mba-treinamentos/admin e npm run build.
- Em cópia sem credenciais e com build limpo, executar node tests/treinamentos-visual.mjs. O Chrome usa respostas HTTP locais simuladas. Esse teste não valida Auth real.

## Pendências

Homologação Supabase Auth, concorrência real, fluxo de convite e recuperação, histórico de contratos, anexos e devoluções, tabela de taxas e vencimentos por parcela, ficha do aluno, atribuição e lembretes configuráveis, integração de propostas para o comercial, edição da agenda e validação completa de pagamentos. Fases 2 e 3 ainda abertas.
