import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";
import { contar, entrarComo, lacrarPiloto, novaOrg } from "./helpers";

// Fase 13.5: rolo mais estreito que o risco não é reservado; na baixa, pede o motivo.

let db: PGlite;

beforeAll(async () => {
  db = await createDb();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

const DOC = { schema: 4, unit: "mm", sizes: ["M"], baseSize: "M", pieces: [], seams: [] };

let seq = 0;
async function cenario() {
  const n = ++seq;
  const [dono, estilista, leitura, fora] = await Promise.all(["dono", "est", "lei", "fora"].map((p) => createUser(db, `${p}-re${n}@f.com`)));
  const { id: orgId } = await novaOrg(db, dono!);
  await entrarComo(db, dono!, orgId, estilista!, "estilista");
  await entrarComo(db, dono!, orgId, leitura!, "leitura");
  await db.query("update public.org_subscriptions set plan_id = 'confeccao', status = 'cortesia' where org_id = $1", [orgId]);
  return as(db, dono!, async (q) => {
    const one = async (sql: string, params: unknown[]) => (await q.query<{ id: string }>(sql, params)).rows[0]!.id;
    // Com ourela cadastrada: ela fica fora da largura útil, do risco e do rolo.
    const tecido = await one("insert into public.fabrics (org_id, name, width_mm, selvage_mm) values ($1, 'Linho', 1500, 15) returning id", [orgId]);
    const molde = await one("insert into public.patterns (org_id, name) values ($1, 'Calça') returning id", [orgId]);
    await q.query("select public.save_pattern_version($1, $2, 'editor', 0)", [molde, JSON.stringify(DOC)]);
    const produto = await one("insert into public.products (org_id, name, pattern_id, fabric_id) values ($1, 'Calça', $2, $3) returning id", [orgId, molde, tecido]);
    return { orgId, tecido, produto, dono: dono!, estilista: estilista!, leitura: leitura!, fora: fora! };
  });
}
type Ctx = Awaited<ReturnType<typeof cenario>>;
type Risco = { id: string; number: number; used_width_mm: number | null };

const risco = (c: Ctx, width: number, layout: Record<string, unknown> = {}) =>
  as(db, c.dono, async (q) =>
    (
      await q.query<Risco>("select id, number, used_width_mm from public.create_marker($1, 1, $2, $3, '{\"M\": 1}', 1000, 0.8, $4)", [
        c.produto,
        c.tecido,
        width,
        JSON.stringify({ schema: 1, pieces: [], placements: [], ...layout }),
      ])
    ).rows[0]!,
  );
const rolo = (c: Ctx, width: number) =>
  as(db, c.estilista, async (q) =>
    (
      await q.query<{ id: string }>(
        "insert into public.fabric_rolls (org_id, fabric_id, lot_code, width_mm, initial_meters) values ($1, $2, 'P-7', $3, 50) returning id",
        [c.orgId, c.tecido, width],
      )
    ).rows[0]!.id,
  );
const op = async (c: Ctx, marker: Risco | null) => {
  await lacrarPiloto(db, c.produto);
  return as(db, c.estilista, async (q) =>
    (
      await q.query<{ id: string; number: number }>(
        "insert into public.production_orders (org_id, product_id, marker_id, quantities) values ($1, $2, $3, '{\"M\": 10}') returning id, number",
        [c.orgId, c.produto, marker?.id ?? null],
      )
    ).rows[0]!,
  );
};
const reservar = (c: Ctx, rollId: string, orderId: string) =>
  as(db, c.estilista, async (q) =>
    (await q.query<{ id: string }>("insert into public.fabric_roll_reservations (org_id, roll_id, order_id) values ($1, $2, $3) returning id", [c.orgId, rollId, orderId]))
      .rows[0]!.id,
  );
const trocarRisco = (c: Ctx, orderId: string, marker: Risco | null, who: User = c.estilista) =>
  as(db, who, async (q) => (await q.query("update public.production_orders set marker_id = $2 where id = $1 returning id", [orderId, marker?.id ?? null])).rows.length);
const confirmar = (who: User, reservationId: string, meters: number, motivo: string | null = null) =>
  as(db, who, async (q) => Number((await q.query<{ left: string }>("select public.confirm_roll_usage($1, $2, $3) as left", [reservationId, meters, motivo])).rows[0]!.left));

/** Reserva de antes da trava: entra com o rolo largo, e ele é medido de novo, mais estreito. */
const reservaAntiga = async (c: Ctx, orderId: string, width: number) => {
  const r = await rolo(c, 1500);
  const id = await reservar(c, r, orderId);
  await db.query("update public.fabric_rolls set width_mm = $2 where id = $1", [r, width]);
  return { id, rollId: r };
};

describe("Fase 13.5 · a largura ocupada do risco", () => {
  it("o banco guarda a do layout; sem ela, ou fora da faixa, fica nula (vale a nominal)", async () => {
    const c = await cenario();
    expect((await risco(c, 1500, { usedWidthMm: 1468 })).used_width_mm).toBe(1468);
    expect((await risco(c, 1500)).used_width_mm).toBeNull();
    for (const usedWidthMm of [1600, 0, -5, "1400", null]) expect((await risco(c, 1500, { usedWidthMm })).used_width_mm).toBeNull();
  });

  it("o risco da fila também a guarda", async () => {
    const c = await cenario();
    const m = await as(db, c.dono, async (q) => {
      await q.query("select public.enqueue_nest_job(p_product_id => $1, p_width_mm => 1500, p_gap_mm => 0, p_one_way => false, p_demand => '{\"M\": 1}')", [c.produto]);
      const job = (await q.query<{ id: string }>("select id from public.claim_nest_job($1)", [c.orgId])).rows[0]!;
      return (
        await q.query<Risco>("select used_width_mm from public.finish_nest_job($1, 1000, 0.8, $2)", [
          job.id,
          JSON.stringify({ schema: 1, pieces: [], placements: [], usedWidthMm: 1399 }),
        ])
      ).rows[0]!;
    });
    expect(m.used_width_mm).toBe(1399);
  });
});

describe("Fase 13.5 · na reserva", () => {
  it("rolo de 147 cm numa OP com risco de 150 cm é recusado; o risco refeito em 147 cm libera", async () => {
    const c = await cenario();
    const de150 = await risco(c, 1500, { usedWidthMm: 1500 });
    const o = await op(c, de150);
    const r = await rolo(c, 1470);
    await expect(reservar(c, r, o.id)).rejects.toThrow("Este rolo tem 147 cm úteis e o risco da OP ocupa 150 cm");
    const de147 = await risco(c, 1470, { usedWidthMm: 1470 });
    expect(await trocarRisco(c, o.id, de147)).toBe(1);
    await reservar(c, r, o.id);
  });

  it("vale a largura ocupada, não a nominal; risco antigo usa a nominal; 1 mm a menos já não cabe", async () => {
    const c = await cenario();
    const folgado = await op(c, await risco(c, 1500, { usedWidthMm: 1468 }));
    await reservar(c, await rolo(c, 1468), folgado.id);
    const justo = await rolo(c, 1467);
    await expect(reservar(c, justo, folgado.id)).rejects.toThrow("146,7 cm úteis e o risco da OP ocupa 146,8 cm");
    const antigo = await op(c, await risco(c, 1500));
    await expect(reservar(c, await rolo(c, 1470), antigo.id)).rejects.toThrow(/ocupa 150 cm/);
  });

  it("OP sem risco, ou com risco de forro, reserva qualquer rolo; o de tudo junto confere", async () => {
    const c = await cenario();
    await reservar(c, await rolo(c, 900), (await op(c, null)).id);
    await reservar(c, await rolo(c, 900), (await op(c, await risco(c, 1500, { fabricRole: "forro" }))).id);
    await expect(reservar(c, await rolo(c, 900), (await op(c, await risco(c, 1500, { fabricRole: "all" }))).id)).rejects.toThrow(/não cabe/);
  });
});

describe("Fase 13.5 · ao trocar o risco da OP", () => {
  it("confere os rolos já reservados; a baixa já confirmada e a OP sem risco não travam", async () => {
    const c = await cenario();
    const de147 = await risco(c, 1470, { usedWidthMm: 1470 });
    const de150 = await risco(c, 1500, { usedWidthMm: 1500 });
    const o = await op(c, de147);
    const v = await reservar(c, await rolo(c, 1470), o.id);
    await expect(trocarRisco(c, o.id, de150)).rejects.toThrow("Este risco ocupa 150 cm e há rolo reservado na OP com 147 cm úteis");
    // Sem risco não há o que conferir, mas a volta é conferida.
    await trocarRisco(c, o.id, null);
    await expect(trocarRisco(c, o.id, de150)).rejects.toThrow(/solte o rolo/);
    await trocarRisco(c, o.id, de147);
    await confirmar(c.estilista, v, 10);
    await trocarRisco(c, o.id, de150);
  });

  it("apagar o risco solta a OP; leitura e fora da organização não trocam", async () => {
    const c = await cenario();
    const de150 = await risco(c, 1500);
    const o = await op(c, de150);
    await reservaAntiga(c, o.id, 1470);
    expect(await trocarRisco(c, o.id, null, c.leitura)).toBe(0);
    expect(await trocarRisco(c, o.id, null, c.fora)).toBe(0);
    await as(db, c.dono, (q) => q.query("delete from public.markers where id = $1", [de150.id]));
    expect((await db.query<{ marker_id: string | null }>("select marker_id from public.production_orders where id = $1", [o.id])).rows[0]!.marker_id).toBeNull();
  });
});

describe("Fase 13.5 · na baixa", () => {
  it("rolo estreito pede o motivo, grava os metros e a exceção, e a OP anda", async () => {
    const c = await cenario();
    const m = await risco(c, 1500, { usedWidthMm: 1496 });
    const o = await op(c, m);
    const v = await reservaAntiga(c, o.id, 1470);
    for (const motivo of [null, "  ", "ok"]) await expect(confirmar(c.estilista, v.id, 12.5, motivo)).rejects.toThrow("O rolo P-7 tem 147 cm úteis e o risco da OP ocupa 149,6 cm");
    expect(await contar(db, c.dono, "select 1 from public.process_overrides where order_id = $1", [o.id])).toBe(0);
    // Metros errados não gravam a exceção.
    await expect(confirmar(c.estilista, v.id, 99, "cortado com emenda")).rejects.toThrow(/não dá para usar/);

    expect(await confirmar(c.estilista, v.id, 12.5, "  cortado com emenda  ")).toBe(37.5);
    const rows = await as(db, c.leitura, async (q) =>
      (await q.query("select kind, product_id, order_id, reason, details, created_by from public.process_overrides where org_id = $1", [c.orgId])).rows,
    );
    expect(rows).toEqual([
      {
        kind: "rolo_estreito",
        product_id: c.produto,
        order_id: o.id,
        reason: "cortado com emenda",
        details: { numero: o.number, partida: "P-7", rolo_mm: 1470, risco: m.number, risco_mm: 1496, metros: 12.5 },
        created_by: c.estilista.id,
      },
    ]);
    expect(await contar(db, c.fora, "select 1 from public.process_overrides where org_id = $1", [c.orgId])).toBe(0);
    await as(db, c.estilista, (q) => q.query("update public.production_orders set stage = 'costura' where id = $1", [o.id]));

    // Em Atividade, sem o motivo e sem a partida.
    const log = await db.query<{ meta: unknown }>("select meta from public.activity_log where org_id = $1 and action = 'excecao_registrada'", [c.orgId]);
    expect(log.rows).toEqual([{ meta: { tipo: "rolo_estreito", numero: o.number } }]);
  });

  it("rolo que cabe, ou OP sem risco, não pede motivo nem registra exceção", async () => {
    const c = await cenario();
    const o = await op(c, await risco(c, 1500, { usedWidthMm: 1468 }));
    await confirmar(c.estilista, await reservar(c, await rolo(c, 1470), o.id), 5, "motivo à toa");
    const semRisco = await op(c, null);
    await confirmar(c.estilista, await reservar(c, await rolo(c, 900), semRisco.id), 5);
    expect(await contar(db, c.dono, "select 1 from public.process_overrides where org_id = $1", [c.orgId])).toBe(0);
  });
});
