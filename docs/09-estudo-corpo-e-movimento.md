# 09 · Estudo: corpo realista (MakeHuman) e movimento na Prova

Estudo de 16/11/2026 (Passo M da Fase 7). **O M1 já foi feito** (branch `audaces-item-6`), **o M2 também** (branch `corpo-realista`) e **o M3 também** (branch `fase-7-m3-cmu`, 15/12/2026; ver "O que o M3 ensinou").

## O que o M1 ensinou

- **Atrito contra a pele que anda é obrigatório.** Medido contra o mundo parado, o atrito arrastava a perna da calça para trás a cada passada e a calça caía correndo (74 cm). Com `Collider.surfaceStep` (quanto a pele anda, pelo osso mais perto), a calça fica no lugar.
- **A curva entre quadros-chave precisa ser monotônica.** A Catmull-Rom passava do ponto entre dois quadros iguais (sentado, parado) e afundava o corpo 7 cm.
- **O banco vai abaixo do ponto mais baixo do corpo**, medido pelo colisor (o bumbum sentado fica abaixo da coxa); com espaço para o tecido.
- Exploração (calça, top e camiseta nos 7 movimentos): o tecido entra no corpo no máximo 4 mm e as costuras abrem no máximo 4 mm; preparar leva de 6 a 36 s por movimento nesta máquina.

Pedido do Paulo: um **play** em que a pessoa escolhe o que o modelo faz: andar, correr, dançar, acenar, sentar, agachar e deitar.

## O que já temos

- **As poses do manequim já são ângulos de articulação** (`POSES` em `packages/cloth/src/body/mannequin.ts`): por braço, abertura, flexão e cotovelo; por perna, abertura, flexão e joelho. Animar um membro é variar esses ângulos no tempo. Hoje faltam o tronco (inclinar e girar), o quadril (sentar), o pescoço e a posição do corpo inteiro (andar para a frente, deitar).
- **O colisor é feito de formas simples**: tronco por seções superelípticas e membros por cones arredondados. Responder a uma pergunta custa ~1,2 µs, e montar o manequim inteiro numa pose nova custa ~3,5 ms.
- **O contrato `Body`** (`body/types.ts`) e o teste "cumpre o contrato do Collider" (`body.test.ts`) já são a porta para trocar de corpo sem mexer na roupa.

## Medição (nesta máquina, Node, com outros chats rodando)

| Roupa | Vértices | Custo de 1/60 s de simulação (20 subpassos, 2 iterações) |
|---|---|---|
| Calça de teste | 1.365 | ~30 ms |
| Camiseta de teste | 857 | ~34 ms |

**Conclusão:** a simulação roda cerca de **2× mais devagar que o tempo real**. Com o corpo em movimento, ela precisa de mais subpassos para o tecido não atravessar um membro rápido, como na corrida e na dança. **Não dá para simular ao vivo enquanto o vídeo toca.**

## Como o play funciona: "preparar e tocar"

1. A pessoa escolhe o movimento e aperta **Play**.
2. O Worker simula o movimento inteiro mais devagar que o tempo real, com uma barra "Preparando o movimento… 40%", e guarda as posições da roupa e do corpo em cada quadro, a 30 quadros por segundo.
3. Pronto isso, o movimento toca liso e em volta. Pausar, voltar e girar a câmera não custam nada.

Tamanho estimado: um clipe de 4 s da calça ocupa 1.365 vértices × 3 × 4 bytes × 120 quadros ≈ **2 MB** só da roupa, mais o corpo. O tempo de preparo fica em ~5 a 10 s por clipe num computador comum (mais no celular). O resultado fica guardado enquanto o molde, o tamanho e o tecido não mudam.

É o mesmo caminho do vídeo 360°, que já pausa a simulação para gravar. Com o clipe pronto, gravar o vídeo do movimento para a aprovação fica fácil.

## Licenças

