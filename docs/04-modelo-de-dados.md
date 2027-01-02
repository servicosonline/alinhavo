# 04 · Modelo de dados (Supabase)

Rascunho para orientar a Fase 0. Toda tabela de negócio tem `org_id`, `created_at`, `updated_at` e RLS ativa.

## Organização e acesso

| Tabela | Campos principais |
|---|---|
| `orgs` | id, nome, plano |
| `org_members` | org_id, user_id, papel (`owner`, `admin`, `modelista`, `estilista`, `leitura`), acessos que fogem do papel (`access`) |
| `invites` | org_id, e-mail, papel, acessos (`access`), token, expira_em |

**Implementado** em `supabase/migrations/20261113000000_orgs_membros_convites.sql`:

- Leitura: `private.is_org_member(org_id)`. Escrita: `private.has_org_role(org_id, papéis)`. As duas são `security definer`, o que evita recursão nas políticas de `org_members`.
- Criar organização: só via `create_org(nome)`, que torna quem chamou o owner.
- Entrar numa organização: só via `accept_invite(token)`, com o mesmo e-mail do convite, dentro da validade (máximo 30 dias) e uma única vez.
- Admin gerencia a equipe, mas não cria owner nem mexe no owner. Uma organização nunca fica sem owner (trigger).
- Lista da equipe com e-mail: `org_team(org_id)` (migração `20261113010000_equipe_com_email.sql`), que só responde a membros da organização.
- O cliente só escreve colunas liberadas (`orgs.name`, `org_members.role`, campos do convite); o plano e o token são do servidor.

| Papel | Vê a org | Edita a org | Convida | Muda papéis | Apaga a org |
|---|---|---|---|---|---|
| owner | sim | sim | sim | todos | sim |
| admin | sim | sim | sim | menos owner | não |
| modelista, estilista, leitura | sim | não | não | não | não |

**Acessos por pessoa** (Fase 18.1, migração `20261223125000_acessos_por_pessoa.sql`, testes em `tests-pglite/acessos.test.ts`; o acesso `valores` entrou em `20261231110000_acesso_ver_valores.sql`, testes em `valores.test.ts`). O papel dá o mínimo e o padrão; `access` guarda só a diferença (`{}` = igual ao papel):

| Acesso (chave) | owner, admin | modelista | estilista | leitura | Função |
|---|---|---|---|---|---|
| `moldes` | mínimo | mínimo | bloqueado | bloqueado | `private.can_edit_patterns` |
| `colecao` | mínimo | ligado | mínimo | bloqueado | `private.can_edit_products` |
| `aprovacao` | mínimo | ligado | desligado | bloqueado | `private.can_request_approval` |
| `encaixe` | mínimo | ligado | desligado | bloqueado | `private.can_nest` |
| `producao` (pede `colecao`) | mínimo | ligado | ligado | bloqueado | `private.can_manage_production`, `can_manage_contractors`; o romaneio pede este acesso com `can_edit_products` (o plano Estilista também tem romaneio) |
| `valores` | mínimo | ligado | ligado | desligado | `private.can_see_values`, nas funções de leitura abaixo |
| `pagamentos` (pede `producao` e `valores`) | mínimo | desligado | desligado | bloqueado | `private.can_pay_contractors` |

- A regra está em `private.access_rule` e, igual, em `apps/web/src/lib/member-access.ts`. Quem confere é `private.has_access(org, acesso)`; o plano vale por cima.
- Escrever: no convite, o gatilho confere e recusa o que o papel não permite; na equipe, só por `set_member_access(org, pessoa, papel, acessos, pode_criar_orgs)` (dono e admin). Trocar o papel limpa os acessos. `accept_invite` copia, descartando o que a regra não permite mais.
- Os assentos da cobrança seguem só o papel. Toda mudança vai para a atividade (`acessos_mudaram`).
- `valores` é o único opcional de Só leitura. Quem já estava na equipe com esse papel ficou com ele ligado. Se o papel não muda e o pedido de `set_member_access` não traz `valores`, fica como estava: a tela que o mostrar manda sempre `true` ou `false`.
- **Funções de leitura dos valores** (sem o acesso, voltam vazias; o plano não entra): `fabric_values`, `trim_values`, `product_values`, `collection_values`, `org_values`, `roi_values` e `subcontract_lot_values`. Contato, documento e observações das facções pedem `producao`: `contractor_details` e `subcontract_lot_contacts`.
- **Leitura por coluna** (migração `20261231180000_valores_pelas_funcoes.sql`, testes em `leitura-por-coluna.test.ts`): em `fabrics`, `product_trims`, `products`, `collections`, `orgs`, `roi_settings`, `tech_packs`, `product_subcontract_lots` e `contractors`, o app lê as colunas liberadas uma a uma, e o visitante sem login, nenhuma. Os valores e os dados da ficha vêm das funções acima e das de baixo. Coluna nova nessas tabelas precisa do próprio `grant select (coluna)`, senão a consulta que a pede falha.
- **Ficha:** `tech_pack_data(org, ids)` e `tech_pack_summaries(org, produtos)` (a última de cada produto, só o que o custo e a grade usam) servem a todo membro; sem `valores`, vêm com `values_hidden` e sem os valores. **Todo valor em reais dentro da ficha tem `Cents` no nome do campo.** `tech_pack_sketch` dá só o desenho e `products_laundry` diz se o produto passa pela lavanderia.
- **Escrever valores pede `valores`:** gatilhos `*_values_write` em tecidos, aviamentos, produtos, coleções e remessas recusam a coluna de quem não o tem (o formulário omite o campo). Gerar a ficha (`create_tech_pack`) e ler ou criar o link da facção também pedem. O lacre da piloto não pede.
- `inherit_product_box(produto, origem)` copia custos e aviamentos de um modelo da organização, para quem edita produtos. `save_roi_settings(...)` grava "Como era antes" (dono e admin).
- Onde as seções abaixo dizem "quem edita moldes" ou "quem edita produtos" para encaixe, aprovação, produção e pagamentos, vale esta tabela.

### Login de IA (Fase 19, etapa A)

Um token com `client_id` vem de um aplicativo de IA (OAuth do Supabase). Para ele:

- **Sem a chave do conector** no cabeçalho `x-conector-chave`, nada passa. O banco guarda só o hash, em `private.ai_connector_keys`; sem nenhuma chave cadastrada, nenhum conector funciona.
- **Com a chave**, lê as tabelas liberadas, sempre com as regras da pessoa. Ficam de fora `contractors`, `product_subcontract_lots`, `contractor_payments` (fechada em `20270102110000_ia_sem_pagamentos_das_faccoes.sql`; antes era liberada sem uso), `approvals`, links, convites, perfis, manequins salvos, chaves de API, cobrança, suporte e atividade.
- **Não grava direto em tabela, não abre arquivo e não tem poder de superadmin.**

