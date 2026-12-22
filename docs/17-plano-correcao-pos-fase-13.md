# 17 · Plano: o que o teste de 20/12 deixou (Fase 14, proposta em 20/12/2026)

**Situação:** aprovado pelo Paulo em 20/12/2026, com as cinco decisões como propostas. Da 14.1 à 14.10 feitas e publicadas juntas em 21/12/2026 (branch `publicar-fase-14`). A 14.12 foi feita em 21/12/2026: [relatório](relatorio-processo-completo-2026-12-21.md). As sobras da 14.6, da 14.9 e da 14.10 foram resolvidas na Fase 15 ([plano 18](18-plano-sobras-fase-14.md)), publicada em 22/12/2026. **A fase ainda não fecha:** na 14.1, o moodboard já responde pela OpenAI, mas os textos do produto continuam no Claude, que espera crédito na conta da Anthropic (a reserva pede a `OPENAI_TEXT_MODEL`); da 14.11 já saíram a OP sem piloto e o alerta de custo-minuto, e o resto é com o Paulo.

Origem: [relatório de 20/12](relatorio-processo-completo-2026-12-20.md), a mesma coleção refeita no app publicado depois da Fase 13. Os 7 graves de 18/12 estão resolvidos. Sobraram a IA do moodboard e 9 achados novos, quase todos pequenos. **O meio de pagamento fica de fora deste plano**, por decisão do Paulo: terá plano próprio.

**Ordem:** primeiro o que a cliente ou a facção veem e o que pode perder registro, depois os números que ainda discordam, por fim o acabamento. Cada etapa tem a sua branch, **a partir de `origin/main`**, e o seu PR. O modelo de cada uma segue a tabela do `CLAUDE.md`.

**Regras:** as mesmas dos planos 14, 15 e 16. Mudança de banco é migração nova, com teste no PGlite, RLS, `database.types.ts` e os dois lados do bloqueio por plano. Toda etapa termina com `npm run check` passando.

## O que conferi no código

Conferi na `main` em 769c4ad, a versão que o relatório testou.

| Achado | Causa | Certeza |
|---|---|---|
| IA do moodboard falha em ~22 s | O motivo gravado é `claude:tempo`, que só sai de `APIConnectionTimeoutError`. O prazo do SDK é 60 s com 1 nova tentativa (`AI_TEXT_REQUEST` em `lib/ai/failure.ts`), e a página tem `maxDuration = 300`: o corte vem de fora do código (gateway, rede ou o provedor). O motivo não tem a parte `openai:`, então `withReserve` recebeu a reserva nula. Ela só existe com `OPENAI_API_KEY` **e** `OPENAI_TEXT_MODEL` (`aiTextRoute` em `lib/ai/client.ts`). | Corte: **hipótese**. Reserva não tentada: confirmada. Falta da variável na Vercel: provável, conferir no painel |
| Kit leva a vista aberta | O kit chama `scene.capture(angle)` na vista que estiver na tela (`prova-studio.tsx`, perto da linha 554); nada volta para "Tecido". | Confirmada |
| Link aprovado não encerra | `revokeApproval` (`moldes/[patternId]/prova/actions.ts`) só apaga a linha de `approvals`. Não há estado "encerrado". | Confirmada |
| Dois preços para o mesmo metro | Resultados usa `pricePerMeterCents` de "Como era antes" (`lib/roi.ts`); o encaixe usa o preço do tecido (`lib/encaixe/marker.ts`). | Confirmada |
| 80 pilotos em dezembro | `pilots_cut` é digitado em Resultados (`resultados/actions.ts`). Não é conta do app; alguém digitou. A tela não estranha um número 10 vezes acima do normal. | Confirmada |
| Dica de 90° sem aviso; "contrafita" | `worseMarkerTips` e a opção `cross_grain` (`lib/encaixe/marker.ts`) dizem "contrafita" e não falam do caimento. | Confirmada |
| Dossiê: 1 custo × média de 2 alvos | `buildCollectionDossier` (`lib/collection.ts`) faz a média dos alvos de todos os produtos e a dos custos só dos que têm custo. | Confirmada |
| "Corpo do manequim" no realista | Título fixo em `components/prova/body-panel.tsx` (e na pergunta frequente de `lib/support-faq.ts`). | Confirmada |
| Produto fica em Aprovado com OP pronta | `create_production_order` (redefinida em `20261219110000_trava_da_piloto.sql`) só insere a OP, com o motivo da piloto em `alinhavo.motivo_sem_piloto` durante a transação; não mexe em `products.status`, e a tela não sugere. | Confirmada |
| Link da facção manda os números no endereço | O `<form>` do `ActionForm` não tem `action` nem `method` e envia por `onSubmit`. Antes de a página hidratar, o navegador envia sozinho, por GET para o próprio endereço, e nada é gravado. Vale para todo `ActionForm`, mas pesa nas páginas públicas (`/faccao`, `/aprovar`), abertas em celular lento. | Confirmada pela leitura; reproduzir antes de corrigir |
| Menores (cartão com o enviado, formulário da OP já enviada, "0 dias" e "menos de 1 dia") | Telas da OP e de `/faccao/[token]`. | Confirmada |

