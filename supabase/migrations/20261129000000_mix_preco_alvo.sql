-- Fase 8.2 · Mix (pirâmide básico / elaborado / fashion), preço-alvo e teto de custo na coleção e no produto.
-- Quem define é a estilista, no app (decisão do Paulo em 28/11/2026).

-- 1. Coleção: meta da pirâmide de mix (% que somam 100 quando os 3 estão preenchidos) e teto de custo industrial por peça.
alter table public.collections
  add column mix_basic_pct smallint,
  add column mix_elaborate_pct smallint,
  add column mix_fashion_pct smallint,
  add column cost_ceiling_cents integer;

alter table public.collections
  add constraint collections_mix_basic_range check (mix_basic_pct is null or (mix_basic_pct >= 0 and mix_basic_pct <= 100)),
  add constraint collections_mix_elaborate_range check (mix_elaborate_pct is null or (mix_elaborate_pct >= 0 and mix_elaborate_pct <= 100)),
  add constraint collections_mix_fashion_range check (mix_fashion_pct is null or (mix_fashion_pct >= 0 and mix_fashion_pct <= 100)),
  add constraint collections_mix_sum_check check (
    (mix_basic_pct is null and mix_elaborate_pct is null and mix_fashion_pct is null)
    or (mix_basic_pct is not null and mix_elaborate_pct is not null and mix_fashion_pct is not null and mix_basic_pct + mix_elaborate_pct + mix_fashion_pct = 100)
  ),
  add constraint collections_cost_ceiling_nonneg check (cost_ceiling_cents is null or cost_ceiling_cents >= 0);

-- 2. Produto: categoria na pirâmide (basico | elaborado | fashion), preço-alvo de venda e teto de custo próprio (opcional; quando nulo, vale o teto da coleção).
alter table public.products
  add column mix_tier text,
  add column target_price_cents integer,
  add column cost_ceiling_cents integer;

alter table public.products
  add constraint products_mix_tier_check check (mix_tier is null or mix_tier in ('basico', 'elaborado', 'fashion')),
  add constraint products_target_price_nonneg check (target_price_cents is null or target_price_cents >= 0),
  add constraint products_cost_ceiling_nonneg check (cost_ceiling_cents is null or cost_ceiling_cents >= 0);

grant insert (mix_basic_pct, mix_elaborate_pct, mix_fashion_pct, cost_ceiling_cents) on public.collections to authenticated;
grant update (mix_basic_pct, mix_elaborate_pct, mix_fashion_pct, cost_ceiling_cents) on public.collections to authenticated;

grant insert (mix_tier, target_price_cents, cost_ceiling_cents) on public.products to authenticated;
grant update (mix_tier, target_price_cents, cost_ceiling_cents) on public.products to authenticated;
