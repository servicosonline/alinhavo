# Uma coleção do início à produção dentro do Alinhavo

Data: 18/12/2026. Feito no app em produção, na organização de demonstração **Ateliê Ponto Firme**, com o login do Paulo.

**Quem avalia:** o Claude, usando as bases de conhecimento das skills de estilista, modelista e dono de confecção. Não é uma pesquisa com clientes: os vereditos são simulados e valem como hipótese para conferir com confeccionistas de verdade.

**O que foi simulado:** não houve peça física. As duas provas de roupa, o consumo e as medidas da piloto, o lab-dip, o corte, a facção, o retorno e o pagamento são dados inventados para o teste e estão marcados assim no app. Preços, tempos de costura e encolhimentos também.

Marcas: **[tela]** = vi acontecendo no app. **[código]** = confirmei lendo a versão publicada (`origin/main`).

---

## Resposta curta

| Papel | Compraria do jeito que está? | Por quê, em uma frase |
|---|---|---|
| **Estilista** | **Sim, com ressalva** | A coleção, as provas, o lacre e a aprovação da cliente ficam num lugar só; a IA falhou e a Prova 3D ainda não substitui a piloto. |
| **Modelista** | **Depende do perfil** (tabela na seção 5) | Agora dá para construir, graduar e medir a peça pronta; mas a Prova ignora o encolhimento e deu erro na minha calça. |
| **Dona** | **Ainda não hoje. Assinaria com os 5 acertos da seção 6** | O encaixe e a facção já se pagam; falta poder pagar e o app não pode deixar cortar sem piloto. |

**Vale para os três:** hoje ninguém consegue comprar, porque o app ainda não tem como receber ("o pagamento chega em breve"). Todo "sim" deste relatório vale a partir do dia em que der para pagar.

Mudou muito em dois dias. Em 16/12 a dona diria "não" por falta de função. Hoje a função existe, e o que segura é **trava e confiança**.

---

## 1. O que foi feito

Coleção **Raiz Outono 2027**, três produtos:

| Produto | Até onde foi |
|---|---|
| RO27-01 Calça reta jeans | O caminho inteiro: banca, materiais, molde (4 versões), Prova 3D, aprovação por link, encaixe, provas, lacre, ficha definitiva, OP, rolos, corte, facção, retorno, pagamento, pronto |
| RO27-02 Blusa sem manga de linho | Caminho curto: banca, tecido, molde com encolhimento, Prova, encaixe, cor e ficha. Parou em Modelagem |
| RO27-03 Saia ampla de crepe | Descartada na banca, de propósito |

Números da calça:

| Item | Valor |
|---|---|
| Ajuste feito pela Prova | −2,1 cm em 4 bordas; folga da coxa de 22,4 para 13,8 cm |
| Encaixe (P 2, M 4, G 2 em 150 cm) | 74,3% na primeira passada, **82,0%** depois da busca de até 20 s |
| Enfesto de 120 peças | 15 folhas, 112,91 m, 64,36 kg |
| Economia contra a referência de 76% | **8,87 m, R$ 372,58** (estimativa) |
| Custo industrial na ficha (M) | R$ 75,24, com teto de R$ 95,00 |
| Facção | 120 enviadas, 111 de 1ª, 6 de 2ª, 2 extraviadas, 1 que não chegou |
| Saldo da facção | R$ 999,00 devidos, R$ 500,00 pagos, R$ 499,00 a pagar |

---

## 2. O que foi bom

**O que me faria assinar**

