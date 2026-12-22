# 18 · Plano: as sobras do teste de 21/12 (Fase 15, proposta em 21/12/2026)

**Situação:** aprovado pelo Paulo em 21/12/2026, com as quatro decisões como propostas. A 15.1 está feita (branch `fase-15-1-custo-completo`), conferida na tela com login. A 15.2 está feita (branch `fase-15-2-quadros`, em pilha sobre a 15.1), medida na tela com login. A 15.3 está feita, conferida na tela com login, menos as três ações que gravam no banco (ver a etapa). A 15.4 está feita, medida na tela do `/experimentar`. A 15.5 e a 15.6 estão feitas (22/12/2026), cada uma com o que falta conferir na sua etapa. Da 15.2 à 15.6, tudo foi juntado na branch `publicar-fase-15`, com a qualidade 3D da Prova e o andar em looping, que correram à parte. A fase foi publicada em 22/12/2026 (PR 87) e conferida em produção: os pontos das etapas passaram, menos o HEX das cores do moodboard (ver a 15.7).

Origem: [relatório de 21/12](relatorio-processo-completo-2026-12-21.md). Só os pontos que o Paulo escolheu, na ordem dele: Dossiê (achado 1), quadros cortados (achado 2) e Acabado perdido (achado 3); depois as etiquetas do editor (achado 4), o aviso do rolo mais largo (achado 5) e os menores (achado 7).

**Regras:** as dos planos anteriores. Cada etapa tem a sua branch, a partir de `origin/main`, e o seu PR, e termina com `npm run check` passando. **Nenhuma etapa mexe no banco.** As telas são conferidas com login, porque a 14.9 foi dada por pronta e deixou sobra: aqui o "pronto quando" é medido.

## O que conferi no código

Na `main` em 18d9f68. "Confirmada" quer dizer lida no código; nada foi reproduzido na tela nesta rodada.

| Achado | Causa | Certeza |
|---|---|---|
| 1 · Dossiê | `latestCostCents` (`colecoes/[collectionId]/page.tsx:173`) usa o custo do material quando a ficha não tem o industrial. Há um segundo caso: com só lavanderia ou perda lançada, a ficha **tem** custo industrial, mas sem a costura. O mesmo número alimenta o teto. E o Dossiê escreve "Todos dentro do teto" sempre que ninguém passou, mesmo sem custo ou sem teto. | Confirmada |
| 2 · "Nova coleção" | O formulário usa cinco colunas a partir de 640 px **de janela** (`colecoes/forms.tsx:29`), mas o quadro tem no máximo 34rem (544 px). "Nova etapa" repete o padrão: quatro colunas em 40rem. | Confirmada |
| 2 · Menu ⋯ no celular | O menu é `absolute`, então o espaço reservado no fim da página para a barra de baixo não vale para ele; e a barra (`z-40`) fica por cima do menu (`z-30`). | Confirmada |
| 3 · Acabado perdido | `requestApproval` revalida a página do molde, e o Next atualiza a tela aberta. Os dados voltam iguais, mas como objetos novos, e o efeito que monta a Prova (`prova-studio.tsx:582`) depende da identidade deles: `measurementsBySize`, `fabricOptions` (pelo ajuste do tecido) e `lookOptions` (com look). Ele chama `dropFinish()` e recomeça a Prévia. As capturas ficam porque a chave delas compara valores. | Confirmada na leitura; reproduzir antes de corrigir |
| 4 · "dobra do saco" | `labelObstacles` desvia da linha interna, mas não do **texto** do rótulo dela, desenhado em `internals-layer.tsx`. | Confirmada |
| 4 · Seta do fio | Sem lugar livre, `labelSpot` tenta de novo ignorando os obstáculos e responde que coube. A tela nem chega a tentar só o nome. | Confirmada |
| 5 · Rolo mais largo | A OP passa a largura do rolo reservado no campo do tecido (`producao/[orderId]/page.tsx:179`), e o texto fixo diz "o tecido cadastrado" (`cut-order-pdf.ts:200`). Sobra e falta usam o mesmo aviso. | Confirmada |
| 7 · Mensagem da IA | `credito` usa o texto de "problema de configuração" (`lib/ai/collection-moodboard.ts:93`). | Confirmada |
| 7 · "Apagar aprovação" | O menu abre para a esquerda (`right-0`), e o botão ⋯ fica no começo da linha. | Confirmada |
| 7 · "Encerrar link" | O formulário envia direto, sem perguntar (`approvals-list.tsx`). | Confirmada |
| 7 · Cena esticada | O vídeo muda o canvas para 720 × 960, mas ele continua ocupando 100% × 100% da área na tela. | Confirmada |