## Decisões do Paulo

As cinco aprovadas como propostas em 20/12/2026. A reserva da OpenAI (decisão 1) depende do Paulo configurar `OPENAI_API_KEY` e `OPENAI_TEXT_MODEL` na Vercel; a chave nunca vai para arquivo.

1. **Reserva da IA (OpenAI) em produção.** Hoje ela não existe, e uma falha do Claude vira erro na tela. **Proposta:** configurar `OPENAI_TEXT_MODEL` e a chave na Vercel (custo por uso; inventário com o Diretor de TI). Sem isso, a 14.1 só corrige o corte.
2. **Qual preço vale para a economia do encaixe.** **Proposta:** o preço do tecido de cada OP (o cadastrado no tecido do risco); sem preço no tecido, o de "Como era antes". Resultados diz qual usou. É o que o encaixe já mostra, e o tecido muda de preço por coleção.
3. **O que o link aprovado faz depois de encerrado.** **Proposta:** "Encerrar link" guarda a aprovação, o vídeo e a resposta, e o link passa a dizer "Este link foi encerrado pela confecção". Encerrar não sai da conta de Resultados. "Apagar" continua, no menu ⋯, com confirmação.
4. **Produto vai para Produção com a OP?** **Proposta:** ao criar a primeira OP, o produto passa para Produção na mesma operação (a trava da piloto já foi conferida ali, com o motivo quando faltou). Produto já em Produção não muda.
5. **Peças a 90° em tecido plano.** **Proposta:** pode, mas com aviso na hora de escolher e marcado no risco, na ficha e na Ordem de Corte ("risco com peças no contrafio"). Não bloqueia: a decisão é da modelista.

---

## Onda 1 · O que a cliente e a facção veem

### 14.1 IA do moodboard sai em produção (Sonnet; pequeno, decisão 1)
Branch: `fase-14-1-ia-tempo`.

- **Primeiro achar o corte**, antes de mudar código: o log da Vercel tem a linha `[ia] falha` com a mensagem e o `requestId` das duas falhas de 20/12. Conferir se `ANTHROPIC_BASE_URL` aponta para um gateway com prazo próprio, e se os textos do produto (o mesmo caminho) também falham.
- Só se o log mostrar prazo de intermediário (a conexão fica calada enquanto o modelo pensa): pedir em **streaming** e juntar a resposta no servidor (`messages.stream(...).finalMessage()`), que mantém a conexão viva. Vale para o moodboard e os textos do produto, pela mesma função.
- A reserva entra se a decisão 1 for sim. Com ela configurada, o motivo da falha passa a ter as duas partes (`claude:… openai:…`).

**Pronto quando:** uma sugestão de moodboard e uma de texto saem em produção, e o Superadmin › IA mostra a geração com sucesso. Teste com cliente falso para o caminho em streaming.