São duas camadas: as políticas restritivas `ia_*` (`private.ai_guard`) em toda tabela e em `storage.objects`, e `public.check_api_request`, que a API chama antes de cada pedido e só deixa chamar as funções de `private.ai_functions()`. O login do app não tem `client_id` e não muda.

**O conector** (migração `20261224120000_conector_de_ia.sql`, testes em `tests-pglite/conector-ia.test.ts`):

- `orgs.ai_connector_enabled`: desligado por padrão; só o dono muda, por `set_ai_connector` (vai para a atividade). Ligar pede o plano Confecção.
- `ai_tool_start(org, ferramenta)`: o começo de cada pedido. Recusa Só leitura, conector desligado, outro plano e quem não é da organização; limita a 30 pedidos por minuto e 500 em 24 horas **por pessoa**, somando organizações e IAs; e registra em `ai_connector_calls` quem, por qual aplicativo, qual consulta e quando. Nunca a pergunta nem a resposta. Dono e admin leem.
- **Corte na hora:** `private.ai_connector()` também exige a permissão viva da pessoa em `auth.oauth_consents` (tabela do Supabase). Desligou em Minha conta, o mesmo token para de valer.
- **Nova autorização quando a lista muda** (migração `20270101120000_nova_autorizacao_da_ia.sql`, testes em `tests-pglite/nova-autorizacao-ia.test.ts`): `private.ai_permissions` guarda o que a tela de permissão mostra, uma linha por versão, e vale a maior. `private.ai_permission_accepts` guarda quem aceitou qual versão, por aplicativo. Sem o aceite da versão de agora, `private.ai_connector()` recusa com o código `IA001`, em toda leitura, em `check_api_request` e em `ai_tool_start`. Pelo app, só as funções `ai_permission` (a lista), `accept_ai_permission` (só a versão de agora) e `my_outdated_ai_apps` (as IAs da pessoa que pararam); um login de IA não chama nenhuma.
- **Simular o custo da peça** (migração `20270102100000_conector_simular_custo.sql`, testes em `tests-pglite/simular-custo-ia.test.ts`): `ai_piece_cost_inputs(org, produto)` é a única porta por onde um login de IA lê valor em reais. Devolve só os valores de um produto: preço do metro do tecido, aviamentos, costura, lavanderia, tetos, preço-alvo, o custo-minuto (só se a costura não tem valor) e, da última ficha, o consumo em metros. Confere o conector, a organização, o plano e o acesso "Ver valores" **antes** de olhar o produto, então a recusa é a mesma com ou sem preço cadastrado; sem o produto, só confere. As `*_values` e `tech_pack_*` continuam vazias para a IA, porque devolvem a organização inteira, remessas e Resultados. O login do app não a usa. A lista da permissão passou para a versão 2.
- **Remessas da facção** (migração `20270102130000_conector_remessas_da_faccao.sql`, testes em `tests-pglite/remessas-ia.test.ts`): `ai_contractor_lots(org)` é a única porta por onde um login de IA vê as facções. `contractors`, `product_subcontract_lots` e `contractor_payments` continuam fechadas para ele. Devolve o nome e a situação de todas as facções e só as remessas abertas (`enviado` e `parcial`): romaneio, produto, OP, cor, datas, peças e, em campos separados, o conferido (`returned_*`, `lost_qty`) e o que a facção informou (`received_quantities`, `declared_*`). Nunca contato, documento, observação, link, valor por peça, % da 2ª escolha nem pagamento. Confere o conector, a organização, o papel e o plano; não pede "Produção e facções" nem "Ver valores", porque a tela mostra as remessas a todo membro. O login do app não a usa. A lista da permissão passou para a versão 3.

## Conta, plano e atividade

**Implementado** em `20261115110000_conta_e_trial.sql` e `20261115120000_registro_atividade.sql` (testes em `tests-pglite/conta-trial.test.ts` e `atividade.test.ts`):

| Tabela | Campos principais |
|---|---|
| `profiles` | user_id, nome, sobrenome, tipo e número do documento (CPF/CNPJ sem pontuação, letras do CNPJ em maiúsculas), foto, boas-vindas vistas, primeiros passos fechados |
| `org_subscriptions` | org_id, plano (ids de `apps/web/src/lib/plans.ts`), status (`trial`, `ativa`, `vencida`, `cancelada`, `cortesia`), fim do teste, usuários |
| `billing_events` | id do aviso no Stripe, org_id (null = sem organização nossa), assinatura, resultado, quando. Sem leitura pelo app |
| `org_billing_details` | org_id, país, nome ou razão social, CPF/CNPJ, endereço (dados da nota) |
| `billing_founders` | vagas do preço fundador: número (1 a 10), org_id, desde e até quando (12 meses), teste ou real. Preenchida por gatilho no primeiro pagamento; o dono lê a sua por `billing_founder` |
| `billing_invoices` | cobrança paga no Stripe (id da fatura, org_id, valor, moeda, dia, teste ou real), cópia dos dados da nota e, depois, série, número e dia da nota fiscal ou o motivo de não ter. Só o dono da plataforma lê, por `platform_invoices` |
| `billing_pix_payments` | ano pago no Pix ou assentos a mais (id do pagamento no Stripe, org_id, plano, assentos, primeiro e último dia, valor, pago ou devolvido, teste ou real). Só a `stripe-webhook` grava; o dono vê os trechos pagos por `billing_pix` |
| `billing_pix_reminders` | avisos de vencimento já mandados (30, 7 e 1 dia), para não repetir. Sem leitura pelo app |
| `referral_rewards` | crédito de indicação da pessoa: lado, tipo e valor, número de mensalidades, `pendente` → `aplicado` ou `cancelado`, fim da espera, teto do dia, organização e fatura que o fizeram nascer, teste ou real (`referral_id` vazio só no de teste) |
| `referral_uses` | desconto lançado numa fatura do Stripe: fatura, crédito, org_id, assinatura, mensalidades, centavos, `reservado` → `usado` ou `solto`. Sem leitura pelo app; a pessoa vê o resumo por `my_referral_credits` |
| `org_checkouts` | org_id, a página de pagamento aberta agora. Sem leitura pelo app |
| `activity_log` | org_id, user_id (null = cliente sem conta), ação, entidade, id, meta (sem dado pessoal), quando |