## Decisões do Paulo

1. **Quando o custo conta como completo.** **Proposta:** a ficha precisa ter o custo do tecido e o valor da costura (informado ou pelo minuto). Aviamento cadastrado **sem preço** também deixa o custo incompleto, no Dossiê e em Materiais; hoje Materiais só avisa. Produto sem nenhum aviamento cadastrado pode estar completo, porque o app não sabe se a peça leva algum.
2. **Compra pronta.** Não há campo para o preço de compra da peça. **Proposta:** ela fica fora da média de custo e aparece como "compra pronta, sem custo de produção". Criar o campo seria outro plano.
3. **Produto incompleto e o teto.** **Proposta:** se só o que já está lançado passa do teto, o alerta continua, porque o custo só pode subir. Se está abaixo, o app diz "custo incompleto", nunca "dentro do teto".
4. **Rolo mais largo.** **Proposta:** vira nota comum, sem vermelho: "O rolo tem 152,0 cm úteis e o risco ocupa 149,9 cm: cabe, com 2,1 cm de sobra". O alerta vermelho fica só para o rolo em que as peças não cabem.

---

## Onda 1 · O que resolver primeiro

### 15.1 Dossiê e teto com custo incompleto (Sonnet, pequeno; decisões 1 a 3)
Branch: `fase-15-1-custo-completo`.

- Tirar a conta da página e criar em `lib/` uma função pura que lê a última ficha e devolve **o valor, se está completo e o que falta**. O critério é ter a costura, e não apenas existir um total.
- Usar essa função nos três lugares: Dossiê, chip "acima do teto" na lista e contagem da barra de mix.
- Médias só com custo completo e alvo. A lista do que falta diz a causa: "sem costura", "2 aviamentos sem preço", "sem ficha".
- O Dossiê lê a **última ficha**, não o cadastro. O texto precisa dizer "lance em Materiais e gere uma ficha nova"; senão a pessoa preenche e nada muda.
- Trocar "Todos dentro do teto" por "N de M dentro do teto", com os incompletos à parte. Sem teto, a frase some.
- Alinhar `pieceCost` (Materiais) à decisão 1.

**Testes:** sem custo industrial; só com lavanderia; completo; aviamento sem preço; compra pronta; incompleto acima e abaixo do teto; ficha antiga.

**Pronto quando:** na Raiz Primavera 2027, o Dossiê mostra **R$ 64,93**, "1 de 2 produtos com custo e alvo", e lista a blusa sem costura. Com um teto de R$ 30,00, a blusa aparece como incompleta, e não como dentro.

**Feito (21/12/2026):** `packCost` em `lib/pack-cost.ts`, usada no Dossiê, na lista, no quadro, na contagem do teto e no alerta da página do produto, que tinha a mesma conta repetida e não estava na lista acima. Em Materiais, o custo parcial que já passa do teto também avisa (decisão 3). `npm run check` passou. Na tela, com login: Dossiê em R$ 64,93, "1 de 2", blusa "sem costura"; Materiais com a calça em R$ 64,93 e a blusa em R$ 24,22 "parcial". A coleção não tem teto, então a frase do teto só foi conferida nos testes e no componente desenhado à parte.

