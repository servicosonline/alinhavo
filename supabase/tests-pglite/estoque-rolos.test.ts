import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";
import { entrarComo, lacrarPiloto, novaOrg } from "./helpers";

// Fase 11.11 · Estoque de rolos (migração 20261216130000_estoque_de_rolos.sql).

let db: PGlite;

beforeAll(async () => {
  db = await createDb();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

let seq = 0;
async function cenario(plan = "confeccao") {
  const n = ++seq;
  const dono = await createUser(db, `dono-rolo${n}@f.com`);
  const estilista = await createUser(db, `est-rolo${n}@f.com`);
  const leitura = await createUser(db, `lei-rolo${n}@f.com`);
  const estranho = await createUser(db, `out-rolo${n}@f.com`);
  const { id: orgId } = await novaOrg(db, dono);
  await entrarComo(db, dono, orgId, estilista, "estilista");
  await entrarComo(db, dono, orgId, leitura, "leitura");
  await db.query("update public.org_subscriptions set plan_id = $2, status = 'cortesia' where org_id = $1", [orgId, plan]);
  const tecido = (
    await db.query<{ id: string }>("insert into public.fabrics (org_id, name, width_mm) values ($1, 'Linho', 1500) returning id", [orgId])
  ).rows[0]!.id;
  const produto = (await db.query<{ id: string }>("insert into public.products (org_id, name, fabric_id) values ($1, 'Saia midi', $2) returning id", [orgId, tecido]))
    .rows[0]!.id;
  return { orgId, dono, estilista, leitura, estranho, tecido, produto };
}
type Ctx = Awaited<ReturnType<typeof cenario>>;

const novoRolo = (c: Ctx, fields: { lot?: string; width?: number; meters?: number } = {}, who?: User) =>
  as(db, who ?? c.estilista, async (q) =>
    (
      await q.query<{ id: string; meters: string }>(
        `insert into public.fabric_rolls (org_id, fabric_id, lot_code, width_mm, initial_meters)
         values ($1, $2, $3, $4, $5) returning id, meters`,
        [c.orgId, c.tecido, fields.lot ?? "P-0425", fields.width ?? 1480, fields.meters ?? 50],
      )
    ).rows[0]!,
  );

/** OP de produto com a piloto lacrada (a trava da Fase 13.4 tem testes próprios). */
const novaOp = async (c: Ctx) => {
  await lacrarPiloto(db, c.produto);
  return as(db, c.estilista, async (q) =>
    (
      await q.query<{ id: string; number: number }>(
        `insert into public.production_orders (org_id, product_id, quantities) values ($1, $2, '{"P": 10, "M": 20, "G": 10}') returning id, number`,
        [c.orgId, c.produto],
      )
    ).rows[0]!,
  );
};

const reservar = (c: Ctx, rollId: string, orderId: string, who?: User, orgId?: string) =>
  as(db, who ?? c.estilista, async (q) =>
    (
      await q.query<{ id: string; order_number: number }>(
        "insert into public.fabric_roll_reservations (org_id, roll_id, order_id) values ($1, $2, $3) returning id, order_number",
        [orgId ?? c.orgId, rollId, orderId],
      )
    ).rows[0]!,
  );

const confirmar = (who: User, reservationId: string, meters: number) =>
  as(db, who, async (q) => (await q.query<{ left: string }>("select public.confirm_roll_usage($1, $2) as left", [reservationId, meters])).rows[0]!.left);

const metersOf = async (rollId: string) =>
  Number((await db.query<{ meters: string }>("select meters from public.fabric_rolls where id = $1", [rollId])).rows[0]!.meters);

describe("Fase 11.11 · Estoque de rolos", () => {
  it("cadastra três rolos da mesma partida com larguras diferentes; o rolo começa com os metros da entrada", async () => {
    const c = await cenario();
    const a = await novoRolo(c, { width: 1480, meters: 50 });
    await novoRolo(c, { width: 1450, meters: 48.5 });
    await novoRolo(c, { width: 1500, meters: 52 });
    expect(Number(a.meters)).toBe(50);
    const total = await as(db, c.leitura, async (q) =>
      (await q.query<{ n: string; m: string; w: number }>("select count(*) n, sum(meters) m, min(width_mm) w from public.fabric_rolls where lot_code = 'P-0425'")).rows[0]!,
    );
    expect([Number(total.n), Number(total.m), total.w]).toEqual([3, 150.5, 1450]);
  });

  it("quem lê vê; leitura e estranho não cadastram; outra organização não vê; fora do Confecção não cadastra", async () => {
    const c = await cenario();
    await novoRolo(c);
    await expect(novoRolo(c, {}, c.leitura)).rejects.toThrow();
    await expect(novoRolo(c, {}, c.estranho)).rejects.toThrow();
    const hidden = await as(db, c.estranho, async (q) => (await q.query("select id from public.fabric_rolls")).rows.length);
    expect(hidden).toBe(0);
    const m = await cenario("modelista");
    await expect(novoRolo(m, {}, m.dono)).rejects.toThrow();
  });

  it("reserva na OP, uma reserva aberta por rolo; rolo de outra organização não entra na OP", async () => {
    const c = await cenario();
    const outra = await cenario();
    const rolo = await novoRolo(c);
    const deFora = await novoRolo(outra);
    const op = await novaOp(c);
    const op2 = await novaOp(c);
    const r = await reservar(c, rolo.id, op.id);
    expect(r.order_number).toBe(op.number);
    await expect(reservar(c, rolo.id, op2.id)).rejects.toThrow();
    await expect(reservar(c, deFora.id, op.id)).rejects.toThrow();
    // Nem pela organização de fora, apontando para a minha OP.
    await expect(reservar(outra, deFora.id, op.id, outra.estilista, outra.orgId)).rejects.toThrow();
    await expect(reservar(c, rolo.id, op.id, c.leitura)).rejects.toThrow();
  });

  it("trocar a etapa da OP (botão ou remessa à facção) não mexe nos metros; a baixa é só pela confirmação", async () => {
    const c = await cenario();
    const rolo = await novoRolo(c, { meters: 50 });
    const op = await novaOp(c);
    const r = await reservar(c, rolo.id, op.id);
    await as(db, c.estilista, (q) => q.query("update public.production_orders set stage = 'costura' where id = $1", [op.id]));
    await as(db, c.estilista, (q) =>
      q.query(
        `insert into public.product_subcontract_lots (org_id, product_id, number, contractor_name, sent_quantities, order_id)
         values ($1, $2, 1, 'Facção Rio Norte', '{"P": 10}', $3)`,
        [c.orgId, c.produto, op.id],
      ),
    );
    expect(await metersOf(rolo.id)).toBe(50);
    expect(Number(await confirmar(c.estilista, r.id, 31.4))).toBe(18.6);
    expect(await metersOf(rolo.id)).toBe(18.6);
    // Não confirma duas vezes nem passa dos metros do rolo.
    await expect(confirmar(c.estilista, r.id, 1)).rejects.toThrow(/já foram confirmados/);
    const r2 = await reservar(c, rolo.id, (await novaOp(c)).id);
    await expect(confirmar(c.estilista, r2.id, 19)).rejects.toThrow(/tem 18.6/);
    await expect(confirmar(c.estilista, r2.id, 0)).rejects.toThrow(/mais que zero/);
    await expect(confirmar(c.leitura, r2.id, 1)).rejects.toThrow();
    await expect(confirmar(c.estranho, r2.id, 1)).rejects.toThrow(/não encontrada/);
    // Usou o resto: o rolo fica em 0 m e não reserva de novo.
    expect(Number(await confirmar(c.dono, r2.id, 18.6))).toBe(0);
    await expect(reservar(c, rolo.id, (await novaOp(c)).id)).rejects.toThrow(/não tem metros/);
  });

  it("OP cancelada ou apagada solta a reserva aberta; a confirmada fica, sem a OP", async () => {
    const c = await cenario();
    const a = await novoRolo(c);
    const b = await novoRolo(c);
    const op = await novaOp(c);
    await reservar(c, a.id, op.id);
    await as(db, c.estilista, (q) => q.query("update public.production_orders set stage = 'cancelada' where id = $1", [op.id]));
    const openA = await db.query("select id from public.fabric_roll_reservations where roll_id = $1", [a.id]);
    expect(openA.rows.length).toBe(0);
    await expect(reservar(c, a.id, op.id)).rejects.toThrow(/cancelada/);

    const op2 = await novaOp(c);
    const ra = await reservar(c, a.id, op2.id);
    await reservar(c, b.id, op2.id);
    await confirmar(c.estilista, ra.id, 10);
    await as(db, c.estilista, (q) => q.query("delete from public.production_orders where id = $1", [op2.id]));
    const left = await db.query<{ roll_id: string; order_id: string | null; order_number: number }>(
      "select roll_id, order_id, order_number from public.fabric_roll_reservations where roll_id in ($1, $2)",
      [a.id, b.id],
    );
    expect(left.rows).toEqual([{ roll_id: a.id, order_id: null, order_number: op2.number }]);
  });

  it("soltar só a reserva aberta; rolo reservado não corrige metros; rolo com baixa não é apagado", async () => {
    const c = await cenario();
    const rolo = await novoRolo(c, { meters: 40 });
    const op = await novaOp(c);
    const r = await reservar(c, rolo.id, op.id);
    await expect(
      as(db, c.estilista, (q) => q.query("update public.fabric_rolls set meters = 30 where id = $1", [rolo.id])),
    ).rejects.toThrow(/reservado/);
    await confirmar(c.estilista, r.id, 5);
    // A confirmada não sai (a política esconde a linha).
    await as(db, c.estilista, (q) => q.query("delete from public.fabric_roll_reservations where id = $1", [r.id]));
    expect((await db.query("select id from public.fabric_roll_reservations where id = $1", [r.id])).rows.length).toBe(1);
    // Livre, o rolo corrige os metros (contagem do estoque); a baixa não pode ser feita por update.
    await as(db, c.estilista, (q) => q.query("update public.fabric_rolls set meters = 34 where id = $1", [rolo.id]));
    expect(await metersOf(rolo.id)).toBe(34);
    await expect(as(db, c.estilista, (q) => q.query("delete from public.fabric_rolls where id = $1", [rolo.id]))).rejects.toThrow(/histórico/);
    // Rolo sem baixa sai; apagar o tecido leva todos.
    const livre = await novoRolo(c);
    await as(db, c.estilista, (q) => q.query("delete from public.fabric_rolls where id = $1", [livre.id]));
    expect((await db.query("select id from public.fabric_rolls where id = $1", [livre.id])).rows.length).toBe(0);
    // O lacre segura o tecido do produto: destrava antes.
    await db.query("update public.products set sealed_at = null where id = $1", [c.produto]);
    await db.query("delete from public.fabrics where id = $1", [c.tecido]);
    expect((await db.query("select id from public.fabric_rolls where org_id = $1", [c.orgId])).rows.length).toBe(0);
  });

  it("registra cadastro, reserva e baixa na atividade, só com números", async () => {
    const c = await cenario();
    const rolo = await novoRolo(c, { meters: 20 });
    const op = await novaOp(c);
    const r = await reservar(c, rolo.id, op.id);
    await confirmar(c.estilista, r.id, 7.5);
    const log = await db.query<{ action: string; meta: Record<string, unknown> }>(
      "select action, meta from public.activity_log where org_id = $1 and action like 'rolo_%' order by id",
      [c.orgId],
    );
    expect(log.rows.map((l) => l.action)).toEqual(["rolo_cadastrado", "rolo_reservado", "rolo_baixa"]);
    expect(log.rows[2]!.meta).toEqual({ numero: op.number, metros: 7.5 });
  });

  it("apagar a organização leva rolos e reservas, mesmo com baixa", async () => {
    const c = await cenario();
    const rolo = await novoRolo(c);
    const op = await novaOp(c);
    const r = await reservar(c, rolo.id, op.id);
    await confirmar(c.estilista, r.id, 3);
    await db.query("delete from public.orgs where id = $1", [c.orgId]);
    expect((await db.query("select id from public.fabric_rolls where id = $1", [rolo.id])).rows.length).toBe(0);
  });
});
