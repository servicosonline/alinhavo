# 15 · Plano: o que a modelista pediu (Fase 12, aprovada em 16/12/2026)

Origem: `docs/relatorio-modelista-2026-12-18.md`. A modelista usou o app em produção, no Ateliê Ponto Firme. Ela não compraria hoje. A Prova 3D e o encaixe já convencem, mas o editor serve para **ajustar** um molde que já existe, não para **construir** um. Além disso, ela não traz a biblioteca que tem no Audaces ou no Lectra, a quebra de bloco avisa mas não dá para fazer, e a ficha não tem as medidas da peça pronta.

**Fora deste plano:** a assinatura e o pagamento (seção 1, "antes de tudo"), como no `docs/14`.

**Ordem:** segue a prioridade do próprio relatório. Primeiro o pacote mínimo: 1 importar DXF e 2 construção básica, que bastam para ela usar o app no dia a dia; depois 3, 4 e 5, que fazem do app o CAD de produção dela. O resto da seção 2 vem depois. Em cada bloco, o pequeno e certo vai antes do que ainda pede decisão. Cada etapa tem a sua branch e o seu PR. O modelo de cada etapa segue a tabela do `CLAUDE.md`.

**Regras para toda etapa que mexe no banco:**
- uma migração nova;
- teste no PGlite em `tests-pglite/`;
- `org_id` e RLS em toda tabela;
- `database.types.ts` atualizado à mão;
- o bloqueio por plano nos dois lados, em `private.plan_allows` e em `planAllows` (`lib/plans.ts`);
- um gatilho no `activity_log` para cada ação de negócio nova.

**Regras para toda etapa que mexe em `packages/geometry`:** função pura com teste. Toda operação que renumera segmentos leva junto costuras, acabamentos, piques, pences e dobra (`remapSeams`, `remapFinishes`, `remapNotchesAndDarts`, `remapFold`), com teste de propriedade.

Toda etapa termina com `npm run check` passando.

## O que já conferi no código

- **Importar DXF:** `importDxfAama` existe (`packages/export/src/dxf-import.ts`, com teste) e nenhuma tela o chama. O banco já tem a origem `importacao` em `pattern_origin`, então o import não precisa de migração para isso.
- **Costura que não fecha:** a tolerância é fixa em 0,5 mm (`seamIssuesAcrossSizes(doc, 0.5)` em `pattern-editor.tsx`). O teste `examples.test.ts` garante que as costuras dos exemplos fecham. Por isso, os 1,8 mm que ela viu na costura 1 devem ter vindo da grade estendida até G2 (os tamanhos novos andam com o passo do regular), e não do exemplo. A etapa 12.8 confirma isso antes de mexer no exemplo.
- **Piques e pences:** já seguem a renumeração dos segmentos (`remapNotchesAndDarts` em `splitSegment` e `removePoint`). Não há bug escondido aí.
- **Encolhimento:** `applyShrinkageCompensation` amplia as partes e não registra nada no documento.
- **Folga da Prova:** as regiões são busto, cintura, quadril, coxa, joelho, boca e braço (`EASE_REGIONS`). Não tem gancho, e a folga só é medida com o corpo em pé.
- **PDF:** só sai em folhas A4 e um tamanho por vez (`pdf.ts`).
- **Encaixe:** a caixa "Tecido com sentido (não gira peças)" (`encaixe-studio.tsx`) repete o modo de giro `one_way` da 9.3.

## Decisões do Paulo (aprovadas em 16/12/2026, todas como propostas)

1. **Duas bases (quebra de bloco).** Há dois caminhos:
   - **(a) Barato:** "Separar em dois blocos" duplica o molde com a faixa plus, põe o base no meio dessa faixa e liga os dois moldes (`patterns.block_of`). A ficha e o encaixe juntam os dois.
   - **(b) Caro:** faixas de grade no mesmo documento, cada uma com o seu tamanho base e a sua gradação. Isso mexe na gradação, na Prova, no encaixe e na exportação, e precisa manter a regra "trocar o base nunca muda um tamanho".

   **Aprovado:** (a) agora; (b) só se a (a) não bastar na prática.
2. **Corpos plus size, petite e 60+.** A decisão de 15/11 continua valendo: nenhum número entra sem fonte. As opções são:
   - **(a)** comprar as normas ABNT (NBR 16933, 16060, 15800) e preencher os modelos de tabela;
   - **(b)** o Paulo trazer uma tabela real de uma confecção, com autorização;
   - **(c)** "estender a tabela": a partir da tabela da própria confecção, o app acrescenta tamanhos pelo passo de gradação dela e acrescenta petite e 60+ como multiplicadores (como os `BODY_TYPES`), tudo marcado como **estimativa** na tela e na Prova.

   **Aprovado:** (c) agora, e (a) quando houver verba.
