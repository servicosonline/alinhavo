# 14 · Plano: o que o dono de confecção pediu (Fase 11, aprovada em 16/12/2026)

Origem: `docs/relatorio-dono-confeccao-2026-12-16.md`, o uso em produção do Ateliê Ponto Firme e da Facção Rio Norte. O dono não compraria hoje. Para ele, o Alinhavo resolve o desenvolvimento, mas não o **corte** nem a **facção**, que é onde ele perde dinheiro.

**Fora deste plano:** a assinatura e o pagamento do Alinhavo (item 1 da seção 1 e item 1 do pacote mínimo), como o Paulo pediu.
**Dentro do plano:** "quanto devo a cada facção". Li esse pedido como controle do que a confecção deve à facção e do que já pagou a ela. Ele não move dinheiro nem passa por meio de pagamento.

Cada etapa tem a sua branch e o seu PR, nesta ordem: das pequenas e certas para as que ainda pedem decisão. O modelo de cada uma segue a tabela do `CLAUDE.md`.

**Regras para toda etapa que mexe no banco:**
- uma migração nova;
- teste no PGlite em `tests-pglite/`;
- `org_id` e RLS em toda tabela;
- `database.types.ts` atualizado à mão;
- o bloqueio por plano nos dois lados, em `private.plan_allows` e em `planAllows` (`lib/plans.ts`);
- um gatilho no `activity_log` para cada ação de negócio nova.

Toda etapa termina com `npm run check` passando.

## Decisões do Paulo (aprovadas em 16/12/2026, todas como propostas)

1. **Mandar para "produção" sem OP, cor ou risco:** só avisar, ou bloquear? Proposta: avisar, com uma lista do que falta e o botão "Mandar mesmo assim". O bloqueio pode vir depois, se for o caso.
2. **Link da facção:** um link por facção, que mostra todas as remessas dela, ou um link por remessa? Proposta: um por facção. A faccionista guarda um link só no celular, e a confecção pode revogar o link quando quiser.
3. **Contagem da facção:** o número que a facção informa (1ª, 2ª, extravio) vale direto, ou fica "declarado" até a confecção conferir? Proposta: fica declarado, e o saldo a pagar usa só o número conferido.
4. **2ª escolha no saldo:** a 2ª escolha não entra no pagamento, entra pelo valor cheio ou entra por uma porcentagem que a confecção escolhe? Proposta: a porcentagem fica no cadastro da facção, começando em 0%.
5. **Organização do tipo "facção"** (item 4 do relatório: a Facção Rio Norte vê o menu da confecção): com o link do item 2, a facção não precisa de conta. Fazer agora um menu enxuto para a facção que tem conta, ou deixar para depois? Proposta: deixar para depois.
6. **Resultados no teste e na cortesia:** descontar a mensalidade ou mostrar o valor só como "quando assinar"? Proposta: mostrar a mensalidade à parte e só descontar quando o plano é pago de verdade (`roiFee.charging`).

---

## Fase 11 · Corte e facção para o dono de confecção

### 11.1 Ficha "Definitiva" só quando é definitiva (Sonnet, pequeno)
Branch: `fase-11-1-estagio-ficha`.
**Situação:** Feito, no PR #33 (junto à `main` em 16/12/2026).

Hoje `techPackStage` (`packages/export/src/tech-pack.ts`) dá `definitiva` a qualquer produto aprovado ou em produção. Por isso a Saia midi base sai "Estágio 3 · Definitiva" sem risco e com o consumo estimado.

A regra passa a ser a que a própria tela promete: piloto lacrada, risco usável (`usableMarker`: mesma largura do tecido) e grade de corte, isto é, uma variante de cor com quantidades. Sem essas três coisas, a ficha fica em "Piloto" e diz o que falta: "Para virar definitiva: falta o risco do encaixe".

As fichas já geradas são imutáveis e continuam como foram gravadas. A regra nova vale da próxima ficha em diante.

**Pronto quando:** a saia midi sem risco gera ficha "Piloto" com o que falta, e com os três itens gera "Definitiva". Há teste das combinações em `tech-pack`.

