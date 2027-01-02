# 24 · Plano: conector para a IA de cada usuário (MCP)

**Situação:** primeira versão aprovada pelo Paulo em 22/12/2026 (decisões 1 e 2); etapa A em andamento (a trava no banco está programada, sem publicar). Conferido no código da `origin/main` (d85cafa), que já tem os acessos por pessoa da Fase 18.

**A ideia:** a pessoa liga o conector na IA que ela já usa (Claude, ChatGPT), entra com a própria conta e passa a perguntar e pedir por conversa. Ela nunca alcança mais do que alcança no app.

## Resumo

- **É viável.** O Supabase, que já cuida do nosso login, também [autentica conectores](https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication), e as regras de acesso do banco valem para eles.
- **Não são 70 ferramentas.** As consultas se repetem entre os papéis e o acesso da pessoa filtra a resposta.
- **Primeira versão:** consultas e quatro ações leves (comentar, prazo, marco e status), para Dono, Modelista e Estilista no plano Confecção.
- **Só leitura espera.** Hoje esse papel vê custos e o CPF ou CNPJ das facções. Antes, é preciso esconder isso no banco (etapas 18.4 e 18.5 do plano 21).
- **Falta uma trava no banco** antes de abrir a clientes (ver "A trava que falta").

## As listas

A ordem é a de valor para quem usa. É hipótese dos diretores: nenhum cliente pediu ainda.

- **Acesso:** o que a pessoa precisa ter ligado na equipe (`lib/member-access.ts`). "Membro" = qualquer pessoa da organização.
- **Onda:** 1 = primeira versão; 2 e 3 = depois. As ondas estão em "Ordem de construção".
- **Plano:** tudo supõe o Confecção. O que também existe no plano Modelista tem um asterisco (\*).

### Dono e Admin

| # | Consulta | Exemplo | Acesso | De onde sai | Onda |
|---|---|---|---|---|---|
| 1 | Meu dia | "O que precisa de mim hoje?" | Dono/Admin | produtos, marcos, OPs, remessas e aprovações | 1 |
| 2 | Atrasos | "O que está atrasado?" | Membro | `productDueState`, `isOrderLate`, `milestones` | 1 |
| 3 | Peças nas facções | "O que está com cada facção?" | Membro | `contractorSummaries` | 1 |
| 4 | Saldo da facção | "Quanto devo à Maria?" | Pagamentos | `contractor_payments` e o conferido | 1 |
| 5 | Situação da OP | "Onde está a OP 12?" | Membro | `production_orders` e eventos | 1 |
| 6 | Falta para produzir | "O que falta na calça para cortar?" | Membro | `productionReadiness` | 1 |
| 7 | Exceções | "O que foi liberado sem piloto lacrada?" | Membro | `process_overrides` | 1 |
| 8 | Custo e teto | "Quais peças passam do teto?" | Coleções | `packCost`, `pieceCost` | 1 |
| 9 | Rolos | "Tem tecido para a próxima OP?" | Membro | `fabric_rolls`, `rollFits` | 1 |
| 10 | Resultado do mês | "Quanto economizamos em dezembro?" | Dono/Admin | `roiMonth` (sempre estimativa) | 1 |

| # | Ação | Exemplo | Acesso | Base no servidor | Onda |
|---|---|---|---|---|---|
| 1 | Comentar | "Anota no vestido que o zíper atrasou." | Membro | `comments` | 1 |
| 2 | Mudar prazo | "Passa a entrega da calça para sexta." | Coleções | `setProductDue` | 1 |
| 3 | Concluir marco | "A compra de aviamentos está feita." | Coleções | `toggleMilestone` | 1 |
| 4 | Mover a OP de etapa | "A OP 12 foi para acabamento." | Produção | `moveOrderStage` | 2 |
| 5 | Criar OP | "Abre uma OP de 200 calças pretas." | Produção | `create_production_order` | 3 |
| 6 | Mandar remessa | "Mandei 100 peças da OP 12 à Maria." | Produção | `createSubcontractLot` | 3 |
| 7 | Conferir retorno | "Voltaram 48 P e 50 M, tudo de primeira." | Produção | `checkLotReturn` | 3 |
| 8 | Anotar pagamento feito | "Paguei R$ 500 à Maria." (só registra) | Pagamentos | `registerPayment` | 3 |
| 9 | Link da cliente | "Cria o acompanhamento da coleção." | Coleções | `create_tracking_link` | 3 |
| 10 | Link da facção | "Gera o link da Maria." (troca o anterior) | Produção | `create_contractor_link` | 3 |