3. **Pique do outro lado da costura: gravado ou deduzido?** Gravado, ele vira um pique comum, que a modelista pode mover, e leva um vínculo (`pairOf`) para o app avisar se os dois se desencontrarem. Deduzido, ele sempre acompanha, mas não pode ser mexido. **Aprovado:** gravado com vínculo, que é como a bancada trabalha.
4. **Encolhimento aplicado duas vezes:** recusar, ou trocar pelo novo %? **Aprovado:** recusar e oferecer "Desfazer encolhimento" (a conta inversa, exata) seguido de aplicar de novo.
5. **Biblioteca de bases:** um molde da organização marcado como "base" (aparece no "começar de" junto com os exemplos), ou uma tabela à parte? **Aprovado:** a marca no molde (`patterns.is_base`). É uma migração pequena e reaproveita versão e permissões.

---

## Fase 12 · Do ajuste à construção do molde

### 12.1 Formato do molde, schema 8 (Opus, `packages/geometry` e banco; médio)
Branch: `fase-12-1-schema-8`.
**Situação:** Feito na branch, falta o PR. Migração `20261216200000_moldes_schema_8.sql`; linhas e furos em `packages/geometry/src/internal.ts`; testes em `schema-8.test.ts` e `tests-pglite/moldes.test.ts`.

Uma subida de formato só, com todos os campos opcionais que as etapas seguintes vão preencher. Assim são uma migração e uma `migratePattern`, e não cinco:
- `Seam.ease` (embebimento combinado, mm, positivo = o lado `a` maior) e `Seam.tolerance` (mm, padrão 0,5);
- `Piece.lines` (linhas internas livres: reta ou cúbica com pontos presos a pontos da parte, para que sigam a gradação, e um rótulo, como "bolso" ou "vinco");
- `Piece.holes` (furos: ponto, mais deslocamento e diâmetro);
- `Notch.pairOf` (o pique correspondente do outro lado da costura);
- `PatternDocument.shrinkage` (`{ warpPct, weftPct, fabricId?, appliedAt }`).

Inclui a migração da trava de `pattern_versions.document` (schema 8) e a validação dos campos novos em `validatePattern`. Nenhuma tela ainda.

### 12.2 Encaixe: um controle só para o sentido do tecido (Sonnet, pequeno)
Branch: `fase-12-2-sentido-encaixe`.
**Situação:** Feito na branch. O risco salvo já mostrava "tecido com sentido" pelo `oneWay` gravado; a tela de risco salvo não tem formulário, então não havia o que abrir no modo.

Tira a caixa "Tecido com sentido (não gira peças)". O modo de giro "Tecido com sentido/pé (só 0°)" passa a ser o único controle. Um risco salvo com `oneWay` abre no modo `one_way`.

### 12.3 Importar DXF-AAMA (Sonnet na tela, Opus se o leitor precisar de ajuste; médio)
Branch: `fase-12-3-importar-dxf`.
**Situação:** Feito na branch. Recurso de plano `importar` (migração `20261216210000_importar_dxf.sql`), tela `components/import/dxf-import-studio.tsx`, regras em `lib/import-dxf.ts`. Visto no navegador com o DXF da calça exportado pelo próprio app. **Melhoria a fazer:** o leitor traz cada vértice da curva como um ponto (dezenas por borda); para editar e graduar bem, as curvas precisam virar cúbicas sem perder a correspondência dos pontos entre os tamanhos.

- **No painel:** "Importar DXF" em Moldes, para quem edita moldes, no plano Modelista ou acima. O DXF é lido no navegador por `importDxfAama`, a tela mostra as peças (camadas lidas, tamanhos achados, avisos) e a pessoa confirma. Isso grava um molde novo na versão 1, com `origin: "importacao"`, por uma ação no molde de `createPatternFromScan`, e o servidor valida o documento de novo.
- **Sem login:** `/experimentar/importar` abre o DXF direto no editor público.
- **Depende do Paulo:** arquivos DXF reais exportados do Audaces e do Lectra. Sem eles, o teste fica só nos arquivos que o próprio app gera.

### 12.4 Construção básica I: duplicar, espelhar e medir (Sonnet, com o Opus em `geometry`; pequeno)
Branch: `fase-12-4-duplicar-medir`.
**Situação:** Feito na branch. `packages/geometry/src/construct.ts` (`duplicatePiece`, `mirrorPiece` com eixo vertical, horizontal ou `{ segment }`, `straightMeasure`, `outlineMeasure`; testes em `construct.test.ts`); no editor, a faixa Selecionar | Medir (teclas V e M; `lib/editor/measure.ts`), Duplicar e Espelhar no painel da parte e "Espelhar a parte por este segmento" no segmento reto. As outras ferramentas entram na faixa com as suas etapas.

- `duplicatePiece` (cópia com ids novos, sem as costuras) e `mirrorPiece` (por um eixo vertical, horizontal ou por um segmento reto; o contorno anda ao contrário, e a dobra, os piques e os acabamentos seguem);
- ferramenta **Medir**: a distância entre dois pontos quaisquer (inclusive de partes diferentes) e o comprimento ao longo do contorno entre dois pontos, com ΔX e ΔY, em cm com vírgula;
- o **trilho de ferramentas** no editor: Selecionar, Medir, Linha, Furo, Cortar, Paralela, Pence e Abrir e girar. Cada ferramenta acende quando a sua etapa chega.

