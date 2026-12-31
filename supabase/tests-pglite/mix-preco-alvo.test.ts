import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";
import { entrarComo, novaOrg } from "./helpers";

let db: PGlite;

beforeAll(async () => {
  db = await createDb();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

let seq = 0;
async function cenario() {
  const n = ++seq;
  const dono = await createUser(db, `dono-mix${n}@f.com`);
  const estilista = await createUser(db, `est-mix${n}@f.com`);
  const leitura = await createUser(db, `lei-mix${n}@f.com`);
  const { id: orgId } = await novaOrg(db, dono);
  await entrarComo(db, dono, orgId, estilista, "estilista");
  await entrarComo(db, dono, orgId, leitura, "leitura");
  const collectionId = await as(db, estilista, async (q) =>
    (
      await q.query<{ id: string }>(
        "insert into public.collections (org_id, name, mix_basic_pct, mix_elaborate_pct, mix_fashion_pct, cost_ceiling_cents) values ($1, 'Inverno', 50, 35, 15, 4500) returning id",
        [orgId],
      )
    ).rows[0]!.id,
  );
  return { orgId, collectionId, dono, estilista, leitura };
}

describe("Fase 8.2 · mix, preço-alvo e teto de custo", () => {
  it("estilista salva meta de mix somando 100% e teto de custo na coleção, e rejeita soma diferente de 100%", async () => {
    const c = await cenario();
    const row = await as(db, c.leitura, async (q) =>
      (
        await q.query<{
          mix_basic_pct: number;
          mix_elaborate_pct: number;
          mix_fashion_pct: number;
        }>(
          "select mix_basic_pct, mix_elaborate_pct, mix_fashion_pct from public.collections where id = $1",
          [c.collectionId],
        )
      ).rows[0]!,
    );
    expect(row).toEqual({
      mix_basic_pct: 50,
      mix_elaborate_pct: 35,
      mix_fashion_pct: 15,
    });
    expect(await as(db, c.estilista, async (q) => (await q.query("select * from public.collection_values($1)", [c.orgId])).rows)).toEqual([
      { id: c.collectionId, cost_ceiling_cents: 4500 },
    ]);

    await expect(
      as(db, c.estilista, (q) =>
        q.query(
          "update public.collections set mix_basic_pct = 50, mix_elaborate_pct = 30, mix_fashion_pct = 10 where id = $1",
          [c.collectionId],
        ),
      ),
    ).rejects.toThrow();

    await expect(
      as(db, c.estilista, (q) =>
        q.query(
          "update public.collections set cost_ceiling_cents = -1 where id = $1",
          [c.collectionId],
        ),
      ),
    ).rejects.toThrow();
  });

  it("produto aceita categoria (basico | elaborado | fashion), preço-alvo e teto de custo, inclusive com piloto lacrada", async () => {
    const c = await cenario();
    const productId = await as(db, c.estilista, async (q) =>
      (
        await q.query<{ id: string }>(
          "insert into public.products (org_id, collection_id, name, mix_tier, target_price_cents, cost_ceiling_cents) values ($1, $2, 'Calça', 'elaborado', 19990, 4200) returning id",
          [c.orgId, c.collectionId],
        )
      ).rows[0]!.id,
    );

    await expect(
      as(db, c.estilista, (q) =>
        q.query("update public.products set mix_tier = 'luxo' where id = $1", [productId]),
      ),
    ).rejects.toThrow();

    await as(db, c.estilista, (q) =>
      q.query(
        "insert into public.product_fittings (org_id, product_id, number, size, grain_note, result) values ($1, $2, 1, 'M', 'ok', 'aprovada')",
        [c.orgId, productId],
      ),
    );
    await as(db, c.estilista, (q) => q.query("select public.seal_product($1::uuid)", [productId]));

    // Mesmo com piloto lacrada, preço-alvo e categoria de mix comercial continuam editáveis.
    await as(db, c.estilista, (q) =>
      q.query(
        "update public.products set mix_tier = 'fashion', target_price_cents = 24990, cost_ceiling_cents = 5000 where id = $1",
        [productId],
      ),
    );
    const prod = await as(db, c.leitura, async (q) =>
      (
        await q.query<{
          mix_tier: string;
        }>(
          "select mix_tier from public.products where id = $1",
          [productId],
        )
      ).rows[0]!,
    );
    expect(prod).toEqual({ mix_tier: "fashion" });
    expect(await as(db, c.estilista, async (q) => (await q.query("select * from public.product_values($1)", [c.orgId])).rows)).toEqual([
      { id: productId, sewing_cents: null, laundry_cents: null, target_price_cents: 24990, cost_ceiling_cents: 5000 },
    ]);
  });
});

