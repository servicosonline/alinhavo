# 21 · Plano: acessos por pessoa no convite e na equipe (Fase 18, proposta em 22/12/2026)

**Situação:** aprovada pelo Paulo em 22/12/2026, com as três decisões como propostas. A onda 1 (18.1 a 18.3) está programada e vai ao ar por dois PRs: primeiro o banco, depois as telas. A onda 2 (18.4 e 18.5, esconder valores) não começou.

## Decisão

**O papel continua mandando no preço e no mínimo. Dentro dele, quem convida liga e desliga os outros acessos.** Cada acesso fica em um destes estados, conforme o papel:

- **Mínimo:** vem marcado e não dá para tirar. Sem ele, o papel perde o sentido.
- **Opcional:** a pessoa que convida escolhe. Começa ligado ou desligado conforme o que o papel já faz hoje.
- **Pede outro papel:** não dá para ligar. A tela diz qual papel tem esse acesso e quanto custa.

São duas ondas, porque são dois problemas diferentes:

1. **O que a pessoa pode fazer** (18.1 a 18.3). O banco já decide isso em poucas funções centrais.
2. **O que a pessoa pode ver** (18.4 e 18.5), a começar pelos valores em reais. Hoje quase tudo é visível para qualquer membro, e o banco precisa de outro mecanismo para esconder.

Até a segunda onda ficar pronta, a tela diz "o que esta pessoa pode fazer", nunca "o que ela pode ver".

## Os acessos

| Acesso | Modelista (R$ 119) | Estilista (R$ 59) | Só leitura (grátis) |
|---|---|---|---|
| Ver tudo e comentar | Mínimo | Mínimo | Mínimo |
| **Moldes e medidas** | Mínimo | Pede Modelista | Pede Modelista |
| **Coleções e produtos**: ficha, tecidos, provas, lacre, IA, link de acompanhamento | Ligado | Mínimo | Pede Estilista |
| **Aprovação da cliente** por link | Ligado | Desligado | Pede Estilista |
| **Encaixe** e fila de riscos | Ligado | Desligado | Pede Estilista |
| **Produção e facções**: OP, rolos, remessas, link da facção | Ligado | Ligado | Pede Estilista |
| **Pagamentos às facções**: ver e registrar | Desligado | Desligado | Pede Estilista |

- Os preços da tabela são os do plano Confecção. No plano Modelista a Estilista paga assento cheio (R$ 69); a tela usa sempre o preço do plano da organização.
- **Dono e Admin têm tudo, sem personalizar** (decisão 2).
- **"Ligado" e "Desligado" repetem o que cada papel faz hoje.** Ninguém da equipe atual perde nem ganha acesso quando isto entrar no ar.
- **O plano continua valendo por cima.** No Modelista não há Coleção nem Encaixe, então esses acessos nem aparecem na lista.
- **Dois acessos dependem de outro.** Produção pede Coleções e produtos, porque criar a OP também muda o status do produto. Pagamentos pede Produção. Desligar um desliga o que depende dele, e a tela avisa.
- **"Pode criar organizações"** vai para o mesmo painel, sem mudar a regra.

Exemplos do que passa a ser possível: uma modelista de fora que só mexe em moldes; uma estilista que também pede aprovação à cliente; uma estilista de confiança que registra pagamento de facção sem ser Admin.

**O que ainda não dá:** uma pessoa só do financeiro. Pagamentos pede Produção, que pede Coleções e produtos, então ela também poderia editar ficha e lacre. Isso pede um papel novo, fora desta fase.

## O que cada diretor disse

As posições saíram das regras e dos registros de cada diretor, aplicados a esta proposta.

- **Comercial.** Aprova, com uma trava: **nenhum opcional pode mudar o assento**. O preço é por papel, e "editar moldes" é o que separa R$ 119 de R$ 59. Só leitura é grátis porque só vê e comenta: se ganhar qualquer escrita, vira assento pago de graça. O registro de 15/11 diz que a Estilista "faz tudo menos editar molde", inclusive encaixe.
- **Produto.** Aprova com seis acessos, não com uma caixa por tela. O dono da confecção acumula funções e não vai configurar vinte opções. Quem não quiser mexer convida como hoje, sem nenhum clique a mais. Papel novo (cortador, financeiro) e papel montado pelo cliente ficam para depois de um cliente pedir.
- **Financeiro.** Os preços e os assentos não mudam. O acesso mais sensível é o de pagamentos, então ele nasce desligado e só entra por escolha. Quer a segunda onda: hoje até a pessoa Só leitura vê custo, margem e o valor pago por peça.
- **Jurídico.** Aponta um problema que já existe: **o contato e o CPF ou CNPJ das facções são visíveis para todo membro**, inclusive Só leitura. A LGPD pede acesso só a quem precisa do dado, então isso entra na segunda onda. Pede também que toda mudança de acesso fique registrada, com quem mudou e quando, e que a tela não prometa sigilo que o sistema ainda não dá.
- **TI.** Sem serviço novo e sem custo novo. Exige a regra no banco: caixa escondida só na tela não protege, porque o navegador consegue consultar os dados com o login da própria pessoa.
- **Contábil e Marketing.** Não participaram: a proposta não mexe em imposto nem em comunicação.

