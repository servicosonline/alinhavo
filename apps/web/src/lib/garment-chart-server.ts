import "server-only";
import { migratePattern, validatePattern } from "@alinhavo/geometry";
import { garmentChartOf, readPilotMeasurements, type GarmentChart } from "@alinhavo/export/tech-pack";
import { otherBlockDocument } from "@/lib/pattern-blocks";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;
const num = (v: number | string | null) => (v === null || v === "" ? null : Number(v));

/** A tabela da peça pronta pela versão atual do molde (e do outro bloco), como a próxima ficha vai gravar. */
export async function liveGarmentChart(
  supabase: Supabase,
  orgId: string,
  pattern: { id: string; current_version: number },
  fabric: { shrinkage_warp_pct: number | string | null; shrinkage_weft_pct: number | string | null } | null,
  pilot: unknown,
): Promise<GarmentChart | null> {
  if (pattern.current_version < 1) return null;
  const [{ data }, block] = await Promise.all([
    supabase.from("pattern_versions").select("document").eq("pattern_id", pattern.id).eq("number", pattern.current_version).maybeSingle(),
    otherBlockDocument(supabase, orgId, pattern.id),
  ]);
  const doc = migratePattern(data?.document);
  if (!doc || validatePattern(doc).length > 0) return null;
  const mine = doc.sizes.map((size) => ({ size, doc }));
  const other = block && !block.doc.sizes.some((s) => doc.sizes.includes(s)) ? block.doc.sizes.map((size) => ({ size, doc: block.doc })) : [];
  return garmentChartOf(
    block?.block_label === "regular" ? [...other, ...mine] : [...mine, ...other],
    fabric && { shrinkageWarpPct: num(fabric.shrinkage_warp_pct), shrinkageWeftPct: num(fabric.shrinkage_weft_pct) },
    readPilotMeasurements(pilot),
  );
}
