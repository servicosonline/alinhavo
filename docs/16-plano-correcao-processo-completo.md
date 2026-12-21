# 16 · Plano: correções do processo completo (Fase 13, proposta em 19/12/2026)

**Situação:** em execução. Da 13.1 à 13.15 o código está feito e publicado (20/12/2026). A 13.17 foi feita em 20/12/2026 no app publicado: os 7 graves de 18/12 estão resolvidos, a IA do moodboard (13.13) ficou parcial e há 9 achados novos ([relatório de 20/12](relatorio-processo-completo-2026-12-20.md)). Falta a 13.16.

Origem: `docs/relatorio-processo-completo-2026-12-18.md`, uma coleção levada do início à produção no app publicado. A função já existe. O que falta é **trava** (o app deixa cortar errado) e **confiança** (números que se contradizem).

**Ordem:** primeiro o que dá prejuízo ou trava o trabalho, depois os números que se contradizem, por fim o acabamento. Cada etapa tem a sua branch, **a partir de `origin/main`**, e o seu PR. O modelo de cada uma segue a tabela do `CLAUDE.md`.

**Regras:** as mesmas do `docs/14` e do `docs/15`. Mudança de banco é migração nova, com teste no PGlite, RLS, `database.types.ts` e os dois lados do bloqueio por plano. Toda etapa termina com `npm run check` passando.

## O que conferi no código

Conferi em `origin/main` (47f7711), que é a versão que o relatório testou.

| Achado | Causa | Certeza |
|---|---|---|
| Produzir sem piloto | `productionReadiness` (`lib/production.ts`) não recebe o lacre. `createOrder`, `setProductStatus` e `moveProduct` gravam sem conferir nada. O aviso só aparece **depois** que o produto já está em Aprovado ou Produção; o botão "Mandar mesmo assim", aprovado em 16/12, não foi encontrado. | Confirmada |
| Ficha do lacre errada | `sealProduct` (`provas-actions.ts`) gera a ficha antes de lacrar e ignora o erro se ela falhar. | Confirmada |
| Lacre com medida fora | `seal_product` só olha o resultado da última prova. A comparação existe (`pilotComparison`), mas só na tela de Materiais. | Confirmada |
| Rolo estreito passa | `confirm_roll_usage` confere metros, não largura. O aviso é só texto na página da OP. | Confirmada |
| "Provar" trava a aprovação | `editor-client.tsx` sempre guarda a cópia, e `prova-painel.tsx` trata qualquer cópia como não salva. | Confirmada |
| "Acabar" falha na calça | A biblioteca que força a borda na malha (Constrainautor) recusa a peça. **Reproduzi a mesma mensagem** com a calça de exemplo ajustada e com encolhimento, na malha de 15 mm (detalhes na 13.2). | Reproduzida |
| Prova ignora o encolhimento | Nem a Prova nem o Worker leem `doc.shrinkage`. | Confirmada |
| Provas em 17/12 | `fitted_on` é só data, e a tela usa o `formatDate` de `lib/prova/approval.ts`, que a lê em UTC e mostra no fuso de Brasília. | Confirmada |
| Provas de "Equipe" | `registerFitting` não grava `fitted_by`, e a tabela não preenche sozinha (a das provas virtuais preenche). | Confirmada |
| Ficha em "Desenvolvimento" | `techPackStageInfo` olha o status, e não sabe das provas registradas. | Confirmada |
| Mix 33/33/33 e 50/50/0 | O Dossiê tira os descartados; `CollectionMixBar` recebe todos. | Confirmada |
| Economia de R$ 0 | `resultados/page.tsx` faz a média simples dos riscos salvos no mês. | Confirmada |
| Dois custos | O cartão prefere o consumo da piloto; a ficha usa o do risco. O cartão também não lê o risco salvo, só a última ficha. | Confirmada |
| Peça que nunca chegou "com ela" | `lotState` conta pelo enviado, e não por `received_quantities`. | Confirmada |
| OP pronta oferece "Corte" | É o botão de reabrir, sem nome próprio. Não há conferência de remessa em aberto. | Confirmada |
| Jeans de linho no look | `addToLook` recebe o tecido da peça em prova, e não o do produto da peça acrescentada. | Confirmada |
| IA em ~22 s, pressão 122% × 325%, vídeo preto, seletor em "Nenhuma", pesponto em zigue-zague | Ainda sem causa. A etapa começa reproduzindo. | **Hipótese** |

**Achado novo, fora do relatório:** com encolhimento de 3%/1% e ajuste de −1 mm, a malha **comum** da Prova (30 mm) não terminou em 25 s; o normal são milissegundos. Não há erro nem tempo-limite, então a Prova provavelmente fica carregando para sempre nesse molde. Por isso a 13.2 vem no começo.

## Decisões do Paulo

1. **Pagamento entra nesta fase?** O relatório o põe em primeiro lugar, e os planos 14 e 15 o deixaram de fora a seu pedido. **Proposta:** plano próprio, começado em paralelo, porque depende de escolher o provedor, da nota fiscal por venda (Contábil) e dos termos de uso e cancelamento (Jurídico). As etapas 13.1 a 13.5 não esperam por ele.
2. **Produzir sem piloto lacrada: avisar ou bloquear?** Muda a sua decisão de 16/12 ("só avisa"). **Proposta:** pedir confirmação com **motivo escrito**, que fica no histórico com nome e data. Vale ao criar a OP e ao ir para Produção. Produto comprado pronto (private label) fica isento.
3. **Lacrar com medida fora da tolerância.** **Proposta:** a mesma confirmação com motivo, listando as medidas fora. Sem medida da piloto, só um aviso.
4. **Rolo mais estreito que o risco.** **Proposta:** travar **antes da tesoura**, na reserva: o rolo que não comporta o risco não pode ser reservado, e a tela oferece "Rodar o encaixe em 147 cm". A baixa nunca é recusada, porque registra um corte que já aconteceu: se o rolo for estreito, ela pede o motivo e grava os metros. A conta usa a largura que as peças ocupam, não a nominal.
5. **Prova de molde com encolhimento.** **Proposta:** vestir por padrão a peça **como fica depois de lavada**, com a chave "Antes de lavar | Depois de lavar" e o aviso na tela.
6. **Custo da peça: qual consumo vale?** **Proposta:** o do risco salvo; sem risco, o da piloto; sem piloto, o da ficha. Materiais e ficha usam a mesma regra, e o outro número aparece como conferência.
7. **Economia do encaixe em Resultados.** **Proposta:** contar só o que foi **cortado**: o risco de cada OP, pesado pelos metros confirmados nos rolos (sem rolos, pelos metros do enfesto). Risco salvo sem OP não entra. **Consequência:** quem está no teste grátis, com riscos salvos e nenhuma OP, veria R$ 0; por isso a tela mostra à parte "economia prevista, ainda não cortada", fora do total.
8. **Aprovação da cliente no 3D.** **Proposta:** antes do lacre, o botão passa a sugerir "Mandar para a prova"; "Marcar como aprovado" só aparece com a piloto lacrada.

