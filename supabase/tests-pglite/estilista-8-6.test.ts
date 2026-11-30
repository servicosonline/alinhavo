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

describe("Fase 8.6 · Lab-Dip/Strike-Off nas variantes e reserva de IA na coleção", () => {
  it("registra homologação de lab-dip e strike-off nas variantes, trava no lacre e reserva geração de IA na coleção", async () => {
    const dono = await createUser(db, "dono-86@f.com");
    const estilista = await createUser(db, "est-86@f.com");
    const leitura = await createUser(db, "lei-86@f.com");
    const { id: orgId } = await novaOrg(db, dono);
    await entrarComo(db, dono, orgId, estilista, "estilista");
    await entrarComo(db, dono, orgId, leitura, "leitura");

    const { colId, productId, cwId } = await as(db, estilista, async (q) => {
      const c = await q.query<{ id: string }>(
        "insert into public.collections (org_id, name, season) values ($1, 'Verão 27', 'Verão 2027') returning id",
        [orgId],
      );
      const p = await q.query<{ id: string }>(
        "insert into public.products (org_id, collection_id, name, status) values ($1, $2, 'Vestido Estampado', 'prova') returning id",
        [orgId, c.rows[0]!.id],
      );
      const cw = await q.query<{ id: string }>(
        `insert into public.product_colorways
           (org_id, product_id, name, color_hex, lab_dip_status, strike_off_status, homologation_notes)
         values ($1, $2, 'Coral Floral', '#E86A58', 'aprovado', 'pendente', 'Lab-dip lote 14 aprovado; aguardando 2º strike-off da estamparia')
         returning id`,
        [orgId, p.rows[0]!.id],
      );
      return { colId: c.rows[0]!.id, productId: p.rows[0]!.id, cwId: cw.rows[0]!.id };
    });

    const cwRow = await as(db, leitura, async (q) => {
      const r = await q.query<{
        lab_dip_status: string;
        strike_off_status: string;
        homologation_notes: string | null;
      }>("select lab_dip_status, strike_off_status, homologation_notes from public.product_colorways where id = $1", [cwId]);
      return r.rows[0]!;
    });
    expect(cwRow).toEqual({
      lab_dip_status: "aprovado",
      strike_off_status: "pendente",
      homologation_notes: "Lab-dip lote 14 aprovado; aguardando 2º strike-off da estamparia",
    });

    // Status inválido é rejeitado pela constraint
    await expect(
      as(db, estilista, (q) =>
        q.query("update public.product_colorways set lab_dip_status = 'invalido' where id = $1", [cwId]),
      ),
    ).rejects.toThrow();

    // Reserva de IA no nível da coleção funciona para estilista e bloqueia leitura
    await expect(
      as(db, leitura, (q) => q.query("select public.reserve_collection_ai_generation($1)", [colId])),
    ).rejects.toThrow(/sem permissão/i);

    const genId = await as(db, estilista, async (q) => {
      const r = await q.query<{ id: string }>("select public.reserve_collection_ai_generation($1) as id", [colId]);
      return r.rows[0]!.id;
    });
    expect(genId).toMatch(/^[0-9a-f-]{36}$/);

    await as(db, estilista, (q) =>
      q.query("select public.finish_ai_generation($1, true, 'claude-opus-5-5', 120, 240)", [genId]),
    );

    // Lacrar a piloto trava também alterações de lab_dip_status / strike_off_status
    await as(db, estilista, async (q) => {
      await q.query(
        "insert into public.product_fittings (org_id, product_id, number, result, grain_note) values ($1, $2, 1, 'aprovada', 'Ok')",
        [orgId, productId],
      );
      await q.query("select public.seal_product($1)", [productId]);
    });

    await expect(
      as(db, estilista, (q) =>
        q.query("update public.product_colorways set strike_off_status = 'aprovado' where id = $1", [cwId]),
      ),
    ).rejects.toThrow(/Piloto lacrada/);
  });
});