1. **O encaixe ganhou da mesa.** **[tela]** 82% na calça, com a economia em metros e reais. Mexer à mão funciona: a peça sobreposta fica vermelha e o app não deixa salvar.
2. **O link da facção.** **[tela]** Sem conta. Ela confirma o pacote, acusa a peça que faltou, informa 1ª, 2ª e extravio e vê quanto vai receber. O que ela informa só entra no saldo depois que a dona confere.
3. **A medida da peça pronta, antes e depois da lavanderia.** **[tela]** Cintura, quadril, ganchos, coxa, joelho, boca e entrepernas por tamanho, com tolerância, e a comparação com a piloto ("fora da tolerância").
4. **Da folga ao molde.** **[tela]** Eu digo a folga que quero, o app diz quanto tirar e em qual borda, mostra o antes e depois e salva a versão com a nota escrita.
5. **O encolhimento aplicado uma vez só.** **[tela]** O valor vem do tecido, e depois o botão vira "Desfazer". Não dá para aplicar duas vezes.

**O que também funcionou bem [tela]**

- A OP puxou sozinha a grade e o risco da cor, e já mostra folhas, metros e peso.
- Estoque por rolo: largura medida em cada rolo, reserva na OP e baixa só dos metros confirmados. Para sair do corte, o app exige os metros usados.
- O aviso do rolo mais estreito que o risco (147 contra 150 cm).
- O lacre congela a ficha e guarda o histórico. Prova virtual não libera o lacre.
- O kit de aprovação tira frente, costas e lado e grava o vídeo de uma vez. A cliente responde sem conta.
- O alerta de que paguei à facção menos que o custo-minuto (R$ 9,00 contra R$ 9,84).
- O custo da peça no alto, dizendo o que falta para fechar.
- A etiqueta do molde com referência, tecido e "cortar N".
- Os piques antitorção repetidos dos dois lados da costura.

---

## 3. O que foi ruim

### Grave: dá prejuízo ou trava o trabalho

| # | O que aconteceu | Por que pesa |
|---|---|---|
| 1 | **Dá para produzir sem piloto.** **[tela]** Na blusa, sem prova e sem lacre, criei a OP e marquei "Produção" sem nenhum aviso. **[código]** `productionReadiness` só olha cor, risco e OP. Avisar em vez de travar foi decisão do plano; o que falta é a piloto entrar na lista. | É o erro mais caro da confecção: cortar o lote de uma peça que ninguém provou. |
| 2 | **A ficha do lacre sai errada.** **[tela]** O botão diz "Lacrar piloto e gerar ficha definitiva", mas o PDF sai com "ESTÁGIO 1 · DESENVOLVIMENTO". **[código]** `sealProduct` gera a ficha antes de lacrar. Gerar outra depois resolve. | A facção recebe como rascunho o documento que deveria ser o final. |
| 3 | **O lacre ignora medida fora da tolerância.** **[tela]** Quadril +1,6 cm e entrepernas −0,8 cm, e lacrou sem avisar. | A conferência existe e ninguém a usa na hora que importa. |
| 4 | **O rolo estreito passa.** **[tela]** O aviso aparece, mas confirmei 33 m do rolo de 147 cm num risco de 150 cm e a OP seguiu. | As peças da beirada saem cortadas. |
| 5 | **"Provar" trava a aprovação.** **[tela]** Com o molde salvo, o botão faz a Prova dizer que há alteração por salvar, e bloqueia o link e a prova virtual, mesmo recarregando. **[código]** `onTryOn` sempre guarda uma cópia, e a Prova trata qualquer cópia como não salva. | Quem segue o caminho normal fica preso. Contornei limpando os dados da aba. |
| 6 | **"Acabar" falha na calça.** **[tela]** "Constraining edge exited the hull", em inglês, nos dois corpos. Na blusa funcionou, em 1 min 21 s. | Falha de molde específico, sem dizer o que fazer. |
| 7 | **A Prova não sabe do encolhimento.** **[código]** Ela veste o molde já ampliado para a lavanderia e não avisa. | A folga aparece maior do que a da peça lavada. |

### Incomoda, e tira a confiança