### 15.2 Quadros que abrem dentro da tela (Sonnet, médio)
Branch: `fase-15-2-quadros`. Junta dois menores que ficam no mesmo lugar.

- **"Nova coleção":** duas colunas, como em "Novo produto": nome na linha inteira, temporada, datas e o botão embaixo. Rever "Nova etapa" do mesmo jeito.
- **Menu ⋯ do produto no celular:** abaixo de 768 px, o menu largo fica preso logo acima da barra de baixo, com altura máxima e rolagem por dentro. Só virar o menu para cima não basta: ele cresce quando o estágio pede o motivo.
- Aplicar isso só ao menu largo. Os cartões de coleção se deslocam ao passar o mouse, o que atrapalha um elemento fixo dentro deles.
- **"Apagar aprovação":** o menu abre para o lado que tem espaço (opção de alinhamento no `MoreMenu`).
- **"Encerrar link":** pergunta antes, como o "Apagar". O texto diz que a cliente deixa de ver as imagens, que a resposta fica guardada e que o link não reabre.

**Pronto quando:** em 375, 640, 768 e 1280 px, medido na página:
- o quadro inteiro fica dentro da janela, e nenhum campo tem menos de 120 px;
- no **último** produto da lista, "Salvar banca" pode ser tocado, inclusive com o motivo aberto;
- "Apagar aprovação" aparece inteiro, e cancelar o "Encerrar link" não muda nada.

**Feito (21/12/2026):** a medição achou mais do que o plano dizia. Em 375 px, "Editar", "Novo produto", "Nova etapa" e o ⋯ da coleção também saíam pela esquerda, e "Editar" saía até em 1280 px quando o nome da coleção é longo. Por isso, abaixo de 768 px os formulários abrem dentro da página, empurrando o resto (`ui.popoverRoot` e `ui.popover`); só o menu largo do produto fica fixo acima da barra. "Apagar aprovação" foi resolvido pondo o ⋯ no fim da linha, sem opção nova no `MoreMenu`: em 375 px, ao lado do "Encerrar link", o menu não caberia para nenhum dos lados. Medido em 375, 640, 768 e 1280 px: quadros e menus dentro da janela e "Salvar banca" ao alcance no último produto, com o motivo aberto. **Exceção:** em 375 px, os três campos de % do mix em "Editar" têm 92 px (cabem dois ou três dígitos). O "Encerrar link" foi testado numa página temporária com dados falsos, porque não havia link aberto: cancelar não envia nada, aceitar envia uma vez.

### 15.3 O Acabado fica depois do link (Opus, pequeno)
Branch: `fase-15-3-acabado-fica`. Vai no Opus porque mexe no efeito que monta a Prova inteira.

- **Reproduzir primeiro**, sem esperar 2 minutos: com a Prévia assentada, gerar um link e ver se volta "Montando a Prova…". É a mesma causa.
- Corrigir **pelo valor**: enquanto o conteúdo for igual, a Prova mantém o objeto anterior, nos três dados da tabela acima. A comparação é uma função pura, com teste.
- **Não** tirar a revalidação: a lista de aprovações precisa dela, e outras ações da mesma tela também atualizam a página.
- **Não** congelar os dados iniciais: se a tabela de medidas ou o tecido mudarem de verdade, a Prova tem de remontar.
- **Cena esticada no vídeo:** durante a gravação, o canvas mantém a proporção (`object-fit: contain`) e volta ao normal no fim, também em caso de erro.

**Pronto quando:** o Acabado continua na tela depois de gerar link com vídeo, registrar prova virtual com vídeo e salvar um manequim. Trocar tamanho, tecido ou pose **ainda** o descarta. A cena não estica durante a gravação, e o vídeo sai em 720 × 960.

