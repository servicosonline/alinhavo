-- Alinhavo · Fase 19, etapa A: a trava dos logins de IA (docs/24-plano-conector-ia.md).
--
-- O conector entra com a conta da pessoa pelo OAuth do Supabase. O token é um login normal, com a marca
-- client_id, e os escopos não limitam o banco: quem tem o token poderia chamar a API direto e fazer tudo o que a
-- pessoa faz. Por isso, para um token com client_id:
--   * sem a chave do conector no cabeçalho x-conector-chave (só o nosso servidor tem), não passa nada;
--   * com a chave, só lê as tabelas liberadas aqui e só chama as funções de private.ai_functions();
--   * gravar direto em tabela, nunca. As ações entram por funções próprias, uma a uma;
--   * arquivos do Storage, nunca; poder de superadmin, nunca.
-- O login do app não tem client_id: para ele nada muda.
--
-- São duas camadas. As políticas restritivas valem em todo lugar (API, Storage, Realtime). A função
-- public.check_api_request roda antes de cada pedido da API e fecha as funções security definer, que não passam
-- pelas políticas.
--
-- TABELA NOVA: chame private.ai_guard('public.tabela', pode_ler). O teste trava-ia.test.ts cobra.

-- ---------------------------------------------------------------------------
-- Quem está chamando
-- ---------------------------------------------------------------------------

/* Só o hash. Nenhuma linha = nenhum conector passa. Chave nova: select private.ai_connector_key_new('nome'). */
create table private.ai_connector_keys (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  key_hash bytea not null unique,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
alter table private.ai_connector_keys enable row level security;
revoke all on private.ai_connector_keys from public, anon, authenticated, service_role;

-- Cria uma chave e devolve o segredo, uma vez só. Pelo SQL Editor; o app não chama.
create function private.ai_connector_key_new(p_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := 'alvc_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  insert into private.ai_connector_keys (name, key_hash) values (p_name, sha256(convert_to(v_key, 'UTF8')));
  return v_key;
end;
$$;
revoke all on function private.ai_connector_key_new(text) from public, anon, authenticated, service_role;

-- O login é do próprio app (e não de um aplicativo de IA)?
create function private.app_login()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select auth.jwt() ->> 'client_id' is null $$;

-- O pedido traz a chave do conector? Não olha quem é a pessoa: isso continua com as outras regras.
create function private.ai_connector()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from private.ai_connector_keys k
    where k.revoked_at is null
      and k.key_hash = sha256(convert_to(
        nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-conector-chave', 'UTF8'))
  )
$$;

-- Tabela liberada para leitura: o app sempre; a IA, só pelo conector.
create function private.app_or_connector()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select private.app_login() or private.ai_connector() $$;

revoke all on function private.app_login() from public, anon;
revoke all on function private.ai_connector() from public, anon, authenticated;
revoke all on function private.app_or_connector() from public, anon;
grant execute on function private.app_login() to authenticated;
grant execute on function private.app_or_connector() to authenticated;

-- ---------------------------------------------------------------------------
-- Tabelas e arquivos
-- ---------------------------------------------------------------------------

-- Políticas restritivas: somam-se às da tabela e nunca liberam nada sozinhas.
create function private.ai_guard(p_table regclass, p_read boolean default false)
returns void
language plpgsql
set search_path = ''
as $$
begin
  execute format('drop policy if exists ia_ler on %s', p_table);
  execute format('drop policy if exists ia_inserir on %s', p_table);
  execute format('drop policy if exists ia_mudar on %s', p_table);
  execute format('drop policy if exists ia_apagar on %s', p_table);
  execute format(
    'create policy ia_ler on %s as restrictive for select to authenticated using ((select %s))',
    p_table, case when p_read then 'private.app_or_connector()' else 'private.app_login()' end);
  execute format('create policy ia_inserir on %s as restrictive for insert to authenticated with check ((select private.app_login()))', p_table);
  execute format(
    'create policy ia_mudar on %s as restrictive for update to authenticated using ((select private.app_login())) with check ((select private.app_login()))',
    p_table);
  execute format('create policy ia_apagar on %s as restrictive for delete to authenticated using ((select private.app_login()))', p_table);
end;
$$;
revoke all on function private.ai_guard(regclass, boolean) from public, anon, authenticated, service_role;

-- Tudo fechado, e depois o que o conector lê.
do $$
declare
  t record;
begin
  for t in
    select c.oid::regclass as name from pg_catalog.pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
  loop
    perform private.ai_guard(t.name, false);
  end loop;
end;
$$;

-- De fora, de propósito: contractors e product_subcontract_lots (CPF ou CNPJ e contato da facção), approvals (nome
-- de quem respondeu e o endereço secreto do link), os links, convites, perfis, manequins salvos, chaves de API,
-- cobrança, suporte e o registro de atividade. O que a IA precisar deles sai por função, sem essas colunas.
select private.ai_guard(t::regclass, true)
from unnest(array[
  'public.orgs', 'public.org_members',
  'public.collections', 'public.products', 'public.milestones', 'public.comments',
  'public.product_trims', 'public.product_colorways', 'public.product_status_events',
  'public.product_fittings', 'public.product_virtual_fittings', 'public.product_seals', 'public.process_overrides',
  'public.patterns', 'public.pattern_versions', 'public.size_charts', 'public.sizes', 'public.measurements',
  'public.fabrics', 'public.fabric_rolls', 'public.fabric_roll_reservations',
  'public.tech_packs', 'public.markers',
  'public.production_orders', 'public.production_order_events', 'public.contractor_payments',
  'public.roi_settings', 'public.roi_months'
]) as t;

select private.ai_guard('storage.objects'::regclass, false);

-- ---------------------------------------------------------------------------
-- Superadmin: o poder da plataforma não vai junto com a conta
-- ---------------------------------------------------------------------------

create or replace function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.app_login() and exists (select 1 from public.platform_admins a where a.user_id = auth.uid());
$$;

create or replace function private.platform_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select a.role from public.platform_admins a where a.user_id = auth.uid() and private.app_login()
$$;

-- ---------------------------------------------------------------------------
-- Antes de cada pedido da API
-- ---------------------------------------------------------------------------

/* As funções que o conector pode chamar. Ação nova da IA entra aqui, na migração que a cria. */
create function private.ai_functions()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['org_plan_status'] $$;
revoke all on function private.ai_functions() from public, anon, authenticated, service_role;

-- Fica no schema public porque anon e service_role não alcançam o private, e a API a chama com o papel de cada
-- pedido: sem a permissão, a API inteira pararia. Roda sempre, então o login do app sai na primeira linha.
create function public.check_api_request()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_path text;
begin
  if private.app_login() then
    return;
  end if;
  if not private.ai_connector() then
    raise exception 'Este acesso só vale pelo conector do Alinhavo.' using errcode = 'insufficient_privilege';
  end if;
  v_path := ltrim(coalesce(current_setting('request.path', true), ''), '/');
  if v_path like 'rpc/%' then
    if substr(v_path, 5) = any (private.ai_functions()) then
      return;
    end if;
  elsif v_path <> '' and current_setting('request.method', true) in ('GET', 'HEAD') then
    return;
  end if;
  raise exception 'O conector não faz isso. Use a tela do Alinhavo.' using errcode = 'insufficient_privilege';
end;
$$;
revoke all on function public.check_api_request() from public;
grant execute on function public.check_api_request() to anon, authenticated, service_role;

alter role authenticator set pgrst.db_pre_request = 'public.check_api_request';
notify pgrst, 'reload config';