- **MakeHuman:** as fontes oficiais dizem que os **assets são CC0** (malha base, targets, modificadores, peles, proxies, roupas, poses e expressões). Dá para usar num produto fechado e comercial, sem crédito, inclusive para montar um gerador de corpo próprio. **O código é AGPLv3 e não pode entrar**: usamos só os dados e escrevemos a leitura. O esqueleto e os pesos não aparecem nominalmente nas páginas de FAQ. Antes de usar, é preciso conferir a seção C do `LICENSE.md` do repositório oficial e guardar a origem e a licença de cada arquivo em `docs/06-riscos-e-licencas.md`. Não confundir com o MB-Lab/ManuelbastioniLAB, que é AGPL até nos dados.
  - [Are MakeHuman files free?](https://static.makehumancommunity.org/makehuman/faq/are_makehuman_files_free.html) · [Is it really free? (MPFB)](https://static.makehumancommunity.org/mpfb/faq/is_it_really_free.html) · [Reusar os assets num gerador próprio](https://static.makehumancommunity.org/mpfb/faq/build_other_chargen.html) · [MB-Lab](https://en.wikipedia.org/wiki/MB-Lab)
- **Captura de movimento da CMU:** "free for all uses". Pode entrar num produto vendido, **mas não pode ser revendida diretamente, nem convertida** ("you may not resell this data directly, even in converted form", conferido em 15/12/2026). Converter para usar dentro do app pode; o que não pode é vender os dados, mesmo convertidos. Crédito só é pedido se publicarmos resultados (artigo). Ou seja, os clipes vão dentro do app, convertidos para o nosso esqueleto, e nunca como arquivo para baixar. Origem de cada clipe e o texto da regra em `docs/06-riscos-e-licencas.md`.
  - [CMU Graphics Lab Motion Capture Database](https://mocap.cs.cmu.edu/)
- **Mixamo (Adobe): fica fora.** Os termos amarram o uso à conta Adobe e não deixam distribuir os arquivos de animação. Não vale o risco.
- **SMPL: continua proibido** (invariante 6).

## Plano proposto, em três fases

### M1 · Play no manequim de hoje (sem MakeHuman)
Entrega o pedido mais rápido e sem asset de fora.
- **Pose por quadro:** o manequim ganha tronco (inclinar e girar), quadril (sentar), pescoço e a posição do corpo inteiro. Os sete movimentos viram **clipes de quadros-chave escritos por nós**, com os ângulos no tempo e interpolação suave. Sem licença envolvida.
- **Colisor que se move:** a cada subpasso, o colisor da pose daquele instante. Para sentar, um assento entra como colisor, como o salto do sapato já entra. Para deitar, o corpo inteiro gira (colisor transformado), e o chão vira o apoio.
- **Transição:** a roupa assenta em pé (como hoje) e só depois o movimento começa, para as costuras fecharem antes.
- **Worker:** uma mensagem nova, `prepare-motion`, devolve os quadros e o progresso. A tela ganha o seletor "Movimento", o Play e a barra de preparo.
- **Testes:** cada clipe com a calça, a saia e a camiseta de teste. A roupa não atravessa o corpo mais que o limite de hoje, as costuras continuam fechadas e a calça fica no quadril ao agachar e ao sentar.
- **Riscos:** tecido atravessando braço ou perna na corrida (resolve com mais subpassos só nos clipes rápidos), a calça escorregando ao agachar (o atrito estático já ajuda) e o preparo lento no celular (lá, menos quadros por segundo).

### M2 · Corpo realista (MakeHuman) — feito

O que o M2 ensinou:
- **Licença conferida:** `LICENSE.md` seção C (malha e targets CC0) e o próprio `default.mhskel` e `default_weights.mhw` com `"license": "CC0"`. Registro arquivo a arquivo em `docs/06-riscos-e-licencas.md`.
- **Tamanho:** malha de 13.380 vértices, 26.756 triângulos, pesos e 39 targets em ~1,2 MB (~610 KB comprimido), carregados só ao escolher "Realista".
- **Ajuste:** com Gauss-Newton puro os pesos oscilavam; Levenberg-Marquardt (só aceita passo que baixa o erro) converge em ~1 s. Busto, cintura e quadril a ~2%, as outras medidas a ~7%.
- **O colisor tem que sair da malha em pé, não da pose de repouso (A):** a pele do ombro sobe e sai do tronco quando o braço desce (pele linear), e ficava 18 mm para fora.
- **Cone da coxa limitado pela volta da coxa:** o cone ajustado aos vértices tinha 13 cm no alto, saía pela lateral do quadril e empurrava a calça para dentro do tecido a cada passada (14 mm).
- **Deitar:** o ponto mais baixo precisa dos pontos da superfície real (`Body.support`); pelas seções do manequim o corpo entrava no chão.
- Resultado (calça e camiseta, 7 movimentos): tecido no máximo ~6 mm dentro do corpo e costuras abrindo no máximo ~4,4 mm.

Plano original:
- **Conversão fora do app:** um script em Node lê a malha base e um conjunto escolhido de targets (os que mexem nas 15 medidas e no tipo de corpo) e grava um arquivo compacto no app, com a origem e a licença de cada arquivo.
- **Ajuste às medidas:** os pesos dos targets são ajustados para bater busto, cintura, quadril e as outras medidas (mínimos quadrados), como o manequim bate hoje por construção.
- **Colisor:** o mesmo jeito rápido de hoje, com cápsulas e seções ajustadas à malha. Uma distância calculada direto na malha seria lenta demais. Precisa passar no teste do contrato do `Collider`.
- **Movimento:** a malha é deformada pelo esqueleto (pesos de pele CC0, a conferir) com os mesmos clipes do M1.
- **Tamanho:** é preciso limitar quantos targets entram, para o download não pesar.

### M3 · Movimentos capturados (CMU) — feito

O que o M3 ensinou:
- **Ajustar pela direção dos ossos, não copiar ângulos.** O nosso membro tem só abrir, levar à frente e uma dobradiça num plano, sem torção, e o tronco é uma peça só. `fitLimb` (`body/limb-fit.ts`) acha os nossos ângulos pela direção do braço e do antebraço (da coxa e da canela) na captura. Assim o esqueleto da CMU (comprimentos, pose de repouso) não importa, e a mesma conversão serve ao manequim e ao corpo realista.
- **Toda direção tem duas respostas** (abertura a ou 180 − a), que dobram no mesmo plano. Seguir só a pose anterior prendia o braço numa resposta torta muito depois do movimento que a pediu; só a menor flexão virava a coxa do agachamento. Vale a resposta mais perto do membro em pé, com um peso para a anterior. Os ângulos ficam em faixas: sem elas, o cotovelo acumulava voltas inteiras.
- **O sistema do corpo é o giro da raiz (a bacia), não as posições.** Pelas posições (bacia → costas) o corpo saía ~15° inclinado. Os braços também são medidos na bacia: o tórax da captura soma ~9° para o lado nas costas, e o braço direito saía sempre ~17° mais aberto.
- **Cada pessoa tem o seu neutro das pernas** (a bacia da CMU é mais larga que a nossa): descontado e trocado pelo nosso em pé, senão as pernas cruzam.
- **Na Prova os clipes ficam no lugar:** o deslocamento no chão sai, e o rumo lento também (a pessoa anda em curva na captura); fica o balanço. Andar e correr são um ciclo repetido, começando na pose mais perto da em pé e com a emenda misturada.
- **A inclinação e o balanço da bacia ficam de fora** (até a coluna, abaixo; ainda vale para o manequim). O nosso tronco é uma peça só que gira em volta do chão: 9° de balanço levavam a cintura ~140 mm para o lado a cada passo e a calça entrava 29 mm no corpo. Os membros são medidos num sistema em pé que só segue o rumo da bacia, então a direção deles no mundo continua a da captura.
- **A captura é mais rápida que os quadros escritos.** A caminhada real dobra o joelho mais depressa: ganhou os subpassos dos clipes rápidos e suavização de ±100 ms (sem isso a barra da calça entrava ~10 mm na canela do corpo realista). A corrida também é suavizada assim.
- **Escolha da corrida:** a 141_01 é um arranque de 0,6 s com a passada inteira em ~0,37 s, mais rápida que a de um velocista (a barra entrava ~9 mm em todo o clipe). A 141_03 tem uma corrida firme de ~0,7 s por passada; suavizada, a calça entra menos no corpo realista que na corrida escrita (5,1 contra 7,0 mm; 2,1% contra 2,3% dos vértices a mais de 3 mm).
- **Sentar e deitar continuam escritos à mão.** O sentar da captura é num banquinho alto, com os pés embaixo do assento; no deitar a pessoa ajoelha e dobra a cintura.
- Limites anatômicos no script: braço aberto pelo menos 10° (fora do tronco), cotovelo e joelho de 0° a 150°.

### Coluna no andar e no correr (31/12/2026)

- **O tronco do corpo realista dobra em cinco partes** (bacia, cintura, peito, pescoço, cabeça; `body/trunk.ts`), e o giro sai da bacia, não do chão. Medido no andar com calça de jeans, nos corpos P, M e G: o tecido entra até 3,1 mm no corpo (o limite dos testes é 8).
- **O colisor não é refeito a cada pose:** leva-se o ponto do tecido de volta ao corpo reto e pergunta-se à mesma tabela. Na dobra da caminhada a pele fica até 3,9 mm fora do colisor, como em pé.
- **O balanço vem da captura, as pernas não mais.** No andar o corpo leva 55% do deslocamento para o lado e 70% da inclinação da bacia da captura: com os pés mais juntos, menos balanço basta.
- **CMU e não 100STYLE:** a caminhada do 100STYLE é lenta e quase sempre em curva, e a corrida reta tem poucas passadas, com ruído. As duas mostram o mesmo desenho: o quadril e os ombros não giram exatamente ao contrário, há um atraso de cerca de um quarto de passada; no passo mais aberto, estão virados para lados opostos.
- **O correr leva um terço do vaivém da coluna, sem o sobe e desce:** nasceu com o clipe no dobro da velocidade, quando o vaivém inteiro fazia o tronco tremer e sacudia a calça para baixo. Com o ritmo corrigido (seção "Correr na velocidade certa") foi medido de novo e ficou: com tudo inteiro a calça P ainda desce mais (`swing` e `bounce` no script).
- **As pernas do andar são guiadas pelos pés** (`body/gait.ts`, depois do retorno do Paulo: pernas abertas demais e pé flutuando). Por ângulos, como a captura foi convertida, o pé abria até 20 cm do centro e o de apoio, sempre plano, flutuava até 4 cm. Agora o caminho do pé é escrito à mão com os números da marcha comum (não vem de captura): toca com o calcanhar, assenta, anda na velocidade do chão, levanta o calcanhar com os dedos parados e volta perto da outra perna. O quadril e o joelho saem disso em cada corpo. Medido em P, M, G e plus: o pé passa a 74 mm do centro (135 em pé), não anda para o lado no apoio e fica a até 2 mm do chão. A calça desce 21 a 36 mm no andar inteiro (limite 50).
- **Olhar em volta** (`lib/prova/look-around.ts` no app): só no desenho, no andar do corpo realista. A passada simulada se repete com a cabeça para a frente, e a cena gira o pescoço e a cabeça num ciclo de 6 passadas (~8 s), até 17° para cada lado, 9° para cima e 7° para baixo. As duas voltas fecham juntas, sem emenda e sem aumentar o preparo. Com capuz, a cabeça fica para a frente (o tecido não giraria junto).
- **No manequim** a abertura das pernas do andar caiu para 30% da captura; o pé dele segue plano, então ainda sai um pouco do chão. O correr não mudou.

### Coluna nos outros cinco movimentos, dobras da pele e mãos (31/12/2026)

- **Dançar, acenar e agachar:** a coluna vem das mesmas capturas dos membros (`body/moves-data.ts`, gerado por `scripts/trunk-convert.mts`); quanto de cada giro entra está em `body/moves.ts`. As pernas são guiadas pelos pés: no aceno e no agachamento os pés não saem do lugar nem com o corpo virando (antes escorregavam até 30 e 26 mm por quadro); na dança um dos dois está sempre no chão (antes, em 115 de 135 quadros nenhum estava), e o de apoio ainda patina 4,4 mm por quadro em média, 26 no pior (antes, 9,9 e 34): só 40% do passeio dos pés da captura e 15% do giro deles entram. A calça do P e a do G, que entravam 13,1 e 11,6 mm no corpo dançando, ficam abaixo de 4.
- **Sentar e deitar** seguem escritos à mão, agora com coluna: ao sentar a bacia vai para trás com o tronco inclinado, e o banco vai junto; ao deitar o corpo se enrola no caminho e assenta reto.
- **O agachar é um equilíbrio:** com mais inclinação do tronco a barriga aperta a coxa num plus (o tecido entrava 11,7 mm); com os joelhos mais abertos, a costura do P abria 5,2 mm. Os valores de `SQUAT_*` ficam dentro dos limites nos quatro corpos.
- **A queda da roupa é medida ao longo do corpo** quando a coluna dobra (`realistic-test-run.ts`): inclinar o tronco desce a gola sem a camiseta escorregar. Os limites não mudaram; só a camiseta agachando precisa dessa conta (6 mm; pela altura, 76, com limite de 30). A calça passa pelas duas, menos a do plus ao sentar no fim do clipe (69 mm ao longo do corpo, 40 pela altura; o teste olha até 2,5 s).
- **Dobras da pele, só no desenho** (`body/joint-skin.ts`): a pele linear se atravessava na virilha e atrás do joelho. O ponto gira em volta da junta e cada lado para no plano do meio da dobra; nunca fica mais para fora do colisor que antes (o tecido se apoia nele, e a pele apareceria por cima da roupa). Os pontos atravessados caem de 105 para 56 no agachar e de 71 para 38 no sentar (M); em pé nada muda. A axila do plus quase não melhora (46 para 38). Alisar a pele (*delta mush*) foi testado e piorou: perdia volume e atravessava mais.
- **Mãos relaxadas, só no desenho** (`body/hands.ts`): os dedos se fecham um pouco, mais no mínimo que no indicador, e se juntam. Ângulos de olho. A mão inteira segue o antebraço, então a forma é a mesma em toda pose.
- **Preparo:** ~30% mais caro nestes clipes (calça agachando, 12,2 para 15,8 s de processador), pela conta do colisor com a coluna dobrada.

Plano original:
- Converter os clipes escolhidos (caminhada, corrida, dança, aceno, sentar, agachar, deitar) para o nosso esqueleto, fora do app, e trocar os quadros-chave escritos à mão do M1.
- Os clipes vão embutidos e nunca para baixar. A origem e o número de cada clipe ficam registrados.

### O ar no tecido (01/01/2027)

Antes só havia o `damping`: um freio igual para todo tecido e em toda direção. Agora, **só durante os movimentos**, cada triângulo sente o ar pela normal dele (`packages/cloth/src/air.ts`): ½ · densidade do ar · C · v², dividido pela gramatura. Fórmula de livro, código nosso, sem dado nem código de terceiros.

- **Ar de frente** no andar e no correr, na velocidade do pé de apoio como ela toca: no corpo M, 0,65 m/s no andar e 1,4 m/s no correr (era 2,9 com o clipe no dobro da velocidade; a força cai para perto de um quarto). O andar é lento (uma pessoa anda a uns 1,3 m/s), então o vento nele é fraco.
- **Estimativas, de olho:** C = 1 e 35% do ar de frente do lado de trás do corpo.
- **Estável:** cada triângulo perde uma fração da velocidade em relação ao ar que nunca chega a 1; a energia em relação a um ar uniforme nunca cresce, com qualquer passo (`air.test.ts`).
- **Entra e sai em 0,5 s**, e fica constante nas duas passadas que o looping mistura. Diferença da roupa entre elas na saia ampla, média e maior ponto: viscose de 12,7 e 48 mm para 10,7 e 37; jeans de 3,2 e 39 para 5,2 e 33 (a média do jeans aumentou 2 mm).
- **Efeito na barra, na média do movimento (corpo realista, duas partidas):** saia ampla andando, viscose 5 a 6 mm para trás e jeans 1 a 2; correndo, 7 a 8 e 2 a 3 (9 a 10 e 5 a 6 antes de corrigir o ritmo).
- **O `damping` continua 1.** Num pano pendurado balançando, a amplitude no 4º segundo (de 164 mm no 1º): viscose, 39 só com o `damping`, 33 só com o ar e 12 com os dois; jeans, 36, 65 e 22. Os dois se somam mesmo. Na saia ampla andando, tirar o `damping` mudou pouco (vaivém da barra de 196 para 205 mm), então ele ficou.
- **Preparo do movimento** (processador, corpo realista M, rodadas alternadas, média de três pares; só a proporção entre linhas diferentes vale, porque a máquina variava): saia de viscose andando de 15,2 para 17,8 s (+17%); calça correndo de 9,7 para 10,6 s (+10%). Nos sete movimentos com vários tamanhos, de +3% a +10%.
- **(Correr antes de corrigir o ritmo; os números novos estão na seção seguinte.)** **Queda da calça e da saia, clipe inteiro, pelo meio do quadril (mm, sem → com ar):** calça P correndo 53 → 58; calça plus correndo 33 → 63; calça plus deitando 61 → 56; calça plus no fim do sentar 40 → 37; saia de malha plus dançando 103 → 112. A queda varia com o instante em que o movimento começa, mas **na média ela piora com o ar**: calça plus correndo, em quatro partidas, 33, 33, 27 e 36 sem ar (média 32) e 63, 41, 20 e 45 com (média 42); calça P correndo, em três, de 50 para 56; saia de malha plus dançando, de cerca de 105 para 111. O pior caso novo, os 63 mm da calça plus, passa de 50 mm no clipe inteiro. Os testes não o veem porque só olham os primeiros 2 a 2,5 s; nenhum limite deles mudou.
- **Já era assim, com e sem ar:** a saia de jeans de teste no plus cai ao sentar (470 mm sem ar, 600 com), e a saia de viscose de teste não para na cintura do manequim nem em pé. O ar é medido no corpo realista.

### Correr na velocidade certa (01/01/2027)

As capturas do sujeito 141 são a 60 quadros por segundo, e o correr era lido a 120, no dobro da velocidade. Conferido no arquivo original (141_03): a 120, a pessoa daria 343 passos por minuto e a bacia cairia no ar a 29–59 m/s²; a 60, são 171 passos por minuto, 2,5 m/s e 7–15 m/s², perto da gravidade (9,8).

- **Corrigido na origem** (`hz` em `cmu-convert.mts`, só no correr; `--only correr` refaz só esse clipe). As poses são as mesmas, na metade da velocidade. O clipe segue com 3,75 s, agora com 4 passadas em vez de 8. Os outros seis movimentos saem iguais, número a número.
- **Queda da calça de jeans, clipe inteiro, pelo meio do quadril** (mm; quatro partidas, média e, entre parênteses, a pior):

| Calça correndo | Antes, sem ar | Antes, com ar | Agora, sem ar | Agora, com ar |
|---|---|---|---|---|
| P | 51 (53) | 56 (58) | 31 (32) | 33 (36) |
| Plus | 32 (36) | 42 (63) | 4 (10) | 4 (7) |

- **O ar ainda faz a calça P descer 2 mm a mais**, em média; no plus não muda. O tecido também entra menos no corpo (pior ponto de 5,3 para 2,8 mm).
- **Coluna inteira, testada e deixada de fora:** com todo o vaivém e o sobe e desce, a calça P desce 49 mm em média e a plus 12; só com o vaivém, 45 e 9.
- **Com o dobro de passadas** (8, clipe de 6,55 s, medido com a coluna inteira) o preparo dobra e a queda sobe de 49 para 54 no P e de 12 para 20 no plus. Por isso ficaram 4.
- **Emenda entre as passadas repetidas:** a maior mudança de velocidade de uma junta cai de 2,2° para 0,9° por quadro de 1/60 s.
- **Preparo igual** (processador, corpo M, três pares): calça de 26,5 para 25,7 s; saia ampla de viscose de 19,2 para 18,6 s.
- **Na tela** (calça de jeans e saia de viscose, corpo M): o cós fica no lugar e não se vê tranco. Parece um trote leve, não uma corrida forte: a suavização da captura encurta a passada.
- **Dançar e acenar têm o mesmo defeito** (mesma pessoa, mesma sessão de captura) e seguem no dobro da velocidade.

## Recomendação

Começar pelo **M1**: ele entrega o play com os sete movimentos no manequim de hoje e monta o caminho (preparar e tocar, colisor que se move, clipes) que o M2 e o M3 só trocam por dentro. O M2 é o maior pedaço e merece uma fase própria, numa sessão separada.
