/** Um produto com tudo o que tem valor, a dona e uma estilista com Produção e sem "Ver valores". Só para testes. */
import type { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { as, createUser, type User } from "../../../supabase/tests-pglite/db";
import { entrarComo, novaOrg } from "../../../supabase/tests-pglite/helpers";
import { exampleDocument } from "../src/lib/examples";

/** Os valores do cenário: números que não aparecem em mais nada da tela. */
export const CENTS = { fabric: 3993, perKg: 9517, trim: 257, sewing: 1613, laundry: 419, target: 29991, ceiling: 1511, collection: 1733, minute: 83 };

/** Um id sorteado: os números de dentro dele não são valores. */
const RANDOM_ID = /[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}/gi;

/** Como cada valor apareceria numa tela, num arquivo ou nos dados mandados ao navegador. */
export const leaks = (page: string): string[] => {
  const text = page.replace(RANDOM_ID, "id");
  return Object.values(CENTS).flatMap((c) => {
    const [int, dec] = (c / 100).toFixed(2).split(".") as [string, string];
    return [`${int},${dec}`, `${int}.${dec}`, ...(c > 999 ? [String(c)] : [])].filter((s) => new RegExp(`(?<![\\d.,])${s.replace(".", "\\.")}(?![\\d])`).test(text));
  });
};

export async function productScenario(db: PGlite) {
  const person = (name: string) => createUser(db, `${name}-${randomUUID()}@valores.test`);
  const owner = await person("dona");
  const { id: orgId } = await novaOrg(db, owner);
  await db.query("update public.org_subscriptions set plan_id = 'confeccao', status = 'cortesia' where org_id = $1", [orgId]);
  const stylist = await person("estilista");
  await entrarComo(db, owner, orgId, stylist, "estilista");
  const q = (user: User, sql: string, p: unknown[] = []) => as(db, user, async (c) => (await c.query<{ id: string }>(sql, p)).rows[0]!);
  await q(owner, "select public.set_member_access($1, $2, 'estilista', '{\"valores\": false, \"producao\": true}')", [orgId, stylist.id]);

  const make = async (sql: string, p: unknown[]) => (await q(owner, `${sql} returning id`, p)).id;
  const patternId = await make("insert into public.patterns (org_id, name) values ($1, 'Saia')", [orgId]);
  await q(owner, "select public.save_pattern_version($1, $2, 'editor', 0)", [patternId, JSON.stringify(exampleDocument("saia"))]);
  const fabricId = await make("insert into public.fabrics (org_id, name, width_mm, weight_gsm, price_cents, price_per_kg_cents) values ($1, 'Sarja', 1500, 280, $2, $3)", [
    orgId,
    CENTS.fabric,
    CENTS.perKg,
  ]);
  const collectionId = await make("insert into public.collections (org_id, name, cost_ceiling_cents) values ($1, 'Verão', $2)", [orgId, CENTS.collection]);
  const steps = JSON.stringify([{ order: 1, operation: "Fechar lateral", machine: "Overloque 4 fios", timeMinutes: 12 }]);
  const productId = await make(
    `insert into public.products (org_id, name, reference, pattern_id, fabric_id, collection_id, sewing_cents, laundry_cents, target_price_cents, cost_ceiling_cents, waste_pct, mix_tier, operational_sequence)
     values ($1, 'Saia reta', 'SA-01', $2, $3, $4, $5, $6, $7, $8, 5, 'elaborado', $9)`,
    [orgId, patternId, fabricId, collectionId, CENTS.sewing, CENTS.laundry, CENTS.target, CENTS.ceiling, steps],
  );
  await make("insert into public.product_trims (org_id, product_id, name, quantity, unit, unit_price_cents) values ($1, $2, 'Zíper', 1, 'un', $3)", [orgId, productId, CENTS.trim]);
  await as(db, owner, (c) => c.query("update public.orgs set minute_cost_cents = $2 where id = $1", [orgId, CENTS.minute]));
  const otherId = await make("insert into public.products (org_id, name, reference) values ($1, 'Saia nova', 'SA-02')", [orgId]);
  return { orgId, owner, stylist, patternId, fabricId, collectionId, productId, otherId };
}