---

## Onda 1 · Não deixar cortar errado, nem travar

### 13.1 "Provar" sem falso "não salvo" (Sonnet, pequeno)
Branch: `fase-13-1-provar-salvo`.

- A Prova compara a cópia guardada com a versão salva. Iguais, vale a salva. Isso também conserta as cópias antigas que já estão na aba.
- O editor só guarda a cópia quando há alteração, e a apaga ao salvar.

**Pronto quando:** salvar, clicar em "Provar" e pedir a aprovação funciona de primeira; com uma alteração real por salvar, o bloqueio continua. Teste em `handoff`.

**Feito (branch `fase-13-1-provar-salvo`):** a Prova compara o conteúdo da cópia com a versão salva sem depender da ordem dos campos, porque o banco devolve o documento com as chaves em outra ordem (`unsavedForProva` e `sameDocument`, em `lib/prova/handoff.ts`). O editor guarda a cópia só quando há alteração e a apaga ao salvar. Testes em `handoff.test.ts`. Falta conferir o caminho com login, no app publicado.

**Ficou de fora:** editar, clicar em "Provar" e voltar ao editor sem salvar. O editor reabre na versão salva, mas a cópia com a alteração continua na aba, e a Prova segue pedindo para salvar.

### 13.2 A malha nunca trava nem falha em inglês (Opus, `packages/cloth`; grande)
Branch: `fase-13-2-malha`.

O que o teste mostrou, com a calça de exemplo, ajustes de 0 a −21 mm e vários encolhimentos:
- a 15 mm aparecem recusas esparsas, nas costas e na frente, com duas mensagens diferentes da biblioteca;
- o laço sem fim acontece dentro da biblioteca, já na primeira tentativa, então as novas tentativas de hoje (deslocar a borda) nem chegam a rodar;
- deslocar a borda até 0,03 mm **não** resolve todos os casos.

O trabalho:
1. Teste de regressão com os casos que falharam, entre eles `ajuste de −1 mm, depois encolhimento 3%/1%, M, frente, 30 mm` (laço) e `encolhimento 3%/1%, depois ajuste de −10 mm, M, costas, 15 mm` (a mensagem do relatório). Ajuste = `moveSegment` nas laterais e entrepernas da calça de exemplo (segmentos 2 e 4 das duas partes).
2. Corrigir a causa. Caminho sugerido: quando a borda não puder ser forçada, dividir a aresta que falhou. Se não bastar, trocar a biblioteca por outra de licença compatível. Antes, conferir o efeito de um ponto novo na borda sobre as costuras, que casam os dois lados pela posição no segmento.
3. Limite de trabalho na triangulação, para nunca haver laço sem fim.
4. Mensagem em português com o nome da parte e o que fazer, e um vigia na tela: Worker sem resposta é encerrado e oferece tentar de novo.

**Pronto quando:** a varredura de ajustes × encolhimentos × tamanhos passa sem recusa e sem laço nas duas malhas, para todos os exemplos, e as malhas que já funcionavam ficam iguais.

**Feito (branch `fase-13-2-malha`):**
- **Causa:** nos lados retos e compridos, o Delaunator às vezes devolve um triângulo nulo ou virado, e o Constrainautor se perde nele. Todas as falhas medidas partiram de uma triangulação assim, e nenhuma de uma limpa; nem toda triangulação assim falha (cerca de metade). A origem provável é o teste de círculo do Delaunator, feito em ponto flutuante comum.
- **Correção:** o caminho de sempre continua primeiro, agora com limite de trabalho (fim do laço). O que ele recusa vai para uma triangulação nossa, em contas exatas (`triangulate-exact.ts`). Ela usa os mesmos pontos, então a borda **não** foi dividida e as costuras não mudam.
- **Medido:** 15.336 malhas (todos os exemplos, ajustes de +4 a −21 mm na calça, 5 encolhimentos, todos os tamanhos, 30 e 15 mm), nenhuma recusa nem laço. As 15.276 que já funcionavam saíram iguais, número a número. As outras 60 falhavam, entre elas as costas da blusa só com encolhimento de 1%/3%.
- **Testes:** os casos acima e uma amostra da varredura no `check`; a inteira com `VARREDURA=1`.
- **Tela:** Worker calado por 60 s é encerrado e oferece "Tentar de novo" (Prova, Acabar e grade), e erro do navegador não aparece mais em inglês.

### 13.3 O lacre vale de verdade (Opus no banco, Sonnet na tela; médio, decisão 3)
Branch: `fase-13-3-lacre`.

- **Ordem:** lacrar, gerar a ficha e então ligá-la ao lacre por uma função nova do banco. Gerar antes "como se lacrada" não serve: a ficha é imutável, e um lacre recusado deixaria uma definitiva falsa.
- **Falha no meio:** a tela diz "Piloto lacrada, mas a ficha não saiu" e oferece gerar de novo.
- **O botão diz o que vai sair:** pela regra da 11.1, sem risco ou sem grade a ficha é "Piloto", mesmo lacrada. O texto passa a ser "Lacrar piloto", com "falta o risco" ao lado, quando for o caso.
- **Tolerância:** o lacre lista as medidas fora e pede o motivo. O servidor refaz a comparação.
- **Registro de motivos:** nasce aqui a tabela única de exceções (`process_overrides`: tipo, produto, OP, motivo, quem, quando), usada também pela 13.4 e pela 13.5. Aparece no histórico do produto e em Atividade.

**Pronto quando:** com lacre, risco e grade, o primeiro PDF já sai "Definitiva"; quadril +1,6 cm não lacra sem motivo.