- **Convite sem login** (migração `20261223110000_convite_com_email.sql`, testes em `convite-publico.test.ts`): `public_invite(token)` devolve organização, e-mail, papel e se já existe conta, só do convite aberto; usado ou vencido devolve só o estado. Aceitar continua só por `accept_invite`, logado.
- **Perfil:** só a própria pessoa lê e escreve. CPF e CNPJ conferidos pelo dígito verificador (`private.valid_cpf`, `private.valid_cnpj`; o CNPJ com letras vale desde `20261222120000_cnpj_com_letras.sql`). Dado pessoal (LGPD): não vai para a equipe nem para o registro.
- **Plano:** toda organização nova nasce em teste de 15 dias (gatilho `orgs_trial`; as que já existiam viraram `cortesia`). Ninguém escreve pelo app; membros leem. `org_plan_status(org)` devolve o status de agora (teste vencido, ou pagamento atrasado além da tolerância = `vencida`) e os dias que faltam. O plano bloqueia desde 17/11/2026 (`private.org_plan`, `private.plan_allows`; teste vencido ou cancelado = Grátis; ver a migração `20261117040000_bloqueio_por_plano.sql`). Ler nunca é bloqueado.
- **Assinatura** (migrações `20261222100000_assinatura.sql` e `20261222110000_assinar.sql`, testes em `edge-stripe.test.ts` e `assinar.test.ts`): `org_subscriptions` guarda também assentos Estilista (`seats` = cheios), ciclo, moeda, fim do período, cancelamento marcado e os ids do Stripe (`provider_*`, que o app não lê). Só `apply_billing_subscription` (chave de serviço) muda o plano: cada aviso vale uma vez, leitura mais velha não vale, cortesia nunca muda e a segunda assinatura viva não substitui a primeira. Os dados da nota são só do dono (`save_billing_details`); `begin_checkout` recusa sem eles, fora do Brasil, na cortesia e com plano ativo. Organização com assinatura viva não se apaga.
- **Vida da assinatura** (Fase 16.3, migração `20261223100000_vida_da_assinatura.sql`, testes em `vida-assinatura.test.ts`): `past_due_since` guarda o primeiro atraso; com 15 dias (`private.payment_grace`) o status de agora vira `vencida` e vale o Grátis, até o pagamento entrar. O **status de agora** sai sempre de `private.subscription_status_now`. `org_plan_status` devolve também `payment_due_at` (fim da tolerância) e o ciclo. `claim_seat_syncs`/`finish_seat_sync` (chave de serviço) entregam à função `stripe-assentos` as assinaturas em dia cujos assentos não batem com a equipe (`private.team_seats`). `billing_account` devolve os ids do Stripe só ao dono.
- **Medidas da piloto** (migração `20261218100000_medidas_peca_pronta.sql`, testes em `medidas-piloto.test.ts`): `products.pilot_measurements`, `{ size, washed, values }` em mm, um tamanho só, conferido por `private.valid_pilot_measurements`; quem edita produtos grava, e o lacre da piloto trava.
- **Lacre com ficha e motivos** (Fase 13.3, migração `20261219100000_lacre_com_ficha_e_motivos.sql`, testes em `lacre-ficha-motivos.test.ts`): `product_seals` ganhou `pattern_version` (a versão do molde no lacre), e `tech_pack_id` entra depois, uma vez, por `attach_seal_tech_pack(produto, ficha)`. `seal_product(produto, medidas_fora, motivo)` recusa a lista de medidas fora da tolerância sem o motivo. `process_overrides` (org_id, kind, product_id, order_id, reason, details, created_by, created_at): registro único de exceções, imutável, lido por todo membro e gravado só pelas funções. Quem compara a piloto com o molde é o servidor do app; o banco confia na lista que recebe dele.
- **Trava da piloto** (Fase 13.4, migração `20261219110000_trava_da_piloto.sql`, testes em `trava-piloto.test.ts`): `process_overrides` ganhou os tipos `producao_sem_piloto` e `op_sem_piloto` (`details`: `falta` e, na OP, `numero`). Os gatilhos `products_trava_piloto` e `production_orders_trava_piloto` recusam, sem motivo, produto próprio que entra em `producao` e OP nova com a piloto não lacrada. O motivo só chega por `set_product_status(produto, status, motivo)` e `create_production_order(...)`, que rodam com a permissão de quem chama. Isentos: `private_label`, o que já estava em produção e gravação sem pessoa logada. **Desde a 14.7** (`20261221100000_status_com_op.sql`), `create_production_order` também passa o produto para `producao` quando ele ainda não está, no mesmo pedido e com o motivo ainda valendo: o motivo dado na OP serve para os dois e cada ação ganha a sua linha (`op_sem_piloto` e `producao_sem_piloto`). O insert direto em `production_orders` não muda o status.
- **Rolo estreito** (Fase 13.5, migração `20261219120000_rolo_estreito.sql`, testes em `rolo-estreito.test.ts`): `process_overrides` ganhou o tipo `rolo_estreito` (`details`: `numero` da OP, `partida`, `rolo_mm`, `risco`, `risco_mm`, `metros`), gravado só por `confirm_roll_usage`. Ver "Estoque de rolos".
- **Capa e prazo** (migração `20261115130000_capa_prazo_limite_ia.sql`, testes em `capa-prazo.test.ts`): `orgs.thumbnail_path` (só aponta para `<org_id>/…` no bucket público `org-capas`; só dono e admin enviam e trocam) e `products.due_on` (data de entrega; quem edita produtos define). A mesma migração baixou o limite de IA para 50 textos + 10 fotos por organização por mês.
- **Acompanhamento da cliente** (`20261115200000_acompanhamento.sql`, testes em `acompanhamento.test.ts`): `tracking_links` (org_id, produto ou coleção, token, o que mostrar em `show`, validade, cancelado, última abertura). Só por `create_tracking_link` e `revoke_tracking_link` (quem edita produtos; até 50 ativos por organização); leitura sem conta só por `public_tracking(token)`, que só inclui o que foi marcado; `touch_tracking` marca a abertura.
- **Resultados** (`20261115210000_resultados.sql`): `roi_settings` (uma por organização: pilotos, tecido, preço do metro, horas e valor da hora de antes, tecido do mês, aproveitamento e a meta, em mm e centavos; o tecido do mês só entra na economia prevista de quem não usa OP) e `roi_months` (pilotos cortados por mês, sempre no dia 1). Dono e admin escrevem; membros leem.
- **Limite de IA por cliente** (`20261115250000_ia_por_cliente.sql`, testes em `ia-limite.test.ts`): `ai_limit_overrides` (org_id, tipo, limite do mês). Sem linha, vale o padrão. Ninguém lê nem escreve direto: `platform_set_ai_limit` (só o dono da plataforma; null volta ao padrão; vai para a auditoria), `ai_limit_for(org, tipo)` para membros e `platform_ai_usage(org)` para o superadmin (uso do mês, erros, Claude × OpenAI pelo nome do modelo, tokens). `reserve_ai_generation` usa `private.ai_org_limit`.
- **Suporte** (`20261115240000_suporte.sql`, testes em `suporte.test.ts`): `support_threads` (pessoa, organização de onde pediu — só se for membro —, assunto, status `aberta` → `respondida` → `fechada`) e `support_messages` (corpo, `from_admin`). Quem pediu e o superadmin leem (o Realtime entrega só a eles); ninguém escreve direto: `open_support_thread` (avisa os admins no sino), `send_support_message` (resposta do suporte vira `respondida` e avisa o cliente; o cliente responde e volta a `aberta`; escrever reabre a fechada), `close_support_thread`, e a caixa `platform_support_threads(status)`. Até 30 mensagens por pessoa por hora.
- **Atividade:** os gatilhos gravam molde criado, versão salva, coleção e produto criados, mudança de status do produto, aprovação pedida e decidida, risco salvo, ficha gerada, entrada, saída e troca de papel na equipe, convite. Eventos de tela por `log_event(org, ação)` (lista fechada, até 30 por pessoa por minuto). Ninguém escreve direto; dono e admin leem a própria organização. `onboarding_progress()` responde o que a pessoa já fez para os primeiros passos.

