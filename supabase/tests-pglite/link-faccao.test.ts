import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser } from "./db";
import { entrarComo, novaOrg } from "./helpers";

// Fase 11.9 · O link da facção (migração 20261216120000_link_faccao.sql).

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
  const dono = await createUser(db, `dono-lk${n}@f.com`);
  const admin = await createUser(db, `adm-lk${n}@f.com`);
  const modelista = await createUser(db, `mod-lk${n}@f.com`);
  const leitura = await createUser(db, `lei-lk${n}@f.com`);
  const { id: orgId } = await novaOrg(db, dono);
  await entrarComo(db, dono, orgId, admin, "admin");
  await entrarComo(db, dono, orgId, modelista, "modelista");
  await entrarComo(db, dono, orgId, leitura, "leitura");
  await db.query("update public.org_subscriptions set plan_id = 'confeccao', status = 'cortesia' where org_id = $1", [orgId]);
  const produto = await as(db, modelista, async (q) =>
    (await q.query<{ id: string }>("insert into public.products (org_id, name, reference) values ($1, 'Saia midi', 'REF-1') returning id", [orgId])).rows[0]!.id,
  );
  const faccao = async (name: string) =>
    as(db, modelista, async (q) =>
      (await q.query<{ id: string }>("insert into public.contractors (org_id, name, notes, document) values ($1, $2, 'nota interna', '52998224725') returning id", [orgId, name])).rows[0]!.id,
    );
  let num = 0;
  const remessa = async (contractorId: string, status = "enviado") =>
    as(db, modelista, async (q) =>
      (
        await q.query<{ id: string }>(
          `insert into public.product_subcontract_lots (org_id, product_id, number, contractor_id, contractor_name, rate_cents, sent_quantities, status, return_notes)
           values ($1, $2, $3, $4, 'x', 800, '{"P": 10, "M": 20}', $5, 'conferência interna') returning id`,
          [orgId, produto, ++num, contractorId, status],
        )
      ).rows[0]!.id,
    );
  const link = async (contractorId: string, days: number | null = null) =>
    as(db, modelista, async (q) =>
      (await q.query<{ id: string; token: string }>("select * from public.create_contractor_link($1, $2)", [contractorId, days])).rows[0]!,
    );
  return { orgId, dono, admin, modelista, leitura, produto, faccao, remessa, link };
}

const ver = (token: string) =>
  as(db, null, async (q) => (await q.query<{ v: Record<string, unknown> | null }>("select public.public_contractor($1) as v", [token])).rows[0]!.v);
const confirmar = (token: string, lot: string, qty: unknown, notes: string | null = null) =>
  as(db, null, (q) => q.query("select public.contractor_confirm_receipt($1, $2, $3::jsonb, $4)", [token, lot, JSON.stringify(qty), notes]));
const retorno = (token: string, lot: string, a: number, b: number, c: number) =>
  as(db, null, (q) => q.query("select public.contractor_report_return($1, $2, $3, $4, $5, 'ok')", [token, lot, a, b, c]));
const lotRow = async (id: string) =>
  (
    await db.query<Record<string, unknown>>(
      "select status, returned_first_qty, returned_second_qty, lost_qty, declared_first_qty, declared_second_qty, declared_lost_qty, declared_at, received_quantities, return_checked_at from public.product_subcontract_lots where id = $1",
      [id],
    )
  ).rows[0]!;

