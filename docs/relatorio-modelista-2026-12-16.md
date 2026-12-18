# O que falta para eu comprar o Alinhavo
**Visão de modelista industrial (plana, CAD 2D, gradação e encaixe)** · 16/12/2026

Usei o app em produção (alinhavo-chi.vercel.app), na organização "Ateliê Ponto Firme". O que fiz:

- **Molde.** Criei o molde **"Calça jeans 5 bolsos (teste modelista)"** a partir do exemplo Calça. Mexi na parte, no segmento e no ponto, e na gradação, aumentando a grade para P a G2. Pus os 5 piques antitorção e salvei a **v2**.
- **Prova 3D.** Provei a calça em jeans 12 oz, em pé e sentada, no M e no G2, nas vistas Pressão e Folga.
- **Encaixe.** Rodei um encaixe da Calça pantalona (curva 1-2-1, 140 cm) e a busca de um risco melhor. **Não salvei o risco.**
- **Ficha e tabelas.** Li a ficha técnica e a aba Produção do produto, e vi as tabelas de medidas.

Cada item leva a marca **[tela]** (vi no app) ou **[código]** (conferi no código porque a tela não mostrava).

---

## Resposta curta

Depende de quem eu sou. Entre os quatro perfis de modelista do Brasil:

| Perfil | Compraria hoje? | Por quê |
|---|---|---|
| Modelista prática de PME (papel, sem CAD) | **Talvez**, pela Prova 3D e pelo encaixe, se o Scan funcionar com a foto do meu molde de papel | Não preciso de ferramentas de desenho finas; preciso digitalizar, graduar e encaixar. |
| Autônoma / bureau | **Não ainda** | Recebo e entrego DXF do Audaces/Lectra do cliente, e o app não importa DXF. |
| Industrial sênior (marca, atacado) | **Não** | Não consigo **construir** um molde: só existe "criar retângulo" e mexer ponto. Não tem transferência de pence, abrir e girar, paralela, medir entre pontos nem duplicar ou espelhar peça. |
| Private label / jeanswear | **Não** | A gradação plus size não tem segundo bloco, a ficha não tem a medida da peça pronta antes e depois da lavanderia e o risco não casa listra. |

O que **já me convence** é o que nenhum CAD barato tem: a Prova 3D ligada ao molde, com versão, e o encaixe que se paga sozinho (veja a seção 3). O que **me impede** é que o editor ainda é para **ajustar** um molde que já existe, não para **construir** um.

---

## 1. O que me impede de comprar

Antes de tudo, ainda não há como pagar a licença (sem meio de pagamento; ver `relatorio-dono-confeccao-2026-12-16.md`, item 1). Os itens abaixo valem a partir do dia em que isso existir.

