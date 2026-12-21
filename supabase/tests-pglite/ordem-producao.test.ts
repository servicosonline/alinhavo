import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";
import { entrarComo, lacrarPiloto, novaOrg } from "./helpers";

// Fase 11.8 · Ordem de Produção (migração 20261216110000_ordem_de_producao.sql).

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
  const dono = await createUser(db, `dono-op${n}@f.com`);
  const estilista = await createUser(db, `est-op${n}@f.com`);
  const leitura = await createUser(db, `lei-op${n}@f.com`);
  const estranho = await createUser(db, `out-op${n}@f.com`);
  const { id: orgId } = await novaOrg(db, dono);
  await entrarComo(db, dono, orgId, estilista, "estilista");
  await entrarComo(db, dono, orgId, leitura, "leitura");
  await db.query("update public.org_subscriptions set plan_id = 'confeccao', status = 'cortesia' where org_id = $1", [orgId]);
  const produto = async (name: string) =>
    as(db, dono, async (q) => (await q.query<{ id: string }>("insert into public.products (org_id, name) values ($1, $2) returning id", [orgId, name])).rows[0]!.id);
  const cor = async (productId: string, name: string) =>
    as(db, dono, async (q) =>
      (await q.query<{ id: string }>("insert into public.product_colorways (org_id, product_id, name) values ($1, $2, $3) returning id", [orgId, productId, name])).rows[0]!.id,
    );
  return { orgId, dono, estilista, leitura, estranho, produto, cor };
}

type Ctx = Awaited<ReturnType<typeof cenario>>;
type Op = { id: string; number: number; stage: string; colorway_name: string | null };

/** OP de produto com a piloto lacrada (a trava da Fase 13.4 tem testes próprios). */
const novaOp = async (c: Ctx, productId: string, fields: { colorwayId?: string; quantities?: unknown; markerId?: string } = {}, who?: User): Promise<Op> => {
  await lacrarPiloto(db, productId);
  return as(db, who ?? c.estilista, async (q) =>
    (
      await q.query<Op>(
        `insert into public.production_orders (org_id, product_id, colorway_id, quantities, due_on, marker_id)
         values ($1, $2, $3, $4::jsonb, '2027-02-10', $5) returning id, number, stage, colorway_name`,
        [c.orgId, productId, fields.colorwayId ?? null, JSON.stringify(fields.quantities ?? { P: 10, M: 20, G: 10 }), fields.markerId ?? null],
      )
    ).rows[0]!,
  );
};

const remessa = (c: Ctx, productId: string, number: number, orderId: string | null) =>
  as(db, c.estilista, async (q) =>
    (
      await q.query<{ id: string; colorway_name: string | null }>(
        `insert into public.product_subcontract_lots (org_id, product_id, number, contractor_name, sent_quantities, order_id)
         values ($1, $2, $3, 'Facção Rio Norte', '{"P": 10}', $4) returning id, colorway_name`,
        [c.orgId, productId, number, orderId],
      )
    ).rows[0]!,
  );

const stageOf = async (id: string) =>
  (await db.query<{ stage: string }>("select stage from public.production_orders where id = $1", [id])).rows[0]!.stage;