### Modelista

| # | Consulta | Exemplo | Acesso | De onde sai | Onda |
|---|---|---|---|---|---|
| 1 | Minha semana | "O que tenho para entregar?" | Membro | marcos com a pessoa como responsável e produtos por prazo | 1 |
| 2 | Provas | "O que pediram na última prova?" | Membro | `product_fittings`, `product_virtual_fittings` | 1 |
| 3 | Medida da peça pronta\* | "Qual o quadril da calça no M?" | Membro | `garmentMeasurements` | 1 |
| 4 | Piloto fora da tolerância | "A piloto ficou fora em alguma medida?" | Membro | `sealCheck` | 1 |
| 5 | Tabela de medidas\* | "Quais medidas do 46 são estimadas?" | Membro | `measurements.estimated` | 1 |
| 6 | Avisos do molde\* | "Tem costura ou pique que não fecha?" | Membro | `seamIssuesAcrossSizes`, `notchPairIssues` | 1 |
| 7 | Encolhimento\* | "Esse molde já está compensado?" | Membro | `doc.shrinkage` | 1 |
| 8 | Riscos | "Qual o melhor aproveitamento do jeans?" | Membro | `markers` | 1 |
| 9 | Resposta da cliente\* | "Já aprovaram a blusa?" | Membro | `approvals` | 1 |
| 10 | Versões\* | "O que mudou na última versão?" | Membro | `pattern_versions.message` | 1 |

| # | Ação | Exemplo | Acesso | Base no servidor | Onda |
|---|---|---|---|---|---|
| 1 | Comentar | "Avisa que o cós subiu 1 cm." | Membro | `comments` | 1 |
| 2 | Mudar status | "O vestido foi para prova." | Coleções | `set_product_status` | 1 |
| 3 | Concluir marco | "Modelagem da saia concluída." | Coleções | `toggleMilestone` | 1 |
| 4 | Pedir aprovação\* | "Quero a aprovação da blusa." | Aprovação | devolve o link da Prova: as capturas saem no navegador | 1 |
| 5 | Registrar prova física | "Segunda prova: gancho curto, reprovada." | Coleções | `registerFitting` | 2 |
| 6 | Medidas da piloto | "Piloto M lavada: cintura 74, quadril 102." | Coleções | `updatePilotMeasurements` | 2 |
| 7 | Corrigir a tabela de medidas\* | "Busto do 42 é 96." | Moldes | `saveMeasurement` | 2 |
| 8 | Gerar ficha nova | "Gera a ficha da saia." | Coleções | `generateTechPack` (o PDF sai na tela) | 2 |
| 9 | Pôr na fila de encaixe | "Põe na fila 2 P, 4 M e 2 G." | Encaixe | `enqueue_nest_job` (calcula com a tela aberta) | 2 |
| 10 | Lacrar a piloto | "Lacra a calça." | Coleções | `sealProduct` | 3 |

### Estilista

| # | Consulta | Exemplo | Acesso | De onde sai | Onda |
|---|---|---|---|---|---|
| 1 | Andamento da coleção | "Como está o verão?" | Membro | `buildCollectionDossier` | 1 |
| 2 | Atrasos | "Quais modelos vão perder o prazo?" | Membro | `productDueState`, `milestones` | 1 |
| 3 | Minha semana | "O que da coleção depende de mim?" | Membro | marcos com a pessoa como responsável | 1 |
| 4 | Provas | "Por que reprovaram o vestido?" | Membro | `product_fittings` | 1 |
| 5 | Resposta da cliente | "A cliente aprovou a blusa?" | Membro | `approvals` | 1 |
| 6 | Homologação de cor | "Quais lab-dips faltam?" | Membro | `product_colorways` | 1 |
| 7 | Custo e preço-alvo | "Quais passam do preço-alvo?" | Coleções | `packCost`, `marginOnTarget` | 1 |
| 8 | Variantes | "Que zíper vai no verde?" | Membro | `product_colorways` | 1 |
| 9 | Mix | "Faltam básicos na coleção?" | Membro | `summarizeCollectionMix` | 1 |
| 10 | Produção do modelo | "Meu vestido já foi cortado?" | Membro | `production_orders` | 1 |