## Medidas e manequins

| Tabela | Campos principais |
|---|---|
| `clients` | org_id, nome (o cliente da confecção, opcional) |
| `size_charts` | org_id, client_id?, nome, unidade, template? (tabela pronta de onde partiu, id em `lib/size-chart-templates.ts`; só na criação) |
| `sizes` | size_chart_id, rótulo (P, M, 38…), ordem, base (bool) |
| `measurements` | size_id, medida (busto, cintura…), valor_mm, `estimated` (saiu de "Estender a tabela" e ninguém mediu; digitar um valor tira a marca, por gatilho). Os tamanhos estimados entram por `extend_size_chart(tabela, último tamanho, tamanhos)`: de 1 a 6 no fim da tabela, tudo ou nada, recusa se a tabela mudou, e vai para `activity_log` como `tabela_estendida` |
| `avatars` | org_id, size_id, parâmetros do corpo (jsonb), arquivo no Storage |
| `body_presets` | org_id, nome (único na organização), `measurements` (as 15 medidas do corpo em mm), `conditions` (gestante, membro cortado, salto), `estimated` (as medidas que eram estimativa ao salvar). Manequim salvo na Prova: todo membro lê, quem edita moldes cria, atualiza e apaga; até 100 por organização (gatilho, erro 54000). Ainda não liga a `clients` (sem tela de clientes) |

## Coleção e produto

| Tabela | Campos principais |
|---|---|
| `collections` | org_id, nome, temporada, início, lançamento |
| `milestones` | collection_id, etapa, prazo, responsável, concluído_em |
| `products` | org_id, collection_id, referência, nome, status, size_chart_id |
| `tech_packs` | product_id, dados (jsonb, formato 1; fichas novas levam o texto técnico e o desenho técnico plano, campos opcionais), versão |
| `comments` | org_id, alvo (produto/prova), autor, texto |
| `product_status_events` | org_id, product_id, status, entered_at, backfilled. Só o banco escreve (gatilho em `products`); `production_stage_times(org)` dá média e mediana por estágio e da ideia à produção, para o dono (e o superadmin) |

Superadmin da plataforma: `platform_admins` (user_id). Ninguém lê nem escreve pelo app; entra por SQL (ver `07-deploy.md`). `am_platform_admin()` diz à tela se mostra `/painel/admin`; `platform_orgs()` lista as organizações.

## Molde

| Tabela | Campos principais |
|---|---|
| `patterns` | org_id, product_id, nome, versão atual |
| `pattern_versions` | pattern_id, número, documento (jsonb), autor, origem (`editor`, `prova`, `scan`), mensagem |

O documento do molde guarda: partes, pontos, curvas, piques, fio, regras de gradação por ponto, costuras (pares de arestas), margem por aresta.

**Implementado** (sem `product_id` por enquanto: produtos chegam na Fase 3) em `supabase/migrations/20261114000000_medidas_e_moldes.sql`:

- Tabelas `clients`, `size_charts`, `sizes`, `measurements`, `patterns`, `pattern_versions`.
- Leitura para qualquer membro; escrita para owner, admin e modelista (`private.can_edit_patterns`); apagar molde só owner e admin.
- `patterns.is_base` (Fase 12.13): molde da biblioteca de bases, que aparece no "Começar de". Marca quem edita moldes, nos planos com mais de um molde; desmarcar vale em qualquer plano. Vai para `activity_log` (`molde_base`, `molde_base_desfeita`).
- **Vínculos com `org_id`**: as chaves estrangeiras entre essas tabelas são compostas `(id, org_id)`. Nem quem participa de duas organizações consegue ligar o tamanho de uma à tabela da outra.
- **Um tamanho base por tabela** (índice único parcial); troque com `set_base_size(size_id)`.
- **Versões imutáveis**: só nascem por `save_pattern_version(molde, documento, origem, versão_esperada, mensagem, ajustes_resolvidos)`, que numera 1, 2, 3… e recusa salvar se outra pessoa salvou antes (`versão_esperada` desatualizada). O último parâmetro é opcional (ver "Ajustes da prova"). Nem o dono do banco altera uma versão (trigger).
- O documento precisa ter `schema` 1 a 9 (do 2 em diante, com `seams`; no 9, cada imagem fica uma vez em `images`), `unit` "mm", `sizes` e `pieces`, e menos de 2 MB. A validação completa (`validatePattern`) roda no app antes de salvar.
- Medidas em mm, positivas e com nome em minúsculas, únicas por tamanho.

## Tecido e prova

Tecido (`fabrics`): além de largura, gramatura e preço, o comportamento na Prova (`preset`, um dos 12 da biblioteca) e o ajuste da confecção: `stretch_pct`, `drape` (1–5), `thickness_mm` (até 2,5), `texture` (foto, data URL) e `texture_cm` (largura real da foto). Teste da régua (fase E de `docs/10`, as cinco colunas juntas ou nenhuma): `ruler_overhang_mm`, `ruler_drop_warp_mm`, `ruler_drop_weft_mm`, `ruler_measured_on` e `bending_length_mm` (5–80), o comprimento de flexão que a Prova usa no lugar de `drape`. Para o Encaixe (Fase 12.17): `rapport_warp_mm` e `rapport_weft_mm` (repetição da listra ou do xadrez no fio e na trama, 2–1000), `selvage_mm` (ourela de cada lado, fora da largura útil) e `tubular`; `width_mm` é sempre a largura útil do tecido **aberto**, também na malha em tubo.