**Diagnóstico (20/12/2026, 22:59, reproduzido em produção):**
- Os logs de 20/12 à tarde já tinham sumido (o plano Hobby da Vercel guarda pouco). Pedi o moodboard de novo na Raiz Inverno: 25 s, "demorou demais". O log: `reason: 'claude:tempo', requestId: null, message: 'Request timed out.'`.
- **O pedido nem chegou ao provedor.** Sem `requestId`, ninguém respondeu. O SDK chama de "Request timed out" qualquer erro de rede com "timeout" no texto, inclusive o do Node quando **não consegue conectar** em 10 s. Duas tentativas de 10 s mais a espera entre elas dão os ~22–25 s. Não é o modelo demorando, e streaming não resolveria.
- **Desde novembro nenhum texto saiu pelo Claude**: no Superadmin › IA, os textos do mês têm 0 pelo Claude e 5 erros; as fotos saem pela OpenAI. O Claude passa pelo gateway de `ANTHROPIC_BASE_URL`, que não conecta a partir da Vercel.
- Na Vercel há `ANTHROPIC_BASE_URL`, `ANTHROPIC_API_KEY` e `OPENAI_API_KEY`; **falta `OPENAI_TEXT_MODEL`**, por isso a reserva nunca liga.
- **Causa:** o Paulo abriu a variável na Vercel: `ANTHROPIC_BASE_URL` tem uma **chave da API** (`sk-ant-…`), colada em 15/11 no lugar de um endereço. O cliente tentava conectar a esse texto. Não há gateway com problema.

**Feito no código (branch `fase-14-1-ia-tempo`):** os clientes de IA usam `networkFetch` (`lib/ai/network-fetch.ts`). Quando não há conexão, o registro passa a dizer "sem conexão" (`claude:conexao`), e não "tempo esgotado", e o log ganha a linha `[ia] sem conexão` com o endereço e o código de rede. O tempo-limite de resposta continua "tempo". Testes em `network-fetch.test.ts`, com os dois SDKs de verdade.

Também: `ANTHROPIC_BASE_URL` que não é `http(s)://` desliga o Claude (`isHttpUrl`), com a linha no log e o aviso no Superadmin › IA ("Claude desligado: ANTHROPIC_BASE_URL não é um endereço").

**Falta, com o Paulo (configuração na Vercel, não código):**
1. Apagar `ANTHROPIC_BASE_URL` (sem gateway, o Claude sai direto) e salvar de novo a chave em `ANTHROPIC_API_KEY`, já que a de lá não dá para ler.
2. Criar `OPENAI_TEXT_MODEL` com o nome do modelo de texto da OpenAI (decisão 1).
3. Fazer um novo deploy (variável nova só vale no deploy seguinte).
4. Pedir de novo o moodboard e um texto do produto e conferir o sucesso no Superadmin › IA.

### 14.2 Kit de aprovação sempre na vista Tecido (Sonnet, pequeno)
Branch: `fase-14-2-kit-tecido`.

- O kit muda para a vista Tecido, espera um quadro pintado, captura e grava o vídeo, e devolve a vista de antes.
- Lavagem do jeans: o kit leva a lavagem escolhida (é o tecido que a cliente vai ver).
- Captura avulsa fora da vista Tecido continua possível (serve para a modelista), mas o botão avisa: "Capturando a vista Pressão".

**Pronto quando:** com a vista Pressão aberta, o kit sai com o tecido. Teste em `lib/prova/kit.test.ts` para a regra de qual vista vale.

**Feito (branch `fase-14-2-kit-tecido`, 20/12/2026):** `buildKit` (`prova-studio.tsx`) troca para `KIT_VIEW` e pinta antes de capturar (a pintura e a captura são síncronas, então não há quadro a esperar), grava o vídeo com a vista presa no Tecido (botões de vista travados) e devolve a vista de antes. A lavagem já entra nas imagens pela vista Tecido e agora vai também para a aprovação (`ApprovalSettings.wash`, "lavagem escura" no link). O painel de Capturas avisa fora do Tecido (`captureViewWarning`). Testes em `kit.test.ts` e `approval.test.ts`.

**Falta conferir em produção:** o kit só aparece na Prova do painel (com login), então o caminho inteiro (vista Pressão aberta → kit → imagens e vídeo com o tecido → vista de volta) ainda não rodou num navegador. Ficou de fora, de propósito: a captura avulsa e o botão do Vídeo 360° continuam usando a vista aberta (só a avulsa avisa), e os dois alimentam o "Gerar link".

### 14.3 Encerrar o link sem apagar (Opus no banco, Sonnet na tela; médio, decisão 3)
Branch: `fase-14-3-encerrar-link`.

