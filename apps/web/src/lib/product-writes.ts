/**
 * O que os formulários de Materiais gravam (Fase 18.5). Puro.
 *
 * Coluna de valor só entra se a pessoa vê valores **e** o campo veio no formulário: o banco recusa a coluna de quem não
 * vê, até com o mesmo valor, e um formulário aberto sem o campo não pode apagar o que está gravado. Campo de valor
 * enviado por quem não vê valores é recusado, nunca ignorado em silêncio.
 */
import { readOperationalSequence, type OperationalStep } from "@alinhavo/export/tech-pack";
import { isProductMixTier, type ProductMixTier } from "./collection";
import { noAccessText } from "./member-access";
import { parseMoneyToCents, parseQuantity } from "./money";
import type { TrimUnit } from "./supabase/database.types";

type Read<T> = { error: string } | { values: T };

const UNITS: TrimUnit[] = ["un", "par", "m", "cm"];

/** Os campos de valor de um formulário: só os que vieram. */
export function moneyFields<K extends string>(form: FormData, seeValues: boolean, fields: { field: string; column: K; invalid: string }[]): Read<Partial<Record<K, number | null>>> {
  const sent = fields.filter((f) => form.has(f.field));
  if (sent.length > 0 && !seeValues) return { error: noAccessText("valores") };
  const values: Partial<Record<K, number | null>> = {};
  for (const f of sent) {
    const cents = parseMoneyToCents(form.get(f.field));
    if (cents === undefined) return { error: f.invalid };
    values[f.column] = cents;
  }
  return { values };
}

export function operationsUpdate(form: FormData, seeValues: boolean): Read<{ sewing_cents?: number | null; laundry_cents?: number | null; waste_pct: number | null }> {
  const money = moneyFields(form, seeValues, [
    { field: "sewing", column: "sewing_cents", invalid: "Valor de costura/facção inválido. Use, por exemplo, 14,50." },
    { field: "laundry", column: "laundry_cents", invalid: "Valor de lavanderia inválido. Use, por exemplo, 4,00." },
  ]);
  if ("error" in money) return money;
  const wasteRaw = String(form.get("waste") ?? "").trim().replace(",", ".");
  const wastePct = wasteRaw === "" ? null : /^\d+(\.\d+)?$/.test(wasteRaw) ? Number(wasteRaw) : Number.NaN;
  if (wastePct !== null && (!Number.isFinite(wastePct) || wastePct < 0 || wastePct > 50)) return { error: "Perda de corte entre 0 e 50%." };
  return { values: { ...money.values, waste_pct: wastePct === null ? null : Math.round(wastePct * 10) / 10 } };
}

export function mixPricingUpdate(
  form: FormData,
  seeValues: boolean,
): Read<{ mix_tier: ProductMixTier | null; target_price_cents?: number | null; cost_ceiling_cents?: number | null }> {
  const mixRaw = String(form.get("mix_tier") ?? "").trim();
  const mixTier = !mixRaw ? null : isProductMixTier(mixRaw) ? mixRaw : undefined;
  if (mixTier === undefined) return { error: "Categoria de mix inválida." };
  const money = moneyFields(form, seeValues, [
    { field: "target_price", column: "target_price_cents", invalid: "Preço-alvo inválido. Use, por exemplo, 199,90." },
    { field: "cost_ceiling", column: "cost_ceiling_cents", invalid: "Teto de custo inválido. Use, por exemplo, 45,00." },
  ]);
  return "error" in money ? money : { values: { mix_tier: mixTier, ...money.values } };
}

/** A sequência e, se a pessoa marcou, a costura calculada pelo minuto. */
export function sequenceUpdate(form: FormData, seeValues: boolean): Read<{ operational_sequence: OperationalStep[]; sewing_cents?: number }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(String(form.get("steps_json") ?? "[]").trim());
  } catch {
    return { error: "Não foi possível ler as etapas da sequência operacional." };
  }
  const steps = readOperationalSequence(parsed);
  if (form.get("apply_suggested_sewing") !== "1") return { values: { operational_sequence: steps } };
  if (!seeValues) return { error: noAccessText("valores") };
  const raw = String(form.get("suggested_sewing_cents") ?? "").trim();
  const cents = /^\d+$/.test(raw) ? Math.trunc(Number(raw)) : null;
  return { values: { operational_sequence: steps, ...(cents !== null && cents <= 10000000 ? { sewing_cents: cents } : {}) } };
}

export function trimInsert(form: FormData, seeValues: boolean): Read<{ name: string; quantity: number; unit: TrimUnit; unit_price_cents?: number | null }> {
  const name = String(form.get("name") ?? "").trim();
  const quantity = parseQuantity(form.get("quantity"));
  const unit = String(form.get("unit") ?? "") as TrimUnit;
  if (name.length < 1 || name.length > 120) return { error: "Dê um nome ao aviamento (até 120 caracteres)." };
  if (quantity === undefined) return { error: "Quantidade inválida (ex.: 1 ou 1,5)." };
  if (!UNITS.includes(unit)) return { error: "Escolha a unidade." };
  const money = moneyFields(form, seeValues, [{ field: "price", column: "unit_price_cents", invalid: "Preço inválido. Use, por exemplo, 2,50." }]);
  return "error" in money ? money : { values: { name, quantity, unit, ...money.values } };
}

/** O preço de um aviamento já criado; em branco tira o preço. Sem o campo no formulário, nada muda. */
export function trimPriceUpdate(form: FormData, seeValues: boolean): Read<{ unit_price_cents: number | null }> {
  if (!form.has("price")) return { error: "Pedido inválido." };
  const money = moneyFields(form, seeValues, [{ field: "price", column: "unit_price_cents", invalid: "Preço inválido. Use, por exemplo, 2,50." }]);
  return "error" in money ? money : { values: { unit_price_cents: money.values.unit_price_cents ?? null } };
}
