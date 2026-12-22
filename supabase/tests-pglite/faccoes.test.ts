import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser } from "./db";
import { entrarComo, novaOrg } from "./helpers";

// Fase 11.7 · Facções cadastradas, romaneio ligado e pagamentos (migração 20261216100000_faccoes.sql).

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
  const dono = await createUser(db, `dono-fc${n}@f.com`);
  const admin = await createUser(db, `adm-fc${n}@f.com`);
  const modelista = await createUser(db, `mod-fc${n}@f.com`);
  const leitura = await createUser(db, `lei-fc${n}@f.com`);
  const estranho = await createUser(db, `out-fc${n}@f.com`);
  const { id: orgId } = await novaOrg(db, dono);
  await entrarComo(db, dono, orgId, admin, "admin");
  await entrarComo(db, dono, orgId, modelista, "modelista");
  await entrarComo(db, dono, orgId, leitura, "leitura");
  await db.query("update public.org_subscriptions set plan_id = 'confeccao', status = 'cortesia' where org_id = $1", [orgId]);
  const produto = async (name: string) =>
    as(db, modelista, async (q) => (await q.query<{ id: string }>("insert into public.products (org_id, name) values ($1, $2) returning id", [orgId, name])).rows[0]!.id);
  return { orgId, dono, admin, modelista, leitura, estranho, produto };
}

type Ctx = Awaited<ReturnType<typeof cenario>>;

const novaFaccao = (c: Ctx, name: string, pct = 0) =>
  as(db, c.modelista, async (q) =>
    (await q.query<{ id: string }>("insert into public.contractors (org_id, name, contact, second_quality_pct) values ($1, $2, '(47) 9', $3) returning id", [c.orgId, name, pct]))
      .rows[0]!.id,
  );

const novaRemessa = (c: Ctx, productId: string, number: number, fields: { contractorId?: string; name?: string; rate?: number; sent?: Record<string, number> }) =>
  as(db, c.modelista, async (q) =>
    (
      await q.query<{ id: string; contractor_id: string; contractor_name: string; second_quality_pct: string }>(
        `insert into public.product_subcontract_lots (org_id, product_id, number, contractor_id, contractor_name, rate_cents, sent_quantities)
         values ($1, $2, $3, $4, $5, $6, $7::jsonb) returning id, contractor_id, contractor_name, second_quality_pct`,
        [c.orgId, productId, number, fields.contractorId ?? null, fields.name ?? "x", fields.rate ?? 800, JSON.stringify(fields.sent ?? { P: 10, M: 20 })],
      )
    ).rows[0]!,
  );

