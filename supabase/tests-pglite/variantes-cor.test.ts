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

let seq = 0;
async function cenario() {
  const n = ++seq;
  const dono = await createUser(db, `dono-cor${n}@f.com`);
  const estilista = await createUser(db, `est-cor${n}@f.com`);
  const leitura = await createUser(db, `lei-cor${n}@f.com`);
  const estranho = await createUser(db, `out-cor${n}@f.com`);
  const { id: orgId } = await novaOrg(db, dono);
  await entrarComo(db, dono, orgId, estilista, "estilista");
  await entrarComo(db, dono, orgId, leitura, "leitura");
  const productId = await as(db, estilista, async (q) =>
    (
      await q.query<{ id: string }>(
        "insert into public.products (org_id, name, status) values ($1, 'Jaqueta Corta-Vento', 'prova') returning id",
        [orgId],
      )
    ).rows[0]!.id,
  );
  return { orgId, productId, dono, estilista, leitura, estranho };
}

describe("Fase 8.3 · variantes de cor (product_colorways)", () => {
  it("estilista cadastra 3 variantes com tecido, forro, zíper, viés, linha, avisos e grade; lacre trava alterações", async () => {
    const c = await cenario();

    await as(db, c.estilista, async (q) => {
      await q.query(
        `insert into public.product_colorways
           (org_id, product_id, name, color_hex, main_fabric, lining, zipper, bias_tape, thread, care_warnings, quantities, position)
         values
           ($1, $2, 'Azul Marinho', '#1B2A4A', 'Nylon Ripstop Marinho', 'Tela mesh preta', 'YKK #5 marinho 60 cm', 'Viés elástico marinho', 'Poliéster 120 marinho', 'Não passar a ferro quente', '{"P": 10, "M": 20, "G": 10}'::jsonb, 0),
           ($1, $2, 'Verde Oliva', '#4A5D23', 'Nylon Ripstop Oliva', 'Tela mesh bege', 'YKK #5 oliva 60 cm', 'Viés elástico oliva', 'Poliéster 120 oliva', 'Separar lote por banho', '{"P": 8, "M": 16, "G": 8}'::jsonb, 1),
           ($1, $2, 'Off-White', '#F5F2EB', 'Nylon Ripstop Off-White', 'Tela mesh branca', 'YKK #5 cru 60 cm', 'Viés elástico cru', 'Poliéster 120 cru', 'Forrar mesa de corte com papel limpo', '{"P": 6, "M": 12, "G": 6}'::jsonb, 2)`,
        [c.orgId, c.productId],
      );
    });

    const rows = await as(db, c.leitura, async (q) =>
      (
        await q.query<{ name: string; color_hex: string }>(
          "select name, color_hex from public.product_colorways where product_id = $1 order by position",
          [c.productId],
        )
      ).rows,
    );
    expect(rows.map((r) => r.name)).toEqual(["Azul Marinho", "Verde Oliva", "Off-White"]);

    // Hex inválido é rejeitado
    await expect(
      as(db, c.estilista, (q) =>
        q.query(
          "insert into public.product_colorways (org_id, product_id, name, color_hex) values ($1, $2, 'Inválida', 'azul')",
          [c.orgId, c.productId],
        ),
      ),
    ).rejects.toThrow();

    // Leitura não pode criar nem alterar variante
    await expect(
      as(db, c.leitura, (q) =>
        q.query(
          "insert into public.product_colorways (org_id, product_id, name) values ($1, $2, 'Preto')",
          [c.orgId, c.productId],
        ),
      ),
    ).rejects.toThrow();

    // Lacra a piloto e verifica que as variantes ficam travadas até destravar
    await as(db, c.estilista, async (q) => {
      await q.query(
        "insert into public.product_fittings (org_id, product_id, number, result, grain_note) values ($1, $2, 1, 'aprovada', 'Fio ok')",
        [c.orgId, c.productId],
      );
      await q.query("select public.seal_product($1, null)", [c.productId]);
    });

    await expect(
      as(db, c.estilista, (q) =>
        q.query("update public.product_colorways set zipper = 'Outro zíper' where product_id = $1", [c.productId]),
      ),
    ).rejects.toThrow(/Piloto lacrada: destrave para mudar as variantes de cor/);

    // Outra organização e anônimo não enxergam as variantes
    const out = await as(db, c.estranho, async (q) =>
      (await q.query("select id from public.product_colorways where product_id = $1", [c.productId])).rows,
    );
    expect(out).toHaveLength(0);
    const anon = await as(db, null, async (q) =>
      (await q.query("select id from public.product_colorways where product_id = $1", [c.productId])).rows,
    );
    expect(anon).toHaveLength(0);
  });
});