| # | Ação | Exemplo | Acesso | Base no servidor | Onda |
|---|---|---|---|---|---|
| 1 | Comentar | "Diz à modelista que quero a barra mais curta." | Membro | `comments` | 1 |
| 2 | Mudar status | "Manda o vestido para modelagem." | Coleções | `set_product_status` | 1 |
| 3 | Mudar prazo | "Adia o blazer uma semana." | Coleções | `setProductDue` | 1 |
| 4 | Concluir marco | "Cartela fechada." | Coleções | `toggleMilestone` | 1 |
| 5 | Criar produto | "Cria a saia midi na coleção verão." | Coleções | `createProduct` | 2 |
| 6 | Registrar prova física | "Primeira prova: manga apertada." | Coleções | `registerFitting` | 2 |
| 7 | Homologar cor | "Lab-dip do verde aprovado." | Coleções | `saveColorway` | 2 |
| 8 | Banca de croquis | "Descarta o macacão." | Coleções | `setProductSketchBoard` | 2 |
| 9 | Lacrar a piloto | "Lacra o vestido." | Coleções | `sealProduct` | 3 |
| 10 | Link da cliente | "Cria o acompanhamento da coleção." | Coleções | `create_tracking_link` | 3 |

### Só leitura (depois de esconder valores e contatos)

| # | Consulta | Exemplo |
|---|---|---|
| 1 | Situação do produto | "Em que etapa está o vestido?" |
| 2 | Atrasos | "O que está atrasado?" |
| 3 | Andamento da coleção | "Como está o verão?" |
| 4 | Marcos | "O que vence esta semana?" |
| 5 | Situação da OP | "Onde está a OP 12?" |
| 6 | Resposta da cliente | "A cliente aprovou?" |
| 7 | Provas | "O que foi dito na última prova?" |
| 8 | Comentários | "O que falaram do blazer?" |
| 9 | Variantes | "Quais as cores da calça?" |
| 10 | Medidas da ficha | "Que medidas diz a ficha?" |

**Ação: só comentar.** O papel é grátis porque só vê e comenta. Qualquer outra escrita daria de graça o que a Estilista paga.

### Fora do conector

- **Fica na tela, e o conector devolve o link:** desenhar molde, simular a Prova 3D, calcular encaixe, gerar DXF e PDF.
- **Nunca por conversa:** pagar ou transferir dinheiro, assinar ou trocar de plano, mexer na equipe, nos acessos ou nas chaves de API, apagar, mudar em massa.
- **Sem conector:** superadmin, cliente final e facção (esses dois continuam com os links).
- **Textos e fotos da nossa IA:** quem conecta já tem uma IA que escreve, e as nossas gastam a cota da organização inteira.

## Regras das respostas

- **Nunca mais do que a pessoa vê no app**, e sem CPF ou CNPJ, contato e observações de facção, nome de quem aprovou, medidas de manequim salvo, endereço secreto de link ou desenho do molde.
- **Custo incompleto é piso:** "pelo menos R$ X, falta a costura", sem margem nem "dentro do teto". Dizer a origem do consumo (risco, piloto ou estimativa).
- **Resultado do mês é sempre estimativa.** Mês sem dado pede o dado; não mostra R$ 0.
- **Saldo de facção sai do conferido.** O que a facção declarou aparece ao lado.
- **A IA repete o número da ferramenta**, sem refazer a conta.
- **Quem está em duas organizações** precisa dizer qual.

## Regras das ações

- **Prévia, "sim" da pessoa e execução, uma por vez.** A prévia mostra o antes e o depois.
- **Status, na onda 1, só entre Ideia, Modelagem e Prova.** "Aprovado" dispara um aviso automático para outros sistemas (webhook), e "Produção" tem a trava da piloto.
- **A prévia avisa quando a cliente vai ver.** Status, prazo e marco podem aparecer num link de acompanhamento ativo.
- **O motivo de uma exceção é ditado pela pessoa**, nunca escrito pela IA.
- **Pagamento, remessa, retorno e OP** só entram com proteção contra pedido repetido, para não gravar duas vezes.
- **Tudo fica registrado** como "pelo conector": quem, qual IA, o quê e o resultado, sem guardar a conversa.
- **Comentário de cliente ou facção é dado, não ordem.** Um texto malicioso pode tentar mandar na IA; por isso os limites ficam no banco.

