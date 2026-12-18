-- Alinhavo · Fase 12.15 · Estender a tabela de medidas (decisão 2, caminho c).
--
-- Tamanhos novos (plus) pelo passo dos últimos tamanhos da própria confecção.
-- Nenhum desses números foi medido: `measurements.estimated` guarda isso, e a
-- marca segue para a grade, a Prova, o diário e a ficha técnica.
--   * Digitar um valor tira a marca (gatilho: vale para qualquer caminho).
--   * Confirmar sem mudar o valor: o app grava estimated = false.
-- O manequim salvo também lembra quais medidas eram estimativa.

alter table public.measurements add column estimated boolean not null default false;
grant insert (estimated), update (estimated) on public.measurements to authenticated;

create function private.tg_measurement_given()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.estimated := false;
  return new;
end;
$$;
revoke all on function private.tg_measurement_given() from public, anon, authenticated;
create trigger measurements_given before update of value_mm on public.measurements
  for each row execute function private.tg_measurement_given();

-- Medidas do manequim que eram estimativa quando ele foi salvo (chaves do
-- corpo, MEASUREMENT_KEYS). Os salvos antes desta migração não dizem.
alter table public.body_presets
  add column estimated text[] not null default '{}' check (cardinality(estimated) <= 15);
grant insert (estimated), update (estimated) on public.body_presets to authenticated;

-- O app faz a conta (lib/size-chart-extend.ts, no servidor, a partir do que
-- está no banco) e grava tudo de uma vez: tamanhos no fim da tabela e as
-- medidas marcadas. p_last_size_id é o último tamanho que a conta usou: se a
-- tabela mudou no meio do caminho, recusa.
-- p_sizes: [{ "label": "56", "values": { "cintura": 1120, … } }, …]
create function public.extend_size_chart(p_chart_id uuid, p_last_size_id uuid, p_sizes jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_chart public.size_charts;
  v_last public.sizes;
  v_item jsonb;
  v_label text;
  v_labels text[] := '{}';
  v_size uuid;
  v_position integer;
begin
  if auth.uid() is null then
    raise exception 'É preciso estar logado.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_chart from public.size_charts c where c.id = p_chart_id for update;
  if v_chart.id is null or not private.can_edit_patterns(v_chart.org_id) then
    raise exception 'Tabela não encontrada ou sem permissão para editar.' using errcode = 'insufficient_privilege';
  end if;
  if p_sizes is null or jsonb_typeof(p_sizes) <> 'array' or jsonb_array_length(p_sizes) not between 1 and 6 then
    raise exception 'Inclua de 1 a 6 tamanhos por vez.' using errcode = 'invalid_parameter_value';
  end if;

  select * into v_last from public.sizes s where s.size_chart_id = v_chart.id order by s.position desc, s.created_at desc limit 1;
  if v_last.id is distinct from p_last_size_id then
    raise exception 'A tabela mudou enquanto você estendia. Recarregue e confira.' using errcode = 'invalid_parameter_value';
  end if;
  v_position := v_last.position;

  for v_item in select value from jsonb_array_elements(p_sizes) loop
    v_label := btrim(coalesce(v_item ->> 'label', ''));
    if char_length(v_label) not between 1 and 20 or jsonb_typeof(v_item -> 'values') is distinct from 'object' then
      raise exception 'Tamanho inválido.' using errcode = 'invalid_parameter_value';
    end if;
    if exists (select 1 from public.sizes s where s.size_chart_id = v_chart.id and s.label = v_label) then
      raise exception 'O tamanho % já está na tabela.', v_label using errcode = 'invalid_parameter_value';
    end if;
    v_position := v_position + 1;
    insert into public.sizes (org_id, size_chart_id, label, position)
    values (v_chart.org_id, v_chart.id, v_label, v_position)
    returning id into v_size;
    insert into public.measurements (org_id, size_id, name, value_mm, estimated)
    select v_chart.org_id, v_size, m.key, m.value::numeric, true
    from jsonb_each_text(v_item -> 'values') as m;
    v_labels := v_labels || v_label;
  end loop;

  perform private.log_activity(v_chart.org_id, 'tabela_estendida', 'size_chart', v_chart.id,
    jsonb_build_object('nome', v_chart.name, 'tamanhos', to_jsonb(v_labels)));
  return cardinality(v_labels);
end;
$$;
revoke all on function public.extend_size_chart(uuid, uuid, jsonb) from public, anon;
grant execute on function public.extend_size_chart(uuid, uuid, jsonb) to authenticated;