- Migração: `approvals.closed_at` e `closed_by` (pelo banco); `close_approval(id)` para quem edita moldes. `public_approval` e `decide_approval` tratam o encerrado como fechado ("encerrado pela confecção", sem as imagens). A Edge Function `aprovacao-video` recusa o vídeo de link encerrado (`approval_video_path` confere).
- Na lista do molde: "Encerrar link" na aprovação pendente ou respondida; "Apagar" vai para o ⋯ com confirmação que diz o que some (vídeo e a conta em Resultados).
- Testes em `tests-pglite/aprovacoes.test.ts` e no `handler.ts` da Edge Function.

**Pronto quando:** o link encerrado não abre nem mostra o vídeo, e a aprovação continua na lista e em Resultados.

### 14.4 Formulário público nunca envia pela metade (Sonnet, pequeno)
Branch: `fase-14-4-form-hidratado`.

- **Reproduzir antes:** abrir `/faccao/[token]` com a rede lenta e enviar antes de hidratar.
- `method="post"` no `<form>` do `ActionForm`: os números nunca mais vão para o endereço, o histórico do navegador ou o log da Vercel.
- O botão de enviar fica desligado ("Carregando…") até a página hidratar, para a pessoa não achar que enviou. Vale para todos, e é o que importa em `/faccao` e `/aprovar`.

**Pronto quando:** na rede lenta, não há como enviar antes de a página estar pronta, e os números nunca vão para o endereço.

---

## Onda 2 · Os números param de discordar

### 14.5 Um preço só para a economia (Sonnet; médio, decisão 2)
Branch: `fase-14-5-preco-economia`.

- `roiOrders`/`cutSummary` (`lib/roi-cuts.ts`) levam o preço do tecido de cada OP; sem preço, o de "Como era antes". A economia prevista usa a mesma regra.
- A tela diz o preço de cada linha ("13,1 m × R$ 42,00, preço do tecido") e quantos metros saíram pelo preço de antes.
- **Pilotos fora do normal:** acima de 3 vezes o "pilotos por mês" de antes, o campo pede confirmação ("80 pilotos em dezembro? Antes eram 6 por mês"). Sem bloquear.

**Pronto quando:** o mesmo risco dá a mesma economia em reais no encaixe e em Resultados. Testes em `roi-cuts.test.ts`.

### 14.6 Dossiê compara os mesmos produtos (Sonnet, pequeno)
Branch: `fase-14-6-dossie-custo`.

- Custo e alvo médios só dos produtos que têm os dois, com "1 de 2 produtos com custo e alvo" ao lado. O que falta aparece listado.

**Pronto quando:** na coleção do teste, o Dossiê compara R$ 63,63 com R$ 229,90 e avisa que a blusa está parcial. Teste em `collection.test.ts`.

### 14.7 Produto vai para Produção com a OP (Opus no banco, Sonnet na tela; pequeno, decisão 4)
Branch: `fase-14-7-status-com-op`.

- `create_production_order` passa o produto para Produção quando ele está antes disso, na mesma transação e **enquanto `alinhavo.motivo_sem_piloto` ainda vale** (o mesmo motivo serve para a OP e para o status), pelo `update` que `set_product_status` faz (gatilhos, eventos de tempo de produção, webhook). Produto já em Produção não muda.
- A tela da nova OP avisa antes: "O produto passa para Produção".
- Teste em `tests-pglite/ordem-producao.test.ts` e na trava da piloto (o motivo dado na OP vale para os dois).

**Pronto quando:** criar a OP da calça aprovada a põe em Produção, e o Dossiê conta certo.

---

## Onda 3 · Acabamento

### 14.8 90° em tecido plano com aviso (Sonnet, pequeno, decisão 5)
Branch: `fase-14-8-contrafio`.

- **Conferir o termo** com a base da modelista e um confeccionista: "contrafio" (provável) no lugar de "contrafita", na opção, na dica e nos testes.
- A dica passa a dizer o porquê: "Em tecido plano, peça no contrafio cai e encolhe diferente. Decisão da modelista."
- Escolhido o 90° em tecido que não é malha, aviso ao lado da opção. O risco salvo com peça a 90° fica marcado na lista, na ficha (consumo) e na Ordem de Corte.

**Pronto quando:** o risco da blusa do teste aparece marcado como "peças no contrafio" na ficha e na Ordem de Corte.