**Feito (21/12/2026):** reproduzido na blusa de teste, com a mesma atualização da página que a ação provoca (`router.refresh()`), e **mesmo sem look**: a lista de outras roupas voltava vazia, mas nova. A comparação é `sameValue`/`keepSame` (`lib/same-value.ts`, com testes), usada por `useKept` (`lib/use-kept.ts`) nas medidas, no ajuste do tecido escolhido e nas outras roupas já escolhidas no look. Assim, mexer num tecido ou num molde que não está na Prova também não a remonta. No vídeo, `Stage.holdSize`/`releaseSize` prendem o tamanho: antes, a área mudar de largura no meio da gravação também mudava o tamanho do vídeo.

Medido na tela: depois da atualização, o Acabado fica e a Prévia não recomeça, com e sem look; a Grade inteira com look segue de onde estava; trocar o tamanho descarta o Acabado, e pose e tecido remontam a Prova; durante a gravação a cena fica em 720 × 960 com `contain`, volta ao normal no fim, e o vídeo sai em 720 × 960. **Falta conferir** com as ações de verdade (gerar o link com vídeo, registrar a prova virtual com vídeo e salvar um manequim), que gravam no banco de produção: fica para o Paulo autorizar ou para a 15.7.

---

## Onda 2 · Depois

### 15.4 Etiquetas do editor (Opus, `geometry`; pequeno)
Branch: `fase-15-4-etiquetas`.

- Na tela, o espaço do rótulo da linha interna passa a contar como obstáculo, com a mesma conta de posição usada para desenhá-lo. Conferir também o texto do pique e o da etiqueta de acabamento.
- `labelSpot` passa a dizer se o lugar está livre ou se ignorou os obstáculos.
- Nova ordem na tela: etiqueta inteira em lugar livre; só o nome em lugar livre; sem lugar, nenhum texto naquele zoom (o nome continua na dica do mouse).
- PDF e DXF **não mudam**: lá a etiqueta precisa sair sempre.

**Pronto quando:** na "Calça completa", com e sem produto ligado, nenhuma etiqueta cruza o fio, uma linha interna ou outro texto na escala de 46%. Teste automático com as partes do exemplo, e os testes de PDF e DXF passam sem alteração.

**Feito (21/12/2026):** a medição achou mais um cruzamento, fora do "Saco do bolso": a etiqueta das costas encostava no texto do pique "gancho". `labelSpot` devolve `clear` (lugar livre), e a regra da tela está em `lib/editor/canvas-labels.ts`: os textos do canvas são desenhados e evitados pela mesma conta. Entram o rótulo da linha interna, o nome do pique, o "dobra", o **número da costura**, a etiqueta de acabamento e o furo, também os da parte vizinha. PDF e DXF não mudaram.

Medido na tela (a caixa de cada texto contra o fio, as linhas e os outros textos): a "Calça completa" sem produto em sete zooms, de 47% a 92%, e com referência e tecido a 46%, 47% e 80%; os outros exemplos a 46% e no zoom de abertura (menos o vestido, medido só a 46%), com referência e tecido. Nenhum cruzamento. O teste automático repete a conta em todos os exemplos, com e sem produto. O "com produto" foi simulado na demonstração, com os mesmos dados que o painel manda; não foi aberto com login.

**O que muda para quem usa:** com produto ligado a etiqueta tem cinco linhas, e a 46% não há lugar livre para elas na perna: na frente ela passava por cima do fio, e nas costas não sobra espaço entre o fio e os textos dos piques e das costuras. Agora a frente e as costas mostram só o nome nesse zoom, e a etiqueta inteira volta ao aproximar (a 80% já aparece).

### 15.5 Aviso do rolo (Sonnet, pequeno; decisão 4)
Branch: `fase-15-5-aviso-rolo`.