| Tabela | Campos principais |
|---|---|
| `fabrics` | org_id (nulo = preset do sistema), nome, propriedades físicas (jsonb), texturas (Storage) |
| `poses` | org_id?, nome, dados da pose |
| `fittings` | org_id, pattern_version_id, avatar_id, fabric_id por parte, pose inicial/final, resultado |
| `captures` | fitting_id, tipo (`imagem`, `360`), arquivo *(futuro, com o vídeo 360°)* |
| `api_keys` | **(feito)** org_id, name, prefix, key_hash (SHA-256, nunca legível), created_by, last_used_at, revoked_at. Só por `create_api_key` e `revoke_api_key` (dono e admin) |
| `api_key_usage` | **(feito)** org_id, key_id, minuto, contagem (limite de 60 por minuto por chave); só pelas funções da API |
| `webhook_endpoints` | **(feito)** org_id, url (https por nome), secret (`whsec_`, nunca legível pelo app), events, active, created_by. Até 5 por organização; só por `create_webhook_endpoint`, `set_webhook_endpoint_active`, `delete_webhook_endpoint` e `send_test_webhook` (dono e admin) |
| `webhook_deliveries` | **(feito)** org_id, endpoint_id, event, payload (não legível pelo app), status (`pendente`, `enviando`, `entregue`, `falhou`), attempts, next_attempt_at, locked_until, last_status_code, last_error. Entram por gatilho (produto aprovado, ficha nova, risco novo) ou teste; saem por `claim_webhook_deliveries`/`finish_webhook_delivery`, só da chave de serviço (Edge Function `webhooks-dispatch`). Dono e admin leem |
| `ai_generations` | **(feito)** org_id, product_id, kind (`textos_produto`, `foto_catalogo`), status (`reservada`, `pronta`, `erro`), model, input_tokens, output_tokens, error_reason (quem falhou e por quê, `claude:cortado openai:credito:429`; também quando a reserva salvou), created_by. O superadmin vê as falhas por `platform_ai_failures`. Só por `reserve_ai_generation` (permissão e limite por tipo e por organização por mês: 200 textos, 30 fotos) e `finish_ai_generation`; membros leem |
| `catalog_photos` | **(feito)** id (= a geração em `ai_generations`), org_id, product_id, path (bucket privado `catalogo`, `<org>/<produto>/<geração>.jpg`), settings (opções da tela), model, created_by. Só por `create_catalog_photo` (confere a geração reservada e o arquivo); o arquivo só entra por quem reservou, enquanto reservada. Membros leem; quem edita produtos apaga |
| `approvals` | **(feito)** org_id, pattern_id + version_number (versão fixa), token, settings (tamanho, tecido, pose), expires_at, status (`pendente`, `aprovado`, `ajustes`), nome e comentário de quem respondeu, decided_at, video_path (vídeo 360° no Storage, só por `attach_approval_video`) |
| `approval_images` | **(feito)** org_id, approval_id, posição (0 a 3), ângulo (`atual`, `frente`, `costas`, `lado`), JPEG/PNG em `bytea` (até 600 KB) |

- **Aprovação (MVP):** criada só por `create_approval` (quem edita moldes), com as imagens de uma vez; o tipo da imagem vem dos primeiros bytes (JPEG ou PNG). Membros leem; quem edita apaga (revoga o link). Sem conta, só por `public_approval(token)` e `decide_approval(token, …)`: token errado e vencido respondem igual, a resposta vale uma vez e pedir ajustes exige comentário. Nada da organização sai pela parte pública. **Encerrar o link** (Fase 14.3, `close_approval`, quem edita moldes, sem trava de plano): grava `closed_at`/`closed_by` e guarda tudo (imagens, vídeo, resposta; o aprovado continua em Resultados); `public_approval` passa a devolver só `{ closed: true, pattern_name }`, `decide_approval` recusa ("Este link foi encerrado pela confecção.", 22023) e `approval_video_path` devolve null. Encerrar de novo não muda a data.
- As imagens ficam no banco por enquanto; vão para o bucket `captures` com uma Edge Function quando entrar o vídeo 360° (`fittings`/`captures`).

## Ajustes da prova (Fase 21.1)

O que a prova pede para mudar no molde, como uma lista que quem modela resolve. Migração `20261231100000_ajustes_da_prova.sql`, testes em `ajustes-prova.test.ts`; listas, textos e leitura do formulário em `apps/web/src/lib/fitting-requests.ts`. Ainda sem telas.

| Tabela | Campos principais |
|---|---|
| `fitting_requests` | O envio. id (criado pela tela), org_id, product_id, origin (`prova`, `prova_3d`), fitting_id, pattern_id + pattern_version (o provado), size, pilot_washed, note, adjustments (só na Prova 3D: bordas, valor, trecho e peça lavada, na ordem), created_by |
| `fitting_request_items` | Cada ajuste. request_id, product_id, position, region, side, action, mm (vazio = não sabe quanto), measure (`volta`, `parte`, `borda`), label (só na Prova 3D: o nome das bordas), note, photo + photo_x/photo_y (0 a 1), previous_item_id, status, closed_by/closed_at, resolved_pattern_id + resolved_version, decline_reason, seal_revision, check_result, checked_by/checked_at |

- **Situação:** `aberto` → `feito` (uma versão resolveu), `nao_feito` (com o motivo), `cancelado` ou `encerrado_no_lacre`. A conferência é à parte e só do que foi feito: `resolveu` ou `ainda_nao`, uma vez.
- **Acesso:** todo membro lê; ninguém escreve direto; fechadas para o login de IA.

| Função | Quem pode | O que faz |
|---|---|---|
| `register_fitting(...)` | edita produtos | A prova no corpo, a conferência dos ajustes anteriores e os novos: tudo ou nada. O número da rodada é do banco. Só há envio quando há ajustes, com o mesmo id da prova |
| `request_pattern_adjustment(...)` | edita produtos | O pedido da Prova 3D, um item por ajuste. Não conta como prova. O banco confere só o formato; se a sequência se aplica à versão, quem confere é o servidor do app, **antes** de chamar |
| `save_pattern_version(..., p_resolved_items)` | edita moldes | Grava a versão e marca os ajustes como feitos. Um ajuste que não está aberto ou não é deste molde recusa tudo |
| `decline_fitting_item(item, motivo)` | edita moldes | "Não vou fazer" |
| `cancel_fitting_item(item)` | edita produtos | Tira um ajuste em aberto |
| `check_fitting_item(item, resposta, ajuste_novo, envio)` | edita produtos | Confere fora de uma prova. O envio do "ainda não" fica ligado à última prova e à versão que tinha resolvido |