| # | Falta | O que eu vi | Por que pesa |
|---|---|---|---|
| 1 | **Ferramentas de construção** | **[código]** As operações do molde (`edit.ts`) são: criar retângulo, mover ponto ou alça, virar curva, inserir e apagar ponto, comprimento do segmento, mover segmento, dobra, par, fio e encolhimento. **[tela]** O trilho à esquerda só leva aos módulos, não a ferramentas. | Para traçar uma base eu preciso de: paralela (offset), medir entre dois pontos e ao longo de curva, **transferir pence por pivô**, **abrir e girar (slash and spread)**, cortar uma parte por uma linha, juntar partes, duplicar e espelhar peça, linhas internas livres (posição de bolso, vinco; hoje só a pence vira linha interna no DXF) e furos. Sem isso traço no papel e uso o app só depois, como os 75% do regime híbrido. |
| 2 | **Importar DXF** | **[código]** O `importDxfAama` existe em `packages/export`, mas nenhuma tela do app o chama. **[tela]** No molde só há Exportar (PDF A4 e DXF-AAMA). | Minha biblioteca de bases está no Audaces ou no Lectra. Se eu não trago nada, começo do zero, e isso não acontece. É o bloqueio nº 1 da autônoma. |
| 3 | **A quebra de bloco avisa, mas não dá para fazer** | **[tela]** Na grade P a G2 apareceu "Quebra de bloco recomendada… separe em dois blocos". No ponto E a gradação seguiu reta: G −0,3, GG −0,6, XG −0,9, G1 −1,2, G2 −1,5 cm, o mesmo passo do regular. **[código]** Não existe "duplicar molde" nem uma segunda base para a faixa plus. | O alerta está certo, mas me deixa sem saída. Preciso de **duas bases no mesmo molde** (ex.: 36–44 e 46–54), cada uma com o seu tamanho base e a sua gradação, ou pelo menos duplicar o molde e ligar os dois. |
| 4 | **Medidas da peça pronta na ficha** | **[código]** A tabela da ficha (`sizeChart`) é a tabela de medidas do **corpo** ligada ao molde, e a tolerância (± 0,2 / 0,5 / 1,0 cm) vai nas medidas do corpo. **[tela]** A Prova já mede a volta do molde por região (cintura +4,1 cm, quadril +5,3 cm…). | No Portão 2 eu fecho a tabela da **peça pronta** por tamanho (cintura, quadril, gancho frente e costas, coxa, joelho, boca, entrepernas), **antes e depois da lavanderia**, com a tolerância. É isso que a facção e o controle de qualidade medem. O app já tem a conta da volta no molde: falta tirá-la por tamanho e pôr na ficha. |
| 5 | **Casamento das costuras sem tolerância** | **[tela]** O próprio exemplo da calça abre com "A costura 1 não fecha: frente 20,78 cm, costas 20,6 cm" e "A costura 2 não fecha: 78,43 × 78,38 cm" (0,5 mm). | Ou o exemplo está desencontrado, ou a conferência não tem tolerância nem embebimento combinado. Em cava × cabeça de manga eu **quero** 1 a 2 cm de embebimento. Preciso dizer "embebimento de X cm aqui" e o app só reclamar fora disso. Do jeito que está, o aviso vira ruído e eu paro de ler. |

---

## 2. O que eu precisaria logo depois

**Molde**
- **Os piques antitorção na costura inteira.** **[tela]** O "+ 5 piques antitorção (jeans)" pôs os 5 num segmento só (quadril, coxa, joelho, panturrilha, tornozelo na lateral da frente), e a lateral das **costas**, que é costurada com ela, ficou **sem nenhum pique**. O certo é dividir entre a lateral e a entreperna (quadril, gancho, joelho na lateral, joelho na entreperna, barra) e repetir **no mesmo ponto do outro lado da costura**, que o app já conhece. Pique de um lado só não segura a perna torcida.
- **Encolhimento com memória.** **[tela]** "Compensar encolhimento: aplique uma vez só." **[código]** `applyShrinkageCompensation` só amplia os pontos; nada registra que já apliquei, nem com qual %. Clicar duas vezes estraga o molde em silêncio. O % já está no cadastro do tecido: queria o molde com "encolhimento aplicado: urdume 3%, trama 5%", vindo do tecido, e um aviso se o tecido do produto mudar.
- **Biblioteca de bases (as minhas "caixas")**, não só os exemplos do app, e **regras de gradação reutilizáveis** (copiar a gradação de um ponto para outro ou de um molde para outro). Hoje eu digito ΔX/ΔY ponto a ponto **[tela]**.
- **PDF de plotter.** **[código]** O PDF sai só em folhas A4 e um tamanho por vez. O DXF-AAMA leva todos os tamanhos. Para a bancada, quero PDF A0 ou do rolo, com o ninho de tamanhos.
- **Etiqueta do molde completa** (referência, parte, tamanho, tecido, quantas vezes cortar, fio) na tela e no PDF. A matéria-prima por parte já existe **[tela]**.

