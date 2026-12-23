-- Alinhavo · Fase 19, etapa A, parte 2: o conector de IA (docs/24-plano-conector-ia.md).
--
--   * Cada organização liga o conector (desligado por padrão; só o dono).
--   * ai_tool_start abre cada pedido da IA: confere quem é, o plano e o limite de uso, e registra.
--   * Desligar o aplicativo em Minha conta corta na hora, mesmo com o token ainda no prazo.

-- ---------------------------------------------------------------------------
-- Ligado por organização
-- ---------------------------------------------------------------------------

alter table public.orgs add column ai_connector_enabled boolean not null default false;

-- A coluna não tem permissão de update: só esta função muda.
create function public.set_ai_connector(p_org_id uuid, p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.app_login() or not private.has_org_role(p_org_id, array['owner']::public.org_role[]) then
    raise exception 'Só o dono da organização liga ou desliga o conector de IA.' using errcode = '42501';
  end if;
  if p_enabled then
    perform private.require_plan(p_org_id, 'producao');
  end if;
  update public.orgs set ai_connector_enabled = coalesce(p_enabled, false)
    where id = p_org_id and ai_connector_enabled is distinct from coalesce(p_enabled, false);
  if found then
    perform private.log_activity(p_org_id, case when p_enabled then 'conector_ligado' else 'conector_desligado' end, 'org', p_org_id, '{}'::jsonb);
  end if;
end;
$$;
revoke all on function public.set_ai_connector(uuid, boolean) from public, anon;
grant execute on function public.set_ai_connector(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Registro: quem, por qual IA, o quê e quando. Nunca o que foi perguntado nem a resposta.
-- ---------------------------------------------------------------------------

create table public.ai_connector_calls (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.orgs (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id text not null check (char_length(client_id) between 1 and 100),
  tool text not null check (tool ~ '^[a-z_]{1,60}$'),
  created_at timestamptz not null default now()
);
create index ai_connector_calls_user_idx on public.ai_connector_calls (user_id, created_at desc);
create index ai_connector_calls_org_idx on public.ai_connector_calls (org_id, created_at desc);
alter table public.ai_connector_calls enable row level security;
revoke all on public.ai_connector_calls from anon, authenticated;
grant select on public.ai_connector_calls to authenticated;
create policy "dono e admin veem o uso do conector" on public.ai_connector_calls
  for select to authenticated using (private.has_org_role(org_id, array['owner', 'admin']::public.org_role[]));
select private.ai_guard('public.ai_connector_calls', false);

-- ---------------------------------------------------------------------------
-- O começo de cada pedido
-- ---------------------------------------------------------------------------

-- Ponto de partida do Diretor de TI, a calibrar com o uso.
create function private.ai_minute_limit() returns integer language sql immutable set search_path = '' as $$ select 30 $$;
create function private.ai_day_limit() returns integer language sql immutable set search_path = '' as $$ select 500 $$;
revoke all on function private.ai_minute_limit() from public, anon, authenticated, service_role;
revoke all on function private.ai_day_limit() from public, anon, authenticated, service_role;

/* O conector chama uma vez por ferramenta, antes de ler. O limite é da pessoa, somando organizações e IAs. */
create function public.ai_tool_start(p_org_id uuid, p_tool text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_role public.org_role;
  v_minute integer;
  v_day integer;
begin
  if private.app_login() or not private.ai_connector() then
    raise exception 'Este acesso só vale pelo conector de IA.' using errcode = '42501';
  end if;
  select m.role into v_role from public.org_members m where m.org_id = p_org_id and m.user_id = v_user;
  if v_role is null then
    raise exception 'Organização não encontrada.' using errcode = '22023';
  end if;
  if v_role = 'leitura' then
    raise exception 'O acesso Só leitura ainda não usa o conector de IA.' using errcode = '22023';
  end if;
  if not (select o.ai_connector_enabled from public.orgs o where o.id = p_org_id) then
    raise exception 'O conector de IA está desligado nesta organização. O dono liga em Configurações.' using errcode = '22023';
  end if;
  if not private.plan_allows(p_org_id, 'producao') then
    raise exception 'O conector de IA é do plano Confecção.' using errcode = 'program_limit_exceeded';
  end if;

  -- Um pedido por vez por pessoa: sem isso, vários juntos passariam do limite.
  perform pg_advisory_xact_lock(hashtextextended('ai_tool_start:' || v_user::text, 0));
  select count(*) filter (where c.created_at > now() - interval '1 minute'), count(*)
    into v_minute, v_day
    from public.ai_connector_calls c
    where c.user_id = v_user and c.created_at > now() - interval '1 day';
  if v_minute >= private.ai_minute_limit() then
    raise exception 'Muitos pedidos em um minuto. Espere um pouco e tente de novo.' using errcode = 'program_limit_exceeded';
  end if;
  if v_day >= private.ai_day_limit() then
    raise exception 'O limite de pedidos do conector em 24 horas acabou.' using errcode = 'program_limit_exceeded';
  end if;
  insert into public.ai_connector_calls (org_id, user_id, client_id, tool)
    values (p_org_id, v_user, auth.jwt() ->> 'client_id', p_tool);
end;
$$;
revoke all on function public.ai_tool_start(uuid, text) from public, anon;
grant execute on function public.ai_tool_start(uuid, text) to authenticated;

create or replace function private.ai_functions()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['org_plan_status', 'ai_tool_start'] $$;

-- ---------------------------------------------------------------------------
-- Corte na hora
-- ---------------------------------------------------------------------------

/*
 * Além da chave, a pessoa ainda precisa ter o aplicativo ligado. O token vale por 1 hora depois de emitido; a
 * permissão (auth.oauth_consents, do Supabase) some assim que ela desliga. Em plpgsql, para a migração não
 * depender da tabela: sem ela, o pedido da IA dá erro, e o app não passa por aqui.
 */
create or replace function private.ai_connector()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return exists (
    select 1
    from private.ai_connector_keys k
    where k.revoked_at is null
      and k.key_hash = sha256(convert_to(
        nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-conector-chave', 'UTF8'))
  ) and exists (
    select 1
    from auth.oauth_consents c
    where c.user_id = auth.uid()
      and c.client_id::text = auth.jwt() ->> 'client_id'
      and c.revoked_at is null
  );
end;
$$;
