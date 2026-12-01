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
  const dono = await createUser(db, `dono-fac${n}@f.com`);
  const modelista = await createUser(db, `mod-fac${n}@f.com`);
  const leitura = await createUser(db, `lei-fac${n}@f.com`);
  const estranho = await createUser(db, `out-fac${n}@f.com`);
  const { id: orgId } = await novaOrg(db, dono);
  await entrarComo(db, dono, orgId, modelista, "modelista");
  await entrarComo(db, dono, orgId, leitura, "leitura");
  const productId = await as(db, modelista, async (q) =>
    (
      await q.query<{ id: string }>(
        "insert into public.products (org_id, name, status) values ($1, 'Camisa Polo Piquet', 'aprovado') returning id",
        [orgId],
      )
    ).rows[0]!.id,
  );
  return { orgId, productId, dono, modelista, leitura, estranho };
}

describe("Frente 5 · Romaneio de remessa e retorno de facção (product_subcontract_lots)", () => {
  it("modelista registra remessa, confere retorno de 1ª/2ª escolha e perdas; funciona mesmo após lacre da piloto", async () => {
    const c = await cenario();

    // Lacra a piloto antes da remessa para garantir que romaneio pós-corte continua liberado
    await as(db, c.modelista, async (q) => {
      await q.query(
        "insert into public.product_fittings (org_id, product_id, number, result, grain_note) values ($1, $2, 1, 'aprovada', 'Fio ok')",
        [c.orgId, c.productId],
      );
      await q.query("select public.seal_product($1, null)", [c.productId]);
    });

    const lotId = await as(db, c.modelista, async (q) =>
      (
        await q.query<{ id: string }>(
          `insert into public.product_subcontract_lots
             (org_id, product_id, number, contractor_name, contractor_contact, colorway_name, due_on, rate_cents, sent_quantities, seam_notes)
           values
             ($1, $2, 1, 'Facção Costura Certa', '(47) 99999-1111', 'Azul Marinho', '2026-12-20', 850, '{"P": 20, "M": 40, "G": 20}'::jsonb, 'Overloque 4 fios + galoneira na barra')
           returning id`,
          [c.orgId, c.productId],
        )
      ).rows[0]!.id,
    );

    // Confere retorno parcial e depois concluído
    await as(db, c.modelista, async (q) => {
      await q.query(
        `update public.product_subcontract_lots
            set status = 'concluido',
                returned_on = '2026-12-19',
                returned_first_qty = 76,
                returned_second_qty = 3,
                lost_qty = 1,
                return_notes = '3 peças com ponto pulado na gola; 1 peça extraviada no transporte'
          where id = $1`,
        [lotId],
      );
    });

    const rows = await as(db, c.leitura, async (q) =>
      (
        await q.query<{
          number: number;
          contractor_name: string;
          status: string;
          rate_cents: number;
          returned_first_qty: number;
          returned_second_qty: number;
          lost_qty: number;
        }>(
          `select number, contractor_name, status, rate_cents, returned_first_qty, returned_second_qty, lost_qty
             from public.product_subcontract_lots
            where product_id = $1`,
          [c.productId],
        )
      ).rows,
    );
    expect(rows).toEqual([
      {
        number: 1,
        contractor_name: "Facção Costura Certa",
        status: "concluido",
        rate_cents: 850,
        returned_first_qty: 76,
        returned_second_qty: 3,
        lost_qty: 1,
      },
    ]);

    // Leitura não pode criar nem alterar romaneio
    await expect(
      as(db, c.leitura, (q) =>
        q.query(
          "insert into public.product_subcontract_lots (org_id, product_id, number, contractor_name) values ($1, $2, 2, 'Outra')",
          [c.orgId, c.productId],
        ),
      ),
    ).rejects.toThrow();

    // Outra organização e visitante anônimo não enxergam o romaneio
    const out = await as(db, c.estranho, async (q) =>
      (await q.query("select id from public.product_subcontract_lots where product_id = $1", [c.productId])).rows,
    );
    expect(out).toHaveLength(0);

    const anon = await as(db, null, async (q) =>
      (await q.query("select id from public.product_subcontract_lots where product_id = $1", [c.productId])).rows,
    );
    expect(anon).toHaveLength(0);
  });
});