**Feito (branch `fase-11-1-estagio-ficha`):**
- `techPackStageInfo` (`packages/export/src/tech-pack.ts`) dá o estágio e o que falta pelos fatos: lacre, risco usável (`usableMarker`, agora exportado) e grade de corte (`hasCutGrade`: alguma variante com quantidade).
- Aprovado ou em produção sem os três itens fica em "Piloto". Lacrado ainda antes da prova (reedição) também é "Piloto".
- A ficha nova guarda `stageMissing` (campo opcional do formato 1). O PDF escreve "Para virar definitiva, falta …" embaixo da grade, e o `.xlsx` ganha a linha "Falta para a definitiva", com o estágio por extenso.
- Na página do produto, o selo usa o mesmo risco que a ficha usaria (versão atual do molde e largura do tecido) e mostra o que falta.
- As fichas já geradas não mudam.
- Testes em `tech-pack.test.ts`.

### 11.2 A curva nunca corta tamanho em silêncio (Sonnet, pequeno)
Branch: `fase-11-2-curva-encaixe`.
**Situação:** Feito, no PR #34 (junto à `main` em 16/12/2026).

Hoje `COMMON_GRADE_RATIOS` (`lib/encaixe/marker.ts`) são listas fixas de 6 números, e a tela as aplica pela posição. Por isso a "Curva 1-2-2-1" numa grade P/M/G vira 1-2-2 sem aviso.

A curva passa a ser definida pelo formato (pontas 1, meio 2; ou pontas 2, meio 4) e se adapta ao número de tamanhos da grade. Exemplos: 1-2-1 em 3 tamanhos, 1-2-2-1 em 4 e 1-2-2-2-2-1 em 6. A tela mostra a curva que ficou ("P 1 · M 2 · G 1") antes de rodar. Quando uma curva não tem um formato claro para aquela grade, ela aparece desligada e explica o porquê.

**Pronto quando:** há teste para 3, 4, 6 e 8 tamanhos, e nenhuma curva aplicada deixa um tamanho de fora sem aparecer na tela.

### 11.3 Resultados não abrem o mês com prejuízo (Sonnet, pequeno)
Branch: `fase-11-3-resultados-mes-vazio`.
**Situação:** Feito, no PR #35 (junto à `main` em 16/12/2026).

Hoje, sem pilotos informados e sem risco no mês, `roiMonth` (`lib/roi.ts`) dá economia zero menos a mensalidade, e aparece "−R$ 594". Por isso:

- **Mês vazio** (`pilotsCut === null` e nenhum risco): a tela não mostra a economia líquida. No lugar, pede os dados: "Quantos pilotos você cortou em dezembro?". A mensalidade aparece à parte.
- **Projeção de 12 meses:** usa só os meses com dado. Sem nenhum, não há projeção.
- **Teste e cortesia:** como na decisão 6.

**Pronto quando:** uma organização com dezembro vazio vê o pedido de dados e nenhum valor negativo, e há teste em `roi.test.ts` para o mês vazio, o mês parcial e o mês completo.

### 11.4 Custo-minuto no primeiro acesso (Sonnet, pequeno)
Branch: `fase-11-4-custo-minuto-inicio`.
**Situação:** Feito, no PR #36 (junto à `main` em 16/12/2026).

Sem `orgs.minute_cost_cents`, nenhum alerta de "facção abaixo do custo" aparece. A mudança:

- um passo novo nos Primeiros passos (`onboardingSteps`): "Calcule o seu custo-minuto";
- um aviso na aba Produção do produto e no romaneio, enquanto o valor estiver vazio, com a calculadora em linha (os mesmos 4 números de Configurações);
- quem não é dono nem admin vê o aviso, mas não vê a calculadora.

**Pronto quando:** numa organização sem custo-minuto, a aba Produção pede os 4 números. Depois de salvar, o alerta do romaneio passa a funcionar sem mais nenhum passo.

