-- Alinhavo · Fase 12.3 · Importar DXF-AAMA.
--
-- O molde importado de um DXF (Audaces, Lectra, outro CAD) vira um molde novo,
-- versão 1 com a origem `importacao` (que já existia em `pattern_origin`).
-- Recurso novo de plano `importar`, nos planos Modelista e Confecção (os mesmos
-- do Scan e do exportar). Até aqui a origem `importacao` não tinha trava.

create or replace function private.plan_allows(p_org_id uuid, p_feature text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case p_feature
    when 'moldes' then p.plan in ('modelista', 'estilista', 'confeccao')
    when 'equipe' then p.plan in ('modelista', 'estilista', 'confeccao')
    when 'aprovacao' then p.plan in ('modelista', 'estilista', 'confeccao')
    when 'scan' then p.plan in ('modelista', 'confeccao')
    when 'importar' then p.plan in ('modelista', 'confeccao')
    when 'colecao' then p.plan in ('estilista', 'confeccao')
    when 'encaixe' then p.plan = 'confeccao'
    when 'api' then p.plan = 'confeccao'
    when 'producao' then p.plan = 'confeccao'
    else false
  end
  from (select private.org_plan(p_org_id) as plan) p;
$$;

create or replace function private.require_plan(p_org_id uuid, p_feature text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.plan_allows(p_org_id, p_feature) then
    raise exception '%', case p_feature
      when 'moldes' then 'O plano Grátis guarda 1 molde. Para criar e editar mais, assine o plano Modelista ou o Confecção.'
      when 'equipe' then 'O plano Grátis é para 1 pessoa. Para chamar a equipe, assine o plano Modelista ou o Confecção.'
      when 'aprovacao' then 'A aprovação por link é do plano Modelista ou do Confecção.'
      when 'scan' then 'O Scan de molde de papel é do plano Modelista ou do Confecção.'
      when 'importar' then 'Importar DXF é do plano Modelista ou do Confecção.'
      when 'colecao' then 'Coleção, produtos e ficha técnica são do plano Confecção.'
      when 'encaixe' then 'O encaixe e a fila de riscos são do plano Confecção.'
      when 'api' then 'A API e os webhooks são do plano Confecção.'
      when 'producao' then 'O controle de facções e da produção é do plano Confecção.'
      else 'O plano desta organização não inclui este recurso.'
    end using errcode = 'program_limit_exceeded';
  end if;
end;
$$;

-- Versão nova: no Grátis, só no primeiro molde da organização; Scan e importação só nos planos que os têm.
create or replace function private.plan_check_pattern_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.origin = 'scan' then
    perform private.require_plan(new.org_id, 'scan');
  end if;
  if new.origin = 'importacao' then
    perform private.require_plan(new.org_id, 'importar');
  end if;
  if not private.plan_allows(new.org_id, 'moldes') and new.pattern_id is distinct from (
    select p.id from public.patterns p where p.org_id = new.org_id order by p.created_at, p.id limit 1
  ) then
    perform private.require_plan(new.org_id, 'moldes');
  end if;
  return new;
end;
$$;
