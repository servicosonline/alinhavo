# 05 · Roadmap

Cada fase termina com algo usável e testável. Executar em passos, com checkpoint ao fim de cada um.

## Fase 0 · Fundação
- Repositório no GitHub, monorepo, Next.js, Tailwind, shadcn/ui.
- Projeto Supabase, migrações iniciais (orgs, membros, convites), RLS.
- Login, criação de organização, convite de membro.
- CI (lint, tipos, testes, build) e deploy na Vercel com prévia por PR.

**Pronto quando:** dois usuários de organizações diferentes não enxergam os dados um do outro (teste automatizado de RLS).

## Fase 1 · Molde
- Tabelas de medidas e grades.
- Editor 2D: partes, retas, curvas, piques, fio.
- Gradação por regras e visualização da grade sobreposta.
- Margem de costura e medição de costura.
- Versões do molde; exportação PDF em escala e DXF-AAMA.

**Pronto quando:** uma saia-base graduada em 5 tamanhos é exportada em DXF e abre corretamente num visualizador DXF-AAMA; PDF impresso em A4 confere com régua.

## Fase 2 · Prova (MVP fecha aqui)
- Corpo paramétrico ajustado às medidas da tabela.
- Malha das partes, posicionamento, costuras, simulação XPBD com colisão.
- Mapa de pressão e de folga.
- Três presets de tecido (malha, plano leve, jeans) e duas poses.
- Ajuste na Prova vira nova versão do molde.
- Captura de imagem e link público de aprovação.

**Pronto quando:** o fluxo do vídeo de referência (calça + top, +4 cm na barra, −3 cm na alça) é refeito ponta a ponta sem sair do navegador.

## Fase 3 · Coleção
- Coleções, cronograma com alertas, status do produto.
- Ficha técnica gerada dos dados do molde e do tecido.
- Comentários em tempo real.

## Fase 4 · Encaixe (feita)
- Motor de encaixe em Web Worker; demanda por tamanho; aproveitamento.
- Fila de encaixes; exportação DXF/HPGL.
- Consumo de tecido alimentando a ficha técnica.

## Fase 5 · Scan, look e acabamentos
- Digitalização por foto com marcadores.
- Look com várias peças e camadas; prova da grade inteira.
- Acabamentos (pesponto, zíper, estampa); vídeo 360°.

## Fase 6 · IA e integrações
- Ficha e descrição de produto por IA.
- API pública e webhooks para ERP.
- Fotos de catálogo geradas a partir da Prova.

## Fase 7 · O que a Audaces 3D tem e o Alinhavo não (análise de 15/11/2026)
Lista tirada da análise do concorrente (Audaces 360 / 3D). Situação atualizada em 14/12/2026: todos os itens abaixo já estão na `main` (as branches citadas foram integradas e não há branch pendente).