- A Ordem de Corte passa a saber de onde veio a largura: do rolo reservado ou do cadastro. O texto diz a origem certa.
- Falta e sobra viram campos separados. A falta segue a regra de hoje (a largura que as peças ocupam) e continua em vermelho. A sobra vira nota comum, na tela e no PDF.
- O peso do enfesto continua pela largura do rolo.
- O teste de `cut-order-pdf.test.ts` hoje **exige** o alerta com 1.520 mm. Ele muda de propósito.
- O encaixe também avisa quando o rolo escolhido é mais largo (`rollWidthWarning`). Ali o aviso ajuda, porque ainda dá para refazer o risco na largura do rolo: fica como está.

**Pronto quando:** a OP com o rolo de 152 cm e o risco de 150 cm mostra a nota, sem vermelho, na tela e no PDF. O rolo de 147 cm continua recusado.

**Feito (22/12/2026), branch em pilha sobre a 15.1:** a Ordem de Corte recebe as larguras dos rolos reservados à parte da largura do cadastro (`reservedRollWidthsMm`), e o texto diz "o rolo reservado", "o rolo reservado mais estreito" (com mais de um) ou "o tecido cadastrado". O alerta da falta passa a citar a largura que as peças ocupam, que é a que a conta usa. A nota sai com mais de 5 mm acima da largura do risco, o mesmo limite de antes.

Dois acertos a mais no PDF: o cabeçalho mostrava a largura do rolo como se fosse a do tecido, e agora mostra as duas; e as linhas compridas, que saíam da folha (o alerta de largura e o descanso de malha), agora quebram.

`npm run check` passou. Os dois casos (rolo de 152 cm e de 147 cm) foram abertos no PDF e na caixa do plano de enfesto, esta numa página temporária com dados falsos. **Falta conferir** na OP de verdade, com login: fica para a 15.7. A recusa do rolo de 147 cm na reserva é do banco e não mudou.

### 15.6 Mensagem da IA sem crédito (Sonnet, muito pequeno)
Branch: `fase-15-6-mensagem-ia`.

- Falta de crédito ganha texto próprio: "A IA está fora do ar no momento. Já registramos a falha; tente mais tarde." A cliente não tem como resolver o crédito, que é da conta do Alinhavo, então a mensagem não fala dele.
- Conferir as mensagens dos textos do produto e da foto de catálogo para o mesmo caso.
- O Superadmin › IA continua mostrando o motivo exato.

**Pronto quando:** o teste com cliente falso, simulando crédito esgotado, devolve o texto novo e grava o motivo de crédito.

**Feito (22/12/2026):** o texto novo vale nos três usos da IA: moodboard, textos do produto e foto de catálogo. A foto dizia "ou o crédito acabou", e isso saiu. O limite de gastos da OpenAI também passa a contar como crédito.

**Junto, a pedido do Paulo:** o moodboard passa a sair pela OpenAI, com a mesma chave das fotos (`OPENAI_API_KEY`), e o Claude vira a reserva. O modelo é o `gpt-6.1-terra`, porque o de imagem não escreve texto. Assim ele não depende mais do crédito da Anthropic nem da `OPENAI_TEXT_MODEL`. Os textos do produto continuam no Claude. Testado com clientes falsos; a chamada de verdade fica para a 15.7.

### 15.7 Fechamento
Publicar e refazer só estes pontos em produção, no computador e no tamanho de celular. Atualizar o plano 17 (14.6, 14.9 e 14.10) e o `CLAUDE.md`.

**Feito (22/12/2026)**, em produção, no Ateliê Ponto Firme, com dados marcados "teste Claude":
- **15.1:** o Dossiê deixa o produto sem ficha fora da média e o lista.
- **15.2:** em 375 px, os formulários e menus da coleção cabem na tela.
- **15.3:** com o Acabado na tela (2 min 27 s de cálculo), gerar o link com vídeo, registrar a prova virtual com vídeo e salvar um manequim não o descartam nem remontam a Prova. O vídeo sai em 720 × 960 e toca no link, em 375 px.
- **15.4:** na calça com produto ligado, no zoom de abertura, nenhuma etiqueta de parte cruza outro texto.
- **15.5:** na OP, o rolo de 152 cm com o risco que ocupa 139,8 cm mostra a sobra como nota, sem vermelho. O PDF não foi reaberto em produção.
- **15.6:** o moodboard respondeu com a chamada de verdade. A mensagem de crédito esgotado continua conferida só com cliente falso.