describe("Fase 11.9 · link da facção", () => {
  it("o link mostra só as remessas da facção, campo a campo, sem nada interno", async () => {
    const c = await cenario();
    const a = await c.faccao("Facção A");
    const b = await c.faccao("Facção B");
    const la = await c.remessa(a);
    await c.remessa(b);
    await c.remessa(a, "cancelado");
    const { token } = await c.link(a);
    const v = (await ver(token))!;
    expect(v.contractor_name).toBe("Facção A");
    const lots = v.lots as Record<string, unknown>[];
    expect(lots.map((l) => l.id)).toEqual([la]);
    expect(lots[0]!.product_name).toBe("Saia midi");
    const text = JSON.stringify(v);
    for (const secret of ["nota interna", "52998224725", "conferência interna", "contractor_id", "org_id"]) expect(text).not.toContain(secret);
    // Abertura marcada.
    const opened = (await db.query<{ open_count: number }>("select open_count from public.contractor_links where token = $1", [token])).rows[0]!;
    expect(opened.open_count).toBe(1);
  });

  it("confirmar o recebimento e informar o retorno ficam declarados; o conferido e o saldo não mudam até a confecção conferir", async () => {
    const c = await cenario();
    const a = await c.faccao("Facção A");
    const lot = await c.remessa(a);
    const { token } = await c.link(a);

    await confirmar(token, lot, { P: 10, M: 18 });
    let r = await lotRow(lot);
    expect(r.received_quantities).toEqual({ P: 10, M: 18 });

    await retorno(token, lot, 25, 2, 1);
    r = await lotRow(lot);
    expect([r.declared_first_qty, r.declared_second_qty, r.declared_lost_qty]).toEqual([25, 2, 1]);
    expect([r.returned_first_qty, r.returned_second_qty, r.lost_qty, r.status]).toEqual([0, 0, 0, "enviado"]);
    expect(r.return_checked_at).toBeNull();

    // A confecção confere (o mesmo update da tela) e o conferido passa a valer.
    await as(db, c.modelista, (q) =>
      q.query("update public.product_subcontract_lots set returned_first_qty = 25, returned_second_qty = 2, lost_qty = 1, status = 'concluido' where id = $1", [lot]),
    );
    r = await lotRow(lot);
    expect([r.returned_first_qty, r.returned_second_qty, r.lost_qty, r.status]).toEqual([25, 2, 1, "concluido"]);
    expect(r.return_checked_at).not.toBeNull();
    // Encerrada, a facção não informa mais nada.
    await expect(retorno(token, lot, 26, 2, 0)).rejects.toThrow(/encerrada/);
  });

  it("declarar de novo os mesmos números não deixa a remessa a conferir para sempre", async () => {
    const c = await cenario();
    const a = await c.faccao("Facção A");
    const lot = await c.remessa(a);
    const { token } = await c.link(a);
    const conferir = () =>
      as(db, c.modelista, (q) =>
        q.query("update public.product_subcontract_lots set returned_first_qty = 25, returned_second_qty = 2, lost_qty = 1, status = 'parcial' where id = $1", [lot]),
      );
    const checked = async () => {
      const r = await lotRow(lot);
      return new Date(r.return_checked_at as string) >= new Date(r.declared_at as string);
    };
    await retorno(token, lot, 25, 2, 1);
    await conferir();
    expect(await checked()).toBe(true);
    // A facção manda de novo o mesmo (o formulário vem preenchido): continua conferido.
    await retorno(token, lot, 25, 2, 1);
    expect(await checked()).toBe(true);
    // Mudou o número: volta a conferir; conferir com os mesmos números do conferido resolve.
    await retorno(token, lot, 26, 2, 1);
    expect(await checked()).toBe(false);
    await conferir();
    expect(await checked()).toBe(true);
  });

  it("recusa tamanho fora da remessa, quantidade quebrada e retorno maior que o enviado", async () => {
    const c = await cenario();
    const a = await c.faccao("Facção A");
    const lot = await c.remessa(a);
    const { token } = await c.link(a);
    await expect(confirmar(token, lot, { GG: 1 })).rejects.toThrow(/não está nesta remessa/);
    await expect(confirmar(token, lot, { P: 1.5 })).rejects.toThrow(/inteiro/);
    await expect(retorno(token, lot, 30, 1, 0)).rejects.toThrow(/passa das 30/);
    await expect(retorno(token, lot, -1, 0, 0)).rejects.toThrow();
    // Tamanho que não veio conta como o enviado.
    await confirmar(token, lot, { M: 19 });
    expect((await lotRow(lot)).received_quantities).toEqual({ P: 10, M: 19 });
  });

  it("link revogado, vencido, trocado, de facção desativada, fora do plano ou de outra facção não mostra nem escreve", async () => {
    const c = await cenario();
    const a = await c.faccao("Facção A");
    const b = await c.faccao("Facção B");
    const lotA = await c.remessa(a);
    const lotB = await c.remessa(b);
    const first = await c.link(a);
    // Trocar o link revoga o anterior (um ativo por facção).
    const second = await c.link(a);
    expect(await ver(first.token)).toBeNull();
    await expect(confirmar(first.token, lotA, { P: 10 })).rejects.toThrow(/não vale mais/);
    expect(await ver(second.token)).not.toBeNull();

    // Token de A na remessa de B.
    await expect(confirmar(second.token, lotB, { P: 10 })).rejects.toThrow(/não é desta facção/);
    await expect(retorno(second.token, lotB, 1, 0, 0)).rejects.toThrow(/não é desta facção/);

    // Token qualquer.
    expect(await ver("00000000-0000-4000-8000-000000000000")).toBeNull();

    // Vencido.
    const lb = await c.link(b, 1);
    await db.query("update public.contractor_links set expires_at = now() - interval '1 minute' where id = $1", [lb.id]);
    expect(await ver(lb.token)).toBeNull();

    // Facção desativada.
    await as(db, c.modelista, (q) => q.query("update public.contractors set active = false where id = $1", [a]));
    expect(await ver(second.token)).toBeNull();
    await as(db, c.modelista, (q) => q.query("update public.contractors set active = true where id = $1", [a]));
    expect(await ver(second.token)).not.toBeNull();

    // Fora do plano Confecção.
    await db.query("update public.org_subscriptions set plan_id = 'estilista', status = 'ativa' where org_id = $1", [c.orgId]);
    expect(await ver(second.token)).toBeNull();
    await db.query("update public.org_subscriptions set plan_id = 'confeccao', status = 'cortesia' where org_id = $1", [c.orgId]);

    // Revogado pela confecção.
    await as(db, c.modelista, (q) => q.query("select public.revoke_contractor_link($1)", [second.id]));
    expect(await ver(second.token)).toBeNull();
  });

  it("quem lê o token e quem cria; anon não lê tabela nenhuma nem escreve as colunas da facção pelo app", async () => {
    const c = await cenario();
    const a = await c.faccao("Facção A");
    const lot = await c.remessa(a);
    await c.link(a);
    await expect(as(db, c.leitura, (q) => q.query("select * from public.create_contractor_link($1)", [a]))).rejects.toThrow();
    const leituraVe = await as(db, c.leitura, async (q) => (await q.query("select token from public.contractor_links")).rows.length);
    expect(leituraVe).toBe(0);
    const modVe = await as(db, c.modelista, async (q) => (await q.query("select token from public.contractor_links")).rows.length);
    expect(modVe).toBe(1);
    // Sem conta: erro de permissão ou nenhuma linha (a RLS esconde).
    const anonRows = (sql: string) =>
      as(db, null, async (q) => (await q.query(sql)).rows.length).then(
        (n) => n,
        () => 0,
      );
    expect(await anonRows("select token from public.contractor_links")).toBe(0);
    expect(await anonRows("select id from public.product_subcontract_lots")).toBe(0);
    // A confecção não escreve o declarado pelo app.
    await expect(as(db, c.dono, (q) => q.query("update public.product_subcontract_lots set declared_first_qty = 5 where id = $1", [lot]))).rejects.toThrow();
    // Facção desativada não ganha link.
    await as(db, c.modelista, (q) => q.query("update public.contractors set active = false where id = $1", [a]));
    await expect(c.link(a)).rejects.toThrow(/Reative/);
  });

  it("avisa dono e admin pelo sino só quando muda, e registra a atividade sem conta e sem o nome", async () => {
    const c = await cenario();
    const a = await c.faccao("Facção A");
    const lot = await c.remessa(a);
    const { token } = await c.link(a);
    await confirmar(token, lot, { P: 10, M: 20 });
    await confirmar(token, lot, { P: 10, M: 20 });
    await retorno(token, lot, 28, 2, 0);
    await retorno(token, lot, 28, 2, 0);
    const notes = (
      await db.query<{ title: string; audience_value: string }>("select title, audience_value from public.notifications where link like $1 order by created_at", [`/painel/${c.orgId}/%`])
    ).rows;
    // 2 eventos × (dono + admin).
    expect(notes).toHaveLength(4);
    expect(new Set(notes.map((n) => n.audience_value))).toEqual(new Set([c.dono.id, c.admin.id]));
    expect(notes.map((n) => n.title)).toContain("Retorno da facção a conferir");
    const log = (
      await db.query<{ action: string; user_id: string | null; meta: Record<string, unknown> }>(
        "select action, user_id, meta from public.activity_log where org_id = $1 and action like 'faccao_%' and action <> 'faccao_cadastrada' order by id",
        [c.orgId],
      )
    ).rows;
    expect(log.map((l) => l.action)).toEqual(["faccao_link_criado", "faccao_confirmou_recebimento", "faccao_informou_retorno"]);
    expect(log[1]!.user_id).toBeNull();
    expect(JSON.stringify(log)).not.toContain("Facção A");
  });

  it("apagar a organização leva os links", async () => {
    const c = await cenario();
    const a = await c.faccao("Facção A");
    await c.remessa(a);
    await c.link(a);
    await db.query("delete from public.orgs where id = $1", [c.orgId]);
    expect((await db.query<{ n: number }>("select count(*)::int as n from public.contractor_links where org_id = $1", [c.orgId])).rows[0]!.n).toBe(0);
  });
});