### 12.5 Construção básica II: linhas internas, furos e paralela (Opus em `geometry`, Sonnet na tela; médio)
Branch: `fase-12-5-linhas-furos-paralela`.
**Situação:** Feito na branch. Edição em `packages/geometry/src/internal-edit.ts` (`anchorAt`, linha, furo, `addParallelLine`) e `parallelPiece` em `construct.ts` (testes em `internal-edit.test.ts`); parte aberta e par espelham linhas e furos (`unfold.ts`, teste em `schema-8.test.ts`); DXF-AAMA com linhas na camada 8 e furos na 13, lidas de volta pelo import (teste de ida e volta em `dxf-import.test.ts`); PDF 1:1 com linhas tracejadas e furos. No editor: ferramentas Linha (L) e Furo (F), camada `internals-layer.tsx`, painel `internals-panel.tsx` (rótulo, diâmetro, apagar, paralela da parte) e "Paralela deste segmento". **Limites:** o furo novo entra com 4 mm (`HOLE_DIAMETER_DEFAULT`, a pessoa troca; o DXF não guarda diâmetro); a paralela da parte usa a mesma gradação da parte de origem (boa para distâncias pequenas); a paralela de curva é aproximada (Tiller-Hanson, ~2 mm na curva da saia de teste a 2 cm).

- desenhar e editar `lines` e `holes` no canvas, com a gradação pelos pontos de origem;
- **paralela:** a partir de um segmento ou da peça inteira, a uma distância escolhida, criar uma linha interna ou uma parte nova (pertingal, vista, forro), pelo mesmo offset da margem de costura (`seam-allowance.ts`);
- **parte aberta e par:** hoje `unfoldPiece` e `pairCopy` tiram `lines` e `holes` das peças derivadas (12.1). Aqui elas passam a ser espelhadas por `transformInternals`, com as âncoras levadas aos pontos espelhados; o mesmo vale para `mirrorPiece` (12.4);
- **exportação:** no DXF-AAMA, linhas internas na camada 8 e furos na camada 13 (drill holes); no PDF 1:1, as linhas e os furos aparecem; o leitor de import (12.3) também passa a trazer as camadas 8 e 13.

### 12.6 Construção III: cortar e juntar partes (Opus, `packages/geometry`; grande)
Branch: `fase-12-6-cortar-juntar`.
**Situação:** Feito na branch. `packages/geometry/src/cut-join.ts`: `cutPiece` (reta entre dois lugares do contorno), `cutPieceByLine` (linha interna reta, prolongada até o contorno; a linha some) e `joinPieces` (por uma costura de sentido oposto; a segunda parte gira até a borda da primeira). Testes em `cut-join.test.ts`: área nos três tamanhos, dobra nas duas metades, pique e zíper na metade certa, costura nova sem diferença em nenhum tamanho, cortar e juntar volta ao contorno (reta, curva e pala na dobra, que volta com uma dobra só). No editor: "Cortar aqui" em cada linha reta do painel de linhas e "Juntar as duas partes por esta costura" no segmento costurado. **Limites e avisos:** a costura do segmento cortado se desfaz (aviso); zíper que atravessa o corte sai (aviso); as duas metades ficam com a mesma posição na Prova (aviso para conferir); juntar recusa bordas de comprimentos diferentes (mais de 1 mm), embebimento, costura de sentido igual, partes desenhadas em sentidos contrários e cortar par diferente; ao juntar, bordas retas que continuam uma na outra viram um segmento só (a curva cortada fica em dois pedaços, mesmo contorno). As pernas de pence exportadas no DXF (camada 8) voltam no import como linhas internas.

- **Cortar** uma parte por uma reta ou por uma linha interna. Exemplos: o recorte do pala, a vista da frente.
- **Juntar** duas partes por uma costura entre elas.

É a operação de mais risco do plano. Cada parte que sai leva as costuras (as que ficam inteiras de um lado; a cortada se desfaz, com aviso), os acabamentos, os piques, as pences, a dobra, o fio e a gradação dos pontos, e o corte cria a costura nova entre as duas metades. Testes de propriedade: a área se conserva, as costuras continuam válidas e cortar e juntar volta ao contorno original.

