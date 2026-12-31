-- Aceite dos Termos de Uso e da Política de Privacidade: quem, qual versão e quando.
-- A versão no ar mora no app (apps/web/src/content/legal-version.ts); aqui só fica o registro, que ninguém muda.

create table public.legal_acceptances (
  user_id uuid not null references auth.users (id) on delete cascade,
  -- O dia em que os textos passaram a valer.
  version text not null check (version ~ '^\d{4}-\d{2}-\d{2}$'),
  accepted_at timestamptz not null default now(),
  primary key (user_id, version)
);
alter table public.legal_acceptances enable row level security;
create policy "cada um le os seus aceites" on public.legal_acceptances
  for select to authenticated using (user_id = auth.uid());
revoke all on public.legal_acceptances from anon, authenticated;
grant select on public.legal_acceptances to authenticated;
select private.ai_guard('public.legal_acceptances', false);

-- Aceitar de novo a mesma versão não muda a data da primeira vez.
create function public.accept_legal(p_version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta para aceitar.' using errcode = 'insufficient_privilege';
  end if;
  insert into public.legal_acceptances (user_id, version) values (auth.uid(), p_version)
  on conflict (user_id, version) do nothing;
end;
$$;
revoke all on function public.accept_legal(text) from public, anon;
grant execute on function public.accept_legal(text) to authenticated;
