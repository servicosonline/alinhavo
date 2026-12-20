-- ===========================================================================
-- Fase 13.3 · O lacre vale de verdade
--
-- 1. A ordem muda: lacrar, gerar a ficha e só então ligá-la ao lacre
--    (`attach_seal_tech_pack`). Antes a ficha saía antes do lacre, então nunca
--    nascia "Definitiva". `seal_product` não recebe mais a ficha.
-- 2. `product_seals.pattern_version`: a versão do molde no lacre. A ficha do
--    lacre tem de ser dessa versão.
-- 3. `process_overrides`: o registro único de exceções (quem seguiu mesmo
--    assim, por que e quando). Nasce com o lacre fora da tolerância; as etapas
--    13.4 e 13.5 acrescentam os tipos delas na trava de `kind`.
--
-- A comparação da piloto com o molde é conta de geometria: quem faz é o
-- servidor do app. O banco exige o motivo para a lista que recebe e grava os
-- dois na mesma transação do lacre.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Registro de exceções
-- ---------------------------------------------------------------------------

create table public.process_overrides (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  kind text not null check (kind in ('lacre_fora_tolerancia')),
  product_id uuid not null,
  -- A OP, quando a exceção é dela (13.4 e 13.5).
  order_id uuid,
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  -- O que estava fora da regra, em números. No lacre: { revisao, tamanho, lavada, medidas: [...] }.
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object' and pg_column_size(details) < 8000),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (product_id, org_id) references public.products (id, org_id) on delete cascade,
  foreign key (order_id, org_id) references public.production_orders (id, org_id) on delete set null (order_id)
);
create index process_overrides_org_id_idx on public.process_overrides (org_id);
create index process_overrides_product_id_idx on public.process_overrides (product_id, created_at);
create index process_overrides_order_id_idx on public.process_overrides (order_id) where order_id is not null;

alter table public.process_overrides enable row level security;
create policy process_overrides_select on public.process_overrides for select to authenticated
  using (private.is_org_member(org_id));

-- Só leitura direta: quem grava são as funções de cada etapa, junto com a ação.
revoke all on public.process_overrides from anon, authenticated;
grant select on public.process_overrides to authenticated;

-- O registro não muda. A exceção é a chave estrangeira soltando a OP apagada ou a conta que saiu.
create function private.tg_process_override_fixed()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (to_jsonb(new) - array['order_id', 'created_by']) is distinct from (to_jsonb(old) - array['order_id', 'created_by'])
    or (new.order_id is not null and new.order_id is distinct from old.order_id)
    or (new.created_by is not null and new.created_by is distinct from old.created_by)
  then
    raise exception 'O registro de exceções não pode ser alterado.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger process_overrides_imutavel
  before update on public.process_overrides
  for each row execute function private.tg_process_override_fixed();

-- Atividade: o tipo e quantos itens, nunca o motivo (texto livre fica fora do registro).
create function private.tg_activity_override()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.log_activity(new.org_id, 'excecao_registrada', 'product', new.product_id,
    jsonb_build_object('tipo', new.kind)
    || case when jsonb_typeof(new.details -> 'medidas') = 'array'
         then jsonb_build_object('medidas', jsonb_array_length(new.details -> 'medidas')) else '{}'::jsonb end);
  return new;
end;
$$;

revoke all on function private.tg_process_override_fixed() from public, anon, authenticated;
revoke all on function private.tg_activity_override() from public, anon, authenticated;

create trigger process_overrides_activity after insert on public.process_overrides
  for each row execute function private.tg_activity_override();

-- ---------------------------------------------------------------------------
-- O lacre: versão do molde, e a ficha ligada uma vez
-- ---------------------------------------------------------------------------

alter table public.product_seals add column pattern_version integer check (pattern_version >= 1);

