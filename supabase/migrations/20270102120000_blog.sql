-- Sartelia · Blog (Fase 22.1): os artigos, os arquivos e as três chaves de cada um.
--
--   * publicado: quem tem o endereço abre. buscadores: entra na lista pública. ias: o robots.txt libera o artigo.
--     As três nascem desligadas, e as duas últimas só ligam com o artigo publicado: tirar do ar desliga as três, e
--     publicar de novo não devolve o artigo aos buscadores sem ninguém pedir.
--   * Ninguém lê a tabela direto, nem as linhas publicadas: uma política de leitura deixaria listar os artigos que
--     só abrem pelo endereço. Tudo passa pelas funções.
--   * Só o dono da plataforma escreve, envia arquivo e mexe nas chaves; o suporte vê.
--   * O endereço trava na primeira publicação e continua travado fora do ar.

create function private.blog_has_html(p_text text)
returns boolean
language sql
immutable
set search_path = ''
as $$ select coalesce(p_text, '') ~ '<[[:alpha:]/!?]' $$; -- "menos de <5 cm" passa

create table public.blog_posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (char_length(slug) <= 80 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (char_length(title) between 1 and 120 and title = btrim(title) and title !~ '[[:cntrl:]]'),
  summary text not null default '' check (char_length(summary) <= 300 and summary !~ '[[:cntrl:]]'),
  body text not null default '' check (char_length(body) <= 60000),
  author text not null default '' check (char_length(author) <= 80 and author !~ '[[:cntrl:]]'),
  -- Só com uma revisão de verdade.
  reviewed_by text check (char_length(reviewed_by) between 1 and 80 and reviewed_by !~ '[[:cntrl:]]'),
  -- Nos buckets blog-imagens e blog-arquivos: <id do artigo>/<uuid>.<ext>.
  cover_path text,
  -- O que aparece embaixo da capa; numa imagem feita por IA, o aviso.
  cover_caption text check (char_length(cover_caption) between 1 and 200 and cover_caption !~ '[[:cntrl:]]'),
  file_path text,
  -- O nome com que o arquivo é baixado.
  file_name text check (char_length(file_name) <= 100 and file_name ~ '^[A-Za-z0-9][A-Za-z0-9 ._-]*$'),
  published boolean not null default false,
  search_allowed boolean not null default false,
  ai_allowed boolean not null default false,
  created_at timestamptz not null default now(),
  -- A primeira publicação; não muda depois.
  published_at timestamptz,
  -- A última mudança de conteúdo; as chaves não contam.
  updated_at timestamptz not null default now(),
  constraint blog_posts_cover check (cover_path ~ ('^' || id::text || '/[0-9a-f-]{36}\.(webp|jpg|png)$')),
  constraint blog_posts_file check (file_path ~ ('^' || id::text || '/[0-9a-f-]{36}\.(xlsx|pdf)$')),
  constraint blog_posts_file_name check (
    (file_path is null) = (file_name is null) and lower(right(file_name, 5)) like '%.' || substring(file_path from '[a-z]+$')
  ),
  constraint blog_posts_no_html check (
    not (private.blog_has_html(title) or private.blog_has_html(summary) or private.blog_has_html(body)
      or private.blog_has_html(author) or private.blog_has_html(reviewed_by) or private.blog_has_html(cover_caption))
  ),
  constraint blog_posts_keys check (published or not (search_allowed or ai_allowed)),
  constraint blog_posts_complete check (not published or (btrim(summary) <> '' and btrim(body) <> '' and btrim(author) <> ''))
);

alter table public.blog_posts enable row level security;
revoke all on public.blog_posts from public, anon, authenticated;
select private.ai_guard('public.blog_posts', false);

create function private.tg_blog_post_prepare()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if old.published_at is not null and new.slug is distinct from old.slug then
      raise exception 'O endereço não muda depois da primeira publicação.' using errcode = '22023';
    end if;
    new.created_at := old.created_at;
    new.published_at := old.published_at;
    if (new.title, new.summary, new.body, new.author, new.reviewed_by, new.cover_path, new.cover_caption, new.file_path, new.file_name)
      is distinct from
      (old.title, old.summary, old.body, old.author, old.reviewed_by, old.cover_path, old.cover_caption, old.file_path, old.file_name)
    then
      new.updated_at := now();
    end if;
  end if;
  if new.published and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;
create trigger blog_posts_prepare before insert or update on public.blog_posts
  for each row execute function private.tg_blog_post_prepare();

revoke all on function private.blog_has_html(text) from public, anon, authenticated;
revoke all on function private.tg_blog_post_prepare() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Leitura pública
-- ---------------------------------------------------------------------------