## Decisões do Paulo (aprovadas em 22/12/2026, como propostas)

1. **Encaixe para a Estilista.** Em 15/11 o preço dela incluía encaixe; em 17/11 você decidiu que o encaixe é da modelista. **Proposta:** continua desligado, mas o dono pode ligar, sem custo a mais. O outro caminho é manter "Pede Modelista".
2. **Admin sem personalizar.** **Proposta:** sim. O Admin gerencia a equipe, então poderia devolver a si mesmo qualquer acesso retirado. Quem não deve ver tudo não deve ser Admin.
3. **Quem vê valores, na segunda onda.** **Proposta:** Modelista e Estilista começam vendo, porque a estilista define preço-alvo e teto (decisão de 28/11). Só leitura **nova** começa sem ver; quem já está na equipe continua como está.

As decisões 1 e 2 mudam só linhas da tabela. A 3 pode esperar a etapa 18.4.

## Como fica na tela

**No convite**, abaixo do papel, um bloco "O que esta pessoa pode fazer". Ele vem recolhido, com o resumo do padrão do papel ("Moldes, coleções, aprovação, encaixe e produção"), e abre em "Personalizar". Os mínimos aparecem marcados e travados, com "faz parte do papel". Os bloqueados mostram "Pede Modelista, R$ 119,00/mês" e um botão que troca o papel.

Trocar o papel volta as caixas ao padrão dele. O preço na tela muda pelo papel, nunca pelas caixas.

**Na equipe**, cada pessoa ganha o botão "Acessos". Ele abre um painel com papel, acessos e "pode criar organizações", e **salva tudo de uma vez**. Hoje são três formulários na mesma linha, e quando o papel não muda o erro só aparece no log. Na lista, quem foge do padrão ganha uma linha: "Modelista · sem encaixe · com pagamentos".

**Quem é convidado** vê, na página do convite, o que vai poder fazer. Depois, vê os próprios acessos na aba Equipe.

## O que conferi no código

| Ponto | Consequência no plano |
|---|---|
| `can_edit_patterns`, `can_edit_products`, `can_nest`, `can_manage_contractors`, `can_manage_production` e `can_pay_contractors` concentram quase toda a escrita | Mudar por dentro dessas funções alcança as políticas e funções que as usam |
| `can_nest` chama `can_edit_patterns` | Precisam ser separadas, senão a Estilista nunca pode ter encaixe |
| Aprovação (`create_approval`, `attach_approval_video`, `close_approval`, `approvals_delete`, `can_edit_approval_media`) usa `can_edit_patterns` | Ganha função própria, `can_request_approval` |
| As três políticas de escrita de `product_subcontract_lots` usam `can_edit_products` | Passam a pedir também o acesso de Produção; sem isso, quem ficou sem Produção ainda criaria remessa |
| `create_production_order` atualiza o produto com a permissão de quem chama | Sem Coleções e produtos, a OP nasceria e o status ficaria parado, sem erro. Daí a dependência entre os dois acessos |
| `contractor_payments_select` e `canSeeContractorMoney` olham só dono e admin | Leitura e escrita de pagamentos seguem o mesmo acesso |
| `private.team_seats` e `lib/invite-price.ts` contam assento pelo papel | Não mudam. Um teste garante que personalizar não altera a cobrança |
| Quase todo `select` usa `is_org_member` | Esconder dados é a segunda onda |

## Como guardar

Só **a diferença** em relação ao padrão do papel, numa coluna `access jsonb not null default '{}'` em `invites` e em `org_members`:

```json
{ "encaixe": false, "pagamentos": true }
```

Vazio quer dizer "igual ao papel". Assim a equipe atual não precisa de conversão, e um acesso novo criado no futuro já nasce com o padrão certo para todos.