### 12.7 Construção IV: transferir pence e abrir e girar (Opus, `packages/geometry`; grande)
Branch: `fase-12-7-pence-abrir-girar`.
**Situação:** Feito na branch. `packages/geometry/src/dart-spread.ts`: `transferDart` (corta da ponta até o lugar novo, fecha a pence girando um lado em volta da ponta e abre a boca nova reta, com a pence no meio dela; gira o lado sem a dobra, senão o mais curto, ou o escolhido) e `spreadPiece` (cada corte com a sua posição nas duas bordas e a sua abertura, `SpreadCut`; `evenSpreadCuts` dá o ponto de partida igualmente espaçado; a borda que abre e a presa podem ter mais de um segmento seguido, como a cabeça da manga; cortes que se cruzam são recusados; cada fatia gira em volta da ponta na borda presa; a fatia da dobra fica parada; a borda que abre vira curva lisa pelo meio das aberturas e a presa é alisada nas emendas, com o mesmo comprimento). As duas dividem o contorno por `splitContour` (extraído do corte da 12.6). Testes em `dart-spread.test.ts`: ângulo e ponta da pence conservados, contorno de fora (sem as bocas) com o mesmo comprimento, reta e curva, os dois lados, pernas desenhadas batendo nas pontas da boca, transferir e voltar devolvendo o desenho; cada corte abrindo a sua medida na cabeça de manga em duas curvas; no godê, dobra parada, lateral com o mesmo comprimento, barra crescendo ~3 × 4 cm e cintura igual. No editor: "Transferir" em cada pence (escolhe o lugar novo clicando no contorno) e "Abrir e girar (godê, franzido)" no segmento (bordas, "Distribuir" e uma linha por corte com as duas posições e a abertura). **Limites:** a pence nova abre maior quando o lugar novo fica mais longe da ponta (é o mesmo ângulo); onde a pence fechou a borda fica com um bico (aviso para suavizar); costura do segmento dividido se desfaz, e o modelo de costura liga um segmento a um segmento: para costurar de novo, divida a borda da outra parte na mesma medida (o aviso diz isso; numa transferência para a lateral a costura da lateral sempre sai); a gradação dos pontos que giram é girada junto e a dos pontos novos é interpolada (aviso para conferir); os cortes do abrir e girar são retos e a posição é digitada (ainda não desenhada com a ferramenta Linha). O desenho da pence passou a aceitar meia boca até meio segmento (antes 45%), para a pence transferida, que ocupa o segmento inteiro.

- **Transferir pence por pivô:** escolher a pence e o novo lugar no contorno. O app corta do novo lugar até o vértice, fecha a pence antiga girando aquela metade da parte em volta do vértice, e a abertura aparece no lugar novo, com a mesma profundidade de ângulo.
- **Abrir e girar (slash and spread):** a modelista escolhe linhas de corte e quanto abrir cada uma (mm na borda). O app gira cada fatia em volta do pivô e redesenha a borda como curva lisa. É o godê, a franzida e a manga bufante.

As curvas são cortadas pelo `t` exato (`bezier.ts`), e a gradação dos pontos novos é interpolada pela dos vizinhos (como o short do exemplo), com aviso para conferir. Testes: o ângulo da pence se conserva e o comprimento da costura de fora se conserva na transferência.

### 12.8 Embebimento por costura e piques nos dois lados (Opus em `geometry`; médio)
Branch: `fase-12-8-embebimento-piques`.
**Situação:** Feito na branch. **A causa do aviso era o exemplo**, não a grade até G2: a lateral do quadril da calça tinha 1,7 mm a mais na frente em todos os tamanhos, e a lateral da perna 0,7 mm no P. As costas foram redesenhadas (ponto T e a curva do quadril) e `examples.test.ts` passou a exigir que nenhum exemplo abra com o aviso (`seamIssuesAcrossSizes` vazio). Embebimento e tolerância em `seams.ts` (`setSeamEase`, `setSeamTolerance`, `seamTolerance`; `seamLengths` dá `ease` e `off` = diferença − embebimento); atalhos `SEAM_EASE_PRESETS` (manga 1, 1,5 e 2 cm, ombro ½ cm) e `SEAM_TOLERANCE_PRESETS` (0,5, 1 e 2 mm) em `presets.ts`. Pares de piques em `notch-pairs.ts` (`acrossSeam`, `pairNotchAcrossSeam`, `unlinkNotch`, `realignNotchPair`, `notchPairIssues`, `addAntiTwistNotches`; testes em `notch-pairs.test.ts`); `updateNotch` passou a guardar o `pairOf` (antes perdia ao mover) e `removeNotch` solta o par. Textos dos avisos em `apps/web/src/lib/editor/seam-alerts.ts` (com teste). No editor: no painel da costura, "Embebimento", "Quem embebe", os atalhos, "Usar a diferença" e "Tolerância"; em cada pique, "Repetir do outro lado", "Par em …", "Desligar" e, desencontrado, "Pôr o par no lugar"; na perna da calça, "+ Piques antitorção (jeans)" no lugar dos 5 piques num segmento só; o alerta do editor junta as costuras e os pares desencontrados. Visto no navegador com a calça do `/experimentar`. **Limites:** o par fica na mesma fração do comprimento, então o embebimento se divide por igual ao longo da costura (na cabeça de manga, onde ele se concentra em cima, a modelista move o pique e o par avisa); as alturas dos antitorção são regras de bancada (quadril a 70% da profundidade do gancho, joelho 1,15 profundidade abaixo do gancho, barra 10 cm acima da linha da barra) e saem do desenho no tamanho base, com o Y para baixo, como o `edgeNames`.

