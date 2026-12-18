-- Alinhavo · Fase 10.5 · Vídeo 360° na prova virtual.
--
-- A rodada registrada na Prova 3D pode levar o vídeo 360° que a Prova já grava.
--
-- Regras:
--   * O vídeo fica num bucket próprio, privado, `provas-virtuais-video` (até 10 MB, só MP4 ou
--     WebM), no caminho `<org_id>/<product_id>/<fitting_id>/video.(mp4|webm)`. Bucket separado
--     para as capturas continuarem com o limite de 300 KB do `provas-virtuais`.
--   * O navegador envia direto, com a sessão de quem registra (a Server Action tem limite de
--     1 MB). Quem edita produtos envia e apaga; todo membro lê. A rodada tem que existir e ser
--     daquele produto e daquela organização.
--   * A rodada continua sem update: o vídeo só entra por attach_virtual_fitting_video, que
--     confere a permissão, o caminho e se o arquivo existe, e liga **uma vez** (rodada que já
--     tem vídeo não troca; apaga e registra de novo).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('provas-virtuais-video', 'provas-virtuais-video', false, 10485760, array['video/mp4', 'video/webm'])
on conflict (id) do nothing;

alter table public.product_virtual_fittings add column video_path text check (char_length(video_path) <= 200);

-- A rodada dona do caminho, se ele tem o formato certo e a rodada é daquele produto e daquela
-- organização; null se não.
create function private.virtual_fitting_of_video(p_name text)
returns public.product_virtual_fittings
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_parts text[] := string_to_array(p_name, '/');
  v_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_found public.product_virtual_fittings;
begin
  if array_length(v_parts, 1) is distinct from 4
    or v_parts[1] !~ v_uuid
    or v_parts[2] !~ v_uuid
    or v_parts[3] !~ v_uuid
    or v_parts[4] not in ('video.mp4', 'video.webm') then
    return null;
  end if;
  select * into v_found from public.product_virtual_fittings f
   where f.id = v_parts[3]::uuid and f.product_id = v_parts[2]::uuid and f.org_id = v_parts[1]::uuid;
  return v_found;
end;
$$;

create function private.can_edit_virtual_fitting_video(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select private.can_edit_products(f.org_id) from private.virtual_fitting_of_video(p_name) f where f.id is not null), false)
$$;

create function private.can_read_virtual_fitting_video(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select private.is_org_member(f.org_id) from private.virtual_fitting_of_video(p_name) f where f.id is not null), false)
$$;

revoke all on function private.virtual_fitting_of_video(text) from public, anon, authenticated;
revoke all on function private.can_edit_virtual_fitting_video(text) from public, anon;
revoke all on function private.can_read_virtual_fitting_video(text) from public, anon;
grant execute on function private.can_edit_virtual_fitting_video(text) to authenticated;
grant execute on function private.can_read_virtual_fitting_video(text) to authenticated;

create policy provas_virtuais_video_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'provas-virtuais-video' and private.can_edit_virtual_fitting_video(name));
create policy provas_virtuais_video_select on storage.objects for select to authenticated
  using (bucket_id = 'provas-virtuais-video' and private.can_read_virtual_fitting_video(name));
create policy provas_virtuais_video_delete on storage.objects for delete to authenticated
  using (bucket_id = 'provas-virtuais-video' and private.can_edit_virtual_fitting_video(name));

-- Depois de enviar o arquivo, liga o vídeo à rodada (uma vez).
create function public.attach_virtual_fitting_video(p_fitting_id uuid, p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_found public.product_virtual_fittings;
begin
  if auth.uid() is null then
    raise exception 'É preciso estar logado.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_found from public.product_virtual_fittings f where f.id = p_fitting_id for update;
  if v_found.id is null or not private.can_edit_products(v_found.org_id) then
    raise exception 'Prova virtual não encontrada ou sem permissão.' using errcode = 'insufficient_privilege';
  end if;
  if v_found.video_path is not null then
    raise exception 'Esta prova virtual já tem vídeo.' using errcode = 'invalid_parameter_value';
  end if;
  if p_path is null or p_path not in (
    v_found.org_id::text || '/' || v_found.product_id::text || '/' || v_found.id::text || '/video.mp4',
    v_found.org_id::text || '/' || v_found.product_id::text || '/' || v_found.id::text || '/video.webm'
  ) then
    raise exception 'Caminho do vídeo inválido.' using errcode = 'invalid_parameter_value';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'provas-virtuais-video' and o.name = p_path) then
    raise exception 'O vídeo não foi enviado.' using errcode = 'invalid_parameter_value';
  end if;
  update public.product_virtual_fittings set video_path = p_path where id = v_found.id;
end;
$$;

revoke all on function public.attach_virtual_fitting_video(uuid, text) from public, anon;
grant execute on function public.attach_virtual_fitting_video(uuid, text) to authenticated;