### 11.5 O encaixe em R$ e metros, com o enfesto junto (Sonnet, médio)
Branch: `fase-11-5-encaixe-reais`.
**Situação:** Feito, no PR #37 (junto à `main` em 16/12/2026).

`computeMarkerSavings` e `computeSpreadPlan` já existem. Falta levá-los para a tela do encaixe (`encaixe-studio.tsx`), sem exigir uma variante de cor. As mudanças:

- **Referência da própria confecção:** a comparação usa o aproveitamento de antes informado em Resultados (`roi_settings.efficiencyPct`). Sem ele, usa os 80% e diz na tela que é uma referência geral e não a medida da confecção. A ficha técnica muda junto: o aviso de desperdício usa a mesma referência.
- **Plano de enfesto no encaixe:** a pessoa informa quantas peças quer de cada tamanho, ou quantas folhas. A tela mostra folhas, metros totais, peso, o alerta da largura do rolo e "neste enfesto você economiza X m = R$ Y" (o preço do tecido já está cadastrado).
- **Risco pior que a referência:** aparece em vermelho, com o que fazer ("tente quatro sentidos", "junte tamanhos no mesmo risco"), e não só "0,03 m acima".

**Pronto quando:** o risco aberto da saia midi mostra metros e reais do enfesto inteiro, a referência usada fica visível, e a Ordem de Corte e o encaixe dão o mesmo número de folhas.

### 11.6 Um encaixe que bata a mesa manual (Opus, `packages/nesting`, grande)
Branch: `fase-11-6-motor-encaixe`.
**Situação:** Feito, no PR #38 (junto à `main` em 16/12/2026).

Hoje `nest()` faz uma passada gulosa, das peças maiores para as menores, e cada peça vai para o lugar que menos alonga o risco. Na saia midi, curva 1-2-2-1, 150 cm, o resultado foi 79,2%. O trabalho segue em passos:

1. **Medir primeiro.** Uma peça de teste com a saia midi do exemplo, 150 cm, curva 1-2-2-1, e mais dois riscos de referência (calça e conjunto) em `nest.test.ts`/`benchmark`, com aproveitamento e tempo anotados.
2. **Busca com várias ordens.** Ordens diferentes (por área, por comprimento, por largura, embaralhadas com semente fixa) e troca de pares, guardando a melhor dentro de um tempo máximo no Worker. Para os testes de propriedade continuarem valendo, o resultado precisa ser o mesmo para a mesma entrada.
3. **Critério de posição.** Além de "menos comprimento", desempatar pelo encosto, isto é, a posição que deixa menos buraco atrás. Peças pequenas tentam primeiro os buracos.
4. **Na tela:** "Procurar um risco melhor (até N s)", com o progresso e o melhor risco até agora. Parar no meio fica com o melhor encontrado.

O alvo em % só entra depois do passo 1. Sai da medida, não de um chute.

**Pronto quando:** o risco de demonstração da saia midi fica acima do aproveitamento de referência da confecção (11.5), os testes de propriedade (sem sobreposição, dentro do tecido, fio) passam, e o tempo fica dentro do limite combinado no passo 1.

### 11.7 Facções cadastradas, painel e saldo (Opus no banco, Sonnet nas telas; grande)
Branch: `fase-11-7-painel-faccoes`.
**Situação:** Feito, no PR #39 (junto à `main` em 16/12/2026).

Hoje o romaneio guarda a facção como texto livre (`contractor_name`), dentro de cada produto. As mudanças:

- **Banco:**
  - tabela `contractors` (nome, contato, CNPJ/CPF opcional, porcentagem da 2ª escolha pela decisão 4, ativa);
  - `product_subcontract_lots.contractor_id`;
  - a migração liga os romaneios que já existem pelo nome, uma facção por nome distinto;
  - tabela `contractor_payments` (facção, data, valor, remessas a que se refere (opcional), observação), em que a confecção **registra** o que pagou.
- **Saldo:** (1ª × valor por peça) + (2ª × valor × % da 2ª) − pagos, por facção. A conta é uma função pura com teste.
- **Tela:** módulo "Facções" (`lib/modules.ts`) com a lista de facções e, para cada uma, peças com ela, remessas atrasadas (`due_on` vencido e sem retorno), saldo a pagar e o botão "Registrar pagamento". Na ficha da facção, todas as remessas de todos os produtos.
- **Plano:** Confecção.