- **Primeiro:** reproduzir o aviso que a modelista viu (exemplo da calça → grade até G2) e achar a causa. O exemplo só é corrigido se o teste mostrar que é ele o desencontrado.
- `seamIssuesAcrossSizes` passa a comparar `diff − ease` contra a `tolerance` de cada costura. No painel da costura: "Embebimento: X cm" e "Tolerância", com atalhos (cava × cabeça de manga 1 a 2 cm).
- **Pique espelhado:** "Repetir do outro lado" cria o pique na costura parceira, no `t` certo. Em `opposite` é `1 − t`, em `same` é `t`, ajustado pelo comprimento quando há embebimento. Os dois ficam ligados por `pairOf`, e o editor avisa quando eles se desencontram.
- **"+ piques antitorção (jeans)":** divide os piques pela lateral e pela entreperna, por `edgeNames` (quadril, gancho, joelho na lateral, joelho na entreperna e barra), e já cria os pares do outro lado.

### 12.9 Encolhimento com memória (Sonnet, com o Opus em `geometry`; pequeno)
Branch: `fase-12-9-encolhimento`.
**Situação:** Feito na branch. `packages/geometry/src/shrinkage.ts`: `applyShrinkage(doc, { warpPct, weftPct, fabricId? }, appliedAt)` amplia **o molde inteiro** (o registro é do documento) e grava `shrinkage`; recusa um molde já compensado; `undoShrinkage` faz a conta inversa e tira o registro. A escala (`scalePieceByGrain` em `edit.ts`) passou a girar em volta da **média dos pontos** de cada parte (o centro da caixa saía do lugar com o fio girado e o desfazer deslocava a parte) e leva também o deslocamento dos acabamentos presos a um ponto. Testes em `shrinkage.test.ts`: ida e volta a ≤ 0,1 mm com fio a 0°, 30°, 45° e 90°, curva, gradação, linha, furo e etiqueta; recusa da segunda aplicação. No editor, o bloco "Encolhimento" no painel do molde (fora de uma parte; saiu o "Compensar encolhimento" por parte, que não gravava nada): campos com o % do tecido do produto, "Aplicar no molde inteiro", o texto "Encolhimento aplicado: urdume 3%, trama 5% (Denim 12 oz)" e "Desfazer encolhimento"; avisos quando o tecido do produto mudou, quando o % do tecido mudou e quando o tecido não tem % ("a confirmar"); regras em `apps/web/src/lib/editor/shrinkage.ts` (com teste). O registro só guarda o tecido quando os campos são o % dele (digitado = "digitado à mão"). Na ficha, campo opcional `patternShrinkage` (`patternShrinkageOf`, `patternShrinkageText`) na tela, no PDF e no `.xlsx`: compensado ou não e se bate com o tecido. Sem migração (o campo é do schema 8). Visto no navegador no `/experimentar` (aplicar e desfazer). **Limites:** com urdume diferente de trama, uma costura entre partes de fios diferentes passa a acusar diferença depois de aplicar (é o que o tecido faz; o aviso fica); a tela com o tecido do produto só foi conferida pelos testes (precisa de login).

- aplicar grava `shrinkage` no documento, com o % vindo do tecido do produto ligado ao molde; uma segunda aplicação é recusada (decisão 4);
- "Desfazer encolhimento" faz a conta inversa, com teste de ida e volta;
- o editor mostra "Encolhimento aplicado: urdume 3%, trama 5% (Denim 12 oz)", e avisa quando o tecido do produto mudou ou quando o % do tecido mudou depois de aplicado;
- a ficha mostra se o molde está compensado.

### 12.10 Duas bases na mesma grade (Opus no banco, Sonnet na tela; médio, decisão 1)
Branch: `fase-12-10-dois-blocos`.
**Situação:** Feito na branch (`splitBlocks` em `grading.ts`, migração `20261217100000_dois_blocos.sql`, `split_pattern_blocks`, `blocksNestPieces`, ficha com `block`). O molde separado fica com o regular numa versão nova (o histórico guarda a grade inteira); o plus nasce molde novo na versão 1, com a mesma tabela de medidas, e não tem produto: a ficha e o encaixe do produto do regular juntam os dois. A fila de encaixes ainda não junta os blocos (recusa avisando). No plano Grátis a separação é recusada, porque o plus é um molde a mais.

Pelo caminho (a):
- o alerta de quebra de bloco (`blockBreakWarning`) ganha o botão "Separar em dois blocos";
- o app duplica o molde (migração: `patterns.block_of` e `block_label`, por exemplo "regular" e "plus"), tira de cada molde os tamanhos da outra faixa (`setSizes`) e põe o base no meio da faixa plus;
- o molde mostra "Bloco regular 36–44 · Bloco plus 46–54", com link entre os dois;
- o produto pode ligar os dois blocos: a ficha junta as duas grades e o encaixe aceita peças dos dois na mesma demanda.

Testes de RLS para o vínculo.

