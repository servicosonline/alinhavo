import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser } from "./db";
import { entrarComo, novaOrg } from "./helpers";

let db: PGlite;

beforeAll(async () => {
  db = await createDb();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("Fase 8.4 · reedição (carryover) e consumo da piloto", () => {
  it("marca reedição, registra consumo da piloto, bloqueia lacre sem prova quando trocou tecido e libera após prova", async () => {
    const dono = await createUser(db, "dono-84@f.com");
    const estilista = await createUser(db, "est-84@f.com");
    const { id: orgId } = await novaOrg(db, dono);
    await entrarComo(db, dono, orgId, estilista, "estilista");

    const { tecidoA, tecidoB, prodOriginal } = await as(db, estilista, async (q) => {
      const f1 = await q.query<{ id: string }>(
        "insert into public.fabrics (org_id, name, width_mm, price_cents) values ($1, 'Linho Cru', 1450, 4800) returning id",
        [orgId],
      );
      const f2 = await q.query<{ id: string }>(
        "insert into public.fabrics (org_id, name, width_mm, price_cents) values ($1, 'Viscose Sarjada', 1480, 3500) returning id",
        [orgId],
      );
      const p0 = await q.query<{ id: string }>(
        "insert into public.products (org_id, name, reference, fabric_id) values ($1, 'Calça Pilar Verão 26', 'REF-100', $2) returning id",
        [orgId, f1.rows[0]!.id],
      );
      return { tecidoA: f1.rows[0]!.id, tecidoB: f2.rows[0]!.id, prodOriginal: p0.rows[0]!.id };
    });

    expect(tecidoA).not.toBe(tecidoB);

    const prodReedicao = await as(db, estilista, async (q) => {
      const r = await q.query<{ id: string }>(
        `insert into public.products (org_id, name, reference, fabric_id, reissued_from_product_id, pilot_consumption_m)
         values ($1, 'Calça Pilar Inverno 27', 'REF-200', $2, $3, 1.450) returning id`,
        [orgId, tecidoB, prodOriginal],
      );
      return r.rows[0]!.id;
    });

    await expect(
      as(db, estilista, (q) => q.query("select public.seal_product($1)", [prodReedicao])),
    ).rejects.toThrow(/Reedição com troca de tecido exige registrar ao menos 1 prova/);

    await as(db, estilista, async (q) => {
      await q.query(
        `insert into public.product_fittings (org_id, product_id, number, fitted_on, size, result, note)
         values ($1, $2, 1, '2026-11-28', 'M', 'aprovada', 'Caimento aprovado na viscose sarjada')`,
        [orgId, prodReedicao],
      );
      const rev = await q.query<{ seal_product: number }>("select public.seal_product($1)", [prodReedicao]);
      expect(rev.rows[0]!.seal_product).toBe(1);
    });

    await expect(
      as(db, estilista, (q) =>
        q.query("update public.products set pilot_consumption_m = 1.600 where id = $1", [prodReedicao]),
      ),
    ).rejects.toThrow(/Piloto lacrada/);
  });
});
