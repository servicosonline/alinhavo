import "server-only";
import { migratePattern, validatePattern, type PatternDocument } from "@alinhavo/geometry";
import { garmentChartOf, readPilotMeasurements, type GarmentChart } from "@alinhavo/export/tech-pack";
import { otherBlockDocument } from "@/lib/pattern-blocks";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;
const num = (v: number | string | null) => (v === null || v === "" ? null : Number(v));

/**
 * A tabela da peça pronta pela versão atual do molde (e do outro bloco), como a próxima ficha vai gravar.
 * `failed` diz se a leitura do molde falhou: o lacre não pode passar por cima de uma conferência que não rodou.
 * `doc` é o molde lido, para o custo da peça sair dele sem outra consulta (Fase 13.11).
 */
export async function readGarmentChart(
  supabase: Supabase,
  orgId: string,
  pattern: { id: string; current_version: number },
  fabric: { shrinkage_warp_pct: number | string | null; shrinkage_weft_pct: number | string | null } | null,
  pilot: unknown,
): Promise<{ chart: GarmentChart | null; failed: boolean; doc: PatternDocument | null }> {
  if (pattern.current_version < 1) return { chart: null, failed: false, doc: null };
  const [{ data, error }, block] = await Promise.all([
    supabase.from("pattern_versions").select("document").eq("pattern_id", pattern.id).eq("number", pattern.current_version).maybeSingle(),
    otherBlockDocument(supabase, orgId, pattern.id),
  ]);
  if (error) return { chart: null, failed: true, doc: null };
  const doc = migratePattern(data?.document);
  if (!doc || validatePattern(doc).length > 0) return { chart: null, failed: false, doc: null };
  const mine = doc.sizes.map((size) => ({ size, doc }));
  const other = block && !block.doc.sizes.some((s) => doc.sizes.includes(s)) ? block.doc.sizes.map((size) => ({ size, doc: block.doc })) : [];
  const chart = garmentChartOf(
    block?.block_label === "regular" ? [...other, ...mine] : [...mine, ...other],
    fabric && { shrinkageWarpPct: num(fabric.shrinkage_warp_pct), shrinkageWeftPct: num(fabric.shrinkage_weft_pct) },
    readPilotMeasurements(pilot),
  );
  return { chart, failed: false, doc };
}