### 12.11 Tabela da peça pronta na ficha (Opus em `geometry`, Sonnet em `export`; grande)
Branch: `fase-12-11-medidas-peca-pronta`.
**Situação:** Feita (2026-12-18), sem publicar. Além do pedido: lateral, ombro, decote, cava, barra e boca da manga, pelas bordas com nome. A altura do quadril, da coxa e do joelho é andada ao longo da costura, e não na horizontal do desenho. Ficam de fora, com aviso: quadril, coxa e joelho quando a calça tem cós, pala ou recorte em parte separada; quadril de saia; busto e comprimento total; e, no conjunto (duas roupas no mesmo molde), a medida que sai nas duas. A tolerância vai por medida (volta do corpo ± 1,0 cm, decote ± 0,2 cm, resto ± 0,5 cm), porque a regra por nome da 9.2 é da tabela do corpo. A piloto é guardada num tamanho só, antes ou depois da lavanderia.

A medida sai do **molde 2D** por tamanho, e não da Prova 3D (`ease.ts` depende da simulação e só mede em pé).
- **`garmentMeasurements(doc, tamanho)`:**
  - comprimentos pelas bordas com nome (`edgeNames`): cintura, gancho da frente e das costas, entrepernas e boca;
  - voltas pela soma das larguras das partes num nível (quadril, coxa e joelho), na linha de costura, com a altura de cada nível tirada do gancho e da barra;
  - o que não tem regra segura fica de fora, avisado.
- **Depois da lavanderia:** a mesma tabela reduzida pelo encolhimento do tecido (12.9), ou "a confirmar" quando o tecido não tem encolhimento cadastrado.
- **Tolerância:** pela zona, reaproveitando a 9.2 (`defaultMeasurementToleranceMm`), agora sobre a peça pronta.
- **Na ficha:** campo opcional novo `garmentChart` no formato 1, na tela, no PDF e no `.xlsx`, ao lado da tabela do corpo. A modelista pode corrigir um valor medido na piloto, e a ficha mostra os dois.

### 12.12 PDF de plotter e etiqueta do molde (Sonnet; médio)
Branch: `fase-12-12-pdf-plotter`.
**Situação:** Feita (2026-12-18), sem publicar e sem conferir numa plotter de verdade. No rolo e no A0, as partes são arrumadas no papel (podem girar 90°) e o quadrado de 10 cm vai no alto da primeira folha; cada página do rolo tem até 5 m, o limite dos leitores de PDF. O ninho leva a linha de corte, os piques e as marcações de cada tamanho, sem a linha de costura, com um tracejado por tamanho (10 diferentes; depois repetem) e legenda, e sai também em A4. O tecido da etiqueta é o nome do tecido do produto nas partes do principal; nas outras, a matéria-prima. Na tela, com a parte pequena demais, fica só o nome. No DXF, a seta do fio continua uma linha simples na camada 7.

- **PDF:** em A0 ou na largura do rolo (90, 120 ou 160 cm), além do A4, com o ninho de tamanhos (todos sobrepostos, um traço por tamanho) ou um tamanho por vez;
- **etiqueta de cada parte**, na tela, no PDF e no DXF (texto na camada 15): referência, parte, tamanho, tecido ou matéria-prima, "cortar N" (dobra e par contam) e a seta do fio.

### 12.13 Biblioteca de bases e gradação reutilizável (Sonnet, com o Opus em `grading.ts`; médio)
Branch: `fase-12-13-bases-gradacao`.
**Situação:** Feita (2026-12-18), sem publicar; a parte do painel (marcar como base, começar de uma base, copiar de um molde da organização) não foi conferida numa conta de verdade, só nos testes. Migração `20261218200000_biblioteca_de_bases.sql`. O molde novo copia a versão atual da base, com a tabela de medidas ligada e o encolhimento já aplicado. A cópia entre moldes casa primeiro a parte (nome; sem ela, o id) e só depois o ponto dentro dela, porque os nomes A, B, C se repetem em cada parte; a pessoa pode trocar de qual parte vem. Moldes com grades de nomes diferentes (P/M/G e 36–44) são recusados: o base deste precisa existir no outro. Tamanho que o outro não tem segue o passo regular ou, na gradação irregular, fica como estava, com aviso.

- **marcar como base:** migração `patterns.is_base`; quem edita moldes marca e desmarca; as bases aparecem no "Começar de" junto com os exemplos;
- **copiar a gradação:** de um ponto para outros (mesmo ΔX/ΔY, ou espelhado em X para o outro lado da dobra) e de um molde para outro pelo nome do ponto, com uma prévia do que casou e do que ficou de fora. Funções puras em `grading.ts`, com o teste de que trocar o base continua sem mudar tamanho nenhum.

