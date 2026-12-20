-- ===========================================================================
-- Fase 13.8 · Retorno da facção por tamanho
--
-- 1. `declared_by_size` (o que a facção informa) e `returned_by_size` (o que a
--    confecção conferiu): { "M": { "first": 38, "second": 2, "lost": 0 } }.
--    Vazio (null) = retorno só com os totais, como nos romaneios de antes.
-- 2. Os totais continuam sendo a conta do saldo. Com o retorno por tamanho, o
--    banco os soma; total gravado sem os tamanhos apaga a divisão antiga, para
--    os dois nunca se contradizerem.
-- 3. Limites por tamanho: a facção informa até o que confirmou ter recebido (sem
--    confirmação, até o enviado); a confecção confere até o maior dos dois,
--    porque a contagem dela é a que vale.
-- ===========================================================================

alter table public.product_subcontract_lots
  add column declared_by_size jsonb check (declared_by_size is null or (jsonb_typeof(declared_by_size) = 'object' and pg_column_size(declared_by_size) < 8000)),
  add column returned_by_size jsonb check (returned_by_size is null or (jsonb_typeof(returned_by_size) = 'object' and pg_column_size(returned_by_size) < 8000));

-- Só o conferido é da confecção; o declarado continua só pela função do link.
grant update (returned_by_size) on public.product_subcontract_lots to authenticated;

-- ---------------------------------------------------------------------------
-- Leitura e limites (a mesma para os dois lados)
-- ---------------------------------------------------------------------------

-- Devolve o retorno limpo: só tamanhos da remessa com alguma peça, sempre com os três números.
-- `p_received_is_limit`: a facção não devolve mais do que confirmou ter recebido.
create function private.clean_size_return(p_raw jsonb, p_sent jsonb, p_received jsonb, p_received_is_limit boolean)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_size text;
  v_row jsonb;
  v_field text;
  v_val jsonb;
  v_item jsonb;
  v_sum numeric;
  v_sent numeric;
  v_limit numeric;
  v_out jsonb := '{}'::jsonb;
begin
  if p_raw is null or jsonb_typeof(p_raw) <> 'object' then
    raise exception 'Informe o retorno de cada tamanho.' using errcode = '22023';
  end if;
  for v_size, v_row in select key, value from jsonb_each(p_raw) loop
    if not (p_sent ? v_size) then
      raise exception 'O tamanho % não está nesta remessa.', v_size using errcode = '22023';
    end if;
    if jsonb_typeof(v_row) <> 'object' then
      raise exception 'Informe 1ª, 2ª e extravio do tamanho %.', v_size using errcode = '22023';
    end if;
    v_item := '{}'::jsonb;
    v_sum := 0;
    foreach v_field in array array['first', 'second', 'lost'] loop
      v_val := coalesce(v_row -> v_field, '0'::jsonb);
      if jsonb_typeof(v_val) <> 'number' then
        raise exception 'As quantidades do tamanho % precisam ser números inteiros de 0 a 100 000.', v_size using errcode = '22023';
      end if;
      if (v_val::text)::numeric <> trunc((v_val::text)::numeric) or (v_val::text)::numeric not between 0 and 100000 then
        raise exception 'As quantidades do tamanho % precisam ser números inteiros de 0 a 100 000.', v_size using errcode = '22023';
      end if;
      v_item := v_item || jsonb_build_object(v_field, (v_val::text)::numeric::integer);
      v_sum := v_sum + (v_val::text)::numeric;
    end loop;
    v_sent := coalesce((p_sent ->> v_size)::numeric, 0);
    v_limit := case
      when p_received is null then v_sent
      when p_received_is_limit then coalesce((p_received ->> v_size)::numeric, v_sent)
      else greatest(v_sent, coalesce((p_received ->> v_size)::numeric, v_sent)) end;
    if v_sum > v_limit then
      if p_received is not null and p_received_is_limit then
        raise exception 'No tamanho %, o retorno (%) passa das % peças que você confirmou ter recebido. Se chegou mais, corrija o recebimento antes.',
          v_size, v_sum, v_limit using errcode = '22023';
      end if;
      raise exception 'No tamanho %, o retorno (%) passa das % peças enviadas.', v_size, v_sum, v_limit using errcode = '22023';
    end if;
    if v_sum > 0 then
      v_out := v_out || jsonb_build_object(v_size, v_item);
    end if;
  end loop;
  return v_out;
