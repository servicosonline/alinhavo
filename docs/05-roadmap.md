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
