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

describe("Fase 8.5 · cartela/moodboard, banca de croquis e briefings de superfície e lavanderia", () => {
  it("salva cartela de cores/tecidos e moodboard na coleção, banca e briefings no produto e trava briefings após lacre", async () => {
    const dono = await createUser(db, "dono-85@f.com");
    const estilista = await createUser(db, "est-85@f.com");
    const { id: orgId } = await novaOrg(db, dono);
    await entrarComo(db, dono, orgId, estilista, "estilista");

    const { colId, fabricId, productId } = await as(db, estilista, async (q) => {
      const f = await q.query<{ id: string }>(
        "insert into public.fabrics (org_id, name, width_mm, price_cents) values ($1, 'Sarja 10oz', 1500, 4200) returning id",
        [orgId],
      );
      const fabId = f.rows[0]!.id;
      const c = await q.query<{ id: string }>(
        `insert into public.collections (org_id, name, moodboard_notes, color_palette, fabric_palette_ids)
         values ($1, 'Inverno 27', 'Inspiração utilitária urbana', $2::jsonb, $3::uuid[]) returning id`,
        [
          orgId,
          JSON.stringify([
            { name: "Verde Militar", hex: "#4B5320", pantone: "19-0516 TCX" },
            { name: "Cru Natural", hex: "#F5F0E6", pantone: "11-0105 TCX" },
          ]),
          [fabId],
        ],
      );
      const p = await q.query<{ id: string }>(
        `insert into public.products (
           org_id, collection_id, name, reference, fabric_id,
           sourcing_mode, sketch_board_decision, surface_briefing, laundry_briefing
         ) values ($1, $2, 'Jaqueta Cargo', 'JK-01', $3, 'propria', 'aprovado', 'Serigrafia costas 25x30cm a 8cm da gola', 'Lavagem estonada enzimática 40 min') returning id`,
        [orgId, c.rows[0]!.id, fabId],
      );
      return { colId: c.rows[0]!.id, fabricId: fabId, productId: p.rows[0]!.id };
    });

    const colRow = await as(db, estilista, async (q) => {
      const r = await q.query<{
        moodboard_notes: string;
        color_palette: { name: string; hex: string; pantone: string }[];
        fabric_palette_ids: string[];
      }>("select moodboard_notes, color_palette, fabric_palette_ids from public.collections where id = $1", [colId]);
      return r.rows[0]!;
    });
    expect(colRow.moodboard_notes).toBe("Inspiração utilitária urbana");
    expect(colRow.color_palette).toHaveLength(2);
    expect(colRow.fabric_palette_ids).toEqual([fabricId]);

    await as(db, estilista, async (q) => {
      await q.query(
        `insert into public.product_fittings (org_id, product_id, number, fitted_on, size, result, note)
         values ($1, $2, 1, '2026-11-28', 'M', 'aprovada', 'Aprovada na prova')`,
        [orgId, productId],
      );
      await q.query("select public.seal_product($1)", [productId]);
    });

    await expect(
      as(db, estilista, (q) =>
        q.query("update public.products set laundry_briefing = 'Mudar lavagem' where id = $1", [productId]),
      ),
    ).rejects.toThrow(/Piloto lacrada/);

    await expect(
      as(db, estilista, (q) =>
        q.query("update public.products set surface_briefing = 'Mudar estampa' where id = $1", [productId]),
      ),
    ).rejects.toThrow(/Piloto lacrada/);
  });
});