- `private.access_rule(papel, acesso)` devolve `minimo`, `ligado`, `desligado` ou `bloqueado`. É a tabela deste plano.
- `private.has_access(org, acesso)` junta o papel, a regra e a diferença da pessoa. Ela só lê a diferença quando a regra é `ligado` ou `desligado`, e confere a dependência na leitura. Assim, um `true` antigo não vale se a regra mudar depois.
- As funções centrais passam a ser `has_access(...)` e `plan_allows(...)`.
- No app, a mesma tabela mora em `lib/member-access.ts`. Um teste compara as duas, como `vida-assinatura.test.ts` já faz com os assentos.

---

## Onda 1 · O que a pessoa pode fazer

Regras de sempre: uma branch e um PR por etapa, a partir de `origin/main`; banco só por migração nova, posterior a `20261223110000`, com teste no PGlite; `npm run check` passando.

### 18.1 Banco (Opus, médio)
Branch: `fase-18-1-acessos-banco`.

- Coluna `access` nas duas tabelas (em `invites`, também no `grant insert`, que é por coluna), `access_rule`, `has_access` e as funções centrais reescritas.
- `can_request_approval` nova, `can_nest` separada de `can_edit_patterns`, e as políticas de `product_subcontract_lots` pedindo também o acesso `producao`.
- Um gatilho confere o que entra no convite: acesso desconhecido, mínimo desligado, bloqueado ligado e dependência quebrada são recusados, com mensagem em português.
- `set_member_access(org, pessoa, papel, acessos, pode_criar_orgs)` grava tudo na mesma transação, com as regras de hoje: Admin não mexe no Dono nem promove a Dono, e ninguém muda a própria permissão de criar organizações. O app não recebe permissão para escrever a coluna direto em `org_members`.
- Trocar o papel sempre limpa a diferença, por gatilho, inclusive pelo superadmin. Por isso `set_member_access` grava **primeiro o papel e depois os acessos**, em dois comandos; num só, o gatilho apagaria o que acabou de ser escolhido.
- `accept_invite` copia os acessos. Se a regra mudou depois do convite, descarta o que não vale mais, sem impedir a entrada.
- `public_invite` devolve também os acessos. Mudar o retorno pede apagar e criar a função de novo, com as permissões, inclusive a de quem não está logado.
- Atividade: `acessos_mudaram`, com o antes e o depois, sem dado pessoal.
- Atualizar `database.types.ts` e `docs/04-modelo-de-dados.md`.

**Testes:** papel × acesso × plano sem personalização dá o mesmo resultado de hoje; cada opcional desligado bloqueia de fato a escrita (tabela, função e arquivo no Storage); cada um ligado libera; as quatro recusas; troca de papel, e troca de papel já personalizando; convite aceito com acessos; personalizar não muda `team_seats`; organização A não alcança a B.

**Sem exceção:** o romaneio continua editável no plano Estilista, como hoje. Ele pede o acesso `producao`, mas o plano que vale para ele é o de Coleções (`can_edit_products`).

**Pronto quando:** a matriz inteira passa e nenhum teste antigo de permissão precisou mudar de resultado.

**Feito (22/12/2026):** migração `20261223125000_acessos_por_pessoa.sql`, `lib/member-access.ts` e `tests-pglite/acessos.test.ts`. O que ficou definido ao programar:

- As chaves são `moldes`, `colecao`, `aprovacao`, `encaixe`, `producao` e `pagamentos`.
- Dizer o padrão do papel não vira diferença. Desligar Coleções grava também Produção desligada, para o registro dizer o que a pessoa de fato perdeu.
- Pedir aprovação e ver pagamentos continuam sem olhar o plano, como antes: quem caiu para o Grátis ainda encerra links e vê o que já registrou. Criar segue barrado pelo plano.
- Trocar o papel e os acessos de quem já era personalizado gera duas linhas de `acessos_mudaram` (a limpeza e a escolha nova), além de `papel_mudou`.
- O convite personalizado leva os acessos no registro `convite_criado`.
- O único teste antigo alterado foi o de `public_invite`, que ganhou a coluna `access`.

### 18.2 As telas obedecem (Sonnet, médio)
Branch: `fase-18-2-acessos-telas`. **Vem antes do convite**, para ninguém ser personalizado enquanto as telas ainda olham só o papel.

- `getMyRole` passa a devolver o papel com os acessos. As funções de `lib/org-access.ts` recebem esse conjunto no lugar do papel, e o TypeScript aponta cada chamada (22 arquivos em `app/`).
- Na página do produto, um só `canEdit` controla quase tudo. O romaneio passa a olhar Produção.
- Pedir aprovação deixa de exigir edição de molde. A Estilista com esse acesso pede a partir da versão salva.
- Os textos que citam papéis ("Só donos, admins, modelistas e estilistas…") viram "Você não tem este acesso. Peça ao dono ou a um admin da organização". Bloqueio por plano continua com o texto do plano.