- **[tela]** Na mesma calça, a pressão deu 122% do limite no manequim e 325% no corpo realista. Não sei em qual acreditar.
- **[tela]** A IA do moodboard falhou depois de ~22 s, e o erro continuou na tela mesmo depois de salvar à mão.
- **[tela]** A saia descartada na banca continua no mix, no andamento e nos prazos. O alto da página diz 33/33/33 e o Dossiê diz 50/50/0.
- **[tela + código]** As provas físicas que registrei em 18/12 aparecem como 17/12, assinadas por "Equipe". É o fuso aplicado a uma data sem hora.
- **[tela]** A ficha fica em "Desenvolvimento" mesmo com duas provas e o consumo da piloto. **[código]** Ela olha só o status, que ninguém me lembrou de mudar.
- **[tela]** O custo mostra dois valores: R$ 78,83 em Materiais (consumo da piloto) e R$ 75,24 na ficha (encaixe). E fica "a definir" mesmo com o risco já salvo.
- **[tela + código]** Resultados mostra economia de R$ 0 no mês em que o encaixe calculou R$ 372,58. Ele faz a média simples dos riscos salvos, sem pesar os metros cortados: o risco de teste da blusa (68,2%) puxou a calça (82,0%) para 75,1%, abaixo dos 76% de antes. Um risco salvo só para testar apaga a economia de um enfesto de 113 m.
- **[tela]** A aprovação da cliente no 3D já sugere "Marcar como aprovado", antes da piloto.
- **[tela]** Com uma peça pendente na facção, a OP foi para "Pronto" sem aviso. Depois disso, o botão principal oferece "Passar para Corte".
- **[tela]** A peça que nunca chegou à facção continua contada como "com ela".
- **[tela]** O retorno da facção não é por tamanho. Não sei se faltou P, M ou G.
- **[tela]** Não há etapa de **lavanderia** na OP. Para jeans, é onde o lote fica parado.
- **[tela]** O alerta de custo-minuto só aparece depois de registrar a remessa.
- **[tela]** O cós que criei nasce sem costura e fora da Prova, do desenho técnico e da tabela de medidas. O exemplo da calça não traz cós, vista nem bolsos.

### Acabamento [tela]

- "Montar kit de aprovação" aparece três vezes no painel.
- O vídeo abre como um retângulo preto para a cliente.
- Datas como "2026-12-18" na Ordem de Corte, na ficha e no romaneio.
- "Poka-Yoke", "Gate 3" e "Insourcing" são palavras que o dono não usa.
- O seletor de tabela volta para "Nenhuma" depois de ligar.
- O botão "Ajuda" cobre outros botões.
- O pesponto parece um cordão em zigue-zague.
- No look, a calça jeans entrou vestida de linho.

---

## 4. Os bloqueios de 16/12, dois dias depois

| Bloqueio | Hoje |
|---|---|
| Assinar e pagar | **Continua.** "A escolha do plano e o pagamento chegam em breve." |
| OP de verdade | **Resolvido**, com quadro por etapa. Falta a trava da piloto e a lavanderia |
| Painel de facções | **Resolvido** |
| O lado da facção | **Resolvido** |
| O encaixe provar que economiza | **Resolvido na calça** (82%). A blusa deu 68,2%, abaixo da mesa, e o app avisou |
| Resultados no vermelho | **Resolvido**, mas a média simples dos riscos pode esconder a economia do encaixe |
| Ferramentas de construção | **Existem** (medir, linha, furo, espelhar, duplicar, abrir e girar). Não tracei uma base do zero |
| Importar DXF | **Existe.** Não testei com arquivo do Audaces ou do Lectra |
| Segundo bloco plus | **Existe o botão.** Não executei |
| Medida da peça pronta | **Resolvido** |
| Tolerância e embebimento nas costuras | **Resolvido** |

---

## 5. Os vereditos

### Estilista: sim, com ressalva

Quando der para pagar, eu compraria, dentro do plano da confecção. O que me convence é a memória: banca, ajuste de cada prova, lacre com motivo para destravar e aprovação da cliente por escrito. Isso acaba com o "quem foi que mandou mudar?".

A ressalva: uso a Prova 3D para decidir proporção e mostrar à cliente, não para liberar o corte. E não pagaria pela IA, que falhou na única vez que pedi. Quero também que descartar uma peça a tire da conta.