describe("Fase 11.7 · facções", () => {
  it("o romaneio ligado à facção copia o nome e a % da 2ª escolha; mudar a % depois não muda a remessa", async () => {
    const c = await cenario();
    const p = await c.produto("Saia midi");
    const f = await novaFaccao(c, "Facção Rio Norte", 50);
    const lot = await novaRemessa(c, p, 1, { contractorId: f, name: "qualquer" });
    expect(lot.contractor_id).toBe(f);
    expect(lot.contractor_name).toBe("Facção Rio Norte");
    expect(Number(lot.second_quality_pct)).toBe(50);

    await as(db, c.modelista, (q) => q.query("update public.contractors set second_quality_pct = 20 where id = $1", [f]));
    const depois = await as(db, c.leitura, async (q) => (await q.query<{ second_quality_pct: string }>("select second_quality_pct from public.product_subcontract_lots where id = $1", [lot.id])).rows[0]!);
    expect(Number(depois.second_quality_pct)).toBe(50);
  });

  it("romaneio só com o nome é ligado à facção do mesmo nome (sem diferença de maiúsculas) ou cria uma", async () => {
    const c = await cenario();
    const p = await c.produto("Calça");
    const f = await novaFaccao(c, "Costura Certa");
    const a = await novaRemessa(c, p, 1, { name: "  costura certa " });
    expect(a.contractor_id).toBe(f);
    const b = await novaRemessa(c, p, 2, { name: "Ateliê da Ana" });
    expect(b.contractor_id).not.toBe(f);
    const n = await as(db, c.leitura, async (q) => (await q.query<{ n: number }>("select count(*)::int as n from public.contractors where org_id = $1", [c.orgId])).rows[0]!.n);
    expect(n).toBe(2);
  });

  it("os romaneios antigos (sem facção) ganham uma facção por nome distinto", async () => {
    const c = await cenario();
    const p = await c.produto("Blusa");
    const q2 = await c.produto("Vestido");
    // Como estavam antes da migração: sem facção, só o nome.
    await db.query("alter table public.product_subcontract_lots disable trigger product_subcontract_lots_contractor");
    for (const [prod, num, name] of [
      [p, 1, "Facção Sul"],
      [p, 2, "facção sul "],
      [q2, 1, "Facção Leste"],
    ] as const) {
      await db.query(
        "insert into public.product_subcontract_lots (org_id, product_id, number, contractor_name, sent_quantities) values ($1, $2, $3, $4, '{\"M\": 5}')",
        [c.orgId, prod, num, name],
      );
    }
    await db.query("alter table public.product_subcontract_lots enable trigger product_subcontract_lots_contractor");
    const linked = (await db.query<{ n: number }>("select private.link_subcontract_lots($1) as n", [c.orgId])).rows[0]!.n;
    expect(linked).toBe(3);
    const rows = (
      await db.query<{ name: string; lots: number }>(
        `select c.name, count(l.id)::int as lots from public.contractors c join public.product_subcontract_lots l on l.contractor_id = c.id
          where c.org_id = $1 group by c.name order by c.name`,
        [c.orgId],
      )
    ).rows;
    expect(rows).toEqual([
      { name: "Facção Leste", lots: 1 },
      { name: "Facção Sul", lots: 2 },
    ]);
  });

  it("romaneio ou pagamento não aponta para a facção de outra organização", async () => {
    const a = await cenario();
    const b = await cenario();
    const fb = await novaFaccao(b, "Facção da outra");
    const pa = await a.produto("Saia");
    await expect(novaRemessa(a, pa, 1, { contractorId: fb })).rejects.toThrow();
    await expect(
      as(db, a.dono, (q) => q.query("insert into public.contractor_payments (org_id, contractor_id, amount_cents) values ($1, $2, 1000)", [a.orgId, fb])),
    ).rejects.toThrow();
  });

  it("pagamento: dono e admin registram e leem; modelista e leitura não; a remessa citada tem que ser da facção", async () => {
    const c = await cenario();
    const p = await c.produto("Saia");
    const f = await novaFaccao(c, "Facção A");
    const g = await novaFaccao(c, "Facção B");
    const lot = await novaRemessa(c, p, 1, { contractorId: f });
    await as(db, c.dono, (q) => q.query("insert into public.contractor_payments (org_id, contractor_id, amount_cents, lot_id) values ($1, $2, 5000, $3)", [c.orgId, f, lot.id]));
    await as(db, c.admin, (q) => q.query("insert into public.contractor_payments (org_id, contractor_id, amount_cents) values ($1, $2, 2500)", [c.orgId, f]));
    await expect(
      as(db, c.modelista, (q) => q.query("insert into public.contractor_payments (org_id, contractor_id, amount_cents) values ($1, $2, 100)", [c.orgId, f])),
    ).rejects.toThrow();
    await expect(
      as(db, c.dono, (q) => q.query("insert into public.contractor_payments (org_id, contractor_id, amount_cents, lot_id) values ($1, $2, 100, $3)", [c.orgId, g, lot.id])),
    ).rejects.toThrow(/não é desta facção/);
    await expect(
      as(db, c.dono, (q) => q.query("insert into public.contractor_payments (org_id, contractor_id, amount_cents) values ($1, $2, 0)", [c.orgId, f])),
    ).rejects.toThrow();

    const total = (u: typeof c.dono) =>
      as(db, u, async (q) => (await q.query<{ s: number | null }>("select sum(amount_cents)::int as s from public.contractor_payments where org_id = $1", [c.orgId])).rows[0]!.s);
    expect(await total(c.dono)).toBe(7500);
    expect(await total(c.admin)).toBe(7500);
    expect(await total(c.modelista)).toBeNull();
    expect(await total(c.leitura)).toBeNull();
    expect(await total(c.estranho)).toBeNull();

    // Ninguém altera um pagamento (apaga e registra de novo).
    await expect(as(db, c.dono, (q) => q.query("update public.contractor_payments set amount_cents = 1 where org_id = $1", [c.orgId]))).rejects.toThrow();
    // Apagar a remessa deixa o pagamento, sem ela.
    await as(db, c.modelista, (q) => q.query("delete from public.product_subcontract_lots where id = $1", [lot.id]));
    expect(await total(c.dono)).toBe(7500);
  });

  it("cadastro: membro lê, leitura não escreve, estranho não vê; ninguém apaga facção", async () => {
    const c = await cenario();
    const p = await c.produto("Saia");
    const f = await novaFaccao(c, "Facção Única");
    await novaRemessa(c, p, 1, { contractorId: f });
    const ver = (u: typeof c.dono) => as(db, u, async (q) => (await q.query("select id from public.contractors where org_id = $1", [c.orgId])).rows.length);
    expect(await ver(c.leitura)).toBe(1);
    expect(await ver(c.estranho)).toBe(0);
    await expect(
      as(db, c.leitura, (q) => q.query("insert into public.contractors (org_id, name) values ($1, 'Nova')", [c.orgId])),
    ).rejects.toThrow();
    const updated = await as(db, c.leitura, async (q) => (await q.query("update public.contractors set active = false where id = $1 returning id", [f])).rows.length);
    expect(updated).toBe(0);
    // Mesmo nome (com outra caixa) não duplica.
    await expect(novaFaccao(c, "facção única")).rejects.toThrow();
    // CPF/CNPJ só válido.
    await expect(as(db, c.modelista, (q) => q.query("update public.contractors set document = '12345678900' where id = $1", [f]))).rejects.toThrow();
    await as(db, c.modelista, (q) => q.query("update public.contractors set document = '11222333000181' where id = $1", [f]));
    await as(db, c.modelista, (q) => q.query("update public.contractors set document = '12ABC34501DE35' where id = $1", [f]));
    // Ninguém apaga uma facção (desativa).
    await expect(as(db, c.dono, (q) => q.query("delete from public.contractors where id = $1", [f]))).rejects.toThrow();
    // Desativar vale.
    await as(db, c.modelista, (q) => q.query("update public.contractors set active = false where id = $1", [f]));
  });

  it("fora do plano Confecção (Modelista ou Estilista) não cadastra facção nem registra pagamento", async () => {
    const c = await cenario();
    const f = await novaFaccao(c, "Facção X");
    for (const plan of ["modelista", "estilista"]) {
      await db.query("update public.org_subscriptions set plan_id = $2, status = 'ativa' where org_id = $1", [c.orgId, plan]);
      await expect(novaFaccao(c, `Outra ${plan}`)).rejects.toThrow();
      await expect(
        as(db, c.dono, (q) => q.query("insert into public.contractor_payments (org_id, contractor_id, amount_cents) values ($1, $2, 100)", [c.orgId, f])),
      ).rejects.toThrow();
    }
    // O romaneio pelo nome (o Estilista também tem romaneio) não cadastra facção fora do plano.
    await db.query("update public.org_subscriptions set plan_id = 'estilista', status = 'ativa' where org_id = $1", [c.orgId]);
    const p = await c.produto("Saia estilista");
    const lot = await novaRemessa(c, p, 1, { name: "Facção Nova Estilista" });
    expect(lot.contractor_id).toBeNull();
    const n = (await db.query<{ n: number }>("select count(*)::int as n from public.contractors where org_id = $1", [c.orgId])).rows[0]!.n;
    expect(n).toBe(1);
    // A mensagem do plano existe para a tela.
    await db.query("update public.org_subscriptions set plan_id = 'modelista' where org_id = $1", [c.orgId]);
    await expect(db.query("select private.require_plan($1, 'producao')", [c.orgId])).rejects.toThrow(/facções e da produção é do plano Confecção/);
  });

  it("apagar a organização leva facções, remessas e pagamentos", async () => {
    const c = await cenario();
    const p = await c.produto("Saia");
    const f = await novaFaccao(c, "Facção Apagar");
    const lot = await novaRemessa(c, p, 1, { contractorId: f });
    await as(db, c.dono, (q) => q.query("insert into public.contractor_payments (org_id, contractor_id, amount_cents, lot_id) values ($1, $2, 100, $3)", [c.orgId, f, lot.id]));
    await db.query("delete from public.orgs where id = $1", [c.orgId]);
    for (const t of ["contractors", "contractor_payments", "product_subcontract_lots"]) {
      expect((await db.query<{ n: number }>(`select count(*)::int as n from public.${t} where org_id = $1`, [c.orgId])).rows[0]!.n).toBe(0);
    }
  });

  it("grava a atividade sem o nome da facção", async () => {
    const c = await cenario();
    const f = await novaFaccao(c, "Facção Registro");
    await as(db, c.modelista, (q) => q.query("update public.contractors set active = false where id = $1", [f]));
    await as(db, c.dono, (q) => q.query("insert into public.contractor_payments (org_id, contractor_id, amount_cents) values ($1, $2, 1234)", [c.orgId, f]));
    const rows = await as(db, c.dono, async (q) =>
      (await q.query<{ action: string; meta: Record<string, unknown> }>("select action, meta from public.activity_log where org_id = $1 and entity = 'contractor' order by id", [c.orgId])).rows,
    );
    expect(rows.map((r) => r.action)).toEqual(["faccao_cadastrada", "faccao_desativada", "pagamento_faccao"]);
    expect(rows[2]!.meta).toEqual({ amount_cents: 1234 });
    expect(JSON.stringify(rows)).not.toContain("Registro");
  });
});