### 12.14 Prova: folga sentada e gancho (Opus, `packages/cloth`; grande)
Branch: `fase-12-14-folga-sentada-gancho`.
**Situação:** Feita em 18/12/2026, com dois desvios do plano:
- **O veredito sai do molde, não da roupa simulada sentada.** Na simulação, a calça sentada passa de 2× o limite até em tecido plano com 6 cm a mais de gancho (os corpos são rígidos e o tecido prende na virilha): o aviso dispararia em quase toda calça de tecido plano. A conta usada é a volta da roupa no molde contra a volta do corpo sentado, e a pressão é o quanto o tecido teria de esticar, sobre o limite dele.
- **O gancho fica só na leitura em pé** (altura e comprimento) e não entra no "não senta". Uma calça que só aperta no gancho ao sentar **não é acusada**; a tela diz isso logo abaixo do veredito e o que olhar na piloto. Decidido em 18/12/2026 (o Paulo deixou a escolha pelo que é melhor para a modelista): um aviso parcial deixaria passar gancho curto e acusaria calça de cintura baixa.

A volta no molde é até 6,4 cm maior que a vestida quando a calça desce na cintura; por isso há a resposta do meio, "No limite: confira na piloto" (`SIT_MARGIN`).

O limiar (100% do limite do tecido) continua valor de olho, a calibrar com peça de verdade.

- **Gancho na leitura:** a altura do gancho (do gancho da roupa ao do corpo, em mm) e o comprimento (costura do gancho na roupa contra a volta do corpo pelo entrepernas), na vista Folga e na 10.2;
- **Folga sentada:** os planos de folga medidos no corpo sentado (o corpo vem dos ângulos da pose, então quadril e coxa seguem o osso), com a tabela pressão + folga por região;
- **Veredito:** "não senta" quando a pressão passa do limite do tecido no quadril, na coxa ou no gancho sentada. O limiar é um valor de olho, a calibrar, e a tela diz isso.

Testes com a calça de teste em `test-garments.ts`, nas duas poses.

### 12.15 Corpos plus size, petite e 60+ (Sonnet, com o Opus em `body/`; médio, decisão 2)
Branch: `fase-12-15-corpos-estendidos`.
**Situação:** Feita em 18/12/2026, sem publicar; as telas do painel (estender, confirmar, a marca na Prova e na ficha) não foram conferidas numa conta de verdade, só nos testes. Migração `20261218210000_tabela_estendida.sql`.
- **A marca vai até o fim.** "Estimado" fica gravado em cada medida (`measurements.estimated`) e aparece na grade, na Prova, no diário (prova virtual), no manequim salvo e na ficha (PDF, Excel e API). Digitar um valor ou usar "confirmar" no tamanho tira a marca.
- **O passo vem só dos dois últimos tamanhos da confecção.** Se eles são da faixa regular e os novos são plus, a tela avisa que o corpo plus costuma crescer mais na barriga, no braço e na coxa.
- **O corpo realista chega à medida no plus grande.** O modelo tem limite: um 60 (cintura de 120 cm) saía com a cintura 6,7% menor, e a roupa pareceria folgada. Agora a pele do tronco é alargada até busto, cintura e quadril baterem (`widenTorso`; testado até cintura de 132 cm no feminino e 135 no masculino). A distribuição do volume (mais na frente e nos lados) é de olho, a calibrar. Nos corpos largos os braços também abrem um pouco (`armsOut`): a mão entrava no quadril e prendia a saia e a calça. Se uma medida ainda faltar, a Prova avisa.
- Petite e 60+ são multiplicadores de olho, a calibrar com medidas de verdade.

Pelo caminho (c):
- "Estender a tabela" na tabela de medidas: novos tamanhos pelo passo dos últimos tamanhos, marcados `estimado`;
- petite e 60+ como tipos de corpo aproximados (`BODY_TYPES`), avisados na Prova como estimativa;
- a Prova diz "corpo estimado" sempre que alguma medida veio de estimativa.

Nenhum número sem fonte entra nos modelos de tabela.

### 12.16 Encaixe: mexer peça à mão (Opus em `packages/nesting`, Sonnet na tela; médio)
Branch: `fase-12-16-encaixe-manual`.
**Situação:** Feita em 18/12/2026, sem publicar; salvar pela tela não foi conferido numa conta de verdade (a tela foi conferida com os moldes de exemplo, sem login; a conferência do servidor, nos testes). Sem migração.
- **O risco salvo não muda:** o que foi mexido é gravado como um risco novo. Só dá para mexer num risco da versão atual do molde.
- **A folga pedida conta como sobreposição:** peça mais perto que ela também fica em vermelho e bloqueia o salvar.
- **Defeito antigo achado e corrigido:** o motor sobrepunha peças de blusa e camiseta (~12 mm na camiseta com o 90° liberado), porque a triangulação do Clipper às vezes devolve só parte da peça. **Riscos salvos antes desta correção podem ter sobreposição**, principalmente os feitos com 90° na contrafita: o risco salvo com sobreposição agora aparece em vermelho, com o aviso de não cortar.

- no risco calculado ou no salvo: arrastar a peça, girar 180° (ou 90° no modo `cross_grain`) e "encostar" (a peça desliza até tocar a vizinha ou a borda, pelo NFP já calculado);
- sobreposição em vermelho, com o salvar bloqueado enquanto houver uma;
- comprimento e aproveitamento recalculados na hora;
- o servidor continua conferindo por `buildMarkerLayout`, que ganha o teste de sobreposição para as posições vindas da tela.