**Feito (branch `fase-13-3-lacre`, 19/12/2026):**
- **Ordem:** o lacre vem primeiro, a ficha é gerada em seguida e entra nele por `attach_seal_tech_pack`. O lacre passou a guardar a versão do molde, e a ficha dele tem de ser dessa versão.
- **Falha no meio:** a tela diz "Piloto lacrada, mas a ficha não saiu", com o motivo e o botão de gerar de novo.
- **Botão:** "Lacrar piloto", com o estágio em que a ficha vai sair e o que falta. Avisa também que a grade trava com o lacre, então tem de vir antes; o risco pode vir depois.
- **Tolerância:** lista as medidas fora e pede o motivo; o servidor refaz a conta. Sem medida da piloto, ou sem par no molde, só avisa.
- **Motivos:** `process_overrides`, no histórico do lacre e em Atividade (lá sem o texto do motivo).
- **Corrigido junto:** a trava do histórico impedia apagar um produto lacrado que já tinha ficha.
- **Limite:** a comparação é conta de geometria, feita no servidor do app; o banco exige o motivo para a lista que recebe, mas não refaz a medida.
- Falta conferir o caminho com login, no app publicado.

### 13.4 Trava da piloto (Opus no banco, Sonnet nas telas; médio, decisões 2 e 8)
Branch: `fase-13-4-trava-piloto`.

- A piloto lacrada entra na lista de `productionReadiness`, em primeiro.
- **Todas as portas:** criar OP (módulo e produto), status na página, arrastar no quadro, "Mover para…" e o menu ⋯. A regra fica num gatilho do banco, que recusa sem motivo. Só conferir na tela deixaria uma porta aberta.
- A confirmação mostra tudo o que falta **antes** de mudar, com "Mandar mesmo assim" e o motivo.
- A OP aberta sem lacre leva o selo "Sem piloto lacrada" no quadro, na página e na Ordem de Corte.
- Produtos que já estão em produção não mudam.

**Pronto quando:** o caminho da blusa do relatório para na confirmação, por qualquer uma das portas, e o motivo aparece no histórico.

**Feito (branch `fase-13-4-trava-piloto`, a partir da `fase-13-3-lacre`, porque usa o registro de motivos dela; 19/12/2026):**
- **Banco:** dois gatilhos (produto que entra em Produção e OP nova) recusam sem o motivo. O motivo chega por `set_product_status` e `create_production_order` e é gravado em `process_overrides` na mesma transação, com o que mais faltava na hora.
- **Telas:** status na página e no menu ⋯, quadro (arrastar e "Mover para…") e nova OP (no módulo e no produto) mostram o que falta antes de mudar. O motivo é obrigatório só sem a piloto; faltando só cor, risco ou OP, ir para Produção pede confirmação, sem motivo.
- **Selo:** "Sem piloto lacrada" no quadro, na página da OP e na Ordem de Corte (tela e PDF). Vale pelo estado de agora: some quando a piloto é lacrada, volta se for destravada e aparece também nas OPs antigas ainda abertas.
- **Histórico:** "Produção sem a piloto lacrada", na aba Produção e na OP, com motivo, nome e data. Em Atividade, sem o texto do motivo.
- **Decisão 8:** sem a piloto lacrada, a aprovação no 3D sugere "Mandar para a prova".
- **Isentos:** comprado pronto, o que já estava em produção e gravação sem pessoa logada. O comprado pronto que já está em Produção não vira produção própria sem a piloto.
- **Limites:** a remessa para facção **sem OP** não passa pela trava, e reabrir uma OP cancelada não pede motivo de novo (o selo aparece).
- Falta conferir o caminho com login, no app publicado.

### 13.5 Rolo estreito não passa (Opus no banco, Sonnet na tela; médio, decisão 4)
Branch: `fase-13-5-rolo-estreito`.

- **Na reserva:** o banco recusa o rolo mais estreito que a largura ocupada pelo risco, e a tela o mostra desligado, com o porquê. A largura ocupada sai das posições e é gravada no risco ao salvar; riscos antigos usam a nominal.
- **Ao trocar o risco da OP:** a mesma conferência contra os rolos já reservados.
- **Na baixa:** rolo estreito (reserva antiga) pede o motivo, em `process_overrides` (13.3), e grava os metros.
- Trocar o risco da OP por um da largura do rolo, pela página da OP.
- Vale para malha em tubo e ourela (`openWidthMm` e `clothWidthMm`).
- Junto: `usableMarker` exige hoje a largura cadastrada do tecido, então o risco refeito em 147 cm não serviria para a ficha definitiva. Passa a aceitar o risco ligado à OP. É a limitação que o `docs/14` deixou aberta.

**Pronto quando:** reservar o rolo de 147 cm numa OP com risco de 150 cm é recusado; o risco refeito em 147 cm libera a reserva e serve para a ficha; a baixa de uma reserva antiga pede o motivo, grava os metros e libera a OP.

**Feito (branch `fase-13-5-rolo-estreito`, a partir da `fase-13-4-trava-piloto`, porque usa o registro de motivos; 19/12/2026):**
- **Largura ocupada:** a faixa entre a primeira e a última borda das peças, no tecido aberto (no tubo, vezes dois), em mm inteiros para cima. Vai no risco ao salvar, na tela e na fila. Risco antigo usa a nominal: para ele contar a ocupada, é só encaixar e salvar de novo.
- **Comparação:** largura útil do risco com largura útil do rolo, sem tolerância. A ourela não é somada, porque a do rolo já é medida sem ela; somar recusaria o risco feito na largura do próprio rolo.
- **Na reserva e na troca do risco:** o banco recusa. A tela mostra desligado, com o porquê, o rolo que não comporta o risco e o risco que não cabe no rolo reservado.
- **Página da OP:** formulário para trocar o risco, em Ordem de Corte, e "Rodar o encaixe em 147 cm", que abre o encaixe já nessa largura.
- **Na baixa:** pede o motivo por rolo estreito, antes de confirmar qualquer um. Aparece na OP, na aba Produção do produto e em Atividade (lá sem o texto do motivo).
- **Ficha:** entre os riscos na largura do cadastro e os ligados a uma OP não cancelada, vale o mais novo. Os metros e o peso saem pela largura do risco, e a nota diz de qual OP ele veio.
- **Limites:** OP sem risco, ou com risco só de forro, contraste ou entretela, não confere a largura. A OP tem um risco só: rolos de larguras diferentes pedem um risco que caiba no mais estreito, ou duas OPs.
- **Arquivos de corte:** o DXF e o PLT saem na largura nominal do risco. Se ele for usado num rolo mais estreito, porque as peças ocupam menos, acerte a origem no plotter ou na cortadora pela faixa ocupada. Encaixar de novo na largura do rolo evita isso.
- Falta conferir o caminho com login, no app publicado.