-- O histórico continua fixo, menos a ficha, que entra uma vez (de vazia para uma). Voltar a vazio é a
-- chave estrangeira: apagar a ficha (ou o produto inteiro, que antes a trava comum impedia) e a conta que saiu.
create function private.tg_product_seal_fixed()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (to_jsonb(new) - array['tech_pack_id', 'created_by']) is distinct from (to_jsonb(old) - array['tech_pack_id', 'created_by'])
    or (new.tech_pack_id is not null and old.tech_pack_id is not null and new.tech_pack_id is distinct from old.tech_pack_id)
    or (new.created_by is not null and new.created_by is distinct from old.created_by)
  then
    raise exception 'As linhas do lacre não podem ser alteradas.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

revoke all on function private.tg_product_seal_fixed() from public, anon, authenticated;

drop trigger product_seals_imutavel on public.product_seals;
create trigger product_seals_imutavel
  before update on public.product_seals
  for each row execute function private.tg_product_seal_fixed();

-- ---------------------------------------------------------------------------
-- Lacrar
-- ---------------------------------------------------------------------------

-- As medidas fora da tolerância, montadas pelo servidor: só chaves e números, e o tamanho da piloto.
create function private.valid_seal_deviations(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  m jsonb;
begin
  if jsonb_typeof(p) is distinct from 'object'
    or p - array['tamanho', 'lavada', 'medidas'] <> '{}'::jsonb
    or jsonb_typeof(p -> 'tamanho') is distinct from 'string'
    or char_length(p ->> 'tamanho') not between 1 and 40
    or jsonb_typeof(p -> 'lavada') is distinct from 'boolean'
    or jsonb_typeof(p -> 'medidas') is distinct from 'array'
  then
    return false;
  end if;
  if jsonb_array_length(p -> 'medidas') not between 1 and 30 then
    return false;
  end if;
  for m in select value from jsonb_array_elements(p -> 'medidas') loop
    if jsonb_typeof(m) is distinct from 'object'
      or m - array['chave', 'molde_mm', 'piloto_mm', 'diferenca_mm', 'tolerancia_mm'] <> '{}'::jsonb
      or jsonb_typeof(m -> 'chave') is distinct from 'string'
      or (m ->> 'chave') !~ '^[a-z_]{3,30}$'
      or jsonb_typeof(m -> 'molde_mm') is distinct from 'number'
      or jsonb_typeof(m -> 'piloto_mm') is distinct from 'number'
      or jsonb_typeof(m -> 'diferenca_mm') is distinct from 'number'
      or jsonb_typeof(m -> 'tolerancia_mm') is distinct from 'number'
    then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

revoke all on function private.valid_seal_deviations(jsonb) from public, anon, authenticated;

-- A assinatura muda (a ficha sai, as medidas fora e o motivo entram): a antiga é apagada, para não
-- haver duas com o mesmo nome. As regras da reedição (Fase 8.4) continuam iguais.
drop function public.seal_product(uuid, uuid);

create function public.seal_product(p_product_id uuid, p_deviations jsonb default null, p_reason text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_sealed timestamptz;
  v_fabric uuid;
  v_pattern uuid;
  v_reissued_from uuid;
  v_orig_fabric uuid;
  v_last text;
  v_version integer;
  v_rev integer;
begin
  select org_id, sealed_at, fabric_id, pattern_id, reissued_from_product_id
    into v_org, v_sealed, v_fabric, v_pattern, v_reissued_from
    from public.products
   where id = p_product_id
     for update;
  if v_org is null or not private.can_edit_products(v_org) then
    raise exception 'Sem permissão para lacrar este produto.' using errcode = 'insufficient_privilege';
  end if;
  if v_sealed is not null then
    raise exception 'A piloto já está lacrada.' using errcode = 'invalid_parameter_value';
  end if;
  select result into v_last from public.product_fittings where product_id = p_product_id order by number desc limit 1;
  if v_reissued_from is not null then
    select fabric_id into v_orig_fabric from public.products where id = v_reissued_from and org_id = v_org;
    if v_fabric is distinct from v_orig_fabric and v_last is distinct from 'aprovada' then
      raise exception 'Reedição com troca de tecido exige registrar ao menos 1 prova aprovada antes de lacrar a piloto.' using errcode = 'invalid_parameter_value';
    end if;
  elsif v_last is distinct from 'aprovada' then
    raise exception 'Só dá para lacrar com a última prova aprovada.' using errcode = 'invalid_parameter_value';
  end if;
  if p_deviations is not null then
    if not private.valid_seal_deviations(p_deviations) then
      raise exception 'As medidas fora da tolerância vieram num formato inválido.' using errcode = 'invalid_parameter_value';
    end if;
    if p_reason is null or char_length(btrim(p_reason)) not between 3 and 500 then
      raise exception 'Há medida da piloto fora da tolerância: informe o motivo para lacrar (de 3 a 500 caracteres).' using errcode = 'invalid_parameter_value';
    end if;
  end if;

  select nullif(current_version, 0) into v_version from public.patterns where id = v_pattern and org_id = v_org;
  select coalesce(max(revision), 0) + 1 into v_rev from public.product_seals where product_id = p_product_id;
  insert into public.product_seals (org_id, product_id, revision, action, pattern_version, created_by)
  values (v_org, p_product_id, v_rev, 'lacre', v_version, auth.uid());
  if p_deviations is not null then
    insert into public.process_overrides (org_id, kind, product_id, reason, details, created_by)
    values (v_org, 'lacre_fora_tolerancia', p_product_id, btrim(p_reason),
      p_deviations || jsonb_build_object('revisao', v_rev), auth.uid());
  end if;
  update public.products set sealed_at = now() where id = p_product_id;
  return v_rev;
end;
$$;

revoke all on function public.seal_product(uuid, jsonb, text) from public, anon;
grant execute on function public.seal_product(uuid, jsonb, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Ligar a ficha ao lacre
-- ---------------------------------------------------------------------------

-- Liga ao lacre atual a ficha gerada depois dele, da mesma versão do molde. Devolve `false`, sem mexer,
-- quando o lacre já tem a sua ficha (as fichas geradas depois são outras).
create function public.attach_seal_tech_pack(p_product_id uuid, p_tech_pack_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_sealed timestamptz;
  v_seal public.product_seals;
  v_pack public.tech_packs;
begin
  select org_id, sealed_at into v_org, v_sealed from public.products where id = p_product_id for update;
  if v_org is null or not private.can_edit_products(v_org) then
    raise exception 'Sem permissão para mexer no lacre deste produto.' using errcode = 'insufficient_privilege';
  end if;
  if v_sealed is null then
    raise exception 'A piloto não está lacrada.' using errcode = 'invalid_parameter_value';
  end if;
  select * into v_pack from public.tech_packs where id = p_tech_pack_id and product_id = p_product_id and org_id = v_org;
  if v_pack.id is null then
    raise exception 'A ficha não é deste produto.' using errcode = 'invalid_parameter_value';
  end if;
  select * into v_seal from public.product_seals
   where product_id = p_product_id and action = 'lacre'
   order by revision desc limit 1;
  if v_seal.tech_pack_id is not null then
    return false;
  end if;
  if v_pack.created_at < v_seal.created_at then
    raise exception 'Esta ficha é de antes do lacre. Gere uma nova.' using errcode = 'invalid_parameter_value';
  end if;
  if v_seal.pattern_version is not null and v_pack.pattern_version is distinct from v_seal.pattern_version then
    raise exception 'O molde ganhou uma versão nova depois do lacre. Destrave e lacre de novo para a ficha valer.' using errcode = 'invalid_parameter_value';
  end if;
  update public.product_seals set tech_pack_id = p_tech_pack_id where id = v_seal.id;
  return true;
end;
$$;

revoke all on function public.attach_seal_tech_pack(uuid, uuid) from public, anon;
grant execute on function public.attach_seal_tech_pack(uuid, uuid) to authenticated;