describe("Fase 11.8 · Ordem de Produção", () => {
  it("numera por organização no banco (o número enviado não vale) e copia o nome da cor", async () => {
    const a = await cenario();
    const b = await cenario();
    const pa = await a.produto("Saia midi");
    const pb = await b.produto("Calça");
    const azul = await a.cor(pa, "Azul marinho");
    const op1 = await novaOp(a, pa, { colorwayId: azul });
    const op2 = await novaOp(a, pa);
    const outra = await novaOp(b, pb);
    expect([op1.number, op2.number, outra.number]).toEqual([1, 2, 1]);
    expect(op1.stage).toBe("corte");
    expect(op1.colorway_name).toBe("Azul marinho");
    // O número não muda por update (não há grant) nem por insert com número.
    await expect(as(db, a.dono, (q) => q.query("update public.production_orders set number = 9 where id = $1", [op1.id]))).rejects.toThrow();
    await expect(
      as(db, a.dono, (q) => q.query("insert into public.production_orders (org_id, product_id, number, quantities) values ($1, $2, 50, '{\"M\": 1}')", [a.orgId, pa])),
    ).rejects.toThrow();
  });

  it("recusa grade vazia, quantidade quebrada e cor ou risco de outro produto", async () => {
    const c = await cenario();
    const p = await c.produto("Saia");
    const outro = await c.produto("Blusa");
    const corDaBlusa = await c.cor(outro, "Preto");
    await expect(novaOp(c, p, { quantities: { P: 0, M: 0 } })).rejects.toThrow(/pelo menos uma peça/);
    await expect(novaOp(c, p, { quantities: { P: 1.5 } })).rejects.toThrow(/inteira/);
    await expect(novaOp(c, p, { quantities: { P: "10" } })).rejects.toThrow(/inteira/);
    await expect(novaOp(c, p, { colorwayId: corDaBlusa })).rejects.toThrow(/não é deste produto/);
    const marker = (
      await db.query<{ id: string }>(
        `insert into public.markers (org_id, product_id, number, pattern_version, width_mm, demand, length_mm, efficiency, layout)
         values ($1, $2, 1, 1, 1500, '{"P": 1}', 1000, 0.8, '{"schema": "1"}') returning id`,
        [c.orgId, outro],
      )
    ).rows[0]!.id;
    await expect(novaOp(c, p, { markerId: marker })).rejects.toThrow(/risco não é deste produto/);
    expect((await novaOp(c, outro, { markerId: marker })).number).toBeGreaterThan(0);
  });

  it("quem lê vê; leitura e estranho não criam; quem edita move e apaga; fora do Confecção não cria", async () => {
    const c = await cenario();
    const p = await c.produto("Vestido");
    const op = await novaOp(c, p);
    const seen = await as(db, c.leitura, async (q) => (await q.query("select id from public.production_orders where org_id = $1", [c.orgId])).rows.length);
    expect(seen).toBe(1);
    const hidden = await as(db, c.estranho, async (q) => (await q.query("select id from public.production_orders where org_id = $1", [c.orgId])).rows.length);
    expect(hidden).toBe(0);
    await expect(novaOp(c, p, {}, c.leitura)).rejects.toThrow();
    await expect(novaOp(c, p, {}, c.estranho)).rejects.toThrow();
    // Leitura não move (a RLS esconde a linha do update).
    await as(db, c.leitura, (q) => q.query("update public.production_orders set stage = 'pronto' where id = $1", [op.id]));
    expect(await stageOf(op.id)).toBe("corte");
    await as(db, c.estilista, (q) => q.query("update public.production_orders set stage = 'costura' where id = $1", [op.id]));
    expect(await stageOf(op.id)).toBe("costura");
    await expect(as(db, c.estilista, (q) => q.query("update public.production_orders set stage = 'voando' where id = $1", [op.id]))).rejects.toThrow();

    await db.query("update public.org_subscriptions set plan_id = 'estilista', status = 'ativa' where org_id = $1", [c.orgId]);
    await expect(novaOp(c, p)).rejects.toThrow();
    // Remessa ligada a OP também é do plano com produção.
    await expect(remessa(c, p, 1, op.id)).rejects.toThrow(/plano Confecção/);
    // Ler o que já existe continua.
    const still = await as(db, c.leitura, async (q) => (await q.query("select id from public.production_orders where org_id = $1", [c.orgId])).rows.length);
    expect(still).toBe(1);
  });

  it("a remessa da OP passa a OP para facção, herda a cor e não volta do acabamento; OP pronta ou cancelada recusa", async () => {
    const c = await cenario();
    const p = await c.produto("Saia midi");
    const azul = await c.cor(p, "Azul");
    const op = await novaOp(c, p, { colorwayId: azul });
    const lot = await remessa(c, p, 1, op.id);
    expect(lot.colorway_name).toBe("Azul");
    expect(await stageOf(op.id)).toBe("faccao");

    await as(db, c.estilista, (q) => q.query("update public.production_orders set stage = 'acabamento' where id = $1", [op.id]));
    await remessa(c, p, 2, op.id);
    expect(await stageOf(op.id)).toBe("acabamento");

    await as(db, c.estilista, (q) => q.query("update public.production_orders set stage = 'pronto' where id = $1", [op.id]));
    await expect(remessa(c, p, 3, op.id)).rejects.toThrow(/pronta/);
    await as(db, c.estilista, (q) => q.query("update public.production_orders set stage = 'cancelada' where id = $1", [op.id]));
    await expect(remessa(c, p, 3, op.id)).rejects.toThrow(/cancelada/);

    // OP de outro produto não recebe a remessa deste.
    const outro = await c.produto("Blusa");
    const opB = await novaOp(c, outro);
    await expect(remessa(c, p, 3, opB.id)).rejects.toThrow(/não é deste produto/);
    // Sem OP, a remessa continua como antes.
    await remessa(c, p, 3, null);
  });

  it("grava cada entrada de etapa (para o tempo por etapa) e a atividade sem dado pessoal", async () => {
    const c = await cenario();
    const p = await c.produto("Calça");
    const op = await novaOp(c, p);
    await remessa(c, p, 1, op.id);
    await as(db, c.estilista, (q) => q.query("update public.production_orders set stage = 'acabamento' where id = $1", [op.id]));
    await as(db, c.estilista, (q) => q.query("update public.production_orders set notes = 'só nota' where id = $1", [op.id]));
    const events = await as(db, c.leitura, async (q) =>
      (await q.query<{ stage: string; changed_by: string | null }>("select stage, changed_by from public.production_order_events where order_id = $1 order by id", [op.id])).rows,
    );
    expect(events.map((e) => e.stage)).toEqual(["corte", "faccao", "acabamento"]);
    expect(events.map((e) => e.changed_by)).toEqual([c.estilista.id, c.estilista.id, c.estilista.id]);
    await expect(as(db, c.dono, (q) => q.query("insert into public.production_order_events (org_id, order_id, stage) values ($1, $2, 'pronto')", [c.orgId, op.id]))).rejects.toThrow();

    const log = (await db.query<{ action: string; meta: Record<string, unknown> }>("select action, meta from public.activity_log where org_id = $1 and entity = 'production_order' order by id", [c.orgId])).rows;
    expect(log.map((l) => l.action)).toEqual(["op_criada", "op_etapa", "op_etapa"]);
    expect(log[1]!.meta).toEqual({ numero: 1, etapa: "faccao" });

    await as(db, c.estilista, (q) => q.query("delete from public.production_orders where id = $1", [op.id]));
    const lots = (await db.query<{ order_id: string | null }>("select order_id from public.product_subcontract_lots where org_id = $1", [c.orgId])).rows;
    expect(lots).toEqual([{ order_id: null }]);
  });

  it("apagar a organização leva OPs, etapas, remessas, facções e pagamentos", async () => {
    const c = await cenario();
    const p = await c.produto("Saia");
    const op = await novaOp(c, p);
    const lot = await remessa(c, p, 1, op.id);
    const f = (await db.query<{ contractor_id: string }>("select contractor_id from public.product_subcontract_lots where id = $1", [lot.id])).rows[0]!.contractor_id;
    await as(db, c.dono, (q) => q.query("insert into public.contractor_payments (org_id, contractor_id, amount_cents, lot_id) values ($1, $2, 100, $3)", [c.orgId, f, lot.id]));
    await db.query("delete from public.orgs where id = $1", [c.orgId]);
    for (const t of ["production_orders", "production_order_events", "product_subcontract_lots", "contractors", "contractor_payments"]) {
      expect((await db.query<{ n: number }>(`select count(*)::int as n from public.${t} where org_id = $1`, [c.orgId])).rows[0]!.n).toBe(0);
    }
  });
});