- **Biblioteca de tecidos, poses (braço dobrado, braços abertos) e salto:** no ar (PR #13).
- **Manequim salvo com nome** (`body_presets`): pronto, branch `bases-e-manequim`. Ligar a um cliente da confecção depende de um cadastro de clientes, que ainda não existe.
- **Bases prontas sem manga** (blusa, vestido, short) e **manga no braço** (formato 6 do molde): pronto, branch `bases-e-manequim`. **Bases com manga** (manga base, camiseta, blusa com manga): prontas, na `main` (simuladas em pé e de braços abertos em `examples.test.ts`).
- **Presets de costura** (margem por tipo de costura, passos de gradação) e **acabamentos prontos** (pesponto duplo de jeans, zíper invisível, etiqueta de composição pelo tecido): pronto, branch `presets-costura`.
- **Kit de aprovação em um clique** (frente, costas, lado e vídeo 360°, botão "Montar kit de aprovação" nas Capturas): pronto, branch `kit-aprovacao`.
- **Pose sentada:** pronta (`BodyPose: "sentada"`, banco `bodySeat`/`seatCollider`, posicionamento ao longo da coxa em `placeGarment` e teste da calça e da saia sentadas em `garments.test.ts`).
- **Zíper aberto ou fechado no look, lavagem do jeans, bordado e pedraria (formato 7 do molde):** pronto, branch `audaces-item-6`.
- **Corpo realista (MakeHuman) e play de movimentos** (andar, correr, dançar, acenar, sentar, agachar, deitar): estudado em `docs/09-estudo-corpo-e-movimento.md`. **M1 (play com os 7 movimentos no manequim atual): pronto, branch `audaces-item-6`. M2 (corpo realista MakeHuman, opção "Corpo: Manequim | Realista" na Prova): pronto, branch `corpo-realista`.** Gestante, membro cortado e salto no corpo realista: prontos (`main`, commit `1661938`). **M3 (movimentos capturados da CMU): pronto, branch `fase-7-m3-cmu`.** Andar, correr, dançar, acenar e agachar vêm da captura; sentar (cadeira) e deitar continuam escritos à mão (ver `docs/09`).

**Pronto quando (cumprido; branches na `main`):** a pose sentada veste a calça e a saia sem atravessar o corpo nem o assento (teste em `garments.test.ts`). O M3 também está feito (branch `fase-7-m3-cmu`).

## Fase 8 · Estilista (decidida em 28/11/2026)
Origem: `docs/12-auditoria-estilista.md`, uma análise feita só pelo código. Ela concluiu que a estilista de PME contrataria o Alinhavo hoje apenas como complemento. Ordem aprovada pelo Paulo em 28/11/2026, com uma branch e um PR por etapa.

- **8.1 Diário de provas, lacre da piloto e trava de encolhimento (pronto, branch `fase-8-1-provas-lacre`).** Cada produto registra de 1 a 3 rodadas de prova: data, quem provou, notas de fio, assentamento, linha, equilíbrio, folga e tempo de vestir, e fotos. Depois vem o botão "Lacrar piloto". Regra do lacre, conforme a skill da estilista: o lacre **trava** a ficha definitiva (medidas, tolerâncias, materiais e variantes). Para destravar, a própria estilista clica, informa o motivo, e o app grava uma nova revisão com quem destravou e quando. Não há aprovação de terceiros. Comentários, fotos e catálogo continuam editáveis. A trava de encolhimento avisa ao mover para "Produção" um produto cujo tecido não tem encolhimento informado.
  **Pronto quando:** a estilista registra 3 provas com foto pelo celular e lacra a piloto; a ficha baixada mostra "Lacrada em" e o histórico das provas; qualquer edição da ficha definitiva depois do lacre exige destravar com motivo, e a revisão fica registrada.
- **8.2 Mix, preço-alvo, teto de custo na coleção e exportação da ficha em planilha `.xlsx` (pronto, branch `fase-8-2-mix-preco-alvo`).** Cada produto ganha uma categoria (básico, elaborado ou fashion), um preço-alvo e um teto de custo próprio opcional. A coleção ganha meta de mix (somando 100%) e teto de custo. **Quem define é a estilista, no app** (decisão do Paulo em 28/11/2026). Além do PDF, a ficha técnica também exporta em planilha `.xlsx` (OOXML, sem dependências externas) com abas de Resumo e Tecido, Consumo e Custos, Aviamentos, Peças do Molde, Tabela de Medidas e Provas/Lacre.
  **Pronto quando:** a coleção mostra a pirâmide real ao lado da meta e destaca o produto cujo custo de ficha passou do teto.
- **8.3 Variantes de cor e Ordem de Corte visual (pronto, branch `fase-8-2-mix-preco-alvo`).** Junta-se à Frente 5 do `docs/11`. Cada variante registra tecido principal, forro, zíper, viés, linha, avisos em destaque e quantidade por tamanho. A Ordem de Corte é imprimível em PDF, com um card colorido por variante e avisos em destaque, como "não passar a ferro".
  **Pronto quando:** um produto com 3 cores gera a Ordem de Corte em PDF, com um card e uma grade por variante, que a facção consegue seguir sem ter a piloto daquela cor.
- **8.4 Reedição, ficha progressiva, cotas e consumo em 3 estágios (pronto na `main`, branch `fase-8-4-reedicao-ficha-progressiva-cotas-consumo`).** Marcar um produto como reedição de outro (`reissued_from_product_id`), com nova prova obrigatória se o tecido mudar (bloqueio no banco em `seal_product` e aviso na tela); ficha progressiva em 3 estágios (`desenvolvimento` | `piloto` | `definitiva`); cotas automáticas no desenho técnico plano (`FlatSketchPart.widthMm`/`heightMm` renderizados em tela e no PDF); consumo linear comparado entre estimado (80%), piloto (`pilot_consumption_m`) e encaixe no tamanho-base, com alerta de desperdício acima de 15%.
- **8.5 Cartela de cores e de tecidos, moodboard (Gate 2), banca de croquis (Gate 3) e briefing de estampa e lavanderia (pronto na `main`, branch `fase-8-5-cartela-moodboard-briefing-banca`).** Na coleção: aba "Cartela e Moodboard" com conceito/direção criativa (`moodboard_notes`), cartela de cores oficial com seletor HEX e código Pantone (`color_palette`) e seleção de tecidos aprovados da biblioteca (`fabric_palette_ids`). No produto e na coleção: decisão na banca de croquis (`sketch_board_decision`: pendente, aprovado ou descartado) e origem de produção (`sourcing_mode`: produção própria / insourcing vs. compra pronta / private label / outsourcing). No produto e na ficha técnica (PDF e `.xlsx`): briefings técnicos de superfície/estampa/bordado (`surface_briefing`) e de lavanderia/beneficiamento (`laundry_briefing`), travados pelo lacre da piloto.
- **8.6 Homologação de Lab-Dip/Strike-Off por variante, sugestão por IA no Gate 2 (Moodboard e Cartela) e Dossiê da Coleção na Etapa 10 (pronto).** Nas variantes de cor (`product_colorways`): homologação visual e técnica de tingimento (`lab_dip_status`) e estamparia/superfície (`strike_off_status`) com notas do lote (`homologation_notes`), travadas pelo lacre da piloto e exibidas na Ficha Técnica (PDF e `.xlsx`) e na Ordem de Corte. No Gate 2 da coleção: botão "Sugerir conceito e cartela com IA" (`suggestCollectionMoodboardAndPalette`, reservado via `reserve_collection_ai_generation` no balde mensal da organização). Na coleção (Etapa 10 / Gate 5): aba "Dossiê" (`CollectionDossierView` + `buildCollectionDossier`) consolidando funil da banca de croquis, divisão Insourcing × Outsourcing, pirâmide de mix planejada vs. realizada, aderência ao teto de custo, peças-piloto lacradas e memória de modelos reeditados (carryover).

Skills na execução: `agent-tech-lead` (engenharia), `estilista-producao-moda` (critérios e revisão de cada etapa), `modelista-producao-moda` (revisão da 8.1), `dono-confeccao-faccao` (revisão da 8.3) e `web-design-guidelines` (revisão das telas antes de cada PR).

## Fase 9 · Modelista Industrial e Chão de Fábrica / Facção (pronta)
Origem: `docs/11-roadmap-personas-confeccao.md` (Frentes 4 e 5), consolidando as exigências empíricas das skills `modelista-producao-moda` (CBO 3188-10) e `dono-confeccao-faccao`.

- **9.1 Alerta de Quebra de Bloco (*Block Break*) na gradação (`@alinhavo/geometry`).** `blockBreakWarning(sizes)` em `grading.ts` detecta quando uma mesma grade cruza da faixa regular (`PP–G` ou `34–44`) para a faixa plus size (`GG+` ou `46–62`) e exibe aviso fundamentado no painel de Grade do Editor 2D (`pattern-editor.tsx`) recomendando revisar ângulos de cava, ombro e gancho traseiro ou separar em dois blocos.
- **9.2 Tolerâncias de auditoria de qualidade (Portão 2) na Ficha Técnica (`@alinhavo/export`).** `defaultMeasurementToleranceMm` e `toleranceCm` em `tech-pack.ts` atribuem tolerância automática por zona anatômica (`± 0,2 cm` em gola/colarinho/decote/punho, `± 1,0 cm` em contornos totais de busto/cintura/quadril/barra e `± 0,5 cm` nas demais medidas), exibida em coluna dedicada no PDF (`tech-pack-pdf.ts`) e na planilha `.xlsx` (`tech-pack-xlsx.ts`).
- **9.3 Controle explícito de giro no Encaixe (`@alinhavo/nesting` + `@alinhavo/web`).** `NestRotationMode` (`two_way`: $0^\circ/180^\circ$, `one_way`: sentido único $0^\circ$ para veludo/pelo/estampa corrida, `four_way`: $0^\circ/90^\circ/180^\circ/270^\circ$ para tecidos planos sem sentido ou entretelas) validado de ponta a ponta no motor (`nest.ts`), no layout salvo (`layout.ts`), no Worker e no seletor da tela de Encaixe (`encaixe-studio.tsx`).
- **9.4 Calculadora de Plano de Enfesto e alertas Poka-Yoke na Ordem de Corte (`@alinhavo/export/cut-order-pdf`).** `computeSpreadPlan` calcula o comprimento da folha na mesa (risco + $3\text{ cm}$ de pontas de enfesto), consumo linear por peça, metragem total e peso estimado em kg da Ordem de Corte, além de disparar alerta Poka-Yoke quando a largura útil do tecido diverge da largura do risco ($> 5\text{ mm}$) e prescrição obrigatória de descanso de malha/elastano (24h–48h) na tela (`colorways-view.tsx`) e no PDF.
- **9.5 Romaneio de Remessa e Retorno de Facção (`20261204000000_romaneio_faccao.sql` + `@alinhavo/export/subcontract-pdf`).** Tabela `product_subcontract_lots` com RLS por organização (liberada mesmo após o lacre da piloto, pois é operação pós-corte), resumo financeiro e de qualidade (`summarizeSubcontractLot`: apura 1ª escolha, 2ª escolha, perdas/extravios, líquido a pagar só sobre 1ª escolha e alerta de não-conformidade $> 3\%$), emissão de Romaneio em PDF A4 (`exportSubcontractNotePdf`) e painel completo na aba Produção do produto (`subcontract-view.tsx`).
- **9.6 Custo-Minuto Industrial, Sequência Operacional e Sala de Corte (`20261205000000_custo_minuto_sequencia_operacional.sql` + `@alinhavo/export` + `@alinhavo/web`).** Configuração do custo-minuto da fábrica/facção (`orgs.minute_cost_cents`) com calculadora rápida em Configurações (`MinuteCostForm`); roteiro de Sequência Operacional no produto (`products.operational_sequence`, máquinas `SEWING_MACHINES`, tempo padrão e `summarizeOperationalCost`) exibido e exportado na Ficha Técnica (tela, PDF e `.xlsx`); alerta Poka-Yoke no Romaneio de Facção quando o valor pago por peça não cobre o custo-minuto da sequência operacional (`belowMinuteCostAlert` e `minuteCostDeficitPerPieceCents`); e melhorias na Sala de Corte/Encaixe (`COMMON_GRADE_RATIOS`, `COMMON_FABRIC_WIDTHS_CM`, `rollWidthWarning`, `findUnpairedSymmetricPieces` e comparativo de economia em metros/reais `computeMarkerSavings`).

## Fase 10 · Prova 3D para a estilista (decidida em 15/12/2026)
Origem: `docs/13-avaliacao-estilista-prova-3d.md`, a avaliação da estilista usando o app (calça pantalona do Ateliê Ponto Firme). Hoje a Prova 3D já poupa uma rodada de piloto para ver silhueta, comprimento, movimento e grade, mas ainda não serve para decidir **quantos centímetros** mexer no molde. No corpo realista, o mapa de pressão marca 25 a 30% de esticamento num linho visivelmente solto (o manequim dá 3,8%), e a grade inteira herda o erro. Ordem e decisões aprovadas pelo Paulo em 15/12/2026. Cada etapa tem a sua branch e o seu PR.

**Decisões do Paulo (15/12/2026):**
- **Nomes das bordas:** o app **deduz** o nome (barra, gancho, entrepernas, lateral, cós, cava…) pela posição e pela forma da parte, sem mudar o formato do molde. Gravar o nome no documento (schema novo) fica para depois, se a dedução errar na prática.
- **Prova virtual no diário:** fica **fora do limite de 3 provas** e **não lacra a piloto**. Ela é registrada no diário, mas o lacre continua exigindo uma prova física.

- **10.1 Pressão confiável no corpo realista (Opus, `packages/cloth`; pronta na branch `fase-10-1-pressao-realista`).** Causa achada: os cones das pernas e dos pés do colisor eram muito mais grossos que a perna desenhada (canela com 108 mm de raio no joelho, que tem 54 mm), porque o eixo passava pelas articulações e o raio media a carne mais longe. Agora o eixo passa pelo meio da carne e o raio sai da volta medida (`girthCone`). A calça de linho foi de 43,8% para 4,5% de pressão alta (manequim: 2,6%), e a área perto do limite de 63% para 6%. O aviso na Prova não foi preciso. A pressão é o pior `len/rest − 1` das arestas e não depende do tipo de corpo, então o erro vem da simulação no corpo realista. Os testes do realista (`realistic-calca.test.ts`) conferem penetração, vão e queda, mas não o esticamento. O trabalho segue três passos:
  1. escrever um teste que reproduza o erro (calça em linho, em pé, realista contra manequim);
  2. achar a causa (uma hipótese da avaliação: a barra presa no pé puxando a perna);
  3. corrigir.

  Enquanto a correção não chega, a Prova esconde a pressão no corpo realista e na grade, ou mostra um aviso claro.
  **Pronto quando:** com a mesma calça e o mesmo tecido, o `highStretch` do corpo realista fica perto do medido no manequim, dentro de um limite que a engenharia propõe. O teste do esticamento entra no conjunto do corpo realista, e a grade inteira deixa de marcar 500% ou mais numa peça solta.
- **10.2 O 3D em centímetros (Opus no cálculo, Sonnet nas telas; pronta na branch `fase-10-2-cm`).** Tem três partes:
  - bordas com nome deduzido na Prova e no painel *Ajustar o molde*, no lugar de "segmento N";
  - folga em cm por região (cintura, quadril, gancho, coxa, joelho, boca; em peça de cima, busto, cava e manga), comparada a uma folga-alvo que a estilista informa;
  - ajuste com pré-visualização na própria Prova antes de "Salvar como versão N".

  **Pronto quando:** a estilista lê "joelho: 1,2 cm de folga (alvo 3 cm)" e pede "alargar 2 cm no joelho" sem deduzir o segmento pelo comprimento. Ela vê o efeito na Prova e só então grava a versão.

  **Feito:** nomes por `edgeNames` (geometry: dobra, costuras, posição da borda; sem nome seguro, continua "segmento N"). Folga por `easeReadings` (cloth): a volta da roupa é medida **no molde** (o corte da roupa vestida, levado ao tecido plano), então não depende da espessura nem do esticamento; a do corpo é a da fita no mesmo plano. Regiões: busto, cintura, quadril, coxa, joelho, boca e braço, só em pé. O botão da tabela leva ao *Ajustar o molde* as bordas que passam pela região e divide a diferença pelos cruzamentos (4 no joelho de uma calça). Na Prova do painel, o ajuste entra primeiro na tela ("Ver na Prova") e a barra *Ajuste em prova* salva a versão ou desfaz. Ficou de fora: gancho (é altura, não volta) e cava; a borda inteira se move, então estreitar o joelho pela lateral também estreita o quadril (o painel avisa quais regiões mudam juntas). Mover só um trecho da borda fica para depois.
- **10.3 Prova virtual no diário (Sonnet; pronta na branch `fase-10-3-prova-virtual`).** O botão "Registrar como prova virtual" na Prova do painel cria uma entrada no diário do produto, marcada como virtual. A entrada leva:
  - as capturas;
  - o tamanho, o corpo, o tecido e a versão do molde;
  - as notas dos 6 critérios: fio, assentamento, linha, equilíbrio, folga e tempo de vestir.

  Ela não conta no limite de 3 provas e não serve para lacrar.
  **Pronto quando:** a rodada feita no 3D aparece no diário ao lado das provas físicas, com as imagens, e o lacre continua exigindo pelo menos uma prova física aprovada.

  **Feito:** tabela própria (`product_virtual_fittings`), separada das provas físicas: por construção não conta no limite e o lacre não a vê. Capturas no bucket `provas-virtuais`; a nota de Folga vem preenchida pela leitura em cm da 10.2. A rodada guarda a versão salva do molde, então o botão fica bloqueado com alterações do editor ou ajuste em prova por salvar. Sem resultado (aprovada/ajustar): a avaliação não pediu, e assim nada nela se confunde com a aprovação da piloto. Ficou de fora: o vídeo 360° (só capturas), apagar uma rodada pela tela (o banco já permite) e levar a prova virtual para a ficha técnica.
- **10.4 Acabamento para cliente e banca (Sonnet; pronta na branch `fase-10-4-acabamento`).** Tem quatro partes:
  - corpo realista vestido (roupa íntima ou body neutro, de dados CC0 do MakeHuman ou desenhados por nós) nas capturas, no vídeo 360° e no kit de aprovação;
  - no look, as peças da mesma coleção do produto aparecem primeiro;
  - a nota da versão (`pattern_versions.message`, já gravada) aparece no topo do molde e da Prova;
  - a etiqueta de marca sai uma vez na peça de cortar par, e não uma vez em cada parte do par.

  **Pronto quando:** o kit de aprovação sai com o corpo vestido; o look da Verão 2027 monta com a saia da mesma coleção; quem recebe o molde lê o que mudou na versão; o desenho técnico da calça mostra uma etiqueta só.

  **Feito:** o corpo realista sai com um body neutro (cinza-taupe) pintado na própria malha, da virilha ao decote, sem os braços nem as coxas (`realisticCover`, pelo grupo de pele do tronco, no corpo em pé): nenhum arquivo novo, e a cor anda com o corpo em qualquer pose e no movimento. No desenho (não no colisor), a pele coberta é alisada, para o tecido não marcar o mamilo, e fica até 6 mm para dentro, senão o alto do busto aparecia como um ponto escuro pela camiseta justa. Vale para capturas, vídeo 360°, kit de aprovação e grade, que desenham a mesma cena. O manequim continua como era. No look, os moldes dos outros produtos da mesma coleção vêm primeiro, num grupo com o nome dela, mesmo que não estejam entre os 12 mais recentes (era por isso que a saia não aparecia). A nota da versão aparece embaixo do título do editor e na Prova ("O que mudou na v5: …"), duas linhas e o botão para ler inteira; versão sem nota não mostra nada. A etiqueta de marca de peça de cortar par sai uma vez na Prova e no desenho técnico; pesponto, zíper, estampa e bordado continuam nas duas partes. Fichas técnicas já geradas guardam o desenho de quando foram feitas: a etiqueta única aparece na próxima ficha.
- **10.5 O que ficou de fora da 10.2 e da 10.3 (aprovada pelo Paulo em 15/12/2026).** São cinco itens. Cada um tem a sua branch e o seu PR, nesta ordem (do menor e mais certo para o que ainda pede decisão):
  1. **Apagar uma rodada virtual pela tela (Sonnet, pequeno).** O banco já deixa apagar quem edita produtos. Falta o ⋯ "Apagar" na entrada virtual do diário (`fittings-view.tsx`), com confirmação. Uma ação apaga as capturas do bucket `provas-virtuais` **antes** da linha, como o vídeo da aprovação.
     **Pronto quando:** a estilista apaga uma rodada errada e ela some do diário e do Storage. Quem não edita produtos não vê o botão, e o teste do PGlite cobre os dois casos.
     **Feito (branch `fase-10-5-apagar-prova-virtual`):** botão "Apagar" na entrada virtual do diário, com confirmação, só para quem edita produtos. A ação `deleteVirtualFitting` (`provas-actions.ts`) tira as capturas do bucket e depois a linha. Sem permissão, a RLS não apaga nada e a tela avisa. Sem migração: o banco já permitia. O teste do bucket no PGlite ganhou o caso de apagar.
  2. **Vídeo 360° na prova virtual (Sonnet com advisor Opus, médio).** A rodada leva o vídeo que o `VideoPanel` já grava. Uma migração nova põe a coluna do caminho do vídeo em `product_virtual_fittings`, e as políticas do bucket `provas-virtuais` passam a aceitar `video.mp4|webm`. O navegador envia direto, como em `uploadVideo`, e o diário toca o vídeo por endereço assinado.
     **Pronto quando:** a rodada registrada com vídeo mostra o giro no diário. Sem vídeo, ela continua como hoje, e apagar a rodada apaga o vídeo junto.
     **Feito (branch `fase-10-5-video-prova-virtual`):** bucket próprio `provas-virtuais-video` (até 10 MB, MP4 ou WebM), e não o das capturas, que continua com 300 KB. Caminho `<org>/<produto>/<rodada>/video.ext`. A rodada é registrada primeiro, com as capturas; depois o navegador envia o vídeo e `attach_virtual_fitting_video` o liga, uma vez só (a rodada continua sem update). Se o vídeo falhar, a rodada fica sem ele e a tela avisa; o formulário fecha, para não criar outra rodada. Na Prova, a caixa "Levar o vídeo 360° junto" (desligada acima de 10 MB). No diário, o vídeo toca sem baixar antes do play. Apagar a rodada apaga o vídeo antes da linha.
  3. **Folga do gancho e da cava (Opus, `packages/cloth`, médio).** O gancho não é uma volta: é o comprimento da cintura da frente à das costas, passando por baixo, no plano do meio. Ele é comparado ao mesmo caminho no corpo (a medida usada na análise da calça amassada). A cava é a volta da cava da roupa contra a volta do braço na raiz. Os dois vêm de `easeReadings` e entram na vista Folga com folga-alvo. O botão do gancho sugere mover o gancho (a borda), não a lateral.
     **Pronto quando:** a estilista lê "gancho: 2,4 cm de folga (alvo 3 cm)" e "cava: 4 cm" na calça e na camiseta de exemplo. O teste confere os números contra o tubo e a calça de teste.
     **Feito em parte (branch `fase-10-5-folga-gancho-cava`): o gancho entrou; a cava, não.**
     - **Gancho:** a costura do gancho de uma perna no molde (frente + costas) contra o corpo da cintura da frente à das costas, por baixo, no plano do meio, como a fita (fecho convexo do corte). É medido sempre na cintura do corpo, e não onde a calça parou: a calça de gancho curto desce até o gancho caber, e medir onde ela parou esconderia a falta. Gancho curto sai negativo. Na calça de teste no manequim: roupa 63 cm, corpo 78 cm, −15 cm, o dobro dos 7,7 cm que ela desce da cintura. No corpo realista o corpo dá ~57 cm na mesma medida; o número de 670 mm citado na análise da calça amassada não se reproduz e o método dele não ficou registrado.
     - **Sugestão do gancho:** sobe a cintura da frente e a das costas (o botão diz "Alongar"/"Encurtar"), e não move o gancho para fora como dizia a proposta: mover a curva do gancho muda a largura, não o comprimento numa conta simples.
     - **Cava, fora:** a volta do braço na raiz é outra volta, menor que a cava da roupa (toda camiseta daria +14 cm), e a volta do corpo no plano da própria cava não estabiliza (43 a 59 cm conforme o raio do corte). Fica para quando houver uma medida de cava do corpo confiável.
     - **Conserto no braço (10.2):** o corte do braço pegava o tronco ao lado (no manequim, 31,6 cm contra 24,7 cm do braço). Agora só até 1,25 raio do eixo e do lado do braço.
  4. **Mover só um trecho da borda (Opus, `packages/geometry`, grande).** **Feito, por outro caminho (decisão do Paulo, 16/12/2026; branch `fase-10-5-trecho-borda`):** o deslocamento dentro do mesmo segmento não serve, porque uma cúbica só não fica parada fora do trecho (estreitar o joelho ainda mexeria 15–50% no quadril). Então a borda ganha um ponto na altura da região, a borda costurada outro no mesmo lugar (a costura vira duas, sem descosturar e sem formato novo), e só esse ponto se move; um ponto já perto é reaproveitado. Na calça de teste, estreitar 4 cm só no joelho tira 4,4 cm da volta do joelho, não move nenhum ponto do quadril e mexe pouco na boca (ela fica na transição até a barra). No editor aparecem os pontos novos. O pique vai junto; recusa a borda com acabamento (pesponto, zíper, pedraria) ou pence, a dobra e o gancho. Na tela, "Só na altura" só aparece quando dá certo em todas as bordas da região: conferido no joelho da calça de exemplo; na coxa e no quadril o gancho recusa e na cintura caem os cantos. A volta de outras regiões muda alguns cm depois do ajuste porque a calça assenta alguns mm diferente (no manequim, a coxa fica perto do gancho e muda rápido com a altura), não pelo molde. Proposta original: Hoje a borda inteira se move, então estreitar o joelho também estreita o quadril. Dividir o segmento não serve, porque desfaz a costura e muda a numeração. O caminho proposto: deslocar só o trecho `from`–`to` com transição suave nas pontas, dentro do mesmo segmento (a reta vira curva). Sem schema novo, a costura continua presa ao segmento. O comprimento muda e o alerta de costura que não fecha avisa. No *Ajustar o molde*, o trecho já vem da região (joelho, coxa) pelo cruzamento da volta.
     **Pronto quando:** "estreitar 1 cm no joelho" muda o joelho e deixa o quadril igual (lido de novo na vista Folga), e o teste de propriedade garante as pontas do segmento paradas.
  5. **Prova virtual na ficha técnica (decisão do Paulo antes).** Na 10.3 ficou decidido que a prova virtual não vai para a ficha. Se entrar, a proposta é um campo opcional no formato 1 da ficha, com a última rodada virtual da mesma versão do molde: a captura de frente, o tamanho, o corpo, o tecido e as notas. Ela sai marcada como "Prova virtual (3D), não substitui a piloto" e nunca aparece no lugar da prova física. A estilista revisa antes (skill `estilista-producao-moda`): a ficha vai para a facção, e a imagem 3D pode ser lida como aprovação.
     **Pronto quando:** a ficha nova mostra a rodada virtual, marcada, na tela, no PDF e no `.xlsx`, e as fichas antigas continuam iguais.

**Fica para depois, de propósito:**
- o tempo de preparo do Andar (~55 s, sem cache) e da grade inteira (~1 min). **Melhorado em 15/12/2026, não resolvido:** o movimento aparece na cena enquanto é preparado (mais devagar) e o Parar no meio volta ao corpo em pé; o Andar da calça de exemplo no corpo realista foi de 28 s para 25 s (malha do corpo e voltas do manequim guardadas, mesmo resultado); cada tamanho da grade para em 4 s em vez de 6 s (medido: a roupa já não anda; a saia no corpo realista foi de 15,6 s para 10,6 s nos 3 tamanhos). O que ainda pesa: as perguntas ao corpo (~40% do tempo) e as restrições. Próximos passos: subpassos rápidos só onde o tecido corre perigo de entrar no corpo (hoje valem para o clipe inteiro; sem eles cai pela metade, mas a barra entra ~10 mm na canela, `docs/09`) e descontar o quanto o corpo andou por região, não o máximo do corpo todo (`setColliders`);
- a calça amassada no manequim (o corpo realista resolve a aparência). **Causa achada em 15/12/2026:** o gancho do manequim é longo demais (da cintura da frente à das costas, por baixo, no plano do meio: 789 mm, contra 670 mm no corpo realista e 629 mm na calça de exemplo, tabela M). A calça é puxada pelo centro do gancho (o único trecho esticado, 1,5–1,8% em linho) e assenta 7–8 cm abaixo da cintura; o comprimento que sobra empoça no chão. No realista ela fica 2 cm abaixo. Descartado: a folga do cós (com o cós 4 cm menor que a cintura ainda fica 6 cm abaixo) e o ponto de partida (começando 4 ou 8 cm acima termina igual). Tirar o tronco abaixo do gancho, estreitar o fundo entre as pernas e afastar as coxas (0,45 → 0,6 da meia largura do quadril) ganham ~1 cm cada, juntos ainda 7 cm. Conserto: redesenhar a bacia do manequim, que mexe nos testes de roupas, conjunto, salto, movimento, manga, exemplos e no contrato do Collider;
- ~~os controles em tela estreita~~ (feito em 15/12/2026: a cena fica presa no alto enquanto os controles rolam);
- ~~o zíper invisível desenhado diferente do aparente~~ (feito em 15/12/2026: formato 8, campo `invisible` no zíper; os zíperes já salvos continuam aparentes até a modelista trocar o tipo).

Os problemas do material do Ponto Firme (seção 2 da avaliação) são da modelista, não da engenharia.

Skills na execução: `agent-tech-lead` (engenharia), `estilista-producao-moda` (critérios e revisão de cada etapa), `modelista-producao-moda` (revisão da 10.2) e `web-design-guidelines` (revisão das telas antes de cada PR).

## Fase 20 · Editor rápido e versões do molde (29/12/2026)

Pedido do Paulo a partir da análise da jornada da modelista: os itens 3 e 4 de cinco. **Feito (branch `fase-20-editor-rapido`), sem migração.**

- **Mão rápida:** escolher vários pontos ou partes, setas de 1 mm e 1 cm, "Andar" uma distância (também para fora e para dentro), ímã com linha guia, trava em linha reta com Shift, comprimento exato em curva e Ctrl+S.
- **Nunca perder trabalho:** rascunho automático no navegador da pessoa e painel Versões (lista, comparar por cima do molde com as medidas que mudaram, voltar criando versão nova).
- **Limites:** o rascunho fica só no computador em que foi feito; estampas grandes podem não caber nele, e a tela avisa.
- **Ficam para depois:** molde que obedece às medidas (1), "Montar a peça" (2) e a prova física direto para o molde (5).
