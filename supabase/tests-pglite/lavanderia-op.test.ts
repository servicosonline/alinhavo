import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";
import { entrarComo, lacrarPiloto, novaOrg } from "./helpers";

// Fase 13.9 · Etapa de lavanderia na OP (migração 20261220110000_lavanderia_na_op.sql).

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
  const dono = await createUser(db, `dono-lav${n}@f.com`);
  const estilista = await createUser(db, `est-lav${n}@f.com`);
  const leitura = await createUser(db, `lei-lav${n}@f.com`);
  const { id: orgId } = await novaOrg(db, dono);
  await entrarComo(db, dono, orgId, estilista, "estilista");
  await entrarComo(db, dono, orgId, leitura, "leitura");
  await db.query("update public.org_subscriptions set plan_id = 'confeccao', status = 'cortesia' where org_id = $1", [orgId]);
  return { orgId, dono, estilista, leitura };
}
type Ctx = Awaited<ReturnType<typeof cenario>>;

/** OP de um produto com (ou sem) lavanderia. Os campos entram antes do lacre, que os trava. */
async function novaOp(c: Ctx, laundry: { briefing?: string | null; cents?: number | null } = {}) {
  const productId = await as(db, c.dono, async (q) =>
    (
      await q.query<{ id: string }>("insert into public.products (org_id, name, laundry_briefing, laundry_cents) values ($1, 'Calça', $2, $3) returning id", [
        c.orgId,
        laundry.briefing ?? null,
        laundry.cents ?? null,
      ])
    ).rows[0]!.id,
  );
  await lacrarPiloto(db, productId);
  const id = await as(db, c.estilista, async (q) =>
    (await q.query<{ id: string }>("insert into public.production_orders (org_id, product_id, quantities) values ($1, $2, '{\"M\": 10}') returning id", [c.orgId, productId])).rows[0]!.id,
  );
  return { id, productId };
}

const muda = (who: User, id: string, set: string) => as(db, who, async (q) => (await q.query(`update public.production_orders set ${set} where id = $1 returning id`, [id])).rows.length);

const le = async (id: string) =>
  (
    await db.query<{ stage: string; name: string | null; sent: string | null; due: string | null; hoje: string }>(
      `select stage, laundry_name as name, laundry_sent_on::text as sent, laundry_due_on::text as due,
         (now() at time zone 'America/Sao_Paulo')::date::text as hoje from public.production_orders where id = $1`,
      [id],
    )
  ).rows[0]!;

