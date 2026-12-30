# Espessura, peso, rigidez e esticamento dos tecidos da Prova 3D

## 1. Resposta curta

Vale corrigir os tecidos da Prova, mas a espessura não é o que mais pesa no caimento. Os presets erram em dois pontos:

- **Espessura:** quatro dos 12 presets (malha, jeans, jeans com elastano e linho) estão mais grossos que todas as amostras de peso comparável. Outros cinco parecem grossos demais, com base mais fraca. Os casos mais claros são a malha (1,0 mm no preset, cerca de 0,7 mm medido) e o jeans (1,5 mm no preset, 0,7 a 1,1 mm medido) [1, 2].
- **Rigidez:** nos tecidos com medida utilizável, os presets são mais duros que o real. A malha está cerca de 4 vezes mais rígida que o jersey de algodão medido em laboratório [1].

A rigidez cresce com o cubo do comprimento de flexão, então um erro pequeno nesse número muda bastante o caimento. Por isso ela é a correção que mais deve mudar o que se vê. A espessura muda a distância entre a roupa e o corpo, o vão entre camadas e a borda desenhada.

Chiffon, crepe, moletom, viscose e plano leve ficaram sem medida de rigidez utilizável. Para eles, só amostras reais resolvem.

## 2. Valores medidos por tecido

**Como ler.** A espessura depende da pressão do aparelho [3]. A tese de Leeds mede a 200 Pa [1] e o estudo de linho a 1 kPa [4]. O Fabric-101 lê de 0,1 em 0,1 mm e não encontrei a pressão usada [2]. As fontes discordam: um algodão plano de 135 g/m² tem 0,38 mm numa e 0,7 mm na outra [1, 2]. Trate as espessuras como faixas.

O comprimento de flexão é o que a Prova usa para a rigidez: quanto maior, mais armado o tecido. Os valores abaixo são conta minha, feita a partir da rigidez e do peso publicados.

| Tecido | Espessura medida (g/m² da amostra) | Comprimento de flexão, urdume/trama |
|---|---|---|
| Malha | 0,68 mm (145); 0,7 (109 e 174); 0,6 (231, com modal) [1, 2] | 11,6 / 10,4 mm (145 g) [1] |
| Plano leve | 0,2 (102); 0,4 (103, 105 e 123); 0,5 (115) [2] | sem medida |
| Tricoline | 0,2 (108); 0,3 (110); 0,4 (84) [2]; 0,26 (122) [5] | 19,7 / 18,3 mm (algodão plano, 135 g) [1] |
| Viscose | 0,3 (64 e 192) [2]; 0,37 (160) [5] | só em gráfico |
| Linho | 0,3 (151); 0,5 (137); 0,8 (240) [2]; 0,44 (194) [4]; 0,51 a 0,55 (189 a 200) [6] | 18 / 22 mm (194 g) [4] |
| Crepe (seda) | 0,3 (92 e 126); 0,4 (143); 0,5 (86) [2] | sem medida |
| Chiffon | 0,1 (25, seda); 0,4 (98, poliéster) [2] | sem medida |
| Sarja | 0,6 (228); 0,8 (220); 1,0 (246) [2] | 40 / 24 mm, mas em 427 g [1] |
| Jeans | 0,7 (250); 1,0 (294) [2]; 1,10 (427, sarja 3/1 de algodão) [1] | 40 / 24 mm (427 g) [1] |
| Jeans com elastano | 0,6 (308) [2]; 0,52 (227, sarja com 2% de elastano) [7] | 35 a 38 / 29 a 35 mm, com ressalva [8] |
| Ribana | 0,9 (310) [2]; 1,46 (324, viscose) [1] | 11,8 / 9,9 mm (324 g, viscose) [1] |
| Moletom | 0,71 a 1,01 (220 a 260) [9]; 1,4 (240); 3,0 (273, dupla face) [2] | sem medida |

Nas malhas, os dois números são coluna e carreira.

- **Linho:** a fonte dá a rigidez de uma tira de 3 cm de largura [4]. A conversão supõe que o valor publicado é o de uma tira só.
- **Jeans com elastano:** o comprimento vem direto da régua, mas a rigidez publicada no mesmo artigo não fecha com ele [8]. Serve como ordem de grandeza.

**Esticamento.** Cada fonte usa uma carga, e os números não se comparam entre si. O teste de 2 kg do nosso roteiro, em tira de 5 cm, equivale a cerca de 390 N/m.

