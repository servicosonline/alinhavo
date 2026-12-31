/** O cenário do produto com o que as outras telas de valor mostram: ficha, risco, OP cortada e Resultados. Só para testes. */
import type { PGlite } from "@electric-sql/pglite";
import { buildMarkerLayout, nest } from "@alinhavo/nesting";
import { as } from "../../../supabase/tests-pglite/db";
import { lacrarPiloto } from "../../../supabase/tests-pglite/helpers";
import { nestSetup } from "../src/lib/encaixe/setup";
import { exampleDocument } from "../src/lib/examples";
import { monthKey } from "../src/lib/roi";
import { CENTS, productScenario } from "./product-scenario";

/** Os valores de "Como era antes". */
export const ROI_CENTS = { meter: 4777, hour: 3131, goal: 987654 };

export async function screenScenario(db: PGlite) {
  const s = await productScenario(db);
  const input = { demand: { M: 2 }, widthMm: 1500, gapMm: 5, oneWay: false };
  const { pieces, options } = nestSetup(exampleDocument("saia"), null, input);
  const layout = buildMarkerLayout(pieces, nest(pieces, options).placements, input);
  const one = async <T>(sql: string, params: unknown[]) => (await db.query<T>(sql, params)).rows[0]!;
  const marker = await as(db, s.owner, async (q) =>
    (
      await q.query<{ id: string }>("select id from public.create_marker($1, 1, $2, 1500, $3, $4, $5, $6)", [
        s.productId,
        s.fabricId,
        JSON.stringify(input.demand),
        layout.lengthMm,
        layout.efficiency,
        JSON.stringify(layout),
      ])
    ).rows[0]!,
  );
  await lacrarPiloto(db, s.productId);
  const order = await as(db, s.owner, async (q) =>
    (await q.query<{ id: string }>("select id from public.create_production_order(p_org_id => $1, p_product_id => $2, p_quantities => '{\"M\": 40}')", [s.orgId, s.productId])).rows[0]!,
  );
  await db.query("update public.production_orders set marker_id = $2 where id = $1", [order.id, marker.id]);
  await db.query("update public.production_orders set stage = 'costura' where id = $1", [order.id]);
  await db.query(
    `insert into public.roi_settings (org_id, pilots_per_month, fabric_per_pilot_mm, price_per_meter_cents, hours_per_pilot, hour_rate_cents, monthly_fabric_mm, efficiency_pct, goal_monthly_cents)
     values ($1, 8, 1800, $2, 3, $3, 500000, 60, $4)`,
    [s.orgId, ROI_CENTS.meter, ROI_CENTS.hour, ROI_CENTS.goal],
  );
  await db.query("insert into public.roi_months (org_id, month, pilots_cut) values ($1, $2, 3)", [s.orgId, monthKey()]);
  const { number } = await one<{ number: number }>("select number from public.markers where id = $1", [marker.id]);
  return { ...s, riskNumber: number, orderId: order.id, collectionCents: CENTS.collection };
}