end;
$$;

create function private.size_return_total(p_sizes jsonb, p_field text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select coalesce(sum((value ->> p_field)::integer), 0)::integer from jsonb_each(p_sizes);
$$;

revoke all on function private.clean_size_return(jsonb, jsonb, jsonb, boolean) from public, anon, authenticated;
revoke all on function private.size_return_total(jsonb, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- A conferência da confecção
-- ---------------------------------------------------------------------------

create function private.tg_subcontract_lot_return_sizes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.returned_by_size is null then
    return new;
  end if;
  -- Total novo sem os tamanhos: a divisão antiga não vale mais.
  if tg_op = 'UPDATE' and new.returned_by_size is not distinct from old.returned_by_size
    and (new.returned_first_qty, new.returned_second_qty, new.lost_qty)
        is distinct from (old.returned_first_qty, old.returned_second_qty, old.lost_qty) then
    new.returned_by_size := null;
    return new;
  end if;
  new.returned_by_size := private.clean_size_return(new.returned_by_size, new.sent_quantities, new.received_quantities, false);
  new.returned_first_qty := private.size_return_total(new.returned_by_size, 'first');
  new.returned_second_qty := private.size_return_total(new.returned_by_size, 'second');
  new.lost_qty := private.size_return_total(new.returned_by_size, 'lost');
  return new;
end;
$$;

revoke all on function private.tg_subcontract_lot_return_sizes() from public, anon, authenticated;

create trigger product_subcontract_lots_return_sizes
  before insert or update of returned_by_size, returned_first_qty, returned_second_qty, lost_qty on public.product_subcontract_lots
  for each row execute function private.tg_subcontract_lot_return_sizes();

-- Conferir por tamanho também marca a conferência ("update of" olha as colunas do comando, não as do gatilho).
drop trigger product_subcontract_lots_checked on public.product_subcontract_lots;
create trigger product_subcontract_lots_checked
  before update of returned_by_size, returned_first_qty, returned_second_qty, lost_qty, status on public.product_subcontract_lots
  for each row execute function private.tg_subcontract_lot_checked();

-- ---------------------------------------------------------------------------
-- O link da facção
-- ---------------------------------------------------------------------------

-- A mesma resposta da 11.9, com as duas divisões por tamanho.
create or replace function public.public_contractor(p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.contractor_links;
  v_out jsonb;
begin
  v_link := private.contractor_link_for(p_token);
  if v_link.id is null then
    return null;
  end if;
  update public.contractor_links set last_opened_at = now(), open_count = open_count + 1 where id = v_link.id;
  select jsonb_build_object(
    'org_name', o.name,
    'contractor_name', c.name,
    'second_quality_pct', c.second_quality_pct,
    'lots', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id,
        'number', l.number,
        'product_name', p.name,
        'product_reference', p.reference,
        'colorway_name', l.colorway_name,
        'sent_on', l.sent_on,
        'due_on', l.due_on,
        'status', l.status,
        'rate_cents', l.rate_cents,
        'second_quality_pct', l.second_quality_pct,
        'sent_quantities', l.sent_quantities,
        'seam_notes', l.seam_notes,
        'received_at', l.received_at,
        'received_quantities', l.received_quantities,
        'declared_first_qty', l.declared_first_qty,
        'declared_second_qty', l.declared_second_qty,
        'declared_lost_qty', l.declared_lost_qty,
        'declared_by_size', l.declared_by_size,
        'declared_at', l.declared_at,
        'returned_first_qty', l.returned_first_qty,
        'returned_second_qty', l.returned_second_qty,
        'lost_qty', l.lost_qty,
        'returned_by_size', l.returned_by_size,
        'return_checked_at', l.return_checked_at
      ) order by l.sent_on desc, l.number desc)
      from public.product_subcontract_lots l
      join public.products p on p.id = l.product_id and p.org_id = l.org_id
      where l.org_id = v_link.org_id and l.contractor_id = v_link.contractor_id
        and l.status <> 'cancelado'
        and (l.status <> 'concluido' or coalesce(l.returned_on, l.sent_on) >= current_date - 60)
    ), '[]'::jsonb)
  ) into v_out
  from public.orgs o, public.contractors c
  where o.id = v_link.org_id and c.id = v_link.contractor_id;
  return v_out;
