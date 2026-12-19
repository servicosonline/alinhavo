-- Alinhavo · Fase 13.6 · Quem registrou a prova física e em que dia.
--
-- Regras:
--   * Autor: fitted_by é sempre quem está logado, como na prova virtual (o que vier da tela é
--     ignorado). O das provas antigas vem da Atividade (prova_registrada), gravada na mesma transação;
--     sem esse registro, a prova continua sem autor ("Equipe").
--   * Autor, produto e número não mudam depois: o update fica só nas colunas do conteúdo. (Por
--     permissão, e não por gatilho, para o "on delete set null" da conta apagada continuar valendo.)
--   * Dia: current_date no Supabase é o dia em UTC, então a prova registrada depois das 21 h caía
--     no dia seguinte. O padrão passa a ser o dia de Brasília.

create function private.prepare_fitting()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.fitted_by := auth.uid();
  return new;
end;
$$;

revoke all on function private.prepare_fitting() from public, anon, authenticated;

create trigger product_fittings_prepare
  before insert on public.product_fittings
  for each row execute function private.prepare_fitting();

alter table public.product_fittings
  alter column fitted_on set default (now() at time zone 'America/Sao_Paulo')::date;

revoke update on public.product_fittings from anon, authenticated;
grant update (fitted_on, size, grain_note, hang_note, line_note, balance_note, ease_note, donning_note, note, result, photos)
  on public.product_fittings to authenticated;

-- As provas já registradas à noite voltam para o dia certo. O app nunca mandou a data (ela sempre
-- veio do padrão), então só muda a linha que guarda o dia em UTC do próprio registro.
update public.product_fittings
   set fitted_on = (created_at at time zone 'America/Sao_Paulo')::date
 where fitted_on = (created_at at time zone 'UTC')::date
   and fitted_on <> (created_at at time zone 'America/Sao_Paulo')::date;

-- Autor das provas antigas: o registro de atividade saiu na mesma transação, então tem o mesmo
-- created_at (now()), o mesmo produto e a mesma rodada.
update public.product_fittings f
   set fitted_by = a.user_id
  from public.activity_log a
 where f.fitted_by is null
   and a.user_id is not null
   and a.action = 'prova_registrada'
   and a.org_id = f.org_id
   and a.entity_id = f.product_id
   and a.meta ->> 'rodada' = f.number::text
   and a.created_at = f.created_at;
