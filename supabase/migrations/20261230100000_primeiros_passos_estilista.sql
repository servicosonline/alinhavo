-- ---------------------------------------------------------------------------
-- Primeiros passos da estilista: coleção, cores, prova e ordem de corte
-- Coleção, variante de cor e prova já estão no banco. Baixar a ordem de corte
-- não ficava registrado (o PDF sai do navegador): entra na lista fechada dos
-- eventos de tela, como a ficha e o risco, sem produto nem dado pessoal.
-- ---------------------------------------------------------------------------

create or replace function public.log_event(p_org_id uuid, p_action text, p_entity_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.is_org_member(p_org_id) then
    raise exception 'Sem permissão.' using errcode = 'insufficient_privilege';
  end if;
  if p_action not in ('prova_aberta', 'molde_exportado', 'risco_exportado', 'ficha_baixada', 'grade_aberta', 'ordem_corte_baixada') then
    raise exception 'Evento desconhecido.' using errcode = 'invalid_parameter_value';
  end if;
  if (select count(*) from public.activity_log a
      where a.user_id = auth.uid() and a.created_at > now() - interval '1 minute') >= 30 then
    return;
  end if;
  perform private.log_activity(p_org_id, p_action, case when p_entity_id is null then null else 'pattern' end, p_entity_id, '{}'::jsonb);
end;
$$;

-- Colunas novas na resposta: a função é recriada (não dá para `create or replace` com outro tipo de retorno).
drop function public.onboarding_progress();

create function public.onboarding_progress()
returns table (
  has_profile boolean,
  has_org boolean,
  has_pattern boolean,
  has_prova boolean,
  has_approval boolean,
  has_invite boolean,
  has_minute_cost boolean,
  has_collection boolean,
  has_colorway boolean,
  has_fitting boolean,
  has_cut_order boolean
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
    exists (select 1 from public.orgs o where o.id in (select org_id from mine) and o.minute_cost_cents is not null),
    exists (select 1 from public.collections c where c.org_id in (select org_id from mine)),
    exists (select 1 from public.product_colorways pc where pc.org_id in (select org_id from mine)),
    -- A prova física e a virtual ficam no mesmo diário.
    exists (select 1 from public.product_fittings f where f.org_id in (select org_id from mine))
      or exists (select 1 from public.product_virtual_fittings vf where vf.org_id in (select org_id from mine)),
    exists (select 1 from public.activity_log a where a.user_id = auth.uid() and a.action = 'ordem_corte_baixada')
  where auth.uid() is not null
$$;

revoke all on function public.onboarding_progress() from public, anon;
grant execute on function public.onboarding_progress() to authenticated;