---

## Onda 2 · Os números param de se contradizer

### 13.6 Diário de provas e estágio da ficha (Opus no banco, Sonnet na tela; pequeno)
Branch: `fase-13-6-diario-estagio`.

- Data com `formatDay` (`lib/collection.ts`), sem fuso. Procurar outras datas sem hora que passem pelo `formatDate`.
- Migração: `fitted_by` preenchido pelo banco, como na prova virtual. As provas antigas continuam "Equipe", porque o autor não foi gravado.
- Prova física registrada leva a ficha a "Piloto", mesmo com o status atrasado, e a página sugere mudar o status.

**Pronto quando:** a prova de 18/12 aparece em 18/12 com o nome de quem registrou, e a ficha com prova registrada sai "Piloto".

**Feito (branch `fase-13-6-diario-estagio`, a partir da `fase-13-5-rolo-estreito`, porque mexe na sugestão de status da 13.4 e no estágio da ficha da 13.5; 19/12/2026):**
- **Data:** o diário usa `formatDay`. `fitted_on` era a única data sem hora que passava pelo `formatDate`.
- **Dia gravado:** `current_date` no Supabase é o dia em UTC, então a prova registrada depois das 21 h caía no dia seguinte. O padrão passou a ser o dia de Brasília, e a migração acerta as provas já gravadas à noite.
- **Ordem do diário:** a prova virtual também entra pelo dia de Brasília.
- **Autor:** gravado pelo banco; o que vier da tela é ignorado, e depois não muda. O autor das provas antigas foi recuperado da Atividade, que o gravou na mesma hora (ao contrário do que este plano supunha).
- **Ficha:** uma prova física registrada leva a "Piloto", na página e na ficha gerada. A virtual não conta, como no lacre.
- **Status:** com prova registrada e o produto em Ideia ou Modelagem, a página do produto oferece "Mudar para Prova". Quem muda é a equipe.
- **Fica para a 13.15:** o contrário também existe. Algumas telas cortam a hora de um registro e mostram o dia em UTC (baixa do rolo e etapas da OP, link da facção, recebimento, coleção arquivada), e `sent_on` e `paid_on` ainda têm `current_date` como padrão. Depois das 21 h, mostram o dia seguinte.
- Falta conferir o caminho com login, no app publicado.

### 13.7 A Prova sabe da lavanderia (Opus, médio, decisão 5)
Branch: `fase-13-7-prova-lavada`.

- Vestir o molde com o encolhimento desfeito (`undoShrinkage`, conta que já existe) e dizer qual dos dois está na tela.
- **Cuidado:** ajuste e folga passam a ser da peça lavada, mas o molde salvo é o ampliado. O valor precisa ser convertido antes de gravar, com teste de ida e volta.
- A prova virtual, a grade e o kit de aprovação registram qual estado mostraram.

**Pronto quando:** a folga da coxa na Prova bate com a da tabela da peça pronta "depois de lavar".

**Feito (branch `fase-13-7-prova-lavada`, a partir da `fase-13-2-malha`, porque simula moldes com encolhimento; 19/12/2026):**
- **Na tela:** com o encolhimento aplicado no molde, a chave "Antes de lavar | Depois de lavar" começa na lavada, com o aviso e o selo na cena. As outras roupas do look vão no mesmo estado.
- **Conta:** a da tabela da peça pronta (`washedPattern`), e não a do `undoShrinkage`, que não encolhe as pences. As medidas saem iguais às da tabela em todos os exemplos e tamanhos.
- **Ajuste:** o molde nunca é trocado pelo lavado. O valor digitado é o da peça lavada, e cada borda do molde anda o correspondente conforme o fio (`patternOffset`). O painel mostra os dois valores, e a nota da versão diz "medida da peça lavada". Ida e volta testada em todas as bordas da calça, com fio reto e a 30°.
- **Registro:** a prova virtual, o link de aprovação (a cliente também lê) e a grade dizem o estado. As antigas não dizem nada.
- **Medido (jeans):** calça de exemplo com 3%/5%, coxa de 62,9 cm na Prova e 61,8 cm na tabela. A Prova corta numa altura um pouco diferente da perna, daí o 1 cm. Antes desta etapa a Prova dava 66,7 cm, a peça ainda ampliada. O jeans assenta perto da cintura; se a calça desce do lugar (no plano leve, de 8 a 10 cm), a Prova corta outra altura do molde e a folga da coxa deixa de ser comparável à da tabela.
- **Aviso novo:** tecido do produto que encolhe com molde sem compensação, ou com % diferente do aplicado. A Prova usa o % do molde e a tabela, o do tecido.
- **Limite:** com urdume e trama muito diferentes (ex.: 12%/2%), mover uma borda quase paralela à vizinha pode levar a ponta, e com ela a borda vizinha, a outro lugar do que levaria na peça lavada (18 mm no gancho da frente da calça de exemplo). O quanto a borda pedida anda continua certo, e a Prova mostra o resultado real.
- Falta conferir o caminho com login, no app publicado.

### 13.8 Facção e fim da OP (Opus no banco, Sonnet nas telas; médio)
Branch: `fase-13-8-retorno-por-tamanho`.

- **Retorno por tamanho:** 1ª, 2ª e extravio por tamanho, no link da facção e na conferência. Os totais continuam valendo para os romaneios antigos e para o saldo.
- **Peça que nunca chegou:** com recebimento confirmado, "com ela" conta pelo recebido, e a diferença vira "não chegou", por tamanho.
- **OP para "Pronto" com peça pendente:** confirmação com o que falta.
- **OP pronta:** "Passar para Corte" vira "Reabrir a OP", discreto.
- **Custo-minuto:** o alerta aparece ao digitar o valor, antes de registrar a remessa.

**Pronto quando:** refazendo o lote de 120, o app diz qual tamanho não chegou e mostra zero peças com a facção.