describe("Fase 14.7 · o produto vai para Produção com a OP", () => {
  const criarOp = (c: Ctx, productId: string, who: User) =>
    as(db, who, async (q) =>
      (
        await q.query<{ number: number }>(
          "select * from public.create_production_order(p_org_id => $1, p_product_id => $2, p_quantities => '{\"M\": 10}')",
          [c.orgId, productId],
        )
      ).rows[0]!,
    );
  const statusDe = async (productId: string) =>
    (await db.query<{ status: string }>("select status from public.products where id = $1", [productId])).rows[0]!.status;
  const entradas = async (productId: string) =>
    (await db.query<{ status: string }>("select status from public.product_status_events where product_id = $1 order by id", [productId])).rows.map(
      (r) => r.status,
    );

  it("a primeira OP passa o produto aprovado para Produção, com a entrada no tempo de produção", async () => {
    const c = await cenario();
    const calca = await c.produto("Calça");
    await as(db, c.dono, (q) => q.query("select public.set_product_status($1, 'aprovado')", [calca]));
    await lacrarPiloto(db, calca);
    expect((await criarOp(c, calca, c.estilista)).number).toBe(1);
    expect(await statusDe(calca)).toBe("producao");
    expect(await entradas(calca)).toEqual(["ideia", "aprovado", "producao"]);
    // A segunda OP não mexe em quem já está em Produção.
    expect((await criarOp(c, calca, c.estilista)).number).toBe(2);
    expect(await entradas(calca)).toEqual(["ideia", "aprovado", "producao"]);
  });

  it("vale de qualquer estágio e para o comprado pronto; o insert direto não muda o status", async () => {
    const c = await cenario();
    const blusa = await c.produto("Blusa");
    await as(db, c.dono, (q) => q.query("update public.products set sourcing_mode = 'private_label' where id = $1", [blusa]));
    await criarOp(c, blusa, c.dono);
    expect(await statusDe(blusa)).toBe("producao");
    const saia = await c.produto("Saia");
    await novaOp(c, saia);
    expect(await statusDe(saia)).toBe("ideia");
  });
});