## A trava que falta

A permissão que a IA recebe é um login normal do Supabase. Os escopos do OAuth [não limitam o acesso ao banco](https://supabase.com/docs/guides/auth/oauth-server/token-security). Quem tiver essa permissão em mãos pode, em princípio, falar direto com o banco e fazer tudo o que a pessoa faz, sem passar pelo conector. **Tirar uma ferramenta do conector não proíbe nada.**

O que fazer, antes de abrir a clientes:

1. **Negar por padrão.** Todo login vindo de aplicativo traz a marca `client_id`. O banco passa a recusar escrita com essa marca em todas as tabelas e no Storage, e libera só as ações desta lista, por funções próprias.
2. **Conferir dentro das funções `security definer`**, que não passam pelas regras das tabelas. Isso inclui as `platform_*`: sem a trava, o Paulo, ao conectar a conta dele, levaria junto o poder de superadmin.
3. **Esconder colunas.** As regras do banco filtram linhas, não colunas. CPF e contato estão em `contractors` e copiados em `product_subcontract_lots.contractor_contact`; os dois precisam fechar para esses logins.
4. **Custo-minuto e resultados:** hoje qualquer membro lê direto no banco; só a tela limita a Dono e Admin.
5. **Limite de uso e registro no banco**, por pessoa. Ponto de partida do TI, a calibrar: 30 pedidos por minuto e 500 por dia.

Mesmo assim, o sistema não consegue provar que foi uma pessoa que disse "sim" na conversa. Por isso as ações delicadas ficam para o fim, e as proibidas são recusadas no banco.

### O que já foi programado (22/12/2026, branch `fase-19-a-trava-ia`)

Migração `20261224110000_trava_login_de_ia.sql`, ainda **sem publicar**. Ficou mais forte que os itens 1 a 3:

- O login de IA só vale se o pedido trouxer também **uma chave que só o nosso servidor tem**. Pela API do banco, o que a IA guarda não abre nada sozinho, então ela não contorna a prévia, o limite e os filtros do conector. Conferido também na API de verdade (abaixo).
- Leitura só das tabelas liberadas; gravação direta, arquivos e superadmin, nunca. Facções, remessas e aprovações ficam fechadas; só sai o que uma função própria devolve (a das remessas abertas é `ai_contractor_lots`, de 02/01/2027). Os pagamentos às facções tinham ficado liberados, sem nenhuma consulta que os usasse; a migração `20270102110000_ia_sem_pagamentos_das_faccoes.sql` (02/01/2027) os fecha também.
- Uma tabela nova sem a trava faz o teste falhar.

**Item 4** (custo-minuto e resultados) fica para o conector filtrar, que é o único caminho, quando essas consultas entrarem.

**Parte 2, o conector** (migração `20261224120000_conector_de_ia.sql`, também sem publicar):

- Tela de permissão, lista de aplicativos ligados em Minha conta (com Desligar) e o botão do dono em Configurações.
- Duas consultas: **Atrasos** e **Situação da OP**, com as mesmas contas das telas. As remessas às facções não entram nelas; a resposta aponta para a consulta própria (`remessas_da_faccao`).
- Limite de 30 pedidos por minuto e 500 em 24 horas por pessoa, e registro de quem consultou o quê.

**Testado com um Claude de verdade** (28/12/2026, pelo Paulo, com o Claude Code 2.1.358 no próprio computador e o app em `localhost`, ligado ao `alinhavo-testes`): permissão, Atrasos e Situação da OP iguais às telas; pedido para mudar a entrega recusado; depois de Desligar em Minha conta, a consulta seguinte já pediu novo login. O código de cliente foi cadastrado à mão e passado no comando (`--client-id`, `--callback-port`).

**Falta conferir:** o Claude do site e do celular e o ChatGPT, que precisam de um endereço público de teste, ligado ao `alinhavo-testes` e nunca à produção.

**Só dá para conferir no projeto de testes:** a função que roda antes de cada pedido na API de verdade, o cabeçalho chegando ao banco, a marca `client_id` depois de renovar o login, a revogação e a troca de e-mail ou senha. Resultado abaixo. Roteiro em `docs/07-deploy.md`.

### Conferido na API de verdade (22/12/2026, projeto `alinhavo-testes`)

As 83 migrações entraram e 41 conferências passaram, com contas fictícias já apagadas:

- **App comum:** criar organização, gravar e ler, isolamento entre pessoas, visitante e `service_role` funcionam com a trava ligada. Pelas telas: entrar, produção, coleções, comentar e receber comentário em tempo real. Em 28/12/2026 passaram também:

- **`/aprovar`:** link com três imagens e vídeo gerado pela Prova, aberto e respondido sem login; a resposta apareceu no molde.
- **Stripe:** a função publicada no projeto de testes registrou uma fatura paga, não duplicou o aviso repetido e recusou assinatura falsa. Ativar e cancelar o plano passaram com o código da função e o banco de verdade, com a resposta do Stripe imitada. **Nenhum aviso saiu do próprio Stripe.**
- **Login de IA:** sem a chave, ou com a chave errada, nada passa. Com ela, lê produtos, não lê facções nem perfis (com dados lá dentro), não grava e só chama a função liberada.
- **Senha e e-mail:** o Supabase recusa o token de aplicativo (403, `no_authorization`), também para o segundo fator. **O bloqueio do piloto caiu.**
- `client_id` continua no token depois de renovar.
- O Supabase, sozinho, só impede renovar: o token já emitido valeria até vencer (1 hora). **O banco agora confere a permissão a cada pedido, e desligar corta na hora.**
- O token de IA lê os dados básicos da própria conta (`/auth/v1/user`: nome, e-mail, telefone). Entra no texto da permissão e na lista do advogado.

**O conector, de ponta a ponta** (26 conferências por um programa que fala como uma IA, mais as telas no navegador): permitir, cancelar, pedido já respondido; login comum recusado; Só leitura, plano vencido e conector desligado; duas organizações; outra organização nunca aparece; 33 pedidos juntos, 30 passam; desligar corta o mesmo token na hora; resposta igual à da tela de Produção.

### O que comprar para as OPs (01/01/2027, sem publicar)

Consulta `o_que_comprar`, só leitura, sem mudança no banco.

- **Tecido:** só as OPs ainda no corte, pelo risco escolhido na OP (a conta de folhas e metros da Nova OP). Desconta a baixa já feita e o rolo reservado para aquela OP; com a OP ainda no corte, a baixa só a tira da conta quando cobre o que o risco pede. A sobra de rolo reservado não abate outra OP, mas é avisada. Cada rolo livre vai inteiro para uma OP só, o risco mais largo primeiro. A cor do rolo é texto livre: a resposta diz o que falta contando só a cor escrita igual e o que faltaria se os outros rolos servirem.
- **Aviamentos:** somados por nome e unidade iguais, de todas as OPs abertas. Não há estoque deles, então não diz quanto falta.
- **Fica de fora, e a resposta avisa:** OP sem risco ou com risco que não serve, forro, contraste, entretela, zíper, viés e linha da variante de cor, o que já foi pedido ao fornecedor, perdas e preço.
- Risco de uma versão antiga do molde entra na conta, porque é o que está na OP, com aviso.

### Nova autorização quando a lista muda (01/01/2027, sem publicar)

O Supabase não mostra a tela de permissão a quem já permitiu. Com as consultas novas, quem ligou a IA antes não teria lido a lista atual.

- **A lista fica no banco, com uma versão**, e cada aceite guarda a versão lida. Lista nova, versão nova.
- **Permissão com a lista antiga não lê nada**, mesmo com o login da IA ainda no prazo. A recusa é do banco.
- **A IA explica o que fazer:** abrir Minha conta, Desligar, conectar de novo e Permitir. Não pede login sozinha, porque ela renovaria o acesso velho e voltaria ao mesmo ponto sem avisar a pessoa. Em Minha conta, a IA parada aparece marcada.
- **A tela sempre aparece:** antes de abrir o pedido, a permissão velha é desfeita no Supabase.
- **Falta conferir com o Supabase e o Claude de verdade:** desfazer a permissão pela tela, a mensagem na conversa e a reconexão no site e no celular.

### E se o preço mudar (02/01/2027, sem publicar)

Consulta `simular_custo`, só leitura: o custo da peça com outro preço de tecido, consumo, perda, costura ou aviamento. Nada é gravado.

- **A conta é a da aba Materiais** (`productPieceCost`), chamada duas vezes: com o cadastro e com as mudanças. Um teste confere que o custo de hoje é o da tela em cada origem do consumo.
- **Custo incompleto é piso:** "pelo menos R$ X" e o que falta, sem margem nem "dentro do teto". Se a simulação preenche um preço que faltava, a resposta não chama isso de aumento; mudança que a conta não consegue usar é dita.
- **A resposta avisa** que impostos, frete e despesas de venda não entram, e não diz se vale a pena.
- **Só quem tem "Ver valores"**, conferido no banco por uma porta própria que devolve os valores de um produto. As funções de valores do app continuam fechadas para a IA: abri-las daria também remessas, Resultados e a organização inteira.
- **A lista da permissão mudou** (versão 2, com preços e custos): quem já ligou uma IA autoriza de novo.
- **Fica de fora:** preço por quilo, lavanderia, aviamento que não está no produto, outros tamanhos além do base e produto comprado pronto.
- **Falta conferir** com o Supabase e um Claude de verdade.

### O que cobrar da facção (02/01/2027, sem publicar)

Consulta `remessas_da_faccao`, só leitura: a pessoa pede "escreve uma mensagem cobrando a Maria", a ferramenta dá as remessas, as peças e os dias de atraso, a IA escreve e a pessoa confere e envia. **O conector não envia nada.**

- **As contas são as da tela de Facções** (`lotState`, `contractorSummaries`), no dia de Brasília. Um teste compara os números no banco.
- **Conferido e informado separados.** O que a facção informou pelo link e ninguém conferiu só diminui o que se cobra, nunca aumenta. Se ela informou que devolveu tudo, a resposta manda conferir antes de cobrar. Peça que não chegou à facção não é cobrada.
- **Não é atraso:** remessa que vence hoje ou sem data combinada. Sem atraso, a resposta não sugere cobrança.
- **Nome:** igual ao cadastrado vale e avisa das parecidas; se servir para mais de uma, pergunta. Sem nome, resume todas, a mais atrasada primeiro.
- **Quem pode:** os mesmos que veem as remessas na tela, menos Só leitura. Por uma porta própria no banco; as três tabelas de facção continuam fechadas para a IA.
- **A lista da permissão mudou** (versão 3, com o nome das facções e as remessas): quem já ligou uma IA autoriza de novo.
- **Fica de fora:** contato, valores, saldo, pagamentos, remessas encerradas e o envio da mensagem.
- **Falta conferir** com o Supabase e um Claude de verdade.

## Como construir

- **Onde:** uma rota no próprio app (`/api/mcp`, na Vercel). O guia do Supabase usa Edge Function, mas as regras de custo, atraso e medida já moram em `apps/web/src/lib` e `packages/geometry`.
- **As ações atuais não servem direto:** elas dependem do cookie do navegador e de formulário. O miolo de cada uma sai para uma função comum, usada pela tela e pelo conector.
- **Login:** Supabase OAuth 2.1, com uma tela nossa de autorização que mostra o nome do aplicativo, o que ele vai ver e fazer, e "Cancelar". O recurso está em [beta](https://supabase.com/features/oauth2-1-server), sem cobrança à parte.
- **Ligar e desligar:** desligado por padrão; o dono liga para a organização; cada pessoa vê e remove as próprias conexões.
- **Instalação:** colar o endereço do conector na IA. Depois, publicar no [diretório do Claude](https://claude.com/docs/directory/publish.md), que passa por revisão.

### Ordem de construção

| Etapa | O que entra | Pronto quando |
|---|---|---|
| **A. Prova técnica** | Login, 2 consultas e a trava, num projeto de teste | O Claude conecta; um login de IA não consegue gravar nem ler CPF falando direto com o banco; revogar corta o acesso |
| **B. Onda 1** | Consultas e ações leves, só na organização do Paulo, com dados fictícios | Cada papel é testado; outra organização nunca aparece; cinco perguntas respondidas pelo celular sem abrir o app |
| **C. Piloto** | Uma confecção real | Uma lista do que as pessoas pediram de fato, para refazer a ordem das ondas |
| **D. Onda 2** | Prova, medidas, ficha, produto, cor, etapa da OP, fila | Cada ação deixa o mesmo resultado e a mesma recusa da tela |
| **E. Onda 3** | OP, remessa, retorno, pagamento, lacre e links | Pedido repetido não grava duas vezes |

**Antes da etapa C:** planos pagos da Vercel e do Supabase (já necessários para vender), domínio `sartelia.com` ativo (trocar o endereço depois pode obrigar todos a reconectar), termos de uso e política de privacidade publicados.

## O que cada diretor disse

Os diretores foram consultados nesta reunião, cada um com as próprias regras. O Contábil não participou: a proposta não mexe em imposto.

- **Produto.** Poucas ferramentas que servem a todos os papéis; consultas primeiro. Sugere testar com Dono e Modelista antes da Estilista.
- **Comercial.** Incluído no Confecção e no teste de 15 dias, sem cobrar à parte. Teme o login grátis virar o login da equipe.
- **Financeiro.** Dinheiro só para consulta no começo. Nunca pagar nem mudar plano por conversa.
- **Jurídico.** A favor, em etapas. O dono autoriza, com termos e política no ar. Perguntas em `advogado/2026-12-22 conector de IA do Alinhavo.md`.
- **TI.** Quase sem custo novo, mas nenhuma escrita antes da trava no banco.
- **Marketing.** Chamar de **"Sartelia na sua IA"**, sem a palavra MCP. Divulgar só depois da troca de nome no app.

**Onde eles discordaram, e como ficou:**

| Assunto | Posições | Neste plano |
|---|---|---|
| Lacre, OP, remessa, retorno, pagamento | Produto e Comercial querem; Jurídico, TI e Financeiro seguram | Onda 3 |
| Links de cliente e facção | Produto e Comercial querem; Jurídico veta no começo | Onda 3; até lá, link da tela |
| Só leitura | Produto listou; Comercial, Jurídico e TI pedem para esperar | Depois de esconder valores e contatos |
| Textos pela nossa IA | Comercial mostraria; Produto e TI cortam | Fora |

## Decisões do Paulo

1. **Primeira versão:** consultas mais comentar, prazo, marco e status (e pedir aprovação, que só abre a tela), para Dono, Modelista e Estilista. **Aprovada em 22/12/2026.**
2. **Plano:** só no Confecção. **Aprovado em 22/12/2026.** Não cobrar à parte segue como recomendação. No plano Modelista sobraria só o que tem asterisco.
3. **Só leitura espera** a etapa que esconde valores. **Recomendo sim.**
4. **Desligado por padrão**, ligado pelo dono. **Recomendo sim** (programado assim).
5. **Depender de um recurso em beta** do Supabase. **Recomendo aceitar** para o piloto e rever antes de abrir a todos.
6. **Como a IA se identifica.** Decidido em 31/12/2026 para o Claude: código à vista no cartão de Configurações (passo no `docs/07`), ainda sem teste com o Claude de verdade; ChatGPT em aberto. Com o cadastro automático desligado (como está), colar só o endereço não deve bastar: a IA precisa de um código de cliente (*Client ID*). Ou ligamos o cadastro automático, ou cadastramos cada IA e mostramos o código no cartão de Configurações. Decidir no teste com o Claude de verdade.

**Antes da primeira ação que grava (etapa B):** a tela promete que a IA não muda nada. A migração dessa ação precisa trazer a versão nova da lista (ver "Nova autorização quando a lista muda").

## Ainda não confirmado

- **ChatGPT:** o [guia para desenvolvedores](https://developers.openai.com/api/docs/guides/developer-mode) fala em consultas e ações. A [central de ajuda](https://help.openai.com/en/articles/12584461), pelo resumo da busca, limita ações aos planos de empresa. Testar com uma conta comum.
- **Claude:** pelo resumo da busca, a [ajuda](https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors) diz que todos os planos aceitam conector próprio, com um só no gratuito. Conferir.
- **Uso real:** se a dona de confecção já usa alguma IA. Perguntar nas primeiras conversas de venda.