**Feito (branch `fase-13-8-retorno-por-tamanho`, a partir da `fase-13-6-diario-estagio`, porque mexe nas mesmas telas da OP e do produto; 20/12/2026):**
- **Retorno por tamanho:** 1ª, 2ª e extravio de cada tamanho no link da facção, na conferência, no romaneio do produto e no PDF. O banco soma os totais. O romaneio que já tinha só os totais abre neles, com "Separar por tamanho".
- **Não chegou:** com o recebimento confirmado, o que faltou aparece por tamanho e sai de "com ela". Não conta como perda nem entra no pagamento. Se voltou mais do que a facção disse ter recebido, vale o que voltou.
- **Encerrar a remessa:** a conferência fecha a remessa quando não sobra peça com a facção, mesmo que alguma não tenha chegado a ela.
- **OP para "Pronto":** com peça na facção ou que não chegou, o botão e o quadro mostram o que falta e pedem para confirmar. Não pede motivo nem grava exceção.
- **Reabrir a OP:** discreto, e volta à última etapa em que a OP andou, não ao Corte, para não distorcer o tempo por etapa.
- **Custo-minuto:** o aviso aparece ao digitar o valor, na aba Produção e na OP.
- O lote de 120 está nos testes do banco e da conta. Falta conferir o caminho com login, no app publicado.

### 13.9 Etapa de lavanderia na OP (Opus no banco, Sonnet nas telas; médio)
Branch: `fase-13-9-lavanderia`.

- Etapa opcional entre Facção e Acabamento: quadro, lista, tempo por etapa e atraso. Aparece quando o produto tem briefing ou custo de lavanderia.
- Guarda o nome da lavanderia, a saída e o retorno previsto. O romaneio próprio fica para depois, se fizer falta.

**Pronto quando:** a OP do jeans passa pela lavanderia e o tempo parado lá aparece; a da blusa não mostra a etapa.

**Feito (branch `fase-13-9-lavanderia`, a partir da `fase-13-8-retorno-por-tamanho`; 20/12/2026):**
- **Etapa Lavanderia**, entre Facção e Acabamento, no quadro, na lista, na OP e no tempo médio por etapa. A coluna do quadro só aparece quando alguma OP passa por ela, e o banco recusa a OP de produto sem briefing nem custo de lavanderia.
- **Na OP:** nome da lavanderia, saída e retorno previsto. A saída vazia vira o dia em que a OP entra na etapa; se a OP voltar para antes da lavanderia, a saída some.
- **Tempo e atraso:** a OP diz há quantos dias está lá (ou quantos ficou). Passado o retorno previsto, ela conta como atrasada no quadro, no filtro e no total, mesmo com a entrega no prazo.
- **Limite:** o lacre da piloto trava o briefing e o custo de lavanderia. Produto lacrado sem eles só ganha a etapa depois de destravar, preencher e lacrar de novo.
- O caminho do jeans e o da blusa estão nos testes do banco e da conta. Falta conferir com login, no app publicado.

### 13.10 Descartado sai da conta (Sonnet, pequeno)
Branch: `fase-13-10-descartado`.

- Mix, andamento, atrasos, teto de custo e fase da coleção ignoram o descartado, na lista e na página, por uma função só, que o Dossiê também usa.
- A peça continua visível num filtro "Descartados".

**Pronto quando:** o alto da página e o Dossiê da Raiz Outono 2027 dizem 50/50/0.

**Feito (branch `fase-13-10-descartado`, a partir da `fase-13-8-retorno-por-tamanho`; 20/12/2026):**
- **Uma função só**, `activeProducts` (`lib/collection.ts`), para a lista de coleções, a página e o Dossiê: mix, andamento, contagem de produtos, atrasos, teto de custo e fase. A coleção com tudo em produção e um descartado passa a contar como entregue.
- **Dossiê:** além do mix, a origem, os estágios, os lacres, as reedições, as médias e o teto também deixam o descartado de fora. Ele continua no total e no funil da banca.
- **Filtro "Descartados"** na lista e no quadro, e "+ 1 descartado" ao lado da contagem. Nos outros filtros, inclusive "Todos", a peça não aparece. No filtro dela não há aviso de atraso, de teto nem sugestão de estágio; para voltar, mude a banca no menu ⋯ dela.
- O 50/50/0 está nos testes da conta. Falta conferir na Raiz Outono 2027, no app publicado.
- **Fora desta etapa:** o link de acompanhamento da coleção (`public_tracking`) ainda mostra o descartado à cliente; mudar isso pede migração.

### 13.11 Um custo só, e a economia do que foi cortado (Sonnet, médio, decisões 6 e 7)
Branch: `fase-13-11-custo-resultados`.

- Regra única de consumo para o cartão de Materiais e a ficha, lendo também o risco salvo.
- Resultados pesa os riscos pelos metros cortados nas OPs do mês e mostra de quais OPs veio a conta. OP cancelada não entra.

**Pronto quando:** Materiais e ficha dão o mesmo custo, e dezembro mostra a economia da calça mesmo com o risco de teste da blusa salvo.

**Feito (branch `fase-13-11-custo-resultados`, a partir da `fase-13-8-retorno-por-tamanho`; 20/12/2026; sem migração):**
- **Uma conta só** para o cartão de Materiais e a ficha: o risco; sem ele, a piloto; sem ela, a estimativa de 80%. A piloto vale no tamanho-base, e os outros tamanhos seguem a área das peças.
- **No cartão:** de onde veio o consumo, o outro número para conferir e um aviso quando a última ficha tem outro custo. Fichas antigas não são reescritas: gere outra para igualar.
- **Costura:** sem valor informado, a ficha também usa o custo pelo minuto costurado. Antes só o cartão usava, e o total saía diferente.
- **Resultados:** conta os metros cortados nas OPs do mês (os confirmados nos rolos ou, sem baixa, os do enfesto) e lista cada OP, com os metros, o aproveitamento e o tecido poupado. O mês é o da saída do corte, ou o da baixa do rolo, se ela veio antes. OP pior que antes desconta das outras, e o mês não fica abaixo de zero.
- **Mudança de escala:** a economia sai dos metros cortados, e não mais do "tecido da produção por mês" informado. Os meses passados são refeitos pela mesma regra e podem cair.
- **Economia prevista**, à parte e fora do total: as OPs no corte. Para quem não tem OP com risco, os riscos do mês aplicados ao tecido mensal informado.
- **Limites:** OP sem risco, ou com risco que não é só do tecido principal, aparece fora da conta, com o porquê. O preço do metro é o de "Como era antes", não o do tecido de cada OP.
- Os dois casos do "pronto quando" estão nos testes da conta. Falta conferir com login, no app publicado.

