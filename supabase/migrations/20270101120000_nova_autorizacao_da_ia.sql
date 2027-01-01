-- Sartelia · Conector de IA: nova autorização quando muda o que a IA pode consultar (docs/24-plano-conector-ia.md).
--
-- O Supabase guarda a permissão (auth.oauth_consents) e, enquanto ela vale, não mostra a tela de novo. Ele não sabe
-- qual lista a pessoa leu. Aqui:
--   * a lista que a tela mostra mora no banco, com a versão (private.ai_permissions);
--   * cada aceite guarda a versão aceita, por pessoa e por aplicativo;
--   * private.ai_connector() recusa a permissão sem o aceite da versão de agora, mesmo com o token no prazo.
--
-- Ninguém entra com aceite: quem já tinha ligado uma IA precisa autorizar de novo, uma vez.
--
-- MUDOU O QUE A IA PODE VER OU FAZER: migração nova com mais uma linha em private.ai_permissions (versão + 1, as
-- duas listas inteiras). Nunca altere uma linha antiga: ela é o que alguém aceitou.

create table private.ai_permissions (
  version integer primary key check (version > 0),
  can_see text[] not null check (cardinality(can_see) > 0),
  cannot text[] not null check (cardinality(cannot) > 0),
  created_at timestamptz not null default now()
);

create table private.ai_permission_accepts (
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id text not null check (char_length(client_id) between 1 and 100),
  version integer not null references private.ai_permissions (version),
  accepted_at timestamptz not null default now(),
  primary key (user_id, client_id, version)
);

alter table private.ai_permissions enable row level security;
alter table private.ai_permission_accepts enable row level security;
revoke all on private.ai_permissions, private.ai_permission_accepts from public, anon, authenticated, service_role;

insert into private.ai_permissions (version, can_see, cannot) values (
  1,
  array[
    'Ordens de produção, produtos, moldes, riscos, provas das peças, lacre e exceções, variantes de cor, tecidos em estoque, aviamentos, coleções e prazos, só o que você já vê na Sartelia',
    'Os dados do seu login: nome, e-mail, telefone e foto, se houver'
  ],
  array[
    'Criar, mudar ou apagar qualquer coisa',
    'Ver a sua senha, os contatos e documentos das facções ou a cobrança da assinatura'
  ]
);

create function private.ai_permission_version()
returns integer
language sql
stable
security definer
set search_path = ''
as $$ select max(p.version) from private.ai_permissions p $$;
revoke all on function private.ai_permission_version() from public, anon, authenticated, service_role;

-- A lista de agora, para a tela de permissão.
create function public.ai_permission()
returns table (version integer, can_see text[], cannot text[])
language sql
stable
security definer
set search_path = ''
as $$ select p.version, p.can_see, p.cannot from private.ai_permissions p where p.version = private.ai_permission_version() $$;
revoke all on function public.ai_permission() from public, anon;
grant execute on function public.ai_permission() to authenticated;

/* O aceite, antes de a permissão ser gravada no Supabase. Só pelo app: a IA não aceita por ninguém. */
create function public.accept_ai_permission(p_client_id uuid, p_version integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.app_login() then
    raise exception 'Só a própria pessoa autoriza uma IA, pela tela da Sartelia.' using errcode = '42501';
  end if;
  if p_client_id is null or p_version is distinct from private.ai_permission_version() then
    raise exception 'A lista do que a IA pode consultar mudou. Atualize a página e leia de novo.' using errcode = '22023';
  end if;
  insert into private.ai_permission_accepts (user_id, client_id, version)
    values (auth.uid(), p_client_id::text, p_version)
    on conflict (user_id, client_id, version) do update set accepted_at = now();
end;
$$;
revoke all on function public.accept_ai_permission(uuid, integer) from public, anon;
grant execute on function public.accept_ai_permission(uuid, integer) to authenticated;

-- Os aplicativos que a pessoa ligou com uma lista antiga. A tela desfaz a permissão dos que ainda estão ligados (live)
-- antes de perguntar de novo; os já desligados entram só para a tela dizer que a lista mudou.
create function public.my_outdated_ai_apps()
returns table (client_id uuid, live boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.app_login() then
    raise exception 'Só a própria pessoa vê as IAs que ligou.' using errcode = '42501';
  end if;
  return query
    select c.client_id::uuid, c.revoked_at is null from auth.oauth_consents c
    where c.user_id = auth.uid()
      and not exists (
        select 1 from private.ai_permission_accepts a
        where a.user_id = c.user_id and a.client_id = c.client_id::text and a.version = private.ai_permission_version()
      );
end;
$$;
revoke all on function public.my_outdated_ai_apps() from public, anon;
grant execute on function public.my_outdated_ai_apps() to authenticated;

/*
 * A chave do conector, a permissão viva no Supabase e, agora, o aceite da lista atual. Está por baixo de toda
 * leitura da IA (políticas ia_ler), de check_api_request e de ai_tool_start, então não há outro caminho.
 *
 * Sem o aceite, um erro com código próprio (IA001), para o conector dizer o que fazer. Só chega a ele quem trouxe
 * a chave do conector e um client_id com permissão viva: o login do app nunca, nem o Realtime, que não tem o cabeçalho.
 */
create or replace function private.ai_connector()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from private.ai_connector_keys k
    where k.revoked_at is null
      and k.key_hash = sha256(convert_to(
        nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-conector-chave', 'UTF8'))
  ) or not exists (
    select 1
    from auth.oauth_consents c
    where c.user_id = auth.uid()
      and c.client_id::text = auth.jwt() ->> 'client_id'
      and c.revoked_at is null
  ) then
    return false;
  end if;
  if not exists (
    select 1
    from private.ai_permission_accepts a
    where a.user_id = auth.uid()
      and a.client_id = auth.jwt() ->> 'client_id'
      and a.version = private.ai_permission_version()
  ) then
    raise exception 'A lista do que a IA pode consultar mudou. A pessoa precisa autorizar de novo.' using errcode = 'IA001';
  end if;
  return true;
end;
$$;