| Tecido | Esticamento, urdume/trama | Carga |
|---|---|---|
| Sarja com 2% de elastano | 1,7% / 11,2% [7] | cerca de 490 N/m, próxima do nosso teste |
| Denim sem elastano | 11% a 14% [10] | 75% da carga de ruptura, muito acima do uso |
| Denim com 1% a 1,5% de elastano | 8% a 18% [10] | 75% da carga de ruptura |
| Ribana de viscose | 1,2% / 7,6% [1] | 2 N/m, quase sem força |

Para malha, ribana e moletom não achei medida em carga parecida com a nossa.

## 3. Espessura e rigidez à flexão

Um tecido mais grosso costuma ser mais rígido **quando o resto é igual**. A regra teórica diz que a rigidez cresce com o cubo da espessura [11]. Entre tecidos diferentes, ela falha.

Testei isso com os 18 tecidos da tese de Leeds que têm rigidez publicada [1]. O R² diz quanto da variação da rigidez cada medida explica, de 0 a 1:

| Grupo | Espessura | Peso |
|---|---|---|
| Todos (18) | 0,05 | 0,36 |
| Tecidos planos (11) | 0,33 | 0,59 |
| Malhas (7) | 0,62 | 0,75 |

São poucas amostras, de uma fonte só: valem como indício. Três comparações mostram o motivo:

- A ribana de viscose tem 1,46 mm e o algodão plano, 0,38 mm. A ribana é quase quatro vezes mais grossa e, mesmo assim, tem cerca de metade da rigidez [1].
- Uma sarja de lã de 1,08 mm e 264 g/m² tem 8,9 µN·m de rigidez no urdume. Uma de algodão com 1,10 mm e 427 g/m² tem 271 µN·m, trinta vezes mais [1].
- Num estudo com sedas, o grupo mais armado era mais leve e só um pouco mais grosso que o mais macio, com quase quatro vezes a rigidez [12].

Fibra, ligamento, densidade dos fios e acabamento decidem junto. **Conclusão para a Prova:** espessura e rigidez devem continuar como campos separados, como já são. Calcular uma pela outra pioraria o resultado.

O urdume e a trama também diferem. Na sarja pesada de algodão, a rigidez do urdume é quase cinco vezes a da trama [1]. A Prova usa um valor só para os dois sentidos.

## 4. Comparação com os presets da Prova

"Mudar" quer dizer que todas as amostras de peso comparável ficam do mesmo lado do preset. "Provável" quer dizer que a direção é clara, mas a base é fraca.

| Tecido | Espessura: preset → medido | Veredito | Flexão: preset → medido | Veredito |
|---|---|---|---|---|
| Malha | 1,0 → 0,6 a 0,7 | **Mudar** | 18 → 11 | **Mudar** (4,4 vezes rígida demais) |
| Plano leve | 0,5 → 0,2 a 0,5 | Provável | 22 → ? | Sem base |
| Tricoline | 0,4 → 0,2 a 0,4 | Provável | 28 → 19 | Provável (3,2 vezes) |
| Viscose | 0,4 → 0,3 a 0,37 | Manter | 16 → ? | Sem base |
| Linho | 0,6 → 0,3 a 0,55 (sem contar o de 240 g/m²) | **Mudar** (pouco) | 32 → 20 | Provável (4 vezes) |
| Crepe | 0,5 → 0,3 a 0,4 | Provável (só seda) | 18 → ? | Sem base |
| Chiffon | 0,2 → 0,1 a 0,4 | Manter | 10 → ? | Sem base |
| Sarja | 1,0 → 0,6 a 1,0 | Provável | 38 → 31, em tecido bem mais pesado | Sem base |
| Jeans | 1,5 → 0,7 a 1,1 | **Mudar** | 50 → 31 | Provável (4,3 vezes) |
| Jeans com elastano | 1,3 → 0,5 a 0,6 | **Mudar** | 42 → 29 a 38 | Provável |
| Ribana | 1,2 → 0,9 a 1,46 | Manter | 20 → 11 | Provável (6 vezes) |
| Moletom | 2,0 → 0,7 a 1,4; 3,0 na dupla face | Provável | 30 → ? | Sem base |

O valor único de flexão é a média geométrica das rigidezes dos dois sentidos, convertida em comprimento. Para a tricoline, a única referência anterior do projeto era o exemplo de algodão dos manuais, de 25 a 27 mm. Ele fica entre o preset e a amostra medida.