### 13.12 Pressão: em qual corpo acreditar (Opus, `packages/cloth`; grande)
Branch: `fase-13-12-pressao-corpos`.

1. Reproduzir com a calça do relatório: jeans, tamanho, encolhimento e as duas malhas. A 10.1 corrigiu esse desvio numa calça de linho solta; aqui o tecido e o molde são outros.
2. Separar o que é corpo diferente (medidas reais de cada um) do que é erro do simulador.
3. Corrigir, com teste do jeans nos dois corpos. Se a causa não aparecer, a Prova mostra a faixa ("justa", "no limite") e o aviso, em vez de um número em que não se pode confiar.

**Pronto quando:** os dois corpos dão o mesmo veredito para a mesma calça, dentro de um limite que a engenharia propõe, e ele vira teste.

**Feito (branch `fase-13-12-pressao-corpos`, a partir da `fase-13-7-prova-lavada`, porque simula a calça com encolhimento; 20/12/2026):**
- **O que reproduzi.** A calça de exemplo em jeans, tamanho M, com encolhimento de 3% e 1% e lateral e entrepernas 10 mm para dentro: 132% no manequim e 257% no realista feminino (no relatório, 122% e 325%). O molde exato do relatório não está no repositório, então a calça é uma reconstrução. O jeans estica até 3%, e o número é a parte desse limite em uso.
- **A causa era do simulador: o pé do corpo realista.** No cálculo, o pé era um cone só, do tornozelo aos dedos. A 8 cm do chão a volta dele era de 440 mm, e a do pé de verdade é de 255 mm. A barra da calça começava dentro do pé, ficava presa e esticava em volta dele.
- **O conserto, em três partes.** (1) O pé inteiro agora são seis cones finos (`footParts` em `realistic.ts`). (2) A barra começa por cima do pé (`placeGarment` recebe o corpo), dobrada em sanfona: só comprimida, ela empurrava o cós para cima e a calça escorregava ao andar. (3) O tecido da barra larga que pousa no pé sai do resumo de pressão (`onFootTriangles` em `maps.ts`), e a tela diz quanto ficou de fora; o mapa de cor não muda. A barra justa continua na conta.
- **O que é corpo diferente mesmo, e fica.** Com a mesma tabela, a cintura do realista está a 989 mm do chão (manequim: 1023), o quadril a 773 mm (823), e a coxa mede 481 mm no feminino e 503 no masculino (442).

| Calça em jeans, M | Malha | Manequim | Realista feminino | Realista masculino |
|---|---|---|---|---|
| Do relatório | Prévia | 104% | 116% | 113% |
| Do relatório | Acabamento | 83% | 107% | 102% |
| De exemplo | Prévia | 101% | 91% | 85% |
| De exemplo | Acabamento | 85% | 77% | 77% |

- **Limite proposto:** o maior número entre os corpos é no máximo 1,4 vez o menor (hoje, na Prévia, 1,12 na do relatório e 1,19 na de exemplo; no Acabamento, 1,29 e 1,10; a folga é porque o CI roda em Linux, onde as contas saem um pouco diferentes), e a parte da roupa perto do limite difere em até 5 pontos. O teste é `apps/web/src/lib/prova/pressure-bodies.test.ts`, com a calça do relatório no M, na Prévia; `ACABAMENTO=1` roda também a de exemplo e a malha fina, fora do CI, para não pesar no `check`.
- **Até onde vale.** Medido à parte, na Prévia, o limite **não** vale em toda calça. No G ele vale (até 1,18). Passam dele: a de exemplo no P (79% a 114%, 1,44 vez), a do relatório em linho (63% a 100%, 1,59) e uma calça 21 mm mais justa (130% a 229%, 1,76; aí os três corpos dizem que não serve). Perto de 100%, um corpo pode passar do limite do tecido e o outro não, como a do relatório no Acabamento (83% e 107%): leia como "no limite" e confirme na piloto.
- **Andando (clipe inteiro, 5 s), altura do cós acima do quadril no fim, antes e depois:** calça de exemplo no manequim 75 e 87 mm; no realista 161 e 118 mm (a barra presa no pé segurava a calça; agora ela desce uns 3 cm e para); calça de teste no corpo plus 48 e 44 mm, partindo de mais alto (queda de 64 mm, contra 42; o teste automático só vê os primeiros 2,5 s).
- **Fica de fora.** A canela do realista continua um cone só, mais grosso que a pele no tornozelo, e pode marcar pressão a mais numa calça justa ali. A pose sentada não levanta a barra.
- **Achado para depois: a folga na cintura com o cós torto.** Na calça de teste em jeans, no manequim, a leitura dá −75 mm (11%) num tecido que estica 3%, o que não é possível; já era assim antes desta etapa. A leitura corta um plano 1,5 cm abaixo do ponto mais alto do cós (`waistPlane` em `ease.ts`), e o trecho do cós abaixo dele provavelmente fica fora da conta. O `ease.test.ts` segue sem passar o colisor a `placeGarment`: com ele a calça assenta 8 mm mais alta e a mesma leitura passa do limite do teste.

---

## Onda 3 · Acabamento

### 13.13 IA do moodboard (Sonnet; Opus se o erro ganhar coluna em `ai_generations`; pequeno)
Branch: `fase-13-13-ia-moodboard`.

**Código feito em 20/12/2026, falta conferir em produção** (branch em cima da 13.8, pela ordem das migrações; juntar **depois da 13.9**, que tem a migração anterior; migração `20261220120000_motivo_da_falha_da_ia.sql`).
- **Causa provável, ainda não confirmada em produção:** o teto de 3.000 tokens, que o raciocínio do modelo também gasta. A resposta cortada aparecia como "formato inesperado". O teto foi a 16.000 (textos do produto também, que tinham 4.000), e a página ganhou 5 min de prazo.
- O motivo fica em `ai_generations.error_reason` e aparece para o superadmin em IA > Últimas falhas, também para textos e fotos. Chave, crédito e cota saem com nome próprio.
- **Para conferir:** pedir uma sugestão em produção. Se falhar, o motivo está em Últimas falhas.

