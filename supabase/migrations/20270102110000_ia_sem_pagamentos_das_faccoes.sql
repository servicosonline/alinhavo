-- Sartelia · Conector de IA: fecha a leitura dos pagamentos às facções (docs/24-plano-conector-ia.md).
--
-- contractor_payments entrou na lista de tabelas liberadas ao login de IA em 20261224110000, mas nenhuma consulta do
-- conector a usa: quanto a confecção pagou, a quem e a observação não podem ficar ao alcance da IA. Agora ela fica
-- fechada, como contractors e product_subcontract_lots.
--
-- private.ai_guard derruba as quatro políticas ia_* da tabela e as cria de novo; só a de leitura muda. As políticas
-- contractor_payments_* (quem tem o acesso "Pagamentos às facções") não são tocadas, e o login do app lê e grava
-- como antes. A lista da permissão não fala de pagamentos e a IA passa a ver menos, então não há versão nova.
select private.ai_guard('public.contractor_payments', false);