**Pronto quando:** com login de teste, cada opcional desligado some com os botões daquela área, e a tela continua abrindo para leitura.

### 18.3 Convite e equipe (Sonnet, médio)
Branch: `fase-18-3-convite-acessos`.

- Bloco "O que esta pessoa pode fazer" no convite, com resumo, "Personalizar", dependências e troca de papel.
- Painel "Acessos" na equipe, com um botão Salvar e o erro na tela. `dbErrorMessage` só mostra os erros `22023` e `54000`: "Só o dono e os admins…" e "pelo menos um owner" sairiam genéricos, então a ação trata os dois.
- Resumo do que foge do padrão na equipe e nos convites pendentes. Convite pendente não se edita: cancela e cria outro, como hoje.
- A página do convite mostra os acessos.
- Pergunta nova em `lib/support-faq.ts`: "Como escolho o que cada pessoa pode fazer?".

**Pronto quando:** em 375 e 1280 px, dá para convidar uma Modelista sem encaixe, aceitar com outra conta, ver que o encaixe do produto fica só para leitura, ligar o acesso pela equipe e usá-lo depois de atualizar a página. Convidar sem personalizar tem o mesmo número de cliques de hoje.

**Feito (18.2 e 18.3 juntas, 22/12/2026, branch `fase-18-2-acessos-telas`):**

- `getMember` (`lib/org-access.ts`) devolve o papel com os acessos, e as `can*` moram em `lib/member-access.ts` (puras, testadas em toda combinação de papel e plano). `getMyRole` ficou só para o que é de dono e admin.
- O convite e a equipe usam as mesmas caixas (`access-fields.tsx`). Só aparecem os acessos que o plano tem.
- Ligar um acesso liga também o que ele pede; desligar desliga o que depende dele, com aviso.
- "Acessos" na equipe substitui os três formulários da linha e grava por `set_member_access`.
- A página do convite lista o que a pessoa vai poder fazer "conforme o plano da organização", porque `public_invite` não devolve o plano.

---

## Onda 2 · Ver valores

### 18.4 Escolher como esconder (Opus, pequeno, sem mudar nada no ar)

O banco libera ou nega **linhas**, e os valores estão em **colunas** de tabelas que todos precisam ler: tecidos, aviamentos, produtos, coleções, organização e remessas. O custo também está **dentro** da ficha técnica salva. No app, mais de 20 arquivos leem valores.

- Fazer a prova com dois casos: o preço do tecido e a ficha salva.
- Caminho que parece melhor: tirar do app a leitura direta dessas colunas e entregar os valores por funções que conferem o acesso.
- `roi_settings` não pode simplesmente fechar, porque o encaixe e a ficha leem dele o aproveitamento de antes.
- Listar também PDF, planilha, Dossiê, Resultados, Materiais e o alerta de custo-minuto.

**Pronto quando:** este documento tem o método escolhido, a lista completa de lugares e o tamanho da 18.5.

### 18.5 Acesso "Ver valores" (Opus no banco, Sonnet nas telas; tamanho sai da 18.4)

- Acesso novo na mesma tabela, com os padrões da decisão 3. Pagamentos passa a depender dele.
- **Contato, CPF ou CNPJ e observações da facção** só para quem tem Produção e facções. O contato também é copiado para cada remessa (`product_subcontract_lots.contractor_contact`), então precisa ser fechado nos dois lugares.
- Sem o acesso, a tela omite o valor e diz que ele está oculto; nunca mostra R$ 0,00.

**Pronto quando:** com o login de quem não tem o acesso, nenhuma consulta direta ao banco devolve um valor em reais, e o PDF e a planilha saem sem eles.

## Fica de fora

- **Esconder moldes ou módulos inteiros.** Produto, Prova, ficha e encaixe leem o molde.
- **Bloquear exportar DXF e PDF por pessoa.** O arquivo é gerado no navegador a partir de um molde que a pessoa já pode ver, então o bloqueio seria só aparência.
- **Acesso por coleção ou por produto**, papel montado pelo cliente e papel novo para a sala de corte.

## Ordem

18.1 → 18.2 → 18.3 vão ao ar juntas ou nessa ordem. A 18.4 pode começar a qualquer momento depois da 18.1. A cobrança da Fase 16 não depende desta fase, nem o contrário.
