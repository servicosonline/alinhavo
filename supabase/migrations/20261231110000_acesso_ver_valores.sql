-- Sartelia · Fase 18.5, parte 1: o acesso "Ver valores" (docs/04-modelo-de-dados.md, "Acessos por pessoa").
--
-- O que entra:
--   * valores é o sétimo acesso: dono e admin têm sempre; modelista e estilista começam com ele ligado; em Só
--     leitura começa desligado e é o único opcional (não muda o assento). Pagamentos passa a pedir também valores.
--   * Funções de leitura por assunto (*_values, tech_pack_*), que conferem o acesso a cada pedido. Sem ele, voltam
--     vazias, e a ficha volta sem os valores, com values_hidden.
--   * Quem não tem o acesso não escreve valor, e a remessa que cria fica "a combinar" (rate_cents nulo).
--   * As funções novas ficam fora de private.ai_functions(), e as de leitura conferem também o login do app.

-- ---------------------------------------------------------------------------
-- A tabela dos acessos (a mesma em apps/web/src/lib/member-access.ts)
-- ---------------------------------------------------------------------------

create or replace function private.access_keys()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['moldes', 'colecao', 'aprovacao', 'encaixe', 'producao', 'valores', 'pagamentos'] $$;

create or replace function private.access_rule(p_role public.org_role, p_access text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_access is null or not (p_access = any (private.access_keys())) then null
    when p_role in ('owner', 'admin') then 'minimo'
    when p_role = 'modelista' then case p_access when 'moldes' then 'minimo' when 'pagamentos' then 'desligado' else 'ligado' end
    when p_role = 'estilista' then case p_access
      when 'moldes' then 'bloqueado' when 'colecao' then 'minimo' when 'producao' then 'ligado' when 'valores' then 'ligado' else 'desligado' end
    when p_access = 'valores' then 'desligado'
    else 'bloqueado'
  end
$$;

create or replace function private.access_name(p_access text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_access
    when 'moldes' then 'Moldes e medidas'
    when 'colecao' then 'Coleções e produtos'
    when 'aprovacao' then 'Aprovação da cliente'
    when 'encaixe' then 'Encaixe'
    when 'producao' then 'Produção e facções'
    when 'valores' then 'Ver valores'
    when 'pagamentos' then 'Pagamentos às facções'
  end
$$;

-- Os acessos de que este depende (vazio = nenhum). O retorno muda de um para vários, então a função é refeita.
drop function private.access_requires(text);
create function private.access_requires(p_access text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case p_access
    when 'producao' then array['colecao']
    when 'pagamentos' then array['producao', 'valores']
    else '{}'::text[]
  end
$$;

revoke all on function private.access_requires(text) from public, anon, authenticated;

create or replace function private.role_can(p_role public.org_role, p_diff jsonb, p_access text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_rule text;
  v_need text;
begin
  if p_role is null or p_access is null then
    return false;
  end if;
  v_rule := private.access_rule(p_role, p_access);
  if v_rule is null or v_rule = 'bloqueado' then
    return false;
  end if;
  if v_rule <> 'minimo' and not (case p_diff -> p_access
    when 'true'::jsonb then true
    when 'false'::jsonb then false
    else v_rule = 'ligado'
  end) then
    return false;
  end if;
  foreach v_need in array private.access_requires(p_access) loop
    if not private.role_can(p_role, p_diff, v_need) then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

create or replace function private.check_access(p_role public.org_role, p_diff jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_key text;
  v_value jsonb;
  v_rule text;
  v_need text;
begin
  if p_diff is null or p_diff = 'null'::jsonb then
    return '{}'::jsonb;
  end if;
  if jsonb_typeof(p_diff) <> 'object' then
    raise exception 'Lista de acessos inválida.' using errcode = 'invalid_parameter_value';
  end if;
  for v_key, v_value in select * from jsonb_each(p_diff) loop
    v_rule := private.access_rule(p_role, v_key);
    if v_rule is null or jsonb_typeof(v_value) <> 'boolean' then
      raise exception 'Acesso desconhecido. Atualize a página e tente de novo.' using errcode = 'invalid_parameter_value';
    end if;
    if v_rule = 'minimo' and v_value = 'false'::jsonb then
      raise exception '"%" faz parte deste papel e não pode ser desligado.', private.access_name(v_key) using errcode = 'invalid_parameter_value';
    end if;
    if v_rule = 'bloqueado' and v_value = 'true'::jsonb then
      raise exception '"%" pede outro papel.', private.access_name(v_key) using errcode = 'invalid_parameter_value';
    end if;
    if v_value = 'true'::jsonb then
      foreach v_need in array private.access_requires(v_key) loop
        if not private.role_can(p_role, p_diff, v_need) then
          raise exception '"%" pede também "%".', private.access_name(v_key), private.access_name(v_need) using errcode = 'invalid_parameter_value';
        end if;
      end loop;
    end if;
  end loop;
  return private.access_diff(p_role, p_diff);
end;
$$;

-- Quem já está na equipe como Só leitura entra com o acesso ligado; os convites em aberto seguem o padrão do papel.
-- Ninguém mudou nada: sem linha na atividade nem data de mudança.
alter table public.org_members disable trigger org_members_access_activity;
alter table public.org_members disable trigger org_members_updated_at;
update public.org_members set access = access || '{"valores": true}'::jsonb where role = 'leitura' and not access ? 'valores';
alter table public.org_members enable trigger org_members_access_activity;
alter table public.org_members enable trigger org_members_updated_at;

-- Igual à de antes, com uma regra a mais: se o papel não muda e o pedido não fala de valores, fica como estava.
-- Por isso a tela que mostrar este acesso manda sempre true ou false, mesmo quando é o padrão do papel.
create or replace function public.set_member_access(
  p_org_id uuid,
  p_user_id uuid,
  p_role public.org_role,
  p_access jsonb default '{}'::jsonb,
  p_can_create_orgs boolean default null
)
returns public.org_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner boolean := private.has_org_role(p_org_id, array['owner']::public.org_role[]);
  v_member public.org_members;
  v_access jsonb := coalesce(nullif(p_access, 'null'::jsonb), '{}'::jsonb);
begin
  if not v_owner and not private.has_org_role(p_org_id, array['admin']::public.org_role[]) then
    raise exception 'Só o dono e os admins mudam os acessos da equipe.' using errcode = 'insufficient_privilege';
  end if;
  if p_role is null then
    raise exception 'Escolha o papel da pessoa.' using errcode = 'invalid_parameter_value';
  end if;
  select * into v_member from public.org_members m where m.org_id = p_org_id and m.user_id = p_user_id for update;
  if v_member.user_id is null then
    raise exception 'Pessoa não encontrada nesta organização.' using errcode = 'invalid_parameter_value';
  end if;
  if not v_owner and (v_member.role = 'owner' or p_role = 'owner') then
    raise exception 'Só o dono muda ou nomeia um dono.' using errcode = 'invalid_parameter_value';
  end if;
  if v_member.role = p_role and jsonb_typeof(v_access) = 'object' and v_member.access ? 'valores' and not v_access ? 'valores' then
    v_access := v_access || jsonb_build_object('valores', v_member.access -> 'valores');
  end if;
  v_access := private.check_access(p_role, v_access);

  -- Primeiro o papel (o gatilho limpa os acessos), depois os acessos: num comando só, a escolha se perderia.
  if v_member.role is distinct from p_role then
    update public.org_members set role = p_role where org_id = p_org_id and user_id = p_user_id;
  end if;
  update public.org_members
  set access = v_access, can_create_orgs = coalesce(p_can_create_orgs, can_create_orgs)
  where org_id = p_org_id and user_id = p_user_id
  returning * into v_member;
  return v_member;
end;
$$;

-- ---------------------------------------------------------------------------
-- Ler os valores, por assunto
-- ---------------------------------------------------------------------------

-- As listas devolvem o id: o app as lê por página (lib/read-all.ts). O plano não entra: ler o que já existe não
-- depende dele.
create function private.can_see_values(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select private.app_login() and private.has_access(p_org_id, 'valores') $$;

create function public.fabric_values(p_org_id uuid, p_ids uuid[] default null)
returns table (id uuid, price_cents integer, price_per_kg_cents integer)
language sql
stable
security definer
set search_path = ''
as $$
  select f.id, f.price_cents, f.price_per_kg_cents
  from public.fabrics f
  where f.org_id = p_org_id and (p_ids is null or f.id = any (p_ids)) and (select private.can_see_values(p_org_id))
$$;

create function public.trim_values(p_org_id uuid, p_product_id uuid default null)
returns table (id uuid, product_id uuid, unit_price_cents integer)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.product_id, t.unit_price_cents
  from public.product_trims t
  where t.org_id = p_org_id and (p_product_id is null or t.product_id = p_product_id) and (select private.can_see_values(p_org_id))
$$;

create function public.product_values(p_org_id uuid, p_ids uuid[] default null)
returns table (id uuid, sewing_cents integer, laundry_cents integer, target_price_cents integer, cost_ceiling_cents integer)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.sewing_cents, p.laundry_cents, p.target_price_cents, p.cost_ceiling_cents
  from public.products p
  where p.org_id = p_org_id and (p_ids is null or p.id = any (p_ids)) and (select private.can_see_values(p_org_id))
$$;

create function public.collection_values(p_org_id uuid, p_ids uuid[] default null)
returns table (id uuid, cost_ceiling_cents integer)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.cost_ceiling_cents
  from public.collections c
  where c.org_id = p_org_id and (p_ids is null or c.id = any (p_ids)) and (select private.can_see_values(p_org_id))
$$;

create function public.org_values(p_org_id uuid)
returns table (id uuid, minute_cost_cents integer)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, o.minute_cost_cents from public.orgs o where o.id = p_org_id and (select private.can_see_values(p_org_id))
$$;

-- Os valores de "Como era antes" e a meta, em Resultados.
create function public.roi_values(p_org_id uuid)
returns table (org_id uuid, price_per_meter_cents integer, hour_rate_cents integer, goal_monthly_cents integer)
language sql
stable
security definer
set search_path = ''
as $$
  select r.org_id, r.price_per_meter_cents, r.hour_rate_cents, r.goal_monthly_cents
  from public.roi_settings r
  where r.org_id = p_org_id and (select private.can_see_values(p_org_id))
$$;

-- rate_cents nulo = valor a combinar.
create function public.subcontract_lot_values(p_org_id uuid, p_product_id uuid default null)
returns table (id uuid, product_id uuid, rate_cents integer)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, l.product_id, l.rate_cents
  from public.product_subcontract_lots l
  where l.org_id = p_org_id and (p_product_id is null or l.product_id = p_product_id) and (select private.can_see_values(p_org_id))
$$;

-- Contato, documento e observações da facção são de quem cuida da produção, não de quem vê valores.
create function private.can_see_contractor_details(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select private.app_login() and private.has_access(p_org_id, 'producao') $$;

create function public.contractor_details(p_org_id uuid, p_ids uuid[] default null)
returns table (id uuid, contact text, document text, notes text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.contact, c.document, c.notes
  from public.contractors c
  where c.org_id = p_org_id and (p_ids is null or c.id = any (p_ids)) and (select private.can_see_contractor_details(p_org_id))
$$;

create function public.subcontract_lot_contacts(p_org_id uuid, p_product_id uuid default null)
returns table (id uuid, product_id uuid, contractor_contact text)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, l.product_id, l.contractor_contact
  from public.product_subcontract_lots l
  where l.org_id = p_org_id and (p_product_id is null or l.product_id = p_product_id) and (select private.can_see_contractor_details(p_org_id))
$$;

-- ---------------------------------------------------------------------------
-- A ficha, com ou sem os valores
-- ---------------------------------------------------------------------------

-- Todo valor em reais dentro da ficha tem "Cents" no nome do campo (valores.test.ts confere com uma ficha completa).
-- Número vira null, tabela por tamanho fica sem linhas, e o alerta do custo-minuto sai desligado.
create function private.without_values(p_data jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
begin
  if jsonb_typeof(p_data) = 'object' then
    return (
      select coalesce(jsonb_object_agg(e.key, case
        when e.key ~ 'Cents' then case jsonb_typeof(e.value) when 'object' then '{}'::jsonb when 'array' then '[]'::jsonb else 'null'::jsonb end
        when e.key = 'belowMinuteCostAlert' then 'false'::jsonb
        else private.without_values(e.value)
      end), '{}'::jsonb)
      from jsonb_each(p_data) e
    );
  elsif jsonb_typeof(p_data) = 'array' then
    return (select coalesce(jsonb_agg(private.without_values(a.v) order by a.n), '[]'::jsonb) from jsonb_array_elements(p_data) with ordinality a(v, n));
  end if;
  return p_data;
end;
$$;

-- O desenho é quase todo o peso da ficha e não tem valores: passa sem ser percorrido.
create function private.tech_pack_without_values(p_data jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when p_data ? 'sketch'
    then private.without_values(p_data - 'sketch') || jsonb_build_object('sketch', p_data -> 'sketch')
    else private.without_values(p_data)
  end
$$;

create function public.tech_pack_data(p_org_id uuid, p_ids uuid[])
returns table (id uuid, data jsonb, values_hidden boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, case when v.can then t.data else private.tech_pack_without_values(t.data) end, not v.can
  from public.tech_packs t
  cross join (select private.can_see_values(p_org_id) as can) v
  where t.org_id = p_org_id and t.id = any (p_ids) and (select private.app_login() and private.is_org_member(p_org_id))
$$;

-- A última ficha de cada produto, só com o que o custo e a grade usam (coleção, Dossiê e Nova OP).
create function public.tech_pack_summaries(p_org_id uuid, p_product_ids uuid[])
returns table (id uuid, product_id uuid, number integer, data jsonb, values_hidden boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.product_id, t.number, case when v.can then x.data else private.without_values(x.data) end, not v.can
  from (
    select distinct on (k.product_id) k.id, k.product_id, k.number, k.data
    from public.tech_packs k
    where k.org_id = p_org_id and k.product_id = any (p_product_ids)
    order by k.product_id, k.number desc
  ) t
  cross join (select private.can_see_values(p_org_id) as can) v
  cross join lateral (
    select jsonb_build_object(
      'pattern', t.data -> 'pattern',
      'consumption', t.data -> 'consumption',
      'trims', t.data -> 'trims',
      'materialCentsBySize', t.data -> 'materialCentsBySize',
      'operations', t.data -> 'operations'
    ) as data
  ) x
  where (select private.app_login() and private.is_org_member(p_org_id))
$$;

-- O desenho técnico da última ficha (a miniatura do produto).
create function public.tech_pack_sketch(p_org_id uuid, p_product_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select t.data -> 'sketch'
  from public.tech_packs t
  where t.org_id = p_org_id and t.product_id = p_product_id and (select private.app_login() and private.is_org_member(p_org_id))
  order by t.number desc
  limit 1
$$;

-- O produto passa pela lavanderia? Só sim ou não, para todo membro (a etapa da OP depende disto).
create function public.products_laundry(p_org_id uuid, p_ids uuid[] default null)
returns table (id uuid, has_laundry boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, private.product_has_laundry(p.id)
  from public.products p
  where p.org_id = p_org_id and (p_ids is null or p.id = any (p_ids)) and (select private.app_login() and private.is_org_member(p_org_id))
$$;

-- ---------------------------------------------------------------------------
-- Escrever valores
-- ---------------------------------------------------------------------------

-- Quem não vê valores não os escreve: criar com valor ou mandar a coluna numa mudança é recusado (também com o
-- mesmo valor). Colunas pelo argumento do gatilho.
-- Sem security definer de propósito: vale para o que vem direto do app (papel authenticated). As funções do banco que
-- gravam por ele, como inherit_product_box, conferem quem pode por conta própria.
create function private.tg_values_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_column text;
begin
  if current_user <> 'authenticated' or private.has_access(new.org_id, 'valores') then
    return new;
  end if;
  foreach v_column in array tg_argv loop
    if tg_op = 'UPDATE' or to_jsonb(new) -> v_column <> 'null'::jsonb then
      raise exception 'Você não tem o acesso "Ver valores", então não pode mudar valores. Peça ao dono ou a um admin da organização.'
        using errcode = 'invalid_parameter_value';
    end if;
  end loop;
  return new;
end;
$$;

create trigger fabrics_values_write before insert or update of price_cents, price_per_kg_cents on public.fabrics
  for each row execute function private.tg_values_write('price_cents', 'price_per_kg_cents');
create trigger product_trims_values_write before insert or update of unit_price_cents on public.product_trims
  for each row execute function private.tg_values_write('unit_price_cents');
create trigger products_values_write before insert or update of sewing_cents, laundry_cents, target_price_cents, cost_ceiling_cents on public.products
  for each row execute function private.tg_values_write('sewing_cents', 'laundry_cents', 'target_price_cents', 'cost_ceiling_cents');
create trigger collections_values_write before insert or update of cost_ceiling_cents on public.collections
  for each row execute function private.tg_values_write('cost_ceiling_cents');

-- Resultados: "Como era antes" e a meta, numa função só. Dono e admin, como a política da tabela.
create function public.save_roi_settings(
  p_org_id uuid,
  p_pilots_per_month integer,
  p_fabric_per_pilot_mm integer,
  p_price_per_meter_cents integer,
  p_hours_per_pilot numeric,
  p_hour_rate_cents integer,
  p_monthly_fabric_mm bigint,
  p_efficiency_pct numeric default null,
  p_goal_monthly_cents integer default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_org_role(p_org_id, array['owner', 'admin']::public.org_role[]) then
    raise exception 'Só dono e admin mudam os resultados.' using errcode = 'insufficient_privilege';
  end if;
  insert into public.roi_settings as r (org_id, pilots_per_month, fabric_per_pilot_mm, price_per_meter_cents, hours_per_pilot,
    hour_rate_cents, monthly_fabric_mm, efficiency_pct, goal_monthly_cents)
  values (p_org_id, p_pilots_per_month, p_fabric_per_pilot_mm, p_price_per_meter_cents, p_hours_per_pilot,
    p_hour_rate_cents, p_monthly_fabric_mm, p_efficiency_pct, p_goal_monthly_cents)
  on conflict (org_id) do update set
    pilots_per_month = excluded.pilots_per_month,
    fabric_per_pilot_mm = excluded.fabric_per_pilot_mm,
    price_per_meter_cents = excluded.price_per_meter_cents,
    hours_per_pilot = excluded.hours_per_pilot,
    hour_rate_cents = excluded.hour_rate_cents,
    monthly_fabric_mm = excluded.monthly_fabric_mm,
    efficiency_pct = excluded.efficiency_pct,
    goal_monthly_cents = excluded.goal_monthly_cents;
end;
$$;

-- Herdar da caixa (reedição): copia do modelo de origem os custos, a perda e o tipo no mix que ele tiver, e os
-- aviamentos que o produto ainda não tem (pelo nome). Leva os valores sem mostrá-los. Devolve quantos aviamentos entraram.
create function public.inherit_product_box(p_product_id uuid, p_from_product_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products;
  v_from public.products;
  v_count integer;
begin
  select * into v_product from public.products p where p.id = p_product_id for update;
  if v_product.id is null or not private.can_edit_products(v_product.org_id) then
    raise exception 'Produto não encontrado ou sem permissão.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_from from public.products p where p.id = p_from_product_id and p.org_id = v_product.org_id;
  if v_from.id is null or v_from.id = v_product.id then
    raise exception 'Modelo de origem inválido.' using errcode = 'invalid_parameter_value';
  end if;
  update public.products set
    sewing_cents = coalesce(v_from.sewing_cents, sewing_cents),
    laundry_cents = coalesce(v_from.laundry_cents, laundry_cents),
    waste_pct = coalesce(v_from.waste_pct, waste_pct),
    mix_tier = coalesce(v_from.mix_tier, mix_tier)
  where id = v_product.id;
  insert into public.product_trims (org_id, product_id, name, quantity, unit, unit_price_cents, position)
  select v_product.org_id, v_product.id, t.name, t.quantity, t.unit, t.unit_price_cents, t.position
  from public.product_trims t
  where t.product_id = v_from.id and t.org_id = v_product.org_id
    and not exists (select 1 from public.product_trims h where h.product_id = v_product.id and lower(h.name) = lower(t.name))
  order by t.position, t.created_at;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- A remessa: valor a combinar
-- ---------------------------------------------------------------------------

-- Nulo = a combinar. Quem vê valores e não informa continua gravando 0, como antes.
alter table public.product_subcontract_lots alter column rate_cents drop not null;

-- Criada por quem não vê valores, fica sempre a combinar: nem 0, nem o custo de costura do produto (é um número
-- interno, que iria para a facção sem ninguém conferir). Mudar o valor segue a regra das outras tabelas.
create function private.tg_subcontract_lot_rate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' and not private.has_access(new.org_id, 'valores') then
    new.rate_cents := null;
  end if;
  return new;
end;
$$;

create trigger product_subcontract_lots_rate before insert on public.product_subcontract_lots
  for each row execute function private.tg_subcontract_lot_rate();
create trigger product_subcontract_lots_values_write before update of rate_cents on public.product_subcontract_lots
  for each row execute function private.tg_values_write('rate_cents');

-- Avisa pelo sino quem pode combinar o valor (Ver valores e Produção), menos quem criou a remessa.
create function private.tg_subcontract_lot_rate_pending()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select m.user_id from public.org_members m
    where m.org_id = new.org_id and m.user_id is distinct from auth.uid()
      and private.role_can(m.role, m.access, 'valores') and private.role_can(m.role, m.access, 'producao')
  loop
    perform private.notify_user(r.user_id, 'Remessa com valor a combinar',
      new.contractor_name || ' · romaneio nº ' || new.number || ': falta o valor por peça.',
      '/painel/' || new.org_id || case when new.order_id is null
        then '/produtos/' || new.product_id || '?aba=producao' else '/producao/' || new.order_id end);
  end loop;
  return null;
end;
$$;

create trigger product_subcontract_lots_rate_pending after insert on public.product_subcontract_lots
  for each row when (new.rate_cents is null) execute function private.tg_subcontract_lot_rate_pending();

-- ---------------------------------------------------------------------------
-- A ficha e o link da facção pedem o acesso
-- ---------------------------------------------------------------------------

-- Igual à de antes, pedindo também Ver valores: a ficha guarda o custo e não se reescreve. O lacre da piloto
-- (seal_product) não muda, e a ficha dele pode ser gerada depois por quem tem o acesso.
create or replace function public.create_tech_pack(p_product_id uuid, p_pattern_version integer, p_data jsonb)
returns public.tech_packs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products;
  v_pack public.tech_packs;
begin
  if auth.uid() is null then
    raise exception 'É preciso estar logado.' using errcode = 'insufficient_privilege';
  end if;

  select * into v_product from public.products p where p.id = p_product_id for update;
  if v_product.id is null or not private.can_edit_products(v_product.org_id) then
    raise exception 'Produto não encontrado ou sem permissão.' using errcode = 'insufficient_privilege';
  end if;
  if not private.has_access(v_product.org_id, 'valores') then
    raise exception 'Gerar a ficha pede o acesso "Ver valores". Peça a alguém da equipe que tenha esse acesso.' using errcode = 'invalid_parameter_value';
  end if;
  if v_product.pattern_id is null then
    raise exception 'Ligue um molde ao produto antes de gerar a ficha.' using errcode = 'invalid_parameter_value';
  end if;
  if not exists (
    select 1 from public.pattern_versions v where v.pattern_id = v_product.pattern_id and v.number = p_pattern_version
  ) then
    raise exception 'Essa versão do molde não existe.' using errcode = 'invalid_parameter_value';
  end if;

  insert into public.tech_packs (org_id, product_id, number, pattern_id, pattern_version, data, created_by)
  values (
    v_product.org_id,
    v_product.id,
    coalesce((select max(t.number) from public.tech_packs t where t.product_id = v_product.id), 0) + 1,
    v_product.pattern_id,
    p_pattern_version,
    p_data,
    auth.uid()
  )
  returning * into v_pack;
  return v_pack;
end;
$$;

-- O link mostra à facção quanto ela recebe: ler e criar pedem Produção e Ver valores. As duas regras mudam juntas:
-- o app lê o link ativo e, sem achar nenhum, cria outro, que derrubaria o que a facção já tem. Cancelar não muda.
drop policy contractor_links_select on public.contractor_links;
create policy contractor_links_select on public.contractor_links for select to authenticated
  using (private.can_manage_contractors(org_id) and private.has_access(org_id, 'valores'));

create or replace function public.create_contractor_link(p_contractor_id uuid, p_days integer default null)
returns table (id uuid, token uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_active boolean;
  v_link public.contractor_links;
begin
  select c.org_id, c.active into v_org, v_active from public.contractors c where c.id = p_contractor_id;
  if v_org is null or not private.can_manage_contractors(v_org) then
    raise exception 'Não encontrado ou sem permissão.' using errcode = 'insufficient_privilege';
  end if;
  if not private.has_access(v_org, 'valores') then
    raise exception 'O link da facção pede o acesso "Ver valores". Peça a alguém da equipe que tenha esse acesso.' using errcode = '22023';
  end if;
  if not v_active then
    raise exception 'Reative a facção antes de mandar o link.' using errcode = '22023';
  end if;
  if p_days is not null and (p_days < 1 or p_days > 365) then
    raise exception 'A validade vai de 1 a 365 dias.' using errcode = '22023';
  end if;
  -- Um link ativo por facção: o novo substitui o anterior.
  update public.contractor_links l set revoked_at = now()
    where l.contractor_id = p_contractor_id and l.revoked_at is null;
  insert into public.contractor_links (org_id, contractor_id, expires_at)
    values (v_org, p_contractor_id, case when p_days is null then null else now() + make_interval(days => p_days) end)
    returning * into v_link;
  perform private.log_activity(v_org, 'faccao_link_criado', 'contractor', p_contractor_id, '{}'::jsonb);
  return query select v_link.id, v_link.token;
end;
$$;

-- ---------------------------------------------------------------------------
-- Quem chama o quê
-- ---------------------------------------------------------------------------

revoke all on function
  private.can_see_values(uuid), private.can_see_contractor_details(uuid), private.without_values(jsonb),
  private.tech_pack_without_values(jsonb), private.tg_values_write(), private.tg_subcontract_lot_rate(),
  private.tg_subcontract_lot_rate_pending()
  from public, anon, authenticated;

revoke all on function
  public.fabric_values(uuid, uuid[]), public.trim_values(uuid, uuid), public.product_values(uuid, uuid[]),
  public.collection_values(uuid, uuid[]), public.org_values(uuid), public.roi_values(uuid),
  public.subcontract_lot_values(uuid, uuid), public.contractor_details(uuid, uuid[]), public.subcontract_lot_contacts(uuid, uuid),
  public.tech_pack_data(uuid, uuid[]), public.tech_pack_summaries(uuid, uuid[]), public.tech_pack_sketch(uuid, uuid),
  public.products_laundry(uuid, uuid[]), public.inherit_product_box(uuid, uuid),
  public.save_roi_settings(uuid, integer, integer, integer, numeric, integer, bigint, numeric, integer)
  from public, anon;
grant execute on function
  public.fabric_values(uuid, uuid[]), public.trim_values(uuid, uuid), public.product_values(uuid, uuid[]),
  public.collection_values(uuid, uuid[]), public.org_values(uuid), public.roi_values(uuid),
  public.subcontract_lot_values(uuid, uuid), public.contractor_details(uuid, uuid[]), public.subcontract_lot_contacts(uuid, uuid),
  public.tech_pack_data(uuid, uuid[]), public.tech_pack_summaries(uuid, uuid[]), public.tech_pack_sketch(uuid, uuid),
  public.products_laundry(uuid, uuid[]), public.inherit_product_box(uuid, uuid),
  public.save_roi_settings(uuid, integer, integer, integer, numeric, integer, bigint, numeric, integer)
  to authenticated;
