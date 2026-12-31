/**
 * Os valores em reais do produto e as fichas técnicas, lidos pelas funções do banco (Fase 18.5).
 *
 * As mesmas quatro situações de `lot-values.ts`: um número; não informado (`null`); oculto para quem não tem
 * "Ver valores" (quem chama nem lê); e falha na leitura (`"falhou"`). Linha que falta na resposta é falha, nunca
 * "não informado". Só as fichas são lidas por todo membro: sem o acesso elas chegam sem os valores, com `valuesHidden`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { TechPackData } from "@alinhavo/export/tech-pack";
import { readAll } from "./read-all";
import type { Database } from "./supabase/database.types";

type Db = SupabaseClient<Database>;
const EXACT = { count: "exact" } as const;

export type ProductValues = {
  product: { sewing_cents: number | null; laundry_cents: number | null; target_price_cents: number | null; cost_ceiling_cents: number | null };
  /** Os preços do tecido ligado; null sem tecido. */
  fabric: { price_cents: number | null; price_per_kg_cents: number | null } | null;
  collectionCeilingCents: number | null;
  minuteCostCents: number | null;
  /** Aviamento → preço unitário; use por `withPrices`. */
  trimPrices: ReadonlyMap<string, number | null>;
};

/** Tudo o que o custo da peça e a ficha usam em reais. Só para quem tem "Ver valores". */
export async function readProductValues(
  db: Db,
  orgId: string,
  p: { id: string; fabric_id: string | null; collection_id: string | null },
): Promise<ProductValues | "falhou"> {
  const [productRes, fabricRes, collectionRes, orgRes, trimRes] = await Promise.all([
    db.rpc("product_values", { p_org_id: orgId, p_ids: [p.id] }),
    p.fabric_id ? db.rpc("fabric_values", { p_org_id: orgId, p_ids: [p.fabric_id] }) : null,
    p.collection_id ? db.rpc("collection_values", { p_org_id: orgId, p_ids: [p.collection_id] }) : null,
    db.rpc("org_values", { p_org_id: orgId }),
    readAll(() => db.rpc("trim_values", { p_org_id: orgId, p_product_id: p.id }, EXACT)),
  ]);
  const product = productRes.data?.[0];
  const fabric = fabricRes?.data?.[0];
  const collection = collectionRes?.data?.[0];
  const org = orgRes.data?.[0];
  if (!product || !org || (fabricRes && !fabric) || (collectionRes && !collection) || trimRes.error) return "falhou";
  return {
    product: {
      sewing_cents: product.sewing_cents,
      laundry_cents: product.laundry_cents,
      target_price_cents: product.target_price_cents,
      cost_ceiling_cents: product.cost_ceiling_cents,
    },
    fabric: fabric ? { price_cents: fabric.price_cents, price_per_kg_cents: fabric.price_per_kg_cents } : null,
    collectionCeilingCents: collection?.cost_ceiling_cents ?? null,
    minuteCostCents: org.minute_cost_cents,
    trimPrices: new Map(trimRes.data.map((t) => [t.id, t.unit_price_cents])),
  };
}

/** Põe o preço em cada aviamento. Aviamento sem resposta da função é falha, nunca "sem preço". */
export function withPrices<T extends { id: string }>(
  trims: readonly T[],
  prices: ReadonlyMap<string, number | null>,
): (T & { unit_price_cents: number | null })[] | "falhou" {
  if (trims.some((t) => !prices.has(t.id))) return "falhou";
  return trims.map((t) => ({ ...t, unit_price_cents: prices.get(t.id)! }));
}

/**
 * Os preços de cada tecido pedido (Fase 18.5). Um tecido sem resposta é falha, nunca "sem preço". Só para quem tem
 * "Ver valores".
 */
export async function readFabricPrices(
  db: Db,
  orgId: string,
  ids: string[],
): Promise<ReadonlyMap<string, { price_cents: number | null; price_per_kg_cents: number | null }> | "falhou"> {
  if (ids.length === 0) return new Map();
  const { data, error } = await readAll(() => db.rpc("fabric_values", { p_org_id: orgId, p_ids: ids }, EXACT));
  if (error) return "falhou";
  const prices = new Map(data.map((f) => [f.id, { price_cents: f.price_cents, price_per_kg_cents: f.price_per_kg_cents }]));
  return ids.every((id) => prices.has(id)) ? prices : "falhou";
}

export type CollectionValues = {
  ceilingCents: number | null;
  /** Um por produto pedido. */
  products: ReadonlyMap<string, { target_price_cents: number | null; cost_ceiling_cents: number | null }>;
  /** O resumo da última ficha de cada produto; sem ficha, não aparece. */
  packs: ReadonlyMap<string, PackSummary["data"]>;
};

/** O teto da coleção, os preços e tetos dos produtos e as últimas fichas. Só para quem tem "Ver valores". */
export async function readCollectionValues(db: Db, orgId: string, collectionId: string, productIds: string[]): Promise<CollectionValues | "falhou"> {
  const [collectionRes, productRes, packRes] = await Promise.all([
    db.rpc("collection_values", { p_org_id: orgId, p_ids: [collectionId] }),
    readAll(() => db.rpc("product_values", { p_org_id: orgId, p_ids: productIds }, EXACT)),
    readAll(() => db.rpc("tech_pack_summaries", { p_org_id: orgId, p_product_ids: productIds }, EXACT)),
  ]);
  const collection = collectionRes.data?.[0];
  if (!collection || productRes.error || packRes.error) return "falhou";
  const products = new Map(productRes.data.map((p) => [p.id, { target_price_cents: p.target_price_cents, cost_ceiling_cents: p.cost_ceiling_cents }]));
  if (!productIds.every((id) => products.has(id))) return "falhou";
  return {
    ceilingCents: collection.cost_ceiling_cents,
    products,
    packs: new Map(packRes.data.map((t) => [t.product_id, t.data as unknown as PackSummary["data"]])),
  };
}

export type PackData = { data: TechPackData; valuesHidden: boolean };

/** As fichas pedidas, por id. */
export async function readTechPacks(db: Db, orgId: string, ids: string[]): Promise<ReadonlyMap<string, PackData> | "falhou"> {
  if (ids.length === 0) return new Map();
  const { data, error } = await db.rpc("tech_pack_data", { p_org_id: orgId, p_ids: ids });
  if (error || !data) return "falhou";
  const packs = new Map(data.map((t) => [t.id, { data: t.data as unknown as TechPackData, valuesHidden: t.values_hidden }]));
  return ids.every((id) => packs.has(id)) ? packs : "falhou";
}

/** O que o custo e a grade usam da ficha (sem o desenho, que é quase todo o peso dela). */
export type PackSummary = {
  number: number;
  data: Partial<Pick<TechPackData, "pattern" | "consumption" | "trims" | "operations" | "materialCentsBySize">>;
  valuesHidden: boolean;
};

/** O resumo da última ficha do produto; null sem ficha. */
export async function readLastPack(db: Db, orgId: string, productId: string): Promise<PackSummary | null | "falhou"> {
  const { data, error } = await db.rpc("tech_pack_summaries", { p_org_id: orgId, p_product_ids: [productId] });
  if (error || !data) return "falhou";
  const last = data[0];
  return last ? { number: last.number, data: last.data as unknown as PackSummary["data"], valuesHidden: last.values_hidden } : null;
}