**Pronto quando:** com três facções e remessas em produtos diferentes, o dono vê numa tela só quem está com quantas peças, o que está atrasado e quanto deve a cada uma, e o saldo bate com a conta à mão. A RLS de `contractors` e `contractor_payments` tem teste no PGlite.

### 11.8 Ordem de Produção e o quadro de OPs (Opus no banco, Sonnet nas telas; grande)
Branch: `fase-11-8-ordem-de-producao`.
**Situação:** Feito, no PR #40 (junto à `main` em 16/12/2026).

Para o dono, produção é OP: referência, cor, grade, quantidade e data. As mudanças:

- **Banco:**
  - tabela `production_orders`: número por organização, produto, variante de cor, quantidades por tamanho (jsonb), data de entrega, etapa e risco usado (opcional);
  - as etapas são corte, costura interna, facção, acabamento e pronto, mais "cancelada";
  - `product_subcontract_lots.order_id`, para a remessa à facção sair da OP;
  - a troca de etapa fica gravada, para dar o tempo por etapa (como `product_status_events`).
- **Telas:**
  - módulo "Produção" com o quadro de OPs por etapa (`components/kanban/board.tsx`, arrastar troca a etapa) e a lista com filtro de atrasadas;
  - criar uma OP a partir do produto (aba Produção) ou do quadro;
  - a OP mostra a Ordem de Corte e as remessas dela.
- **Ir para "produção" sem nada pronto:** como na decisão 1. O produto mostra o que falta (OP, cor, risco) antes de mudar o status.
- **Plano:** Confecção. A OP entra na API pública e nos webhooks (`op.criada`, `op.etapa`) se o Paulo quiser. Fica marcado como opcional.

**Pronto quando:** o dono cria a OP da saia midi (cor, P 10 · M 20 · G 10, data), vê a OP no quadro em "corte", manda a remessa para uma facção cadastrada a partir da OP (que passa para "facção") e acompanha tudo numa tela só, sem abrir o produto.

### 11.9 O link da facção no celular (Opus no banco, Sonnet na tela; grande)
Branch: `fase-11-9-link-faccao`.
**Situação:** Feito, no PR #41 (junto à `main` em 16/12/2026).

Segue o mesmo jeito do `/aprovar/[token]` e do `/acompanhar/[token]`: sem conta e sem acesso entre organizações.

- **Banco:**
  - tabela `contractor_links` (token secreto, facção, validade, revogado);
  - as funções `public_contractor(token)` (remessas da facção: produto, cor, quantidades por tamanho, prazo, instruções e valor a receber), `contractor_confirm_receipt(token, remessa, contagem)` e `contractor_report_return(token, remessa, 1ª, 2ª, extravio, observação)`, todas `security definer`, e só para as remessas daquela facção;
  - a contagem fica "declarada" até a confecção conferir (decisão 3);
  - colunas novas no romaneio: recebido em, contagem declarada e conferida.
- **Tela pública `/faccao/[token]`:** `noindex`, feita para o celular: lista de remessas, "Confirmar recebimento" (com divergência por tamanho), "Informar retorno" e "Quanto vou receber" (conferido e a conferir).
- **Do lado da confecção:**
  - "Enviar link para a facção" (WhatsApp, copiar) na ficha da facção;
  - o painel (11.7) mostra "a facção confirmou o recebimento" e "retorno a conferir", com o botão "Conferir";
  - o aviso chega pelo sino (`private.notify_user`).

**Pronto quando:** a faccionista abre o link no celular, confirma o pacote, informa 1ª, 2ª e extravio, e vê quanto vai receber. A confecção confere, o saldo do painel muda, e um link revogado ou de outra facção não mostra nada (teste no PGlite).

### 11.10 Materiais: o básico para custear e o avançado (Sonnet, médio)
Branch: `fase-11-10-materiais-basico`.
**Situação:** Feito, em revisão no PR #42 (ainda não está na `main`).