describe("Fase 13.9 · lavanderia na OP", () => {
  it("o jeans passa pela lavanderia: entradas gravadas, saída no dia de Brasília e atividade sem o nome dela", async () => {
    const c = await cenario();
    const op = await novaOp(c, { briefing: "Estonada 35 min" });
    await muda(c.estilista, op.id, "stage = 'faccao'");
    await muda(c.estilista, op.id, "laundry_name = '  Lavanderia Azul ', laundry_due_on = '2099-01-10'");
    expect(await le(op.id)).toMatchObject({ name: "Lavanderia Azul", sent: null, due: "2099-01-10" });
    await muda(c.estilista, op.id, "stage = 'lavanderia'");
    const na = await le(op.id);
    expect(na).toMatchObject({ stage: "lavanderia", sent: na.hoje });
    await muda(c.estilista, op.id, "stage = 'acabamento'");
    expect(await le(op.id)).toMatchObject({ stage: "acabamento", name: "Lavanderia Azul", sent: na.hoje });

    const events = (await db.query<{ stage: string }>("select stage from public.production_order_events where order_id = $1 order by id", [op.id])).rows;
    expect(events.map((e) => e.stage)).toEqual(["corte", "faccao", "lavanderia", "acabamento"]);
    const log = (await db.query<{ meta: unknown }>("select meta from public.activity_log where org_id = $1 and action = 'op_etapa' order by id", [c.orgId])).rows;
    expect(log[1]!.meta).toEqual({ numero: 1, etapa: "lavanderia" });
    expect(JSON.stringify(log)).not.toContain("Azul");
  });

  it("só o custo já basta; sem briefing nem custo (ou em branco, ou zero), o produto não entra", async () => {
    const c = await cenario();
    const soCusto = await novaOp(c, { cents: 400 });
    expect(await muda(c.estilista, soCusto.id, "stage = 'lavanderia'")).toBe(1);
    for (const laundry of [{}, { briefing: " \n ", cents: 0 }]) {
      const blusa = await novaOp(c, laundry);
      await expect(muda(c.estilista, blusa.id, "stage = 'lavanderia'")).rejects.toThrow(/não passa pela lavanderia/);
      expect(await muda(c.estilista, blusa.id, "stage = 'acabamento'")).toBe(1);
    }
  });

  it("a OP que já passou por lá continua andando e pode voltar, mesmo que o produto perca o briefing", async () => {
    const c = await cenario();
    const op = await novaOp(c, { briefing: "Estonada" });
    await muda(c.estilista, op.id, "stage = 'lavanderia'");
    await db.query("update public.products set sealed_at = null where id = $1", [op.productId]);
    await db.query("update public.products set laundry_briefing = null where id = $1", [op.productId]);
    expect(await muda(c.estilista, op.id, "laundry_name = 'Azul'")).toBe(1);
    expect(await muda(c.estilista, op.id, "stage = 'pronto'")).toBe(1);
    expect(await muda(c.estilista, op.id, "stage = 'lavanderia'")).toBe(1);
  });

  it("datas: recusa o retorno antes da saída, mas prazo vencido não impede a troca de etapa; voltar à facção apaga a saída", async () => {
    const c = await cenario();
    const op = await novaOp(c, { briefing: "Estonada" });
    await expect(muda(c.estilista, op.id, "laundry_sent_on = '2026-12-20', laundry_due_on = '2026-12-19'")).rejects.toThrow(/antes da saída/);
    await muda(c.estilista, op.id, "laundry_due_on = '2020-01-01'");
    await muda(c.estilista, op.id, "stage = 'lavanderia'");
    const na = await le(op.id);
    expect(na).toMatchObject({ stage: "lavanderia", sent: na.hoje, due: "2020-01-01" });
    await muda(c.estilista, op.id, "stage = 'faccao'");
    expect(await le(op.id)).toMatchObject({ stage: "faccao", sent: null, due: "2020-01-01" });
    // A saída informada pela pessoa vale.
    await muda(c.estilista, op.id, "laundry_sent_on = '2019-12-20'");
    await muda(c.estilista, op.id, "stage = 'lavanderia'");
    expect((await le(op.id)).sent).toBe("2019-12-20");
  });

  it("remessa nova com a OP na lavanderia não a leva de volta para a facção", async () => {
    const c = await cenario();
    const op = await novaOp(c, { briefing: "Estonada" });
    await muda(c.estilista, op.id, "stage = 'lavanderia'");
    await as(db, c.estilista, (q) =>
      q.query(
        `insert into public.product_subcontract_lots (org_id, product_id, number, contractor_name, sent_quantities, order_id)
         values ($1, $2, 1, 'Facção Rio Norte', '{"M": 5}', $3)`,
        [c.orgId, op.productId, op.id],
      ),
    );
    expect((await le(op.id)).stage).toBe("lavanderia");
  });

  it("leitura não mexe, e fora do plano Confecção ninguém mexe", async () => {
    const c = await cenario();
    const op = await novaOp(c, { briefing: "Estonada" });
    expect(await muda(c.leitura, op.id, "laundry_name = 'X'")).toBe(0);
    expect(await muda(c.leitura, op.id, "stage = 'lavanderia'")).toBe(0);
    await db.query("update public.org_subscriptions set plan_id = 'modelista', status = 'ativa' where org_id = $1", [c.orgId]);
    expect(await muda(c.dono, op.id, "stage = 'lavanderia'")).toBe(0);
    expect(await muda(c.dono, op.id, "laundry_name = 'X'")).toBe(0);
    expect(await le(op.id)).toMatchObject({ stage: "corte", name: null });
  });
});
