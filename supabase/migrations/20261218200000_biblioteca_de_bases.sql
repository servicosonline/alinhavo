-- Alinhavo · Fase 12.13 · Biblioteca de bases (decisão 5: a marca fica no molde).
--
-- Um molde marcado como base aparece no "Começar de" ao criar outro molde.
-- Quem edita moldes marca e desmarca (a política patterns_update já diz quem).
-- Marcar é dos planos com mais de um molde: no Grátis não há o que começar dela.

alter table public.patterns add column is_base boolean not null default false;

grant update (is_base) on public.patterns to authenticated;

create index patterns_is_base_idx on public.patterns (org_id) where is_base;

create function private.plan_check_pattern_base()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_base and not old.is_base then
    perform private.require_plan(new.org_id, 'moldes');
  end if;
  return new;
end;
$$;
revoke all on function private.plan_check_pattern_base() from public, anon, authenticated;
create trigger patterns_base_plano before update of is_base on public.patterns
  for each row execute function private.plan_check_pattern_base();

-- Registro de atividade.
create function private.tg_pattern_base()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_base is distinct from old.is_base then
    perform private.log_activity(new.org_id, case when new.is_base then 'molde_base' else 'molde_base_desfeita' end,
      'pattern', new.id, jsonb_build_object('nome', new.name));
  end if;
  return null;
end;
$$;
revoke all on function private.tg_pattern_base() from public, anon, authenticated;
create trigger patterns_base_activity after update of is_base on public.patterns
  for each row execute function private.tg_pattern_base();