A aba Materiais tem dez blocos. Ela passa a ter dois grupos:

- **Básico para custear:** tecido, aviamentos, custos e sequência operacional, com o custo da peça no topo.
- **Avançado:** mix e preço-alvo, reedição, banca de croquis, briefings. Fica recolhido, e quem abre fica com ele aberto (guardado no navegador).

As variantes de cor saem de Materiais e ficam só em Produção, perto da OP.

**Pronto quando:** o dono custeia a peça sem rolar pelos blocos de estilo, nada some (o avançado está a um clique), e a revisão de tela (`web-design-guidelines`) passa no computador e no celular.

### 11.11 Estoque de rolos (Opus no banco, Sonnet nas telas; médio)
Branch: `fase-11-11-rolos`.
**Situação:** Feito, em revisão no PR #43 (ainda não está na `main`).

- **Banco:** tabela `fabric_rolls`: tecido, partida, largura útil real, metros, cor e situação (disponível, reservado, usado).
- **Telas:**
  - na página do tecido, a lista de rolos e o total por partida;
  - no encaixe, a pessoa escolhe a largura pelo rolo, além das larguras comuns. O alerta de largura usa o rolo;
  - na OP, a pessoa reserva os rolos, e a baixa dos metros acontece ao passar do corte para a etapa seguinte. Isso pede a confirmação da quantidade usada, nunca uma baixa sozinha.
- **Plano:** Confecção.

**Pronto quando:** o dono cadastra três rolos da mesma partida com larguras diferentes, roda o encaixe na largura do rolo mais estreito, reserva os rolos na OP, e o estoque cai pelos metros confirmados.

---

## Fechamentos da Fase 11

- **A conta das folhas num lugar só:** feito. `packages/export/src/spread.ts` (`@alinhavo/export/spread`, sem dependências) tem a ponta de enfesto, `pliesForTargets`, `pliesByColor`, `spreadMeters` e `spreadKg`; o encaixe (`spreadSummary` em `lib/encaixe/marker.ts`) e a Ordem de Corte (`computeSpreadPlan`) usam os dois a mesma conta, e um teste confere que dão as mesmas folhas, metros e peso para o mesmo risco e pedido.
- **Etapas marcadas como feitas neste documento:** feito.
- **Revisar as telas novas no navegador com uma conta de teste:** 11.7 a 11.9 revisadas em produção em 16/12/2026, na organização "Ateliê Rosa Choque" (OP da saia, remessa pela OP, link da facção no celular, conferência, pagamento e link trocado: tudo funcionou e o saldo bateu com a conta à mão). Corrigido depois: a grade saía em ordem alfabética ("G · M · P", ordem do jsonb; agora `sortSizes`), a situação da remessa sem acento ("Enviado para faccao"), o quadro de OPs no celular abria na coluna vazia (agora rola até a primeira com cartão) e o WhatsApp da facção abria sem o número cadastrado. Falta: 11.10 e 11.11, depois que os PRs #42 e #43 entrarem na `main` (a prévia pede o login da Vercel, e os rolos precisam da migração em produção).
- **Limitações conhecidas que ficaram:** o quadro de OPs não avisa quando faltam os metros dos rolos (só a página da OP); risco salvo na largura de um rolo mais estreito não conta para a ficha técnica (`usableMarker` exige a largura cadastrada no tecido). **Resolvido na Fase 13.5:** o risco ligado a uma OP também conta.

**O pacote mínimo do relatório (seção 4), sem o pagamento:** OP (11.8), painel e link da facção (11.7, 11.9), encaixe que bate a mesa e mostra R$ e metros (11.5, 11.6) e Resultados sem prejuízo (11.3). As outras etapas (11.1, 11.2, 11.4, 11.10, 11.11) são as do "logo depois" da seção 2.

Skills na execução: `agent-tech-lead` (engenharia), `dono-confeccao-faccao` (critérios e revisão de cada etapa) e `web-design-guidelines` (telas antes de cada PR).