**Prova 3D**
- **Folga sentada.** **[tela]** Sentada: "A folga por região é medida com o corpo em pé." A pressão sentada aparece (233% do limite do tecido no G2), mas sem a folga por região e sem um veredito tipo "não senta". Sentar é onde a calça jeans falha.
- **Gancho na leitura de folga.** **[tela]** As regiões são cintura, quadril, coxa, joelho e boca. Falta o gancho (altura e comprimento), que é o ajuste nº 1 da calça.
- **Corpo plus size de verdade.** **[tela]** Sem tabela ligada, o corpo é "estimado pela altura", e a única tabela da organização vai até G. **[código]** Os modelos de tabela (feminino 36–54, PP–GG, masculino, infantil) vêm **sem números**, por decisão de não usar dado sem fonte. Na prática, para provar um G2 eu teria que digitar a tabela inteira. Os números de pressão que eu vi no G2 são de um corpo estimado, não um defeito do molde. Faltam também os perfis **petite** e **60+**.

**Encaixe**
- **Mexer peça à mão** depois do automático: arrastar, girar 180° e encostar. **[código]** O risco na tela não aceita arrastar.
- **Casar listra e xadrez** e **tecido tubular ou ramado**. **[código]** Não existem.
- **Dois controles para a mesma coisa.** **[tela]** "Tecido com sentido/pé (só 0°)" no giro e, logo abaixo, a caixa "Tecido com sentido (não gira peças)". Confunde.

---

## 3. O que já me agrada (e por que eu voltaria)

- **O encaixe se paga na hora.** **[tela]** A curva 1-2-1 em 140 cm deu 62,4% no primeiro encaixe. A busca de 20 s levou para **77,8%** (5,27 m → 4,23 m), acima da referência de 76% da mesa, e o app já mostrou "economiza 0,10 m = R$ 5,38" com o preço do tecido. É o argumento para o dono pagar a minha licença.
- **Molde versionado com nota.** **[tela]** "O que mudou na v2: grade até G2 e 5 piques…". Acabou o "qual era o molde certo?".
- **Alerta de quebra de bloco.** **[tela]** Mesmo sem a ferramenta, o texto é tecnicamente certo (alometria, cava, ombro e gancho traseiro).
- **Vocabulário de bancada.** **[tela]** Margem por tipo (overloque 1, aberta 1,5, cós 1, zíper 2, barra 3), matéria-prima por parte (principal, forro, contraste, entretela), fio a 0°, 45° e 90°, cortar par, dobra, piques simples e duplos, pence.
- **Gradação por ponto, com o ninho sobreposto**, e a regra de que trocar o base não muda nenhum tamanho **[tela]**.
- **Prova ligada ao molde de verdade.** **[tela]** A Prova veste a versão salva, mostra pressão e folga em cm por região, tem poses (sentada, passo, braços abertos), salto e lavagem do jeans, e o ajuste clicando na borda volta para o molde como versão nova.
- **Ficha progressiva honesta.** **[tela]** "Estágio 2 · Piloto. Para virar definitiva, falta o lacre da piloto e a grade de corte." E o aviso de tecido sem encolhimento cadastrado antes de cortar.

---

## 4. Não testei

- O **Scan** com foto real de molde de papel (é ele que decide a compra da modelista de PME).
- Baixar e abrir o **DXF-AAMA** em outro CAD (Audaces, Lectra), e o **PLT** do risco na plotter.
- Aplicar a compensação de encolhimento e conferir as medidas depois.
- O diário de provas físicas com fotos e o lacre da piloto.
- No celular ou tablet, durante a prova.

---

## 5. Pacote mínimo para eu assinar

1. **Importar DXF-AAMA** (a função já existe no pacote: falta a tela).
2. **Ferramentas de construção básicas:** paralela, medir, duplicar e espelhar peça, cortar e juntar parte, transferir pence e linhas internas livres.
3. **Duas bases na mesma grade** (regular e plus size), para o alerta de quebra de bloco virar ação.
4. **Tabela da peça pronta por tamanho na ficha**, antes e depois da lavanderia, com tolerância.
5. **Embebimento por costura** e os piques repetidos no outro lado da costura.

Com 1 e 2 eu passo a usar o app no dia a dia. Com 3, 4 e 5 ele passa a ser o meu CAD de produção, e não só a minha Prova 3D.