### 14.9 Rótulos e telas (Sonnet, médio)
Branch: `fase-14-9-acabamento`.

- Prova: o painel do corpo diz "Corpo" (ou "Corpo realista" / "Manequim", pelo escolhido); a pergunta frequente acompanha.
- Link da facção: depois de confirmar o recebimento, o cartão mostra o recebido (119), com o enviado na linha de baixo.
- OP: "Mandar para a facção" some quando a grade já foi toda enviada (fica "Tudo já foi enviado").
- Lavanderia: uma frase só para o tempo na etapa.
- Ficha da blusa em Produção sem prova: "Estágio 2 · Piloto (sem prova registrada)".
- Os da pausa: popover "Nova coleção" e menu ⋯ do produto cortados pela lista; zíper "aberto" com a caixa desmarcada na Prova.
- **Reproduzir antes** cada um da pausa; revisão com `web-design-guidelines` nos dois tamanhos.

**Pronto quando:** todos conferidos na tela com login, no computador e no tamanho de celular.

### 14.10 Nomes de borda do cós e rótulos no editor (Opus, `geometry`; pequeno)
Branch: `fase-14-10-cos-rotulos`.

- `edgeNames` no cós em parte separada: hoje sai "Cós frente · gancho" no centro. O centro do cós é "centro" e a borda de baixo, "costura da cintura" (já existe a regra). Teste com a "Calça completa".
- Rótulos de parte sobrepostos: `labelSpot` olha só a própria parte; com as partes perto, os textos se cruzam. Resolver na tela (o rótulo cede ou some no zoom pequeno) antes de mexer no lugar.

**Pronto quando:** a "Calça completa" abre com os nomes certos no painel e na Prova, e sem texto sobre texto no zoom padrão.

### 14.11 Conferências sem código
Somam-se à 13.16 (que continua aberta) e dependem do Paulo:
- uma OP enviada de verdade sem piloto (a recusa do banco com o rolo estreito já tem teste em `rolo-estreito.test.ts`);
- o alerta de custo-minuto num produto com sequência operacional;
- baixar e abrir a ficha, a Ordem de Corte, o romaneio e a planilha;
- o pesponto na Prova e o look inteiro assentado;
- os logins de modelista e estilista, e um celular de verdade;
- importar DXF, Scan com foto, dois blocos, listra, xadrez, tubo e foto de catálogo por IA.

**Limpeza da Ponto Firme:** depois da 14.3, **encerrar** (não apagar) os dois links de aprovação da calça que continuam abertos (até 01/01 e 03/01/2027); conferir os 80 pilotos de dezembro em Resultados.

### 14.12 Fechamento
Refazer o caminho do relatório em produção, conferir os itens desta lista e responder de novo à tabela de vereditos.

---

## Dependências

- 14.1 depende da decisão 1 só na parte da reserva; o diagnóstico começa já.
- 14.11 (limpeza dos links) vem depois da 14.3.
- 14.7 mexe na mesma função que a trava da piloto: conferir com o teste da 13.4.
- As outras são independentes e podem correr em paralelo, cada uma na sua branch.

## Cobertura do relatório

| Relatório | Onde |
|---|---|
| IA do moodboard (seção 3 e 6.2) | 14.1, decisão 1 |
| Achado 1 · kit na vista aberta (6.3) | 14.2 |
| Achado 2 · encerrar link (6.4) | 14.3, decisão 3 |
| Achado 3 · dois preços e 80 pilotos (6.5) | 14.5, decisão 2 |
| Achado 4 · 90° e "contrafita" | 14.8, decisão 5 |
| Achado 5 · Dossiê | 14.6 |
| Achado 6 · "Corpo do manequim" | 14.9 |
| Achado 7 · produto em Aprovado com OP | 14.7, decisão 4 |
| Achado 8 · formulário por GET | 14.4 |
| Achado 9 · cartão com o enviado | 14.9 |
| Achado 10 · menores e os da pausa | 14.9 e 14.10 |
| Ficha da blusa "Piloto" sem prova | 14.9 |
| Alerta de custo-minuto, pesponto (não conferidos) | 14.11 |
| O que não testei (seção 7) | 14.11 |
| O que ficou salvo (seção 8) | 14.11 |
| Meio de pagamento (6.1) | Fora: plano próprio, por decisão do Paulo |
