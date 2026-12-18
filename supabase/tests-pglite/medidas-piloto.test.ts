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

const SQL = "update public.products set pilot_measurements = $2::jsonb where id = $1 returning id";
const BOA = { size: "40", washed: true, values: { cintura: 842.5, gancho_frente: 260 } };

async function cenario(tag: string) {
  const dono = await createUser(db, `dono-${tag}@f.com`);
  const { id: orgId } = await novaOrg(db, dono);
  const produto = await as(db, dono, async (q) => {
    const r = await q.query<{ id: string }>("insert into public.products (org_id, name) values ($1, 'Calça') returning id", [orgId]);
    return r.rows[0]!.id;
  });
  const gravar = (quem: Awaited<ReturnType<typeof createUser>>, valor: unknown) =>
    as(db, quem, (q) => q.query<{ id: string }>(SQL, [produto, valor === null ? null : JSON.stringify(valor)]));
  return { dono, orgId, produto, gravar };
}

describe("Fase 12.11 · medidas da peça-piloto", () => {
  it("quem edita produtos grava, lê de volta e apaga", async () => {
    const c = await cenario("mp1");
    const modelista = await createUser(db, "mod-mp1@f.com");
    await entrarComo(db, c.dono, c.orgId, modelista, "modelista");
    expect((await c.gravar(modelista, BOA)).rows).toHaveLength(1);
    const lido = await as(db, c.dono, (q) =>
      q.query<{ pilot_measurements: unknown }>("select pilot_measurements from public.products where id = $1", [c.produto]),
    );
    expect(lido.rows[0]!.pilot_measurements).toEqual(BOA);
    expect((await c.gravar(modelista, null)).rows).toHaveLength(1);
  });

  it("leitura e gente de fora não gravam", async () => {
    const c = await cenario("mp2");
    const leitura = await createUser(db, "leitura-mp2@f.com");
    await entrarComo(db, c.dono, c.orgId, leitura, "leitura");
    const fora = await cenario("mp2-fora");
    for (const quem of [leitura, fora.dono]) {
      const linhas = await c.gravar(quem, BOA).then((r) => r.rows.length, () => 0);
      expect(linhas).toBe(0);
    }
    const lido = await as(db, c.dono, (q) =>
      q.query<{ pilot_measurements: unknown }>("select pilot_measurements from public.products where id = $1", [c.produto]),
    );
    expect(lido.rows[0]!.pilot_measurements).toBeNull();
  });

  it("recusa formato errado", async () => {
    const c = await cenario("mp3");
    const ruins: unknown[] = [
      [],
      "texto",
      {},
      { ...BOA, extra: 1 },
      { size: "40", values: BOA.values },
      { ...BOA, size: "" },
      { ...BOA, size: 40 },
      { ...BOA, washed: "sim" },
      { ...BOA, values: {} },
      { ...BOA, values: [1] },
      { ...BOA, values: { cintura: "84" } },
      { ...BOA, values: { cintura: 0 } },
      { ...BOA, values: { cintura: 5001 } },
      { ...BOA, values: { "Cintura total": 84 } },
      { ...BOA, values: Object.fromEntries(Array.from({ length: 31 }, (_, i) => [`m_${"abcdefghijklmnopqrstuvwxyz"[i % 26]}${i > 25 ? "z" : "a"}`, 100])) },
    ];
    for (const r of ruins) await expect(c.gravar(c.dono, r), JSON.stringify(r)).rejects.toThrow(/products_pilot_measurements_valid/);
  });

  it("piloto lacrada trava as medidas; e a trava antiga continua", async () => {
    const c = await cenario("mp4");
    await c.gravar(c.dono, BOA);
    await as(db, c.dono, async (q) => {
      await q.query(
        `insert into public.product_fittings (org_id, product_id, number, fitted_on, size, result)
         values ($1, $2, 1, '2026-12-18', '40', 'aprovada')`,
        [c.orgId, c.produto],
      );
      await q.query("select public.seal_product($1)", [c.produto]);
    });
    await expect(c.gravar(c.dono, { ...BOA, washed: false })).rejects.toThrow(/Piloto lacrada/);
    await expect(
      as(db, c.dono, (q) => q.query(`update public.products set operational_sequence = '[{"order":1}]'::jsonb where id = $1`, [c.produto])),
    ).rejects.toThrow(/Piloto lacrada/);
  });
});
