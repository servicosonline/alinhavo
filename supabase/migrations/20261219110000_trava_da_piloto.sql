-- ===========================================================================
-- Fase 13.4 · Trava da piloto
--
-- Produzir sem a piloto lacrada continua possível, mas só com o motivo escrito,
-- que fica em `process_overrides` com quem e quando.
--
-- 1. Duas travas, em gatilho, porque são várias portas na tela: o produto que
--    entra em "Produção" e a OP nova. Sem motivo, o banco recusa.
-- 2. O motivo chega por `set_product_status` e `create_production_order`: elas o
--    guardam numa variável da transação, que só elas escrevem, e o gatilho
--    registra a exceção junto com a ação. Update ou insert direto não tem como
--    levar motivo, então só passa com a piloto lacrada.
-- 3. Isentos: produto comprado pronto (private label), o que já estava em
--    produção, e gravação sem pessoa logada (migração, povoamento de
--    demonstração, chave de serviço): não há de quem cobrar o motivo.
-- ===========================================================================

alter table public.process_overrides drop constraint process_overrides_kind_check;
alter table public.process_overrides add constraint process_overrides_kind_check
  check (kind in ('lacre_fora_tolerancia', 'op_sem_piloto', 'producao_sem_piloto'));

-- Atividade: acrescenta o número da OP. O motivo continua fora.
create or replace function private.tg_activity_override()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.log_activity(new.org_id, 'excecao_registrada', 'product', new.product_id,
    jsonb_build_object('tipo', new.kind)
    || case when jsonb_typeof(new.details -> 'medidas') = 'array'
         then jsonb_build_object('medidas', jsonb_array_length(new.details -> 'medidas')) else '{}'::jsonb end
    || case when jsonb_typeof(new.details -> 'numero') = 'number'
         then jsonb_build_object('numero', new.details -> 'numero') else '{}'::jsonb end);
  return new;
end;
$$;

-- O que falta para produzir, pelos fatos do banco (as mesmas regras de `productionReadiness` no app):
-- piloto, cor, risco do tecido principal e OP.
create function private.production_missing(p_product_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select array_remove(array[
    case when not exists (select 1 from public.products where id = p_product_id and sealed_at is not null) then 'piloto' end,
    case when not exists (select 1 from public.product_colorways where product_id = p_product_id) then 'cor' end,
    case when not exists (select 1 from public.markers where product_id = p_product_id
                          and coalesce(layout ->> 'fabricRole', 'principal') = 'principal') then 'risco' end,
    case when not exists (select 1 from public.production_orders where product_id = p_product_id) then 'op' end
  ], null);
$$;

-- O motivo desta transação, se uma das duas funções o trouxe num tamanho que serve.
create function private.pilot_override_reason()
returns text
language sql
stable
set search_path = ''
as $$
  select r from (select btrim(current_setting('alinhavo.motivo_sem_piloto', true)) as r) m
  where char_length(r) between 3 and 500;
$$;

-- Produto que entra em produção própria sem a piloto lacrada. Vale também para o comprado pronto que, já em
-- produção, passa a ser próprio (senão a isenção viraria um atalho).
create function private.tg_product_needs_pilot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text;
begin
  if new.status <> 'producao' or new.sourcing_mode <> 'propria' or new.sealed_at is not null or auth.uid() is null then
    return null;
  end if;
  if tg_op = 'UPDATE' and old.status = 'producao' then
    if old.sourcing_mode = 'propria' then
      return null;
    end if;
    raise exception 'Este produto está em produção sem a piloto lacrada. Para passar a produção própria, lacre a piloto ou volte o status antes.'
      using errcode = 'invalid_parameter_value';
  end if;
  v_reason := private.pilot_override_reason();
  if v_reason is null then
    raise exception 'A piloto não está lacrada: informe o motivo para mandar para a produção mesmo assim (de 3 a 500 caracteres).'
      using errcode = 'invalid_parameter_value';
  end if;
  insert into public.process_overrides (org_id, kind, product_id, reason, details, created_by)
  values (new.org_id, 'producao_sem_piloto', new.id, v_reason,
    jsonb_build_object('falta', to_jsonb(private.production_missing(new.id))), auth.uid());
  return null;
end;
$$;

create trigger products_trava_piloto
  after insert or update of status, sourcing_mode on public.products
  for each row execute function private.tg_product_needs_pilot();

-- OP nova de produto sem a piloto lacrada.
create function private.tg_order_needs_pilot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text;
begin
  if auth.uid() is null or not exists (
    select 1 from public.products
     where id = new.product_id and org_id = new.org_id and sealed_at is null and sourcing_mode = 'propria'
  ) then
    return null;
  end if;
  v_reason := private.pilot_override_reason();
  if v_reason is null then
    raise exception 'A piloto não está lacrada: informe o motivo para criar a OP mesmo assim (de 3 a 500 caracteres).'
      using errcode = 'invalid_parameter_value';
  end if;
  insert into public.process_overrides (org_id, kind, product_id, order_id, reason, details, created_by)
  values (new.org_id, 'op_sem_piloto', new.product_id, new.id, v_reason,
    jsonb_build_object('numero', new.number, 'falta', to_jsonb(private.production_missing(new.product_id))), auth.uid());
  return null;
end;
$$;

create trigger production_orders_trava_piloto
  after insert on public.production_orders
  for each row execute function private.tg_order_needs_pilot();

revoke all on function private.production_missing(uuid) from public, anon, authenticated;
revoke all on function private.pilot_override_reason() from public, anon, authenticated;
revoke all on function private.tg_product_needs_pilot() from public, anon, authenticated;
revoke all on function private.tg_order_needs_pilot() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- As duas ações que levam o motivo. Rodam com a permissão de quem chama: a RLS
-- e o plano continuam valendo. O motivo só é usado (e gravado) se for preciso.
-- ---------------------------------------------------------------------------

create function public.set_product_status(p_product_id uuid, p_status public.product_status, p_reason text default null)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform set_config('alinhavo.motivo_sem_piloto', coalesce(p_reason, ''), true);
  update public.products set status = p_status where id = p_product_id;
  if not found then
    raise exception 'Sem permissão para mudar o status deste produto.' using errcode = 'insufficient_privilege';
  end if;
  perform set_config('alinhavo.motivo_sem_piloto', '', true);
end;
$$;

create function public.create_production_order(
  p_org_id uuid,
  p_product_id uuid,
  p_quantities jsonb,
  p_colorway_id uuid default null,
  p_marker_id uuid default null,
  p_due_on date default null,
  p_notes text default null,
  p_reason text default null
)
returns public.production_orders
language plpgsql
set search_path = ''
as $$
declare
  v_order public.production_orders;
begin
  perform set_config('alinhavo.motivo_sem_piloto', coalesce(p_reason, ''), true);
  insert into public.production_orders (org_id, product_id, colorway_id, marker_id, quantities, due_on, notes)
  values (p_org_id, p_product_id, p_colorway_id, p_marker_id, p_quantities, p_due_on, p_notes)
  returning * into v_order;
  perform set_config('alinhavo.motivo_sem_piloto', '', true);
  return v_order;
end;
$$;

revoke all on function public.set_product_status(uuid, public.product_status, text) from public, anon;
revoke all on function public.create_production_order(uuid, uuid, jsonb, uuid, uuid, date, text, text) from public, anon;
grant execute on function public.set_product_status(uuid, public.product_status, text) to authenticated;
grant execute on function public.create_production_order(uuid, uuid, jsonb, uuid, uuid, date, text, text) to authenticated;
