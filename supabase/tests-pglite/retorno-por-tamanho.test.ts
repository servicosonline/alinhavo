import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser } from "./db";
import { entrarComo, novaOrg } from "./helpers";

// Fase 13.8 · Retorno da facção por tamanho (migração 20261220100000_retorno_por_tamanho.sql).

let db: PGlite;

beforeAll(async () => {
  db = await createDb();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

let seq = 0;
/** O lote do relatório: 120 peças enviadas a uma facção com link. */
async function cenario(sent: Record<string, number> = { P: 30, M: 60, G: 30 }) {
  const n = ++seq;
  const dono = await createUser(db, `dono-rt${n}@f.com`);
  const modelista = await createUser(db, `mod-rt${n}@f.com`);
  const leitura = await createUser(db, `lei-rt${n}@f.com`);
  const { id: orgId } = await novaOrg(db, dono);
  await entrarComo(db, dono, orgId, modelista, "modelista");
  await entrarComo(db, dono, orgId, leitura, "leitura");
  await db.query("update public.org_subscriptions set plan_id = 'confeccao', status = 'cortesia' where org_id = $1", [orgId]);
  return as(db, modelista, async (q) => {
    const id = async (sql: string, params: unknown[]) => (await q.query<{ id: string }>(sql, params)).rows[0]!.id;
    const produto = await id("insert into public.products (org_id, name) values ($1, 'Calça reta') returning id", [orgId]);
    const faccao = await id("insert into public.contractors (org_id, name) values ($1, 'Facção A') returning id", [orgId]);
    const lot = await id(
      `insert into public.product_subcontract_lots (org_id, product_id, number, contractor_id, contractor_name, rate_cents, sent_quantities)
       values ($1, $2, 1, $3, 'x', 900, $4::jsonb) returning id`,
      [orgId, produto, faccao, JSON.stringify(sent)],
    );
    const token = (await q.query<{ token: string }>("select token from public.create_contractor_link($1)", [faccao])).rows[0]!.token;
    return { orgId, dono, modelista, leitura, lot, token };
  });
}
type Cenario = Awaited<ReturnType<typeof cenario>>;
type Sizes = Record<string, { first?: unknown; second?: unknown; lost?: unknown }>;

const receber = (c: Cenario, qty: Record<string, number>) =>
  as(db, null, (q) => q.query("select public.contractor_confirm_receipt($1, $2, $3::jsonb)", [c.token, c.lot, JSON.stringify(qty)]));
const informar = (c: Cenario, sizes: unknown) =>
  as(db, null, (q) => q.query("select public.contractor_report_return(p_token => $1, p_lot_id => $2, p_sizes => $3::jsonb)", [c.token, c.lot, JSON.stringify(sizes)]));
const conferir = (c: Cenario, sizes: unknown, quem = c.modelista) =>
  as(db, quem, async (q) => (await q.query("update public.product_subcontract_lots set returned_by_size = $2::jsonb where id = $1 returning id", [c.lot, JSON.stringify(sizes)])).rows.length);
const linha = async (c: Cenario) =>
  (await db.query<Record<string, unknown>>("select * from public.product_subcontract_lots where id = $1", [c.lot])).rows[0]!;
const totais = (r: Record<string, unknown>, p: "declared" | "returned") =>
  p === "declared" ? [r.declared_first_qty, r.declared_second_qty, r.declared_lost_qty] : [r.returned_first_qty, r.returned_second_qty, r.lost_qty];

const RETORNO: Sizes = { P: { first: 28, second: 2, lost: 0 }, M: { first: 55, second: 3, lost: 1 }, G: { first: 28, second: 1, lost: 1 } };

describe("Fase 13.8 · retorno por tamanho", () => {
  it("o lote de 120: chega 1 M a menos, volta por tamanho, e os totais saem da soma", async () => {
    const c = await cenario();
    await receber(c, { M: 59 });
    await informar(c, RETORNO);
    let r = await linha(c);
    expect(r.declared_by_size).toEqual(RETORNO);
    expect(totais(r, "declared")).toEqual([111, 6, 2]);
    // Declarado: o conferido não muda.
    expect(r.returned_by_size).toBeNull();
    expect(totais(r, "returned")).toEqual([0, 0, 0]);

    await conferir(c, RETORNO);
    r = await linha(c);
    expect(r.returned_by_size).toEqual(RETORNO);
    expect(totais(r, "returned")).toEqual([111, 6, 2]);
    // Gravar só os tamanhos também marca a conferência (senão ficaria a conferir para sempre).
    expect(new Date(r.return_checked_at as string) >= new Date(r.declared_at as string)).toBe(true);

    const v = await as(db, null, async (q) => (await q.query<{ v: { lots: Record<string, unknown>[] } }>("select public.public_contractor($1) as v", [c.token])).rows[0]!.v);
    expect(v.lots[0]).toMatchObject({ declared_by_size: RETORNO, returned_by_size: RETORNO, lost_qty: 2 });
  });

  it("a facção informa até o que confirmou ter recebido; sem confirmar, até o enviado", async () => {
    const c = await cenario({ P: 10, M: 20 });
    await expect(informar(c, { M: { first: 21 } })).rejects.toThrow(/No tamanho M, o retorno \(21\) passa das 20 peças enviadas/);
    await receber(c, { M: 19 });
    await expect(informar(c, { M: { first: 20 } })).rejects.toThrow(/19 peças que você confirmou ter recebido/);
    await informar(c, { M: { first: 18, lost: 1 } });
    expect((await linha(c)).declared_by_size).toEqual({ M: { first: 18, second: 0, lost: 1 } });
    // Só os totais seguem o mesmo limite.
    await expect(
      as(db, null, (q) => q.query("select public.contractor_report_return($1, $2, 30, 0, 0)", [c.token, c.lot])),
    ).rejects.toThrow(/passa das 29 peças recebidas/);
  });

  it("recusa tamanho de fora, número quebrado, texto, negativo e tudo zero", async () => {
    const c = await cenario({ P: 10 });
    await expect(informar(c, { GG: { first: 1 } })).rejects.toThrow(/GG não está nesta remessa/);
    for (const first of [1.5, "3", -1, null]) await expect(informar(c, { P: { first } })).rejects.toThrow(/números inteiros/);
    await expect(informar(c, { P: 3 })).rejects.toThrow(/1ª, 2ª e extravio/);
    await expect(informar(c, [])).rejects.toThrow(/cada tamanho/);
    await expect(informar(c, { P: { first: 0 } })).rejects.toThrow(/pelo menos uma peça/);
  });

  it("os mesmos totais em outros tamanhos voltam a ficar a conferir; iguais, não", async () => {
    const c = await cenario({ P: 10, M: 20 });
    const aConferir = async () => {
      const r = await linha(c);
      return new Date(r.declared_at as string) > new Date(r.return_checked_at as string);
    };
    await informar(c, { P: { first: 5 }, M: { first: 10 } });
    await conferir(c, { P: { first: 5 }, M: { first: 10 } });
    await informar(c, { P: { first: 5 }, M: { first: 10 } });
    expect(await aConferir()).toBe(false);
    await informar(c, { P: { first: 6 }, M: { first: 9 } });
    expect(await aConferir()).toBe(true);
  });

  it("a contagem da confecção vai até o enviado, mesmo que a facção tenha contado menos", async () => {
    const c = await cenario({ M: 20 });
    await receber(c, { M: 18 });
    await conferir(c, { M: { first: 20 } });
    expect(totais(await linha(c), "returned")).toEqual([20, 0, 0]);
    await expect(conferir(c, { M: { first: 21 } })).rejects.toThrow(/passa das 20/);
  });

  it("romaneio de antes: só os totais continuam valendo, e total novo apaga a divisão antiga", async () => {
    const c = await cenario({ P: 10, M: 20 });
    const soTotais = (n: number) => as(db, c.modelista, (q) => q.query("update public.product_subcontract_lots set returned_first_qty = $2, status = 'parcial' where id = $1", [c.lot, n]));
    await soTotais(12);
    let r = await linha(c);
    expect([r.returned_by_size, r.returned_first_qty]).toEqual([null, 12]);
    await conferir(c, { P: { first: 10 } });
    await soTotais(15);
    r = await linha(c);
    expect([r.returned_by_size, r.returned_first_qty]).toEqual([null, 15]);
    // Total errado junto com os tamanhos: vale a soma.
    await as(db, c.modelista, (q) =>
      q.query("update public.product_subcontract_lots set returned_by_size = '{\"P\": {\"first\": 4}}', returned_first_qty = 99 where id = $1", [c.lot]),
    );
    expect(totais(await linha(c), "returned")).toEqual([4, 0, 0]);
    // A facção que ainda informa só os totais também apaga a divisão que tinha informado.
    await informar(c, { P: { first: 4 } });
    await as(db, null, (q) => q.query("select public.contractor_report_return($1, $2, 8, 0, 0, 'ok')", [c.token, c.lot]));
    r = await linha(c);
    expect([r.declared_by_size, r.declared_first_qty]).toEqual([null, 8]);
  });

  it("mudar outra coisa na remessa não mexe no retorno; leitura não confere e ninguém do painel escreve o declarado", async () => {
    const c = await cenario({ M: 20 });
    await conferir(c, { M: { first: 5 } });
    await as(db, c.modelista, (q) => q.query("update public.product_subcontract_lots set return_notes = 'ok', status = 'parcial' where id = $1", [c.lot]));
    expect((await linha(c)).returned_by_size).toEqual({ M: { first: 5, second: 0, lost: 0 } });
    expect(await conferir(c, { M: { first: 6 } }, c.leitura)).toBe(0);
    await expect(
      as(db, c.dono, (q) => q.query("update public.product_subcontract_lots set declared_by_size = '{}' where id = $1", [c.lot])),
    ).rejects.toThrow(/permission denied/);
  });
});
