# MBA Treinamentos — fase 1
- Rota pública: `/mba-treinamentos`.
- Validação: `/mba-treinamentos/validar?codigo=MBA-<32 caracteres hexadecimais>`.
- A tela consulta a tabela real pelo código; não há certificados fictícios.
- A consulta é dinâmica, sem cache e sem indexação. O servidor usa a chave já existente apenas no backend.
- `public_name` deve conter somente a informação cuja divulgação ao portador do código foi autorizada (pode ser nome abreviado). Não cadastrar CPF, telefone, e-mail ou documentos na tabela pública de verificação.
- O código é um UUID aleatório formatado. Não usar matrícula sequencial como código de consulta. QR Code só deve ser impresso com URL final confirmada.
- A identidade visual inicial usa um símbolo SVG inspirado na marca aprovada. Substituir pelo PNG original antes da publicação.
- Não anunciar data, valor, vagas ou parceria CAAR sem confirmação.
- SQL proposto em `docs/mba-treinamentos-schema.sql`. Aplicar somente após revisão e teste em ambiente controlado; não aplicar automaticamente no Supabase compartilhado.
- Antes de publicar: build e typecheck; teste em dispositivos 360/390/768/1366; verificar tema global, navegação, formulário vazio, código inválido, inexistente, emitido, revogado, falha de conexão, negação de acesso anônimo direto à tabela e ausência de informações privadas. Configurar limitação de requisições na rota de validação antes da exposição pública.
- Próxima etapa: painel autenticado com autorização de proprietário, cadastro de turmas e alunos, avaliações, emissão/revogação auditável, PDF a partir do modelo aprovado, QR Code e assinatura eletrônica. Nenhuma emissão deve ocorrer sem aprovação real do aluno.

## Fase administrativa
- Painel em `/mba-treinamentos/admin`, usando login do MBA Labs; acesso somente à conta master ativa cujo auth ID corresponda ao `MBA_TRAINING_OWNER_USER_ID` configurado no servidor.
- Cadastro de alunos, agenda de turmas e capacidade, matrículas, frequência/avaliação, emissão e revogação.
- Quatro tabelas isoladas aplicadas ao banco MBA Labs em 11/12/2026. Nenhuma tabela preexistente foi modificada. RLS e ausência de privilégios diretos anon/authenticated verificados.
- RPCs security invoker restritas a service_role. Testes transacionais de capacidade, emissão sem aprovação, código, duplicidade, bloqueio de avaliação após emissão e revogação passaram com rollback.
- `MBA_TRAINING_OWNER_USER_ID` configurado apenas na branch de preview. Configurar produção somente após aprovação.
- PDF A4 frente e verso inicial, com QR Code, **não idêntico ao Canva**. Necessita template definitivo, assinatura autorizada e revisão visual. Exige `MBA_TRAINING_PUBLIC_URL` HTTPS definitiva para não imprimir links de preview.
- Próximos testes: login real, CRUD, fluxo completo via navegador, PDF e QR em dispositivo real, responsividade, limitação de consultas, privacidade e auditoria. Paginação e edição cadastral pendentes.