O que a etapa pedia:
- Achar a causa no registro de gerações e nos logs da Vercel. Suspeitas: chave ou cota do provedor, ou o tempo-limite da página.
- Registrar o tipo do erro do provedor. Hoje o `catch` o descarta, por isso ninguém sabe o motivo.
- O erro some ao salvar ou editar à mão, e a tela oferece "Tentar de novo".

**Pronto quando:** uma sugestão real sai em produção, e um erro forçado deixa o motivo no registro.

### 13.14 Calça completa (Opus em `geometry`, Sonnet na tela; médio)
Branch: `fase-13-14-calca-completa`.

- Exemplo de calça com cós, vista e bolsos já costurados, revisado pela skill da modelista.
- Parte nova sem costura ou sem posição avisa no editor: "Esta parte não aparece na Prova, no desenho técnico nem na tabela de medidas", com o atalho para resolver.

**Pronto quando:** o exemplo abre sem aviso de costura, veste na Prova e entra na ficha.

**Feito (branch `fase-13-14-calca-completa`, a partir de `origin/main`; 20/12/2026):**
- **Exemplo "Calça completa"**, no `/experimentar` e no "Começar de". O cós anatômico (4 cm) e o bolso faca foram recortados da própria calça de exemplo, então as medidas da peça pronta são as mesmas, com diferença de até 0,3 mm, e ela veste igual na simulação. Costurados: frente, costas, cós da frente, cós das costas e espelho do bolso. Vem com os piques antitorção em par e o zíper.
- **Vista, pertingal, saco do bolso (forro) e cós de dentro são peças internas, não costuradas na tela.** O molde aceita uma costura por borda, e a borda da braguilha e a da boca do bolso já estão em uso. Elas saem no corte, no encaixe e na ficha, e a montagem fica para a sequência operacional.
- **Aviso no editor**, com o texto do plano. Sem o lado do corpo: "Escolher o lado do corpo" (leva ao campo) ou "É peça interna". Com o lado, mas sem costura: avisa que a parte cai solta na Prova e leva às bordas. Forro e entretela sem posição não avisam.
- **Campo novo no molde:** `internal`, opcional, no mesmo schema 8 (como a matéria-prima da parte); sem migração.
- **Consertos que o exemplo pediu:** quadril, coxa e joelho agora saem na tabela também com cós, pala ou bolso em parte separada; o desenho técnico põe o espelho do bolso na lateral, e não no centro; a boca do bolso se chama "recorte", e não "lateral"; na Prova, "Gancho até a cintura" conta o centro do cós (sem isso faltavam 8 cm, e a sugestão mandava subir a cintura à toa).
- **Fica de fora:** bolso traseiro chapado, passantes e pala das costas. O formato só costura borda com borda, e uma peça aplicada no meio de outra não tem como ser presa. Entretela do cós entra como mais uma parte, se a confecção usar.
- **Falta conferir:** a revisão foi feita com a base de conhecimento da modelista (lista de peças, margens, piques, matéria-prima). Nenhuma modelista viu este molde, e ele não foi cortado.

### 13.15 Textos e telas (Sonnet, médio)
Branch: `fase-13-15-acabamento`.

- Datas depois das 21 h: telas que mostram o dia em UTC e os padrões de `sent_on` e `paid_on` (lista na 13.6).
- "Montar kit de aprovação" num lugar só.
- Datas em dd/mm/aaaa na Ordem de Corte, na ficha e no romaneio (`cut-order-pdf.ts`, `subcontract-pdf.ts` e planilha).
- "Poka-Yoke", "Gate 2/3/4" e "Insourcing × Outsourcing" saem das telas, dos PDFs e da ajuda: "Atenção", "Banca de croquis", "Produção própria × Compra pronta".
- Botão "Ajuda" deixa de cobrir botões, no computador e no celular.
- No look, cada peça entra com o tecido do próprio produto.
- **Reproduzir antes de corrigir:** o vídeo preto para a cliente (pode ser só falta de capa, ou o formato WebM num iPhone, que a capa não resolve), o seletor de tabela que volta para "Nenhuma" e o pesponto em zigue-zague.

**Pronto quando:** a revisão com `web-design-guidelines` passa nos dois tamanhos de tela.

