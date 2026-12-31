import "server-only";
import { chosenBlock, regionsFor, type FittingPatternBlock } from "./fitting-draft";
import { diaryAdjustments, NO_ADJUSTMENTS, pendingAdjustments, type ProofAdjustments } from "./fitting-diary";
import { readPatternDocument } from "./garment-chart-server";
import type { createClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;
type PatternHead = { id: string; current_version: number; block_of: string | null };

/** Os moldes que o formulário da prova oferece: o ligado ao produto e o outro bloco dele, o ligado primeiro. */
export async function loadFittingBlocks(
  supabase: Supabase,
  orgId: string,
  pattern: PatternHead | null,
  patterns: readonly PatternHead[],
): Promise<FittingPatternBlock[]> {
  if (!pattern || pattern.current_version < 1) return [];
  const other = patterns.find((p) => (pattern.block_of ? p.id === pattern.block_of : p.block_of === pattern.id));
  const heads = [pattern, ...(other && other.current_version > 0 ? [other] : [])];
  const blocks = await Promise.all(
    heads.map(async (head): Promise<FittingPatternBlock> => {
      const [{ doc }, versions] = await Promise.all([
        readPatternDocument(supabase, head),
        supabase.from("pattern_versions").select("number, shrinkage:document->shrinkage").eq("org_id", orgId).eq("pattern_id", head.id),
      ]);
      return {
        patternId: head.id,
        label: heads.length < 2 ? "" : head.block_of ? "Bloco plus" : "Bloco regular",
        currentVersion: head.current_version,
        baseSize: doc?.baseSize ?? "",
        sizes: doc?.sizes ?? [],
        regions: doc ? regionsFor(doc) : [],
        shrunk: ((versions.data ?? []) as { number: number; shrinkage: unknown }[]).filter((v) => v.shrinkage).map((v) => v.number),
      };
    }),
  );
  // Um tamanho nos dois blocos não diz de qual é: fica só no primeiro.
  const first = chosenBlock(blocks, { size: null, version: null })?.block.sizes ?? [];
  return blocks.map((b, i) => (i === 0 ? b : { ...b, sizes: b.sizes.filter((s) => !first.includes(s)) }));
}

/** Os ajustes de cada prova do produto, o que falta neles e o que cada prova provou; `failed` = a leitura falhou. */
export async function loadDiaryAdjustments(supabase: Supabase, orgId: string, productId: string): Promise<ProofAdjustments> {
  const [requests, items, proofs] = await Promise.all([
    supabase.from("fitting_requests").select("*").eq("org_id", orgId).eq("product_id", productId),
    supabase.from("fitting_request_items").select("*").eq("org_id", orgId).eq("product_id", productId),
    supabase.from("product_fittings").select("id, pattern_version, pilot_washed").eq("org_id", orgId).eq("product_id", productId),
  ]);
  // 42703 = o site entrou no ar antes da migração que cria as colunas: o diário fica como era.
  if (requests.error || items.error || (proofs.error && proofs.error.code !== "42703")) return { ...NO_ADJUSTMENTS, failed: true };
  const rows = [requests.data ?? [], items.data ?? []] as const;
  const proven = Object.fromEntries((proofs.data ?? []).map((f) => [f.id, { version: f.pattern_version, washed: f.pilot_washed }]));
  return { proven, ...diaryAdjustments(...rows), ...pendingAdjustments(...rows), failed: false };
}