### Modelista: depende de quem eu sou

Antes de tudo, ainda não há como pagar a licença. A tabela responde se eu assinaria no dia em que isso existir.

| Perfil | 16/12 | Hoje | Por quê |
|---|---|---|---|
| Prática de PME (papel) | Talvez | **Sim, para testar** | Encaixe, gradação e etiqueta prontos. Falta conferir o Scan com molde de papel real |
| Autônoma / bureau | Não ainda | **Talvez** | Já importa DXF. Decido depois de abrir um arquivo de cliente |
| Industrial sênior | Não | **Ainda não** | O editor cresceu, mas a Prova me deu dois números para a mesma calça |
| Private label / jeanswear | Não | **Ainda não, e é quem chegou mais perto** | A tabela antes e depois da lavanderia é o que eu precisava. Mas a Prova ignora a lavagem e o "Acabar" falhou justo na calça |

### Dona: ainda não hoje

A conta fecha: um enfesto de 120 peças economizou R$ 372,58 na estimativa, e a mensalidade seria R$ 594 com a equipe atual. Dois enfestos como esse por mês pagam o app. E só o controle da facção já me tira do caderno.

Não assino hoje por dois motivos. O primeiro é simples: **não tem como pagar**. O segundo é confiança: eu comprei um sistema para me impedir de cortar errado, e ele deixou abrir OP de peça sem piloto e cortar com rolo estreito.

---

## 6. O que resolver primeiro

1. **Meio de pagamento.** Sem ele, nenhum "sim" vira venda.
2. **Trava da piloto:** avisar com destaque, e pedir confirmação com motivo, ao criar OP ou ir para Produção sem lacre. O mesmo para lacrar com medida fora da tolerância.
3. **Ficha do lacre** como definitiva: gerar depois de lacrar.
4. **"Provar"** sem marcar como não salvo quando nada mudou.
5. **Rolo mais estreito que o risco:** pedir confirmação ou um risco novo antes da baixa.

Em seguida: o erro do "Acabar", a data das provas, a Prova avisar do encolhimento, a etapa de lavanderia, o retorno por tamanho e o descartado fora do mix.

Os itens 3 e 4 parecem correções pequenas. O 2 muda uma regra que o plano anterior decidiu de propósito ("só avisa"), então é decisão do Paulo.

---

## 7. O que não testei

- Importar DXF real, Scan com foto real, "Separar em dois blocos".
- Foto de catálogo por IA (é cobrada e envia a imagem à OpenAI) e textos por IA.
- Abrir o DXF e o PLT do risco num plotter ou em outro CAD.
- Listra, xadrez e malha em tubo.
- O app com os logins da modelista e da estilista: usei só o do dono.
- Um celular de verdade. Vi o começo do link da facção em tamanho de celular e preenchi na tela grande.
- Li o texto do PDF da ficha e da Ordem de Corte, mas não a aparência impressa. Da planilha, conferi só que sai, com 9 abas.

---

## 8. O que ficou salvo na Ponto Firme

Tudo tem "(teste Claude 18/12)" no nome ou a referência RO27.

- 1 coleção, com 6 etapas (5 concluídas), e 3 produtos.
- 3 tecidos e 2 rolos (T-001 e T-002).
- 2 moldes: a calça (4 versões) e a blusa (2 versões).
- 2 riscos, 4 fichas, 2 variantes de cor, 3 provas e 1 lacre.
- OP nº 1 (pronta) e OP nº 2 (cancelada).
- 1 facção fictícia, 1 romaneio e 1 pagamento de R$ 500,00. Nenhum dinheiro saiu.
- **Dois links públicos ativos:** a aprovação da calça (até 01/01/2027) e o da facção (até 17/01/2027).

**Uma mudança em algo que já existia:** o custo-minuto da organização estava vazio e ficou em **R$ 0,41/min**, o padrão da calculadora. Se não servir, apague em Configurações.

Os números de dezembro em Resultados e no histórico agora incluem este teste.
