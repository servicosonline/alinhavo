-- A tela do convite já sabe para quem ele é: quem chega pelo link vê a organização, o papel e o próprio
-- e-mail, e só escolhe a senha (ou entra, se já tem conta).
--
-- Sem login. Quem prova que pode ver é o token do link (122 bits aleatórios): convite que não existe não
-- devolve linha, e o usado ou vencido só diz isso, sem e-mail nem organização. has_account não revela mais
-- que a tela de criar conta, que já responde "Esse e-mail já tem conta".
create function public.public_invite(p_token uuid)
returns table (state text, org_name text, email text, role public.org_role, has_account boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    v.state,
    case when v.state = 'aberto' then o.name end,
    case when v.state = 'aberto' then i.email end,
    case when v.state = 'aberto' then i.role end,
    case when v.state = 'aberto' then exists (select 1 from auth.users u where lower(u.email) = i.email) end
  from public.invites i
  join public.orgs o on o.id = i.org_id
  cross join lateral (
    select case
      when i.accepted_at is not null then 'usado'
      when i.expires_at < now() then 'vencido'
      else 'aberto'
    end as state
  ) v
  where i.token = p_token;
$$;

revoke all on function public.public_invite(uuid) from public;
grant execute on function public.public_invite(uuid) to anon, authenticated;
