-- ---------------------------------------------------------------------------
-- Fase 11.4 · Primeiros passos: "Calcule o seu custo-minuto"
-- Sem o custo-minuto (orgs.minute_cost_cents), nenhum alerta de "facção abaixo
-- do custo" aparece no romaneio. O onboarding passa a dizer se alguma
-- organização da pessoa já tem o valor salvo.
-- A função muda as colunas da resposta, então é recriada (não dá para
-- `create or replace` com outro tipo de retorno).
-- ---------------------------------------------------------------------------

drop function public.onboarding_progress();

create function public.onboarding_progress()
returns table (
  has_profile boolean,
  has_org boolean,
  has_pattern boolean,
  has_prova boolean,
  has_approval boolean,
  has_invite boolean,
  has_minute_cost boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (select m.org_id from public.org_members m where m.user_id = auth.uid())
  select
    exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.first_name is not null),
    exists (select 1 from mine),
    exists (select 1 from public.patterns pt where pt.org_id in (select org_id from mine)),
    exists (select 1 from public.activity_log a where a.user_id = auth.uid() and a.action = 'prova_aberta'),
    exists (select 1 from public.approvals ap where ap.org_id in (select org_id from mine)),
    exists (select 1 from public.invites i where i.org_id in (select org_id from mine))
      or exists (select 1 from public.org_members m2 where m2.org_id in (select org_id from mine) and m2.user_id <> auth.uid()),
    exists (select 1 from public.orgs o where o.id in (select org_id from mine) and o.minute_cost_cents is not null)
  where auth.uid() is not null
$$;

revoke all on function public.onboarding_progress() from public, anon;
grant execute on function public.onboarding_progress() to authenticated;
