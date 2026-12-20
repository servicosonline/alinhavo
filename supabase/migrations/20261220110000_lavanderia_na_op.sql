-- Fase 13.9: etapa de lavanderia na OP.
--
--   * production_orders.stage ganha 'lavanderia', opcional, entre facção e acabamento. O tempo por etapa
--     e a atividade saem dos gatilhos que já existem.
--   * Só entra quem tem lavanderia: o produto com briefing ou custo de lavanderia
--     (private.product_has_laundry = productHasLaundry em lib/production.ts; mudou uma, mude a outra).
--     A OP que já passou por lá pode voltar, mesmo que o briefing saia depois.
--   * laundry_name, laundry_sent_on e laundry_due_on: para onde foi, quando saiu e quando deve voltar.
--     Ao entrar na etapa, a saída vazia vira o dia de Brasília. Ao voltar para antes da lavanderia, a saída
--     some: a peça não foi.

alter table public.production_orders drop constraint production_orders_stage_check;
alter table public.production_orders add constraint production_orders_stage_check
  check (stage in ('corte', 'costura', 'faccao', 'lavanderia', 'acabamento', 'pronto', 'cancelada'));

alter table public.production_orders
  add column laundry_name text
    constraint production_orders_laundry_name_check check (char_length(laundry_name) between 1 and 120),
  add column laundry_sent_on date,
  add column laundry_due_on date;

grant update (laundry_name, laundry_sent_on, laundry_due_on) on public.production_orders to authenticated;

create function private.product_has_laundry(p_product_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select coalesce(laundry_cents, 0) > 0 or coalesce(laundry_briefing, '') ~ '\S'
       from public.products where id = p_product_id),
    false);
$$;

create function private.tg_production_order_laundry()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entered boolean := new.stage = 'lavanderia';
  v_dates boolean := true;
begin
  new.laundry_name := nullif(btrim(new.laundry_name), '');
  if tg_op = 'UPDATE' then
    v_entered := v_entered and old.stage <> 'lavanderia';
    v_dates := new.laundry_sent_on is distinct from old.laundry_sent_on
      or new.laundry_due_on is distinct from old.laundry_due_on;
    if old.stage = 'lavanderia' and new.stage in ('corte', 'costura', 'faccao') then
      new.laundry_sent_on := null;
    end if;
  end if;
  -- Só as datas que a pessoa informou: a saída preenchida aqui embaixo não pode impedir a troca de etapa.
  if v_dates and new.laundry_due_on < new.laundry_sent_on then
    raise exception 'O retorno previsto da lavanderia não pode ser antes da saída.' using errcode = '22023';
  end if;
  if v_entered then
    if not private.product_has_laundry(new.product_id)
       and not exists (select 1 from public.production_order_events where order_id = new.id and stage = 'lavanderia') then
      raise exception 'Este produto não passa pela lavanderia: informe o briefing ou o custo de lavanderia na aba Materiais do produto.'
        using errcode = '22023';
    end if;
    new.laundry_sent_on := coalesce(new.laundry_sent_on, (now() at time zone 'America/Sao_Paulo')::date);
  end if;
  return new;
end;
$$;

revoke all on function private.product_has_laundry(uuid) from public, anon, authenticated;
revoke all on function private.tg_production_order_laundry() from public, anon, authenticated;

create trigger production_orders_lavanderia
  before insert or update on public.production_orders
  for each row execute function private.tg_production_order_laundry();
