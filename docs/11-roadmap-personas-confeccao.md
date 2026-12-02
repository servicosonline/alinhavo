# 11 · Roadmap Empírico das 3 Personas de Confecção (Modelista, Estilista e Dono/Facção)

Consolidação das auditorias empíricas realizadas com as skills `modelista-producao-moda`, `estilista-producao-moda` e `dono-confeccao-faccao` no Alinhavo.

## Frente 1 — Polimento Comercial & Demo (Onda 1)
- **Nome e sobrenome reais na Equipe e nos Comentários:** exibir `first_name` + `last_name` de `org_team` em Configurações › Equipe e nos Comentários do produto.
- **Posicionamento 3D das pernas em calças/bermudas de cortar par:** garantir que partes `cutPair` ancoradas na cintura/quadril que descem abaixo do gancho vistam cada perna (`esquerda` / `direita`) mesmo quando `placement.leg` não foi salvo explicitamente.

## Frente 2 — Cadastro de Tecidos para Malharia (R$/kg), Rendimento e Encolhimento (Onda 1)
- **Compra em R$/kg e conversão automática de rendimento:** cadastrar preço por quilo (`price_per_kg_cents`) além de R$/m, calculando rendimento $m/kg = \frac{1000}{g/m^2 \times largura(m)}$ e custo por metro equivalente.
- **Percentual de encolhimento (Urdume % e Trama %):** campos `shrinkage_warp_pct` e `shrinkage_weft_pct` no cadastro do tecido, exibidos na listagem e na Ficha Técnica.

## Frente 3 — Ficha Técnica Industrial: Custos de Facção/Lavanderia/Perda e Tabela de Medidas (Onda 1)
- **Custo Industrial Completo na Ficha Técnica:** custos por peça de Costura/Facção (`sewing_cents`), Lavanderia/Beneficiamento (`laundry_cents`) e Perda de Corte (`waste_pct`), somados ao tecido e aviamentos por tamanho.
- **Tabela de Medidas na Ficha Técnica:** incluir a grade de medidas de referência vinculada ao produto/molde no documento e no PDF da Ficha Técnica.

## Frente 4 — Evolução do Editor CAD 2D & Gradação (Onda 2 — Concluída)
- Validação de casamento de costuras (`openSeams`) em todos os tamanhos da grade.
- Sistema de piques (*notches*) no Editor 2D, PDF, Risco e DXF-AAMA (Layer 4).
- Edição numérica precisa de segmento, deslocamento $\Delta X/\Delta Y$ e rotação do fio ($0^\circ, 45^\circ, 90^\circ$).
- Ferramenta visual de pences (*darts*) e linhas internas.
- **Alerta de Quebra de Bloco (*Block Break*) na gradação (`blockBreakWarning` em `@alinhavo/geometry`):** avisa quando a grade cruza da faixa regular (`PP–G` ou `34–44`) para plus size (`GG+` ou `46–62`).
- **Tolerâncias de auditoria de qualidade (Portão 2 / ABNT) na Ficha Técnica (`defaultMeasurementToleranceMm` em `@alinhavo/export`):** tolerância automática por zona anatômica (`± 0,2 cm` em gola/colarinho/punho, `± 1,0 cm` em busto/cintura/quadril/barra, `± 0,5 cm` geral) no PDF e no `.xlsx`.

## Frente 5 — Sala de Corte, Ordem de Corte e Romaneio de Facção (Onda 2 — Concluída)
- **Controle explícito de giro no Encaixe (`rotationMode` em `@alinhavo/nesting`):** $0^\circ/180^\circ$ (`two_way`), sentido único $0^\circ$ (`one_way`, pelo/veludo/estampa com pé) e 4 vias $0^\circ/90^\circ/180^\circ/270^\circ$ (`four_way`, tecido plano sem sentido/entretela).
- **Calculadora de enfesto e Ordem de Corte imprimível a partir do risco (`computeSpreadPlan` em `@alinhavo/export/cut-order-pdf`):** comprimento da folha com pontas de enfesto ($+3\text{ cm}$), consumo linear por peça, metragem total, peso estimado em kg, alerta Poka-Yoke de divergência de largura do rolo ($> 5\text{ mm}$) e prescrição de descanso de malha/elastano (24h–48h).
- **Romaneio de remessa e retorno de facção (`product_subcontract_lots` + `@alinhavo/export/subcontract-pdf`):** controle de lotes enviados, retorno de 1ª escolha, 2ª escolha e perdas, cálculo líquido a pagar só sobre 1ª escolha, alerta de quebra $> 3\%$ e emissão de Romaneio em PDF A4.
- **Custo-Minuto Industrial, Sequência Operacional e Poka-Yokes de Corte/Facção (`20261205000000_custo_minuto_sequencia_operacional.sql`):** custo-minuto da fábrica (`orgs.minute_cost_cents`) com calculadora rápida, sequência operacional (`products.operational_sequence`, máquinas padrão e tempo em minutos na Ficha Técnica, PDF e `.xlsx`), alerta Poka-Yoke de tarifa abaixo do custo-minuto no Romaneio de Facção (`belowMinuteCostAlert`), atalhos de proporção comercial de grade e larguras de rolo no Encaixe (`COMMON_GRADE_RATIOS`, `COMMON_FABRIC_WIDTHS_CM`), Poka-Yoke de peças simétricas/largura do rolo e comparativo de economia financeira (`computeMarkerSavings`).

## Frente 6 — Gestão de Estilo, Diário de Provas e Mix de Coleção (Onda 3 — Concluída na Fase 8)
- Diário das provas de caimento (*fitting*) e lacre da peça-piloto.
- Anotações de cotas (*callouts*) no desenho técnico plano.
- Metas de mix e teto de custo na coleção.