- **"Ainda não" pede um ajuste novo** ligado ao anterior (`previous_item_id`); só a prova descartada, que não manda ajustes, dispensa.
- **Do que é o valor:** soltar ou apertar em frente e costas = total na volta (na coxa, no joelho, na boca, na manga e no punho, a volta de uma só); num lado só = total daquela parte; nas outras ações e na Prova 3D = quanto cada borda anda. `private.fitting_measure` e `fittingMeasure` são a mesma regra.
- **A lista segue o produto:** o molde acha os ajustes pelo produto ligado a ele ou ao outro bloco (`private.pattern_other_block`), e qualquer um dos dois resolve. Produto sem molde guarda a lista até ligar um.
- **O que a prova provou** (Fase 21.6, `20261231170000_prova_guarda_versao.sql`): `product_fittings` guarda pattern_id, pattern_version e pilot_washed, com ou sem ajustes; no app, quem preenche é a `register_fitting`. As provas de antes ficam sem o dado, e o molde apagado deixa só a versão. O envio de um "ainda não" fora da prova cita a versão que tinha resolvido, não a provada.
- **Ação do pedido 3D:** cada ajuste pode trazer `action` (`soltar` ou `alongar` com valor positivo, `apertar` ou `encurtar` com negativo; o contrário é recusado). Sem ela, vale soltar ou apertar pelo sinal. Vai para o item e não fica em `adjustments`.
- **Pedido repetido** com o mesmo id devolve o que já existe.
- **Lacre:** a piloto lacrada não recebe ajuste novo (conferir como "resolveu" continua valendo), e `seal_product` encerra os que estavam em aberto, com a revisão do lacre. A função não pede confirmação: quem avisa antes é a tela.
- **Avisos no sino:** o envio vai para as pessoas com papel Modelista (sem nenhuma, para o dono e os admins); a versão salva e a recusa, para quem pediu. Um por envio ou por versão, nunca para quem fez a ação.
- **Atividade** (no produto): `ajustes_pedidos`, `ajustes_feitos`, `ajuste_recusado`, `ajuste_cancelado`, `ajustes_conferidos` e `ajustes_encerrados`, só com contagens. O recado e o motivo não vão para a Atividade nem para o sino.
- O insert direto em `product_fittings` continua valendo para a tela de hoje.

## Encaixe

| Tabela | Campos principais |
|---|---|
| `markers` | **(feito)** org_id, product_id, number, pattern_id + pattern_version (versão fixa), fabric_id?, width_mm (nominal, do tecido aberto), used_width_mm? (a que as peças ocupam, copiada do layout por gatilho; nula nos riscos de antes da Fase 13.5), cross_grain_pieces (peças a 90° ou 270° no layout, coluna gerada, vale também para os riscos antigos; Fase 14.8), demand (jsonb, tamanho → peças), length_mm, efficiency (0 a 1), layout (jsonb formato 1: peças com contorno e posições) |
| `nest_jobs` | **(feito)** org_id, product_id, pattern_id + pattern_version, width_mm, gap_mm, one_way, rotation_mode (`two_way`, `one_way`, `cross_grain`), fabric_role (matéria-prima ou `all`), demand, status (`fila`, `rodando`, `pronto`, `erro`), progress, attempts, claimed_by + lease_until (prazo), marker_id, error |

- **Risco (markers):** só nasce por `create_marker` (quem edita moldes, no plano com encaixe: `private.can_nest`), que numera 1, 2, 3… por produto e confere que a versão do molde existe e que o tecido é da organização. Imutável (trigger); quem edita moldes apaga. O encaixe é calculado no navegador; a Server Action confere as posições contra as peças da versão do molde e recalcula comprimento e aproveitamento antes de gravar.
- **Fila (nest_jobs):** só pelas funções `enqueue_nest_job`, `claim_nest_job`, `nest_job_progress`, `finish_nest_job`, `fail_nest_job`, `release_nest_job` e `retry_nest_job` (quem edita moldes, no plano com encaixe: `private.can_nest`). Quem pega tem 2 minutos, renovados a cada aviso de progresso; vencido, o pedido volta a ficar disponível, e depois de 3 tentativas vira erro. Só quem pegou conclui; concluir cria o risco e liga ao pedido na mesma transação. Até 50 pedidos esperando por organização. Membros leem; quem edita apaga.

## Facções (Fase 11.7)

| Tabela | Campos principais |
|---|---|
| `contractors` | **(feito)** org_id, name (único por organização, sem diferença de maiúsculas), contact, document (sem pontuação, CPF ou CNPJ válido), second_quality_pct (0 a 100, padrão 0), active, notes |
| `product_subcontract_lots` | **(feito)** o romaneio (Fase 9.5) ganhou contractor_id e second_quality_pct (foto da % da facção na remessa) |
| `contractor_payments` | **(feito)** org_id, contractor_id, paid_on, amount_cents, lot_id? (a remessa, da mesma facção), note, created_by |

- **Leitura por coluna** (como nas tabelas de valores, em "Acessos por pessoa"): contato, documento e observações da facção e o contato da remessa vêm de `contractor_details` e `subcontract_lot_contacts` (acesso Produção); o valor por peça, de `subcontract_lot_values` (acesso Ver valores).
- **Facção:** todo membro lê o nome, a % da 2ª escolha e a situação; quem edita produtos (owner, admin, modelista, estilista) cadastra e edita, no plano Confecção (`private.can_manage_contractors`, recurso `producao`). Ninguém apaga uma facção pelo app (desativa); apagar a organização leva facções, remessas e pagamentos.
- **Romaneio → facção:** o gatilho `tg_subcontract_lot_contractor` copia nome, contato e % da 2ª escolha da facção para o romaneio; romaneio sem `contractor_id` é ligado pelo nome (`private.contractor_for_name`, cria a facção se for nova). Os romaneios de antes da migração foram ligados por `private.link_subcontract_lots`.
- **Pagamento:** só dono e admin leem, registram e apagam (`private.can_pay_contractors`); ninguém altera. É um registro do que a confecção pagou, não move dinheiro. Saldo = 1ª × valor + 2ª × valor × % da remessa − pagamentos (`lib/contractors.ts`).
- **Atividade:** `faccao_cadastrada`, `faccao_editada`, `faccao_desativada`, `faccao_reativada`, `pagamento_faccao`, `pagamento_faccao_apagado` (meta só com `amount_cents`, sem o nome da facção).