end;
$$;

-- Informar o retorno: totais até agora, por tamanho (`p_sizes`) ou, nos romaneios de antes, só os totais.
-- A assinatura ganha os tamanhos: a antiga sai, para não haver duas com o mesmo nome.
drop function public.contractor_report_return(uuid, uuid, integer, integer, integer, text);

create function public.contractor_report_return(
  p_token uuid,
  p_lot_id uuid,
  p_first integer default null,
  p_second integer default null,
  p_lost integer default null,
  p_notes text default null,
  p_sizes jsonb default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lot public.product_subcontract_lots;
  v_sizes jsonb;
  v_first integer := p_first;
  v_second integer := p_second;
  v_lost integer := p_lost;
  v_limit bigint;
  v_notes text := nullif(left(btrim(coalesce(p_notes, '')), 600), '');
begin
  v_lot := private.contractor_lot_for(p_token, p_lot_id);
  if p_sizes is not null then
    v_sizes := private.clean_size_return(p_sizes, v_lot.sent_quantities, v_lot.received_quantities, true);
    v_first := private.size_return_total(v_sizes, 'first');
    v_second := private.size_return_total(v_sizes, 'second');
    v_lost := private.size_return_total(v_sizes, 'lost');
  end if;
  if v_first is null or v_second is null or v_lost is null or v_first < 0 or v_second < 0 or v_lost < 0 then
    raise exception 'Informe 1ª, 2ª e extravio (0 quando não houver).' using errcode = '22023';
  end if;
  select coalesce(sum((value::text)::numeric), 0)::bigint into v_limit
    from jsonb_each(coalesce(v_lot.received_quantities, v_lot.sent_quantities));
  if v_first::bigint + v_second + v_lost > v_limit then
    raise exception 'O retorno (%) passa das % peças %.', v_first::bigint + v_second + v_lost, v_limit,
      case when v_lot.received_quantities is null then 'enviadas' else 'recebidas' end using errcode = '22023';
  end if;
  if v_first + v_second + v_lost = 0 then
    raise exception 'Informe pelo menos uma peça de volta (ou o extravio).' using errcode = '22023';
  end if;

  -- Mesmos números, nos mesmos tamanhos: só a observação muda (o retorno não volta a ficar a conferir).
  if v_lot.declared_at is not null and v_lot.declared_first_qty = v_first
     and v_lot.declared_second_qty = v_second and v_lot.declared_lost_qty = v_lost
     and v_lot.declared_by_size is not distinct from v_sizes then
    update public.product_subcontract_lots set declared_notes = v_notes where id = v_lot.id;
  else
    update public.product_subcontract_lots
      set declared_first_qty = v_first, declared_second_qty = v_second, declared_lost_qty = v_lost,
          declared_by_size = v_sizes, declared_notes = v_notes, declared_at = now()
      where id = v_lot.id;
    perform private.log_activity(v_lot.org_id, 'faccao_informou_retorno', 'contractor', v_lot.contractor_id,
      jsonb_build_object('remessa', v_lot.number));
    perform private.notify_org_managers(v_lot.org_id, 'Retorno da facção a conferir',
      v_lot.contractor_name || ' · romaneio nº ' || v_lot.number || ': ' || v_first || ' de 1ª, ' || v_second
        || ' de 2ª, ' || v_lost || ' extraviada(s).',
      '/painel/' || v_lot.org_id || '/faccoes/' || v_lot.contractor_id);
  end if;
end;
$$;

revoke all on function public.contractor_report_return(uuid, uuid, integer, integer, integer, text, jsonb) from public;
grant execute on function public.contractor_report_return(uuid, uuid, integer, integer, integer, text, jsonb) to anon, authenticated;