### 12.17 Encaixe: listra, xadrez, tubular e ramado (Opus, `packages/nesting`; grande)
Branch: `fase-12-17-encaixe-listra-tubular`.
**Situação:** Feita em 18/12/2026, sem publicar; a tela foi conferida com o molde de exemplo, sem login (salvar numa conta de verdade não foi conferido; a conferência do servidor, nos testes). Migração `20261218220000_tecido_listra_tubular.sql`.

Decisões tomadas na implementação, a confirmar com a modelista:
- **Casa peça com peça, não peça com a mesa:** os dois lados de cada pique em par caem no mesmo lugar da listra, mas a roupa pode começar em qualquer altura dela. Posicionar a listra na roupa (centro do xadrez no centro da frente) ficou de fora.
- **Nem tudo casa no xadrez:** na largura, a volta do corpo raramente fecha no rapport. Vale a ordem da mesa: centro, lateral, cava e o resto. O que não fecha pelo próprio molde aparece na tela com a diferença em cm e não impede de salvar.
- **Sem piques em par, nada casa:** a tela avisa e manda marcar os piques no editor.
- **Com listra ou xadrez não há giro de 90°**, e as peças da mesma roupa vão todas no mesmo sentido.
- **Largura da malha em tubo = a do tecido aberto** (tubo de 90 cm na mesa = 180 cm), no cadastro e no risco. Assim o consumo, o peso e a ficha não mudam de conta. Na mesa, o risco tem metade.
- **No tubo fechado só casa a listra atravessada.** Parte sem par, sem dobra e sem simetria deixa uma cópia espelhada sem uso: conta como perda e aparece na tela.
- **O risco em DXF e PLT não corta a dobra do tubo:** a peça na dobra sai com o contorno aberto ali.
- **A fila de encaixes recusa listra, tubo e ourela** (encaixa-se na tela do produto).

- **Listra e xadrez:**
  - o tecido ganha o rapport (mm no fio e na trama);
  - o molde marca os pontos de casamento (piques com `pairOf` da 12.8, por exemplo centro da frente e lateral);
  - o encaixe só aceita posições em que esses pontos caem na mesma fase do rapport.
- **Tubular:** a largura útil é a do tubo aberto ou dobrado, e a parte na dobra encosta na dobra do tubo.
- **Ramado:** uma margem de ourela nas duas bordas, que não entra na largura útil.

Os testes de propriedade (casamento cumprido, nenhuma sobreposição) ficaram em `match.test.ts`, ao lado dos de `nest.test.ts`.

### 12.18 Conferências que dependem do Paulo (sem código, ou só correções)
Branch: as correções que saírem daqui.
**Situação:** A fazer. Precisa de arquivos ou equipamento do Paulo.

São os itens que a modelista não testou (seção 4):
- **Scan com foto real** de molde de papel, tirada no celular. É o que decide a compra da modelista de PME.
- **O DXF-AAMA do app aberto no Audaces e no Lectra.**
- **O PLT do risco numa plotter.**
- **O PDF do molde em A0 e no rolo, impresso numa plotter** em 100%, conferindo o quadrado de 10 cm (12.12).
- Aplicar o encolhimento e conferir as medidas depois. **Coberto na 12.9** pelo teste de ida e volta em `packages/geometry/src/shrinkage.test.ts` (desfazer = a lavagem, escala por 1 − %); falta só a peça real lavada.
- O diário de provas físicas e o lacre da piloto, no celular e no tablet, durante uma prova.

---

## Cobertura do relatório

| Item do relatório | Etapa |
|---|---|
| §1.1 Ferramentas de construção | 12.4 (duplicar, espelhar, medir), 12.5 (linhas internas, furos, paralela), 12.6 (cortar e juntar), 12.7 (pence e abrir e girar) |
| §1.2 Importar DXF | 12.3 |
| §1.3 Quebra de bloco que dá para fazer | 12.10 |
| §1.4 Medidas da peça pronta, antes e depois da lavanderia | 12.11 |
| §1.5 Casamento de costura com tolerância e embebimento | 12.8 |
| §2 Piques antitorção na costura inteira | 12.8 |
| §2 Encolhimento com memória | 12.9 |
| §2 Biblioteca de bases e gradação reutilizável | 12.13 |
| §2 PDF de plotter | 12.12 |
| §2 Etiqueta do molde completa | 12.12 |
| §2 Folga sentada | 12.14 |
| §2 Gancho na leitura de folga | 12.14 |
| §2 Corpo plus size, petite e 60+ | 12.15 |
| §2 Mexer peça à mão no encaixe | 12.16 |
| §2 Listra, xadrez, tubular e ramado | 12.17 |
| §2 Dois controles para o sentido do tecido | 12.2 |
| §4 Não testei (5 itens) | 12.18 |
| Pagamento da licença | Fora (como no `docs/14`) |