## Ordem de Produção (Fase 11.8)

| Tabela | Campos principais |
|---|---|
| `production_orders` | **(feito)** org_id, number (do banco, por organização), product_id, colorway_id? + colorway_name (foto), quantities (jsonb, tamanho → peças, inteiros, pelo menos 1), due_on, stage (`corte`, `costura`, `faccao`, `lavanderia`, `acabamento`, `pronto`, `cancelada`), marker_id?, notes, laundry_name?, laundry_sent_on?, laundry_due_on? (Fase 13.9: a etapa `lavanderia` só para produto com briefing ou custo de lavanderia, conferido por gatilho), created_by |
| `production_order_events` | **(feito)** org_id, order_id, stage, entered_at, changed_by. Só pelo gatilho: cada entrada numa etapa (o tempo por etapa) |
| `product_subcontract_lots` | **(feito)** ganhou order_id (a remessa sai da OP) |
| `product_subcontract_lots`, `contractor_payments` | **(feito, 13.15)** `sent_on` e `paid_on` passam a ter o dia de Brasília como padrão (`(now() at time zone 'America/Sao_Paulo')::date`), não o `current_date`, que no Supabase é o dia em UTC; as remessas gravadas à noite com o dia de UTC foram acertadas |

- **OP:** todo membro lê; quem edita produtos cria, move e apaga, no plano Confecção (`private.can_manage_production`, recurso `producao`). O número é dado pelo gatilho com trava por organização; número, produto e organização não mudam. A cor e o risco precisam ser do mesmo produto (gatilho; chaves compostas com `on delete set null`).
- **Remessa da OP:** o gatilho confere que a OP é do produto e está aberta (pronta ou cancelada recusa), copia a cor da OP quando a remessa não diz, e passa a OP de corte ou costura para facção na mesma transação (de acabamento não volta). Ligar remessa a OP exige o plano com produção. Apagar a OP deixa as remessas, sem a OP.
- **Atividade:** `op_criada`, `op_etapa`, `op_apagada` (meta com o número e a etapa).
- Ir para "produção" sem cor, risco ou OP só pede confirmação na tela (`statusGate`); sem a piloto lacrada, o banco exige o motivo (Fase 13.4, acima).

## Link da facção (Fase 11.9)

| Tabela | Campos principais |
|---|---|
| `contractor_links` | **(feito)** org_id, contractor_id, token (o segredo), expires_at? (sem prazo por padrão), revoked_at, last_opened_at, open_count, created_by. Um ativo por facção (índice parcial) |
| `product_subcontract_lots` | **(feito)** ganhou o que a facção informa: received_at, received_quantities (tamanho → peças), received_notes; declared_first_qty, declared_second_qty, declared_lost_qty (totais até agora), declared_notes, declared_at; e return_checked_at (última conferência, gatilho) |

- **Link:** só quem tem Produção e Ver valores lê o token (RLS) e cria, por `create_contractor_link(facção, dias?)` (troca: revoga o anterior); quem cadastra facções cancela, por `revoke_contractor_link(id)`. Facção desativada não ganha link.
- **Sem conta:** `public_contractor(token)` (abertura contada; remessas da facção sem as canceladas e com as encerradas dos últimos 60 dias; campo a campo, sem observação interna, documento, pagamentos nem custo), `contractor_confirm_receipt(token, remessa, quantidades, obs)` e `contractor_report_return(token, remessa, 1ª, 2ª, extravio, obs)`. Link revogado, vencido, de facção desativada ou de organização fora do plano Confecção dá o mesmo "indisponível"; remessa de outra facção, cancelada ou encerrada recusa (22023).
- **Declarado × conferido (decisão 3 da Fase 11):** as funções só escrevem as colunas da facção; `returned_*` e `status` continuam da confecção, e o saldo usa só eles. O app não escreve as colunas da facção (update por coluna). Retorno a conferir = `declared_at` depois de `return_checked_at`.
- **Retorno por tamanho (Fase 13.8, `20261220100000_retorno_por_tamanho.sql`):** `declared_by_size` (da facção, só pela função) e `returned_by_size` (da confecção), `{ "M": { "first", "second", "lost" } }`. Com a divisão, um gatilho grava os totais como a soma dela; total novo sem a divisão a apaga; `null` = romaneio só com os totais, que continua valendo. Limite por tamanho: para a facção, o recebido confirmado (sem confirmação, o enviado); para a confecção, o maior entre os dois. `contractor_report_return` ganhou `p_sizes` (a chamada antiga, só com os totais, continua valendo).
- **Não chegou** = enviado − recebido confirmado, por tamanho: sai da conta de "com ela", não entra na perda nem no pagamento. Não é coluna, é conta (`summarizeSubcontractLot`).
- **Avisos:** o dono e os admins recebem no sino (`private.notify_org_managers`) só quando muda (primeira confirmação ou contagem diferente). Atividade sem conta (`user_id` nulo): `faccao_confirmou_recebimento`, `faccao_informou_retorno`; da equipe: `faccao_link_criado`, `faccao_link_revogado`. Sem o nome da facção no registro.

## Estoque de rolos (Fase 11.11)

| Tabela | Campos principais |
|---|---|
| `fabric_rolls` | **(feito)** org_id, fabric_id, lot_code (partida), width_mm (largura útil medida no rolo), initial_meters, meters (o que resta), color?, notes?, created_by. A situação (disponível, reservado, usado) não é gravada: sai das reservas abertas e dos metros |
| `fabric_roll_reservations` | **(feito)** org_id, roll_id, order_id? (nulo depois de apagar a OP), order_number (foto), used_m e confirmed_at/confirmed_by (só na baixa), reserved_by. Uma reserva aberta por rolo (índice parcial) |

