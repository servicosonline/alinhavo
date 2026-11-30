-- ---------------------------------------------------------------------------
-- Fase 8.6 · Fechamento da jornada da estilista:
-- 1. Homologação de Lab-Dips (cor/tingimento) e Strike-Offs (estampa/superfície)
--    por variante de cor (`product_colorways`).
-- 2. Reserva de IA para a coleção (`reserve_collection_ai_generation`) no Gate 2
--    (sugestão de moodboard/conceito e cartela de cores), compartilhando o
--    mesmo balde mensal de `textos_produto` da organização (`ai_generations`).
-- ---------------------------------------------------------------------------

-- 1. Homologação de Lab-Dip e Strike-Off em product_colorways
alter table public.product_colorways
  add column lab_dip_status text not null default 'pendente'
    check (lab_dip_status in ('pendente', 'aprovado', 'reprovado', 'dispensado')),
  add column strike_off_status text not null default 'dispensado'
    check (strike_off_status in ('pendente', 'aprovado', 'reprovado', 'dispensado')),
  add column homologation_notes text
    check (homologation_notes is null or char_length(homologation_notes) <= 300);

grant insert (lab_dip_status, strike_off_status, homologation_notes) on public.product_colorways to authenticated;
grant update (lab_dip_status, strike_off_status, homologation_notes) on public.product_colorways to authenticated;

-- 2. Permite que ai_generations registre gerações no nível da coleção (product_id opcional)
alter table public.ai_generations
  alter column product_id drop not null;

create or replace function public.reserve_collection_ai_generation(p_collection_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_col public.collections;
  v_used integer;
  v_limit integer;
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'É preciso estar logado.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_col from public.collections c where c.id = p_collection_id;
  if v_col.id is null or not private.can_edit_products(v_col.org_id) then
    raise exception 'Coleção não encontrada ou sem permissão.' using errcode = 'insufficient_privilege';
  end if;
  v_limit := private.ai_org_limit(v_col.org_id, 'textos_produto');
  perform pg_advisory_xact_lock(hashtext('ai_generations:' || v_col.org_id::text));
  select count(*) into v_used from public.ai_generations g
  where g.org_id = v_col.org_id
    and g.kind = 'textos_produto'
    and g.status <> 'erro'
    and g.created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc';
  if v_used >= v_limit then
    raise exception 'A organização usou as % gerações por IA deste mês. O limite volta no dia 1.', v_limit
      using errcode = 'program_limit_exceeded';
  end if;
  insert into public.ai_generations (org_id, product_id, kind)
  values (v_col.org_id, null, 'textos_produto')
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.reserve_collection_ai_generation(uuid) from public, anon;
grant execute on function public.reserve_collection_ai_generation(uuid) to authenticated;
