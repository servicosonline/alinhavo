-- Alinhavo · Fase 13.15 · O dia da remessa e do pagamento à facção é o de Brasília.
--
-- current_date no Supabase é o dia em UTC: a remessa registrada depois das 21 h saía com o dia
-- seguinte. Mesma correção da 13.6 (provas).
--   * sent_on: o app nunca manda a data (vem sempre do padrão), então as remessas já gravadas à
--     noite voltam para o dia certo. Só muda a linha que guarda o dia em UTC do próprio registro.
--   * paid_on: a pessoa escolhe a data no formulário (que já começa no dia de Brasília), então só o
--     padrão muda; as linhas gravadas ficam como estão.

alter table public.product_subcontract_lots
  alter column sent_on set default (now() at time zone 'America/Sao_Paulo')::date;

alter table public.contractor_payments
  alter column paid_on set default (now() at time zone 'America/Sao_Paulo')::date;

update public.product_subcontract_lots
   set sent_on = (created_at at time zone 'America/Sao_Paulo')::date
 where sent_on = (created_at at time zone 'UTC')::date
   and sent_on <> (created_at at time zone 'America/Sao_Paulo')::date;