-- Um artigo pelo endereço. Rascunho e endereço que não existe dão a mesma resposta: nenhuma linha.
create function public.blog_post(p_slug text)
returns table (
  slug text, title text, summary text, body text, author text, reviewed_by text,
  cover_path text, cover_caption text, file_path text, file_name text,
  search_allowed boolean, ai_allowed boolean, published_at timestamptz, updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.slug, p.title, p.summary, p.body, p.author, p.reviewed_by,
    p.cover_path, p.cover_caption, p.file_path, p.file_name,
    p.search_allowed, p.ai_allowed, p.published_at, greatest(p.updated_at, p.published_at)
  from public.blog_posts p
  where p.slug = p_slug and p.published and private.app_login()
$$;

-- A lista do blog e do sitemap: só os liberados para buscadores.
create function public.blog_posts_listed()
returns table (slug text, title text, summary text, author text, cover_path text, cover_caption text, published_at timestamptz, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select p.slug, p.title, p.summary, p.author, p.cover_path, p.cover_caption, p.published_at, greatest(p.updated_at, p.published_at)
  from public.blog_posts p
  where p.published and p.search_allowed and private.app_login()
  order by p.published_at desc, p.slug
$$;

-- Os endereços que o robots.txt libera para as IAs.
create function public.blog_ai_slugs()
returns table (slug text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.slug from public.blog_posts p
  where p.published and p.ai_allowed and private.app_login()
  order by p.slug
$$;

revoke all on function public.blog_post(text) from public;
revoke all on function public.blog_posts_listed() from public;
revoke all on function public.blog_ai_slugs() from public;
grant execute on function public.blog_post(text) to anon, authenticated;
grant execute on function public.blog_posts_listed() to anon, authenticated;
grant execute on function public.blog_ai_slugs() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Superadmin
-- ---------------------------------------------------------------------------

create function public.platform_blog_posts()
returns table (
  id uuid, slug text, title text, published boolean, search_allowed boolean, ai_allowed boolean,
  created_at timestamptz, published_at timestamptz, updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform();
  return query
  select p.id, p.slug, p.title, p.published, p.search_allowed, p.ai_allowed, p.created_at, p.published_at, p.updated_at
  from public.blog_posts p order by p.created_at desc, p.id;
end;
$$;

create function public.platform_blog_post(p_id uuid)
returns setof public.blog_posts
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform();
  return query select p.* from public.blog_posts p where p.id = p_id;
end;
$$;

-- Cria (p_id null) ou edita um artigo. Não mexe nas chaves. Capa e arquivo só depois de enviados, então o artigo
-- novo é criado sem eles.
create function public.platform_save_blog_post(
  p_id uuid, p_slug text, p_title text, p_summary text, p_body text, p_author text, p_reviewed_by text default null,
  p_cover_path text default null, p_cover_caption text default null, p_file_path text default null, p_file_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.blog_posts;
  v_constraint text;
begin
  perform private.require_platform(true);
  v.slug := btrim(coalesce(p_slug, ''));
  v.title := btrim(coalesce(p_title, ''));
  v.summary := btrim(coalesce(p_summary, ''));
  v.body := coalesce(p_body, '');
  v.author := btrim(coalesce(p_author, ''));
  v.reviewed_by := nullif(btrim(coalesce(p_reviewed_by, '')), '');
  v.cover_path := nullif(p_cover_path, '');
  v.cover_caption := nullif(btrim(coalesce(p_cover_caption, '')), '');
  v.file_path := nullif(p_file_path, '');
  v.file_name := nullif(btrim(coalesce(p_file_name, '')), '');

  if v.cover_path is not null and not exists (select 1 from storage.objects o where o.bucket_id = 'blog-imagens' and o.name = v.cover_path) then
    raise exception 'A capa não foi enviada.' using errcode = '22023';
  end if;
  if v.file_path is not null and not exists (select 1 from storage.objects o where o.bucket_id = 'blog-arquivos' and o.name = v.file_path) then
    raise exception 'O arquivo não foi enviado.' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.blog_posts (slug, title, summary, body, author, reviewed_by, cover_path, cover_caption, file_path, file_name)
    values (v.slug, v.title, v.summary, v.body, v.author, v.reviewed_by, v.cover_path, v.cover_caption, v.file_path, v.file_name)
    returning id into v.id;
  else
    update public.blog_posts p set
      slug = v.slug, title = v.title, summary = v.summary, body = v.body, author = v.author, reviewed_by = v.reviewed_by,
      cover_path = v.cover_path, cover_caption = v.cover_caption, file_path = v.file_path, file_name = v.file_name
    where p.id = p_id
    returning p.id into v.id;
    if v.id is null then
      raise exception 'Artigo não encontrado.' using errcode = '22023';
    end if;
  end if;
  perform private.platform_log('artigo_salvo', null, null, jsonb_build_object('artigo', v.id, 'titulo', left(v.title, 80)));
  return v.id;
exception
  when unique_violation then
    raise exception 'Já existe um artigo com esse endereço.' using errcode = '22023';
  when check_violation then
    get stacked diagnostics v_constraint = constraint_name;
    raise exception '%', case v_constraint
      when 'blog_posts_slug_check' then 'O endereço usa só letras minúsculas sem acento, números e hífen, até 80 caracteres.'
      when 'blog_posts_title_check' then 'O título precisa ter de 1 a 120 letras, numa linha só.'
      when 'blog_posts_summary_check' then 'O resumo pode ter até 300 letras, numa linha só.'
      when 'blog_posts_body_check' then 'O texto pode ter até 60.000 letras.'
      when 'blog_posts_author_check' then 'O nome de quem assina pode ter até 80 letras, numa linha só.'
      when 'blog_posts_reviewed_by_check' then 'O nome de quem revisou pode ter até 80 letras, numa linha só.'
      when 'blog_posts_cover_caption_check' then 'A legenda da capa pode ter até 200 letras, numa linha só.'
      when 'blog_posts_cover' then 'Esta capa não é deste artigo.'
      when 'blog_posts_file' then 'Este arquivo não é deste artigo.'
      when 'blog_posts_file_name_check' then 'O nome do arquivo usa letras sem acento, números, espaço, ponto e hífen, até 100 caracteres.'
      when 'blog_posts_file_name' then 'O arquivo precisa de um nome com a mesma terminação dele (.xlsx ou .pdf).'
      when 'blog_posts_no_html' then 'O artigo não aceita código HTML. Tire os trechos que começam com "<" seguido de letra.'
      when 'blog_posts_complete' then 'Um artigo no ar precisa de resumo, texto e quem assina.'
      else 'Não foi possível salvar o artigo.'
    end using errcode = '22023';
end;
$$;

-- Liga ou desliga uma chave. Uma por vez: a tela aberta há tempo não devolve as outras ao que eram.
create function public.platform_set_blog_key(p_id uuid, p_key text, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.blog_posts;
  v_new public.blog_posts;
begin
  perform private.require_platform(true);
  if p_on is null or p_key is null or p_key not in ('publicado', 'buscadores', 'ias') then
    raise exception 'Chave desconhecida.' using errcode = '22023';
  end if;
  select * into v_old from public.blog_posts p where p.id = p_id for update;
  if v_old.id is null then
    raise exception 'Artigo não encontrado.' using errcode = '22023';
  end if;
  v_new := v_old;
  if p_key = 'publicado' then
    if p_on and (btrim(v_old.summary) = '' or btrim(v_old.body) = '' or btrim(v_old.author) = '') then
      raise exception 'Para publicar, preencha o resumo, o texto e quem assina.' using errcode = '22023';
    end if;
    v_new.published := p_on;
    v_new.search_allowed := p_on and v_old.search_allowed;
    v_new.ai_allowed := p_on and v_old.ai_allowed;
  elsif p_on and not v_old.published then
    raise exception 'Publique o artigo antes de liberar para buscadores ou IAs.' using errcode = '22023';
  elsif p_key = 'buscadores' then
    v_new.search_allowed := p_on;
  else
    v_new.ai_allowed := p_on;
  end if;

  update public.blog_posts p set published = v_new.published, search_allowed = v_new.search_allowed, ai_allowed = v_new.ai_allowed
  where p.id = p_id;
  -- Uma linha por chave que mudou de verdade: tirar do ar pode desligar as três.
  perform private.platform_log('artigo_chave', null, null,
    jsonb_build_object('artigo', p_id, 'titulo', left(v_old.title, 80), 'chave', k.name, 'ligada', k.is_on))
  from (values
    ('publicado', v_old.published, v_new.published),
    ('buscadores', v_old.search_allowed, v_new.search_allowed),
    ('ias', v_old.ai_allowed, v_new.ai_allowed)
  ) as k (name, was_on, is_on)
  where k.was_on <> k.is_on;
end;
$$;

-- Só o que nunca foi ao ar: um endereço já enviado a alguém não some, sai do ar pela chave. Os arquivos saem depois,
-- pela API do Storage (pasta com o id do artigo nos dois buckets).
create function public.platform_delete_blog_post(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
begin
  perform private.require_platform(true);
  delete from public.blog_posts p where p.id = p_id and p.published_at is null returning p.title into v_title;
  if v_title is null then
    raise exception 'Só dá para apagar um rascunho que nunca foi publicado.' using errcode = '22023';
  end if;
  perform private.platform_log('artigo_apagado', null, null, jsonb_build_object('artigo', p_id, 'titulo', left(v_title, 80)));
end;
$$;

revoke all on function public.platform_blog_posts() from public, anon;
revoke all on function public.platform_blog_post(uuid) from public, anon;
revoke all on function public.platform_save_blog_post(uuid, text, text, text, text, text, text, text, text, text, text) from public, anon;
revoke all on function public.platform_set_blog_key(uuid, text, boolean) from public, anon;
revoke all on function public.platform_delete_blog_post(uuid) from public, anon;
grant execute on function public.platform_blog_posts() to authenticated;
grant execute on function public.platform_blog_post(uuid) to authenticated;
grant execute on function public.platform_save_blog_post(uuid, text, text, text, text, text, text, text, text, text, text) to authenticated;
grant execute on function public.platform_set_blog_key(uuid, text, boolean) to authenticated;
grant execute on function public.platform_delete_blog_post(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Arquivos
-- ---------------------------------------------------------------------------

-- Privados: num bucket público, a capa e a planilha de um rascunho abririam para quem tivesse o endereço.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('blog-imagens', 'blog-imagens', false, 1048576, array['image/webp', 'image/jpeg', 'image/png']),
  ('blog-arquivos', 'blog-arquivos', false, 5242880, array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/pdf']);

-- Algum artigo usa o arquivo (capa, arquivo para baixar ou imagem citada no texto)? O que foi enviado e ainda não
-- entrou no artigo não conta, mesmo na pasta de um artigo no ar.
create function private.blog_file_used(p_bucket text, p_name text, p_published boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blog_posts p
    where (p.published or not p_published)
      and split_part(p_name, '/', 1) = p.id::text
      and case p_bucket
        when 'blog-arquivos' then p.file_path = p_name
        when 'blog-imagens' then p.cover_path = p_name
          or (p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg|png)$' and strpos(p.body, p_name) > 0)
      end
  )
$$;

-- O visitante pode abrir este arquivo? Só de artigo no ar, e só baixando um arquivo de nome já conhecido: o Storage
-- informa o pedido em request.method e request.path. Sem isso, a mesma política deixaria listar o bucket (e achar os
-- artigos fora da lista) e assinar um endereço que continuaria valendo depois de o artigo sair do ar.
create function private.blog_file_open(p_bucket text, p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(current_setting('request.method', true) in ('GET', 'HEAD'), false)
    and coalesce(strpos(current_setting('request.path', true), p_name) > 0, false)
    and private.blog_file_used(p_bucket, p_name, true)
$$;

-- O dono pode enviar com este nome? A pasta é de um artigo que existe.
create function private.can_upload_blog_file(p_bucket text, p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.platform_role() = 'dono', false)
    and p_name ~ case p_bucket
      when 'blog-imagens' then '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg|png)$'
      else '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(xlsx|pdf)$'
    end
    and exists (select 1 from public.blog_posts p where p.id::text = split_part(p_name, '/', 1))
$$;

-- Apagar só o que nenhum artigo usa.
create function private.can_delete_blog_file(p_bucket text, p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select coalesce(private.platform_role() = 'dono', false) and not private.blog_file_used(p_bucket, p_name, false) $$;

revoke all on function private.blog_file_used(text, text, boolean) from public, anon, authenticated;
revoke all on function private.blog_file_open(text, text) from public;
revoke all on function private.can_upload_blog_file(text, text) from public, anon;
revoke all on function private.can_delete_blog_file(text, text) from public, anon;
grant execute on function private.blog_file_open(text, text) to anon, authenticated;
grant execute on function private.can_upload_blog_file(text, text) to authenticated;
grant execute on function private.can_delete_blog_file(text, text) to authenticated;

create policy blog_public_select on storage.objects for select to anon, authenticated
  using (bucket_id in ('blog-imagens', 'blog-arquivos') and private.blog_file_open(bucket_id, name));
create policy blog_platform_select on storage.objects for select to authenticated
  using (bucket_id in ('blog-imagens', 'blog-arquivos') and private.is_platform_admin());
create policy blog_insert on storage.objects for insert to authenticated
  with check (bucket_id in ('blog-imagens', 'blog-arquivos') and private.can_upload_blog_file(bucket_id, name));
create policy blog_delete on storage.objects for delete to authenticated
  using (bucket_id in ('blog-imagens', 'blog-arquivos') and private.can_delete_blog_file(bucket_id, name));