- **Acesso:** todo membro lê; quem mexe nas OPs (`private.can_manage_production`, plano Confecção) cadastra, corrige, apaga, reserva e solta. Reservar só em OP aberta (pronta ou cancelada recusa) e rolo com metros e sem outra reserva aberta; a chave composta não deixa rolo de outra organização entrar.
- **Largura (Fase 13.5):** o rolo precisa ter a largura que o risco da OP ocupa (`private.marker_required_width`: `used_width_mm` ou, sem ela, `width_mm`; nula para risco de forro, contraste ou entretela). Reservar rolo mais estreito é recusado, e trocar o risco da OP por um que não cabe nos rolos reservados também (gatilho `production_orders_rolo_estreito`). As duas travam a linha da OP. OP sem risco não confere.
- **Baixa:** só por `confirm_roll_usage(reserva, metros, motivo)` (`security definer`): a pessoa informa os metros usados (mais que zero, até os metros do rolo); confirma uma vez. Rolo mais estreito que o risco (reserva antiga ou rolo medido de novo) exige o motivo e grava a exceção. Nenhuma troca de etapa da OP mexe no estoque, nem a do gatilho da remessa à facção. Corrigir os metros à mão só com o rolo livre.
- **OP cancelada ou apagada** solta as reservas abertas; a confirmada fica como histórico (sem a OP). Rolo com baixa não é apagado (só com o tecido ou a organização).
- **Atividade:** `rolo_cadastrado` (metros, largura), `rolo_reservado` (número da OP), `rolo_baixa` (número da OP, metros). Sem a partida nem a cor.

## Blog (Fase 22.1)

| Tabela | Campos principais |
|---|---|
| `blog_posts` | **(feito, `20270102120000_blog.sql`)** tabela da plataforma, sem org_id: slug (único), title, summary, body (texto com marcação, sem HTML), author, reviewed_by?, cover_path?, cover_caption?, file_path?, file_name? (o nome com que baixa), published, search_allowed, ai_allowed, created_at, published_at? (a primeira publicação), updated_at (última mudança de conteúdo; as chaves não contam) |

- **Leitura:** ninguém lê a tabela, nem as linhas publicadas (daria para listar os artigos que só abrem pelo endereço). Sem login: `blog_post(slug)` (rascunho e endereço inexistente respondem igual, nenhuma linha), `blog_posts_listed()` (lista e sitemap) e `blog_ai_slugs()` (robots.txt). Login de IA não lê nada.
- **Chaves:** publicado abre pelo endereço; buscadores entra na lista; IAs entra em `blog_ai_slugs`. As três nascem desligadas; as duas últimas só ligam com o artigo no ar (`blog_posts_keys`), e tirar do ar desliga as três. Mudam só por `platform_set_blog_key(id, 'publicado' | 'buscadores' | 'ias', ligada)`, com uma linha em `platform_audit` (`artigo_chave`) por chave que mudou.
- **Endereço:** minúsculas sem acento, números e hífen, até 80; trava na primeira publicação (gatilho).
- **Quem escreve:** só o papel `dono` (`platform_save_blog_post`, `platform_delete_blog_post`, chaves e arquivos); o `suporte` vê (`platform_blog_posts`, `platform_blog_post`). Apagar só rascunho que nunca foi ao ar.
- **Arquivos:** buckets privados `blog-imagens` (webp, jpg, png, 1 MB) e `blog-arquivos` (xlsx, pdf, 5 MB), em `<id do artigo>/<uuid>.<ext>`. O visitante baixa, com a chave publicável, só o que um artigo no ar usa (capa, arquivo ou imagem citada no texto pelo caminho) e só num GET que já traz o nome (`request.method` e `request.path`, que o Storage informa): não lista nem assina endereço. Arquivo não é trocado: envia outro e apaga o antigo, que só sai quando nenhum artigo o usa.

**Página pública (Fase 22.2, sem mudança no banco):** `/blog` e `/blog/<slug>`, lidos como visitante (chave publicável, sem sessão, sem cache).

- **Status e cabeçalho** saem do `proxy.ts` (`lib/blog/proxy.ts`): artigo inexistente ou rascunho = 404; banco fora = 503; `X-Robots-Tag: noindex` sempre, menos com a chave de buscadores (na lista, com ao menos um artigo liberado). A página repete a decisão na marca `robots`. O `next.config.ts` deixa só esses dois formatos de endereço fora do `noindex` geral.
- **Arquivo e imagens:** `/blog/<slug>/arquivo` e `/blog/<slug>/imagem/<nome>`, com o caminho tirado de `blog_post`, sempre `noindex` e sem cache. **O download pelo Storage de verdade ainda não foi testado.** Se ele recusar a chave publicável no bucket privado (a rota responde 503 e o log diz `[blog] o Storage não entregou`), a saída é uma Edge Function como a `aprovacao-video`, nunca a chave de serviço no app.
- **Texto** (`lib/blog/markdown.ts`): `##`, `###`, `**negrito**`, `- ` e `1. ` (listas), tabela, `[link](…)` só `https://`, `mailto:` ou caminho do site, e imagem sozinha na linha, `![descrição](<id do artigo>/<uuid>.webp)`.
- **Robôs:** `robots.txt` com um grupo por robô de IA (`lib/blog/robots.ts`), fechando `/blog` e abrindo só os de `blog_ai_slugs()`; `/blog/sitemap.xml` lista os de `blog_posts_listed()`. Sem o banco, o blog fica fechado para as IAs e o sitemap, vazio.

**Aba Blog do superadmin (Fase 22.3, sem mudança no banco):** `/painel/admin/blog`, `/novo` e `/[id]`. O `dono` escreve; o `suporte` vê a lista, o texto e a prévia.

- **Criar** pede só título e endereço; capa, imagem e arquivo vêm depois, porque o envio exige o artigo criado. O navegador envia direto ao Storage (`upload.ts`), sempre um arquivo novo.
- **Salvar** manda o formulário inteiro (`saveArticle` recusa se faltar um campo, para a ausência não virar apagamento) e o `updated_at` que a tela conhece: salvo em outro lugar, não passa por cima. Capa ou arquivo trocado: salva sem o antigo e só então apaga. Imagem tirada do texto continua guardada (privada), para o Ctrl+Z não apontar para o nada; apagar o rascunho limpa a pasta.
- **Chaves** valem para o texto salvo: com alteração por salvar, só dá para desligar. Publicar, tirar do ar e ligar Buscadores ou IAs perguntam antes (`keyQuestion`).
- **Não perder o texto:** cópia no aparelho enquanto há alteração (`alinhavo:blog:<pessoa>:<artigo>`), oferecida ao reabrir; aviso ao sair; nenhuma ação redireciona.
- **Imagens de rascunho:** `/painel/admin/blog/[id]/imagem/[nome]`, com a sessão da pessoa e o papel conferidos.

## Storage (buckets)

- `textures`: privado por organização (caminho começa com `org_id/`).
- `avatars` (**implementado**, migração `20261115110000_conta_e_trial.sql`): público, foto de perfil em `<user_id>/<nome>.webp|jpg|png`, até 200 KB; cada pessoa envia e apaga só na própria pasta (`private.is_own_avatar_path`).
- `captures` e `exports`: privados; acesso por URL assinada.
- `system`: presets públicos de tecido, pose e corpo-base.
