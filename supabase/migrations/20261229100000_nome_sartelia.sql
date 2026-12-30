-- Sartelia · Troca de nome (docs/23): as duas mensagens do banco que diziam o nome antigo. Só o texto muda.

create or replace function public.send_test_webhook(p_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ep public.webhook_endpoints := private.own_webhook_endpoint(p_id);
  v_id uuid;
begin
  insert into public.webhook_deliveries (org_id, endpoint_id, event, payload)
  values (v_ep.org_id, v_ep.id, 'teste', jsonb_build_object('mensagem', 'Teste do webhook da Sartelia.'))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.platform_add_admin(p_email text, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  perform private.require_platform(true);
  if p_role not in ('dono', 'suporte') then
    raise exception 'Papel inválido.' using errcode = 'invalid_parameter_value';
  end if;
  select u.id into v_user from auth.users u where lower(u.email) = lower(btrim(p_email));
  if v_user is null then
    raise exception 'Essa pessoa ainda não tem conta na Sartelia. Peça para ela criar a conta antes.' using errcode = 'invalid_parameter_value';
  end if;
  insert into public.platform_admins (user_id, role) values (v_user, p_role)
  on conflict (user_id) do update set role = excluded.role;
  perform private.platform_log('admin_adicionado', null, v_user, jsonb_build_object('papel', p_role));
end;
$$;