**Esticamento:** o limite de 15% do jeans com elastano combina com os 11,2% medidos na trama. No urdume, porém, a sarja medida cede só 1,7% [7], e a Prova usa o mesmo limite nos dois sentidos. Os outros limites não têm medida comparável, então não há motivo para mexer neles.

## 5. O que recomendo mudar e o que falta medir

**Mudar primeiro.** São estimativas melhores que as de hoje, não calibração:

| Tecido | Espessura | Comprimento de flexão |
|---|---|---|
| Malha | 1,0 → 0,7 mm | 18 → 11 mm |
| Jeans | 1,5 → 1,1 mm | 50 → 35 mm |
| Jeans com elastano | 1,3 → 0,8 mm | 42 → 34 mm |
| Linho | 0,6 → 0,5 mm | 32 → 22 mm |
| Tricoline | 0,4 → 0,3 mm | 28 → 22 mm |

Onde a base é uma amostra só, a sugestão para antes do valor medido. No jeans, por exemplo, propus 35 mm e não 31.

**Esperar uma amostra:** plano leve, crepe, sarja, ribana e moletom. A direção parece ser para baixo, mas o tamanho da mudança é incerto. O moletom varia de 0,7 a 3,0 mm conforme o tipo, e nenhuma amostra chega aos 320 g/m² do preset.

**Manter:** viscose e chiffon.

**Efeito esperado:** a roupa deve cair mais e fazer dobras menores, sobretudo na malha. Isso ainda não foi testado. Tecido mais mole também pode mudar como a roupa se apoia no corpo, então a troca precisa passar pelos testes da Prova.

**Medir com tecido de verdade, nesta ordem:**

1. Moletom, crepe e chiffon, que não têm rigidez publicada utilizável.
2. Malha e ribana com 2 kg, para o limite de esticamento.
3. Jeans no urdume e na trama. A diferença entre eles diz se vale a Prova aceitar dois valores de rigidez.

O roteiro já está em `docs/10-calibracao-tecidos.md`.

## Sources

[1] Wang, Y. Discrimination of fabric mechanical properties and buckling deformations in a novel fabric handle evaluation system (tese, University of Leeds, 2016). https://etheses.whiterose.ac.uk/id/eprint/16070/1/Wang_Y_Design_PhD_2016.pdf

[2] Fabric-101, catálogo de tecidos. https://github.com/PeterZs/Fabric_101_for_Wrinkles-/blob/main/FABRICS.md (artigo: Learnable Persistent Wrinkle Formation in Cloth Simulation, https://arxiv.org/html/2609.13707v1)

[3] Sanad, R. A.; Cassidy, T. Fabric Objective Measurement and Drape (Textile Progress, 2016, versão aceita). https://eprints.whiterose.ac.uk/93388/7/CassidyFabric%20Objective%20Measurement%20and%20Drape.pdf

[4] Estudo de tecidos de linho, Man Made Textiles in India, abril de 2024. https://er.knutd.edu.ua/bitstream/123456789/29492/1/MMTI%20April%202024.pdf

[5] Mihailović et al. Complex estimation of woven fabrics bending ability (Indian Journal of Fibre & Textile Research, 2007). http://TechnoRep.tmf.bg.ac.rs/bitstream/id/6/1025.pdf

[6] Effect of Weave and Weft Type on Mechanical and Comfort Properties of Hemp–Linen Fabrics (Materials, 2024). https://www.mdpi.com/1996-1944/17/7/1650

[7] Analysis of Woven Fabric Mechanical Properties in the Context of Sustainable Clothing Development Process (Polymers, 2025). https://www.mdpi.com/2073-4360/17/15/2013

[8] Fabrication and characterization of stretchable denim fabric using core spun yarn (Heliyon, 2021). https://pmc.ncbi.nlm.nih.gov/articles/PMC8646987/

[9] Kazmi et al., estudo de malhas terry e fleece (Tekstilec, 2023). https://eprints.whiterose.ac.uk/id/eprint/216369/1/2022024.pdf

[10] Choudhary; Sheena. Estudo de denim com e sem elastano (JTEFT, 2018). https://medcraveonline.com/JTEFT/JTEFT-04-00119.pdf

[11] Image2Garment: Simulation-Ready Garment Generation from a Single Image. https://arxiv.org/pdf/2601.09658

[12] Kim; Lee. Estudo de sedas para hanbok (Fashion and Textiles, 2024). https://fashionandtextiles.springeropen.com/counter/pdf/10.1186/s40691-024-00388-6