**Achados:**
1. **Cores do moodboard todas com o mesmo HEX:** as cinco cores vieram com `#1B2A4A`. É o valor que `normalizeColorPalette` põe, calada, quando não reconhece o HEX recebido (só aceita `#RRGGBB`). A resposta crua não fica guardada, então o formato que veio não é conhecido.
2. **Notificações no celular:** em 375 px, o quadro do sino sai 62 px pela esquerda. É anterior à Fase 15.
3. **Ombro da blusa na Prova:** o corpo do manequim aparece junto da costura do ombro na Prévia, em "Alta" e em "Leve", também nas capturas. Não se sabe desde quando.
4. **Números das costuras no editor** encostam no nome de alguns piques.

**Corrigidos (22/12/2026), branch `correcoes-fase-15`:**
- **Achado 1:** `readHexColor` lê o HEX sem "#", curto, com transparência ou com texto em volta. O que não der para ler fica vazio: a tela pede a cor, a cartela não salva sem ela, e o log da Vercel diz o formato que veio (`[ia] moodboard: HEX não reconhecido`). Falta repetir o moodboard em produção.
- **Achado 2:** no celular, o quadro do sino ocupa a largura da tela. No `/painel`, os cartões "Continuar de onde parou" com nome longo alargavam a página (506 px em 375 px), e isso também saiu.

- **Achado 3:** os triângulos do tecido (30 mm) entravam até 6 mm no corpo na beira do ombro. O corpo é desenhado 1 cm mais ao fundo, só na profundidade (`body-shader.ts`); a simulação e os mapas não mudam. Conferido no manequim em pé, de frente, de lado e de costas. Falta olhar o corpo realista e o movimento.
- **Achado 4:** o nome do pique procura lugar livre em volta da ponta (`notchSpots`), com teste em todos os exemplos. Os números das costuras ainda se encostam entre si em partes muito pequenas, como o cós.

---

## Ordem e dependências

- As etapas não dependem uma da outra. A ordem é de prioridade: 15.1, 15.2, 15.3 e depois o resto.
- A 15.1 e a 15.2 mexem em `colecoes/[collectionId]/page.tsx`, em trechos diferentes. Fazer uma depois da outra evita conflito.
- As decisões 1 a 3 valem para a 15.1, e a 4 para a 15.5. A 15.2 e a 15.3 podem começar sem elas.

## Cobertura do pedido

| Pedido | Onde |
|---|---|
| Achado 1 · Dossiê com custo incompleto | 15.1 |
| Achado 2 · "Nova coleção" e menu ⋯ no celular | 15.2 |
| Achado 3 · Acabado perdido ao gerar o link | 15.3 |
| Achado 4 · etiquetas do editor | 15.4 |
| Achado 5 · aviso do rolo mais largo | 15.5 |
| Achado 7 · mensagem da falha da IA | 15.6 |
| Achado 7 · menu "Apagar aprovação" e confirmação do "Encerrar link" | 15.2 |
| Achado 7 · cena esticada durante o vídeo | 15.3 |

## Fora deste plano

- **Achado 6 (diferença de R$ 1,93 entre o encaixe e Resultados):** não estava na lista. A causa são os 3 cm de ponta por folha, que entram nos metros confirmados do rolo: 15 folhas × 3 cm = 0,45 m, que dão os R$ 1,93. A correção é descontar as pontas em `orderSaving` (`lib/roi-cuts.ts`), se o Paulo quiser incluir.
- Meio de pagamento, crédito da Anthropic e `OPENAI_TEXT_MODEL` (14.1), e as conferências e a limpeza da 14.11.