**Feito (branch `fase-13-15-acabamento`, a partir da `fase-13-11-custo-resultados`, porque mexe nas telas da 13.6, da 13.8 e da 13.11 (OP, facção, rolos); 20/12/2026):**
- **Datas:** os PDFs e a planilha saem em dd/mm/aaaa por `@alinhavo/export/dates` (`brDay` para data sem hora, cortando o texto; `brDayOf` para o instante, no dia de Brasília). Nas telas, as datas sem hora do romaneio passam por `formatDay`, e os carimbos da OP, do rolo, do link e do recebimento da facção e da coleção arquivada passam por `formatDate`. Todos os `Intl.DateTimeFormat` do app ganharam o fuso de Brasília (na Vercel, o servidor está em UTC; também erravam a hora em 3 h). Migração `20261220130000_dia_de_brasilia_na_faccao.sql`: `sent_on` e `paid_on` passam a ter o dia de Brasília como padrão, e as remessas gravadas à noite com o dia de UTC são acertadas (o pagamento não, porque o dia é escolhido na tela).
- **Kit de aprovação:** o "Montar kit" e o registro da prova virtual eram irmãos com a mesma `key` (a do vídeo). Ao trocar a roupa, o React deixava cópias para trás. Agora as chaves são distintas. Não deu para ver a repetição sem login.
- **Termos:** "Poka-Yoke" virou "Atenção", e "Gate 2/3" saiu dos títulos (a banca é "Banca de croquis"). "Insourcing × Outsourcing" virou "Produção própria × Compra pronta" na tela, no dossiê, no PDF e na planilha. Nomes de testes, comentários e o texto para a IA ficaram como estavam.
- **Ajuda:** o botão saiu do canto da tela e foi para a barra do alto, ao lado do sino; no celular aparece só o "?". Abre a mesma janela de perguntas e fecha com Esc, tocando fora ou ao trocar de página. Some só nas telas do suporte, e agora aparece também no editor, na Prova e no encaixe.
- **Look:** cada roupa entra com o tecido do produto ligado ao molde dela (`LookOption.fabric`, pelo preset do tecido cadastrado; `lookFabrics`). Sem produto ou sem tecido, entra com o tecido do molde em prova, como antes. No /experimentar, a calça entra de jeans e o top e a camiseta, de malha.
- **Seletor de tabela (causa achada no código; não visto na tela, porque precisa de login):** o `<select defaultValue>` dentro de `<form action>` era limpo pelo React 19 depois de enviar e voltava para "Nenhuma", mesmo com a tabela ligada (um segundo "Ligar" desligava). Virou um formulário cliente com o valor controlado (`chart-link-form.tsx`), e `linkSizeChart` passou a devolver o erro, que antes engolia, e o aviso de que ligou.
- **Pesponto (reproduzido):** na calça de exemplo simulada com pesponto duplo, a regra antiga (o lado "para fora" escolhido ponto a ponto pelo eixo do corpo) trocava de lado no meio da linha e mandava para dentro do tecido até 48 de 60 pontos da entreperna, onde a normal fica de lado para esse eixo. Esses pontos ficavam sob a superfície desenhada, escondidos, e a linha aparecia aos pedaços. O decalque agora segue a normal da roupa, que já vem virada para fora em cada parte (`liftAlongNormals`): fica sempre do mesmo lado do tecido, sem troca. Pelo eixo da própria perna, ficam para fora 60 de 60 pontos em seis das oito linhas da entreperna e 54 e 55 de 60 nas duas linhas da frente espelhada, perto do gancho. O formato da linha não muda (32 a 34 viradas fortes em 1048 segmentos, com qualquer regra, sobre a roupa já afastada do corpo como na cena), e o afastamento da própria roupa (`liftGarment`) ficou como estava, porque trocar a regra dele não melhorou a medida. A lateral já estava boa. O 2D usa um lado por parte e não tinha o problema.
- **Vídeo preto (não reproduzido na gravação):** no Chrome, o primeiro quadro já sai claro (MP4 720 × 960, 8 s), mesmo sem desenhar antes de gravar, então a gravação ficou como estava. O que muda é o player de quem só assiste, no link de aprovação e no diário: ganha a capa (a captura de frente, ou a primeira foto), que tira o preto antes do play. Quando o aparelho não toca o formato (WebM gravado no Firefox, num iPhone antigo), aparece um aviso com o link para baixar (`RecordedVideo`). Tocar no iPhone fica para a 13.16.
- **Revisão `web-design-guidelines`:** nos arquivos de tela novos ou mudados. No botão Ajuda, a busca só recebe o foco com mouse (no celular, o teclado cobria as perguntas), a lista não rola a página junto e o foco volta ao botão no Esc. No celular, a janela desconta a barra de abas de baixo. Conferido no /painel a 1024 × 768 e a 375 × 812, sem login (a barra de abas só aparece com login). No seletor de tabela, o botão não fica mais desligado antes de enviar.
- Falta conferir com login, no app publicado: o kit, o link de aprovação com vídeo, o seletor de tabela, a janela da Ajuda com a barra de abas do celular e as datas depois das 21 h.

### 13.16 Conferências sem código
Dependem do Paulo e somam-se à 12.18:
- abrir um DXF real do Audaces ou do Lectra, e o DXF e o PLT do app em outro CAD e num plotter;
- Scan com foto de molde de papel;
- "Separar em dois blocos", listra, xadrez e malha em tubo;
- traçar uma base do zero com as ferramentas de construção;
- entrar como modelista e como estilista;
- o link da facção num celular de verdade;
- a ficha e a Ordem de Corte impressas;
- textos e foto por IA (a foto é cobrada e vai para a OpenAI).

**Limpeza da Ponto Firme, se você não quiser guardar o teste:**
- revogar os dois links públicos: aprovação da calça (até 01/01/2027) e facção (até 17/01/2027);
- conferir ou apagar o custo-minuto de R$ 0,41;
- lembrar que dezembro em Resultados inclui o teste.

Vale fazer isso **depois** da Onda 2: os mesmos dados servem para conferir as correções.

### 13.17 Fechamento
Refazer em produção o caminho do relatório, da coleção ao pagamento da facção, e responder de novo à tabela de vereditos.

---

## Dependências

- 13.4 e 13.5 usam a tabela de motivos criada na 13.3.
- 13.7 e 13.12 vêm depois da 13.2, porque simulam moldes com encolhimento. A 13.12 vem depois da 13.7, já que o encolhimento muda a folga e a pressão.
- 13.9 vem depois da 13.8: as duas mexem nas etapas da OP.
- 13.11 vem depois da 13.5, que define qual risco vale para a OP.
- 13.1, 13.2, 13.6, 13.10 e 13.13 são independentes.

## Cobertura do relatório

| Relatório | Onde |
|---|---|
| Grave 1 · produzir sem piloto | 13.4, decisão 2 |
| Grave 2 · ficha do lacre | 13.3 |
| Grave 3 · medida fora da tolerância | 13.3, decisão 3 |
| Grave 4 · rolo estreito | 13.5, decisão 4 |
| Grave 5 · "Provar" | 13.1 |
| Grave 6 · "Acabar" | 13.2 |
| Grave 7 · encolhimento na Prova | 13.7, decisão 5 |
| Pressão 122% × 325% | 13.12 |
| IA do moodboard | 13.13 |
| Descartada no mix | 13.10 |
| Data e autor das provas; ficha em Desenvolvimento | 13.6 |
| Dois custos; "a definir" com risco salvo; Resultados em R$ 0 | 13.11, decisões 6 e 7 |
| Aprovação 3D sugere "aprovado" | 13.4, decisão 8 |
| OP pronta com pendência; "Passar para Corte"; peça que não chegou; retorno por tamanho; alerta de custo-minuto tardio | 13.8 |
| Lavanderia | 13.9 |
| Cós solto; exemplo sem cós, vista e bolsos | 13.14 |
| Acabamento (os 8 itens) | 13.15 |
| Meio de pagamento (seção 6, item 1) | Decisão 1 |
| O que não foi testado (seção 7) | 13.16 |
| O que ficou salvo (seção 8) | 13.16 |
| Encaixe da blusa, 68,2% (seção 4) | Sem etapa: o app avisou. Rever se a 13.17 repetir o número |
