import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TeamRole } from "../../apps/web/src/lib/invite-price";
import { packCost } from "../../apps/web/src/lib/pack-cost";
import { saia } from "../../packages/export/src/fixture";
import { buildTechPack, type TechPackData } from "../../packages/export/src/tech-pack";
import { applyMigration, as, createDb, createUser, type User } from "./db";
import { aceitar, contar, convidar, entrarComo, lacrarPiloto, novaOrg } from "./helpers";

// Fase 18.5, parte 1 · o acesso "Ver valores" (migração 20261231110000_acesso_ver_valores.sql).

const MIGRACAO = "20261231110000_acesso_ver_valores.sql";
const DOC = JSON.stringify({ schema: 4, unit: "mm", sizes: ["M"], baseSize: "M", pieces: [], seams: [] });
const SEM_ACESSO = /Ver valores/;
const PAPEIS: TeamRole[] = ["owner", "admin", "modelista", "estilista", "leitura"];

/** Uma ficha com todos os valores que ela pode ter, montada pelo código do app. */
const FICHA = JSON.parse(
  JSON.stringify(
    buildTechPack({
      generatedAt: "2026-12-30T12:00:00Z",
      product: { reference: "R1", name: "Saia", status: "aprovado", collection: "Verão", mixTier: "elaborado", targetPriceCents: 29991, costCeilingCents: 1511 },
      pattern: { name: "Saia", version: 1, document: saia() },
      fabric: { name: "Sarja", composition: "algodão", widthMm: 1500, weightGsm: 280, priceCents: 3993, pricePerKgCents: 9517, shrinkageWarpPct: 1, shrinkageWeftPct: 1 },
      trims: [{ name: "Zíper", quantity: 1, unit: "un", unitPriceCents: 257 }],
      operations: { sewingCents: 613, laundryCents: 419, wastePct: 5 },
      operationalSequence: [{ order: 1, operation: "Fechar", machine: "Reta 1 agulha", timeMinutes: 10 }],
      minuteCostCents: 83,
    }),
  ),
) as TechPackData;

let db: PGlite;
beforeAll(async () => {
  db = await createDb();
}, 60_000);
afterAll(async () => {
  await db?.close();
});

type Row = Record<string, unknown>;
const rows = <T = Row>(u: User | null, sql: string, p: unknown[] = []) => as(db, u, async (q) => (await q.query<T>(sql, p)).rows);
const um = async <T = Row>(u: User | null, sql: string, p: unknown[] = []) => (await rows<T>(u, sql, p))[0]!;
const direto = async <T = Row>(sql: string, p: unknown[] = []) => (await db.query<T>(sql, p)).rows;

let seq = 0;
const pessoa = (nome: string) => createUser(db, `${nome}${++seq}@valores.com`);
const mudar = (por: User, orgId: string, alvo: User, papel: TeamRole, acessos: unknown) =>
  um<{ role: TeamRole; access: Row }>(por, "select role, access from public.set_member_access($1, $2, $3::public.org_role, $4::jsonb)", [orgId, alvo.id, papel, JSON.stringify(acessos)]);

/** Os cinco papéis no padrão, uma estilista sem o acesso, um Só leitura com ele e uma pessoa de outra organização. */
async function cenario() {
  const dono = await pessoa("dono");
  const { id: orgId } = await novaOrg(db, dono);
  await db.query("update public.org_subscriptions set plan_id = 'confeccao', status = 'cortesia' where org_id = $1", [orgId]);
  const equipe = { owner: dono } as Record<TeamRole, User>;
  for (const papel of PAPEIS.slice(1)) {
    equipe[papel] = await pessoa(papel);
    await entrarComo(db, dono, orgId, equipe[papel], papel);
  }
  const restrita = await pessoa("restrita");
  await entrarComo(db, dono, orgId, restrita, "estilista");
  await mudar(dono, orgId, restrita, "estilista", { valores: false });
  const leituraCom = await pessoa("leituracom");
  await entrarComo(db, dono, orgId, leituraCom, "leitura");
  await mudar(dono, orgId, leituraCom, "leitura", { valores: true });
  const fora = await pessoa("fora");
  await novaOrg(db, fora, "Outra");

  const id = async (sql: string, p: unknown[]) => (await um<{ id: string }>(dono, `${sql} returning id`, p)).id;
  const patternId = await id("insert into public.patterns (org_id, name) values ($1, 'Saia')", [orgId]);
  await rows(dono, "select public.save_pattern_version($1, $2, 'editor', 0)", [patternId, DOC]);
  const fabricId = await id("insert into public.fabrics (org_id, name, price_cents, price_per_kg_cents) values ($1, 'Sarja', 3993, 9517)", [orgId]);
  const collectionId = await id("insert into public.collections (org_id, name, cost_ceiling_cents) values ($1, 'Verão', 1511)", [orgId]);
  const productId = await id(
    `insert into public.products (org_id, name, pattern_id, fabric_id, collection_id, sewing_cents, laundry_cents, target_price_cents, cost_ceiling_cents)
     values ($1, 'Saia', $2, $3, $4, 613, 419, 29991, 1400)`,
    [orgId, patternId, fabricId, collectionId],
  );
  const trimId = await id("insert into public.product_trims (org_id, product_id, name, quantity, unit, unit_price_cents) values ($1, $2, 'Zíper', 1, 'un', 257)", [orgId, productId]);
  const contractorId = await id("insert into public.contractors (org_id, name, contact, document, notes) values ($1, 'Facção Ana', '47 99999-0000', '52998224725', 'liga antes')", [orgId]);
  const lotId = await id(
    "insert into public.product_subcontract_lots (org_id, product_id, number, contractor_id, contractor_name, rate_cents, sent_quantities) values ($1, $2, 1, $3, 'x', 850, '{\"M\": 10}')",
    [orgId, productId, contractorId],
  );
  await rows(dono, "update public.orgs set minute_cost_cents = 83 where id = $1", [orgId]);
  await rows(dono, "select public.save_roi_settings($1, 4, 2000, 4200, 6, 3000, 500000, 82, 90000)", [orgId]);
  const packId = (await um<{ id: string }>(dono, "select id from public.create_tech_pack($1, 1, $2)", [productId, JSON.stringify(FICHA)])).id;
  return { orgId, dono, equipe, restrita, leituraCom, fora, patternId, fabricId, collectionId, productId, trimId, contractorId, lotId, packId };
}
type Ctx = Awaited<ReturnType<typeof cenario>>;
const produto = (c: Ctx, name: string) =>
  um<{ id: string }>(c.dono, "insert into public.products (org_id, name) values ($1, $2) returning id", [c.orgId, name]).then((r) => r.id);

/** Os campos de dentro da ficha, com o caminho. */
const campos = (v: unknown, p = ""): [string, unknown][] =>
  v && typeof v === "object" ? Object.entries(v).flatMap(([k, e]) => [[`${p}.${k}`, e] as [string, unknown], ...campos(e, `${p}.${k}`)]) : [];

/** As leituras que dependem de Ver valores, com o que voltam para quem o tem. */
const leituras = (c: Ctx): [string, unknown[], Row[]][] => [
  ["public.fabric_values($1)", [c.orgId], [{ id: c.fabricId, price_cents: 3993, price_per_kg_cents: 9517 }]],
  ["public.trim_values($1)", [c.orgId], [{ id: c.trimId, product_id: c.productId, unit_price_cents: 257 }]],
  ["public.product_values($1)", [c.orgId], [{ id: c.productId, sewing_cents: 613, laundry_cents: 419, target_price_cents: 29991, cost_ceiling_cents: 1400 }]],
  ["public.collection_values($1)", [c.orgId], [{ id: c.collectionId, cost_ceiling_cents: 1511 }]],
  ["public.org_values($1)", [c.orgId], [{ id: c.orgId, minute_cost_cents: 83 }]],
  ["public.roi_values($1)", [c.orgId], [{ org_id: c.orgId, price_per_meter_cents: 4200, hour_rate_cents: 3000, goal_monthly_cents: 90000 }]],
  ["public.subcontract_lot_values($1)", [c.orgId], [{ id: c.lotId, product_id: c.productId, rate_cents: 850 }]],
];
const contatos = (c: Ctx): [string, unknown[], Row[]][] => [
  ["public.contractor_details($1)", [c.orgId], [{ id: c.contractorId, contact: "47 99999-0000", document: "52998224725", notes: "liga antes" }]],
  ["public.subcontract_lot_contacts($1)", [c.orgId], [{ id: c.lotId, product_id: c.productId, contractor_contact: "47 99999-0000" }]],
];
const deTodos = (c: Ctx): [string, unknown[]][] => [
  ["public.tech_pack_data($1, $2)", [c.orgId, [c.packId]]],
  ["public.tech_pack_summaries($1, $2)", [c.orgId, [c.productId]]],
  ["public.products_laundry($1)", [c.orgId]],
];

describe("a equipe e o acesso", () => {
  it("quem já era Só leitura fica com ele ligado, sem linha na atividade; o convite em aberto segue o padrão", async () => {
    const antes = await createDb(MIGRACAO);
    try {
      const dono = await createUser(antes, "dono@antes.com");
      const { id: orgId } = await novaOrg(antes, dono);
      await antes.query("update public.org_subscriptions set plan_id = 'confeccao', status = 'cortesia' where org_id = $1", [orgId]);
      const leitora = await createUser(antes, "leitora@antes.com");
      const estilista = await createUser(antes, "estilista@antes.com");
      await entrarComo(antes, dono, orgId, leitora, "leitura");
      await entrarComo(antes, dono, orgId, estilista, "estilista");
      const convidada = await createUser(antes, "convidada@antes.com");
      const convite = await convidar(antes, dono, orgId, convidada.email, "leitura");
      const foto = async () => ({
        log: (await antes.query("select count(*)::int n from public.activity_log")).rows,
        datas: (await antes.query("select user_id, updated_at from public.org_members order by user_id")).rows,
      });
      const antesDela = await foto();
      await applyMigration(antes, MIGRACAO);
      expect(await foto()).toEqual(antesDela);
      await aceitar(antes, convidada, convite.token);
      const acesso = async (u: User) => (await antes.query<{ access: Row }>("select access from public.org_members where user_id = $1", [u.id])).rows[0]!.access;
      expect(await acesso(leitora)).toEqual({ valores: true });
      expect(await acesso(convidada)).toEqual({});
      expect(await acesso(estilista)).toEqual({});
    } finally {
      await antes.close();
    }
  }, 60_000);

  it("mudar outro acesso sem falar deste não o muda; false tira, e trocar o papel volta ao padrão", async () => {
    const c = await cenario();
    expect((await mudar(c.dono, c.orgId, c.leituraCom, "leitura", {})).access).toEqual({ valores: true });
    expect((await mudar(c.dono, c.orgId, c.restrita, "estilista", { encaixe: true })).access).toEqual({ encaixe: true, valores: false });
    expect((await mudar(c.dono, c.orgId, c.restrita, "estilista", { valores: true })).access).toEqual({});
    expect((await mudar(c.dono, c.orgId, c.leituraCom, "leitura", { valores: false })).access).toEqual({});
    await mudar(c.dono, c.orgId, c.restrita, "estilista", { valores: false });
    expect((await mudar(c.dono, c.orgId, c.restrita, "modelista", {})).access).toEqual({});
  });

  it("dono e admin não ficam sem ele; Pagamentos o pede; os assentos não mudam", async () => {
    const c = await cenario();
    const assentos = () => direto("select * from private.team_seats($1, 'confeccao')", [c.orgId]);
    const antes = await assentos();
    await expect(mudar(c.dono, c.orgId, c.equipe.admin, "admin", { valores: false })).rejects.toThrow(/faz parte deste papel/);
    await expect(mudar(c.dono, c.orgId, c.equipe.estilista, "estilista", { valores: false, pagamentos: true })).rejects.toThrow(/pede também "Ver valores"/);
    await mudar(c.dono, c.orgId, c.equipe.leitura, "leitura", { valores: true });
    await mudar(c.dono, c.orgId, c.equipe.modelista, "modelista", { valores: false });
    expect(await assentos()).toEqual(antes);
  });

  it("no padrão, todo papel que edita produtos ou cuida da produção tem o acesso", async () => {
    const r = await direto<{ papel: TeamRole; edita: boolean; producao: boolean; valores: boolean }>(
      `select r::text as papel, private.role_can(r, '{}', 'colecao') as edita, private.role_can(r, '{}', 'producao') as producao, private.role_can(r, '{}', 'valores') as valores
       from unnest(enum_range(null::public.org_role)) r`,
    );
    expect(r).toHaveLength(PAPEIS.length);
    for (const l of r) if (l.edita || l.producao) expect([l.papel, l.valores]).toEqual([l.papel, true]);
  });
});

describe("as funções de leitura", () => {
  it("cada papel, com e sem o acesso", async () => {
    const c = await cenario();
    const quem: [string, User, boolean, boolean][] = [
      ["dono", c.dono, true, true],
      ["admin", c.equipe.admin, true, true],
      ["modelista", c.equipe.modelista, true, true],
      ["estilista", c.equipe.estilista, true, true],
      ["leitura", c.equipe.leitura, false, false],
      ["leitura com o acesso", c.leituraCom, true, false],
      ["estilista sem o acesso", c.restrita, false, true],
      ["de outra organização", c.fora, false, false],
    ];
    for (const [nome, u, ve, producao] of quem) {
      for (const [fn, p, esperado] of leituras(c)) expect([nome, fn, await rows(u, `select * from ${fn}`, p)]).toEqual([nome, fn, ve ? esperado : []]);
      for (const [fn, p, esperado] of contatos(c)) expect([nome, fn, await rows(u, `select * from ${fn}`, p)]).toEqual([nome, fn, producao ? esperado : []]);
      for (const [fn, p] of deTodos(c)) expect([nome, fn, (await rows(u, `select * from ${fn}`, p)).length]).toEqual([nome, fn, u === c.fora ? 0 : 1]);
    }
    await mudar(c.dono, c.orgId, c.restrita, "estilista", { producao: false });
    for (const [fn, p] of contatos(c)) expect(await rows(c.restrita, `select * from ${fn}`, p)).toEqual([]);
  }, 30_000);

  it("os filtros por id e por produto", async () => {
    const c = await cenario();
    const outro = await produto(c, "Blusa");
    const ids = async (sql: string, p: unknown[]) => (await rows<{ id: string }>(c.dono, sql, p)).map((r) => r.id);
    expect(await ids("select id from public.product_values($1, $2)", [c.orgId, [outro]])).toEqual([outro]);
    expect(await ids("select id from public.fabric_values($1, $2)", [c.orgId, []])).toEqual([]);
    expect(await ids("select id from public.collection_values($1, $2)", [c.orgId, [c.collectionId]])).toEqual([c.collectionId]);
    expect(await ids("select id from public.trim_values($1, $2)", [c.orgId, outro])).toEqual([]);
    expect(await ids("select id from public.subcontract_lot_values($1, $2)", [c.orgId, c.productId])).toEqual([c.lotId]);
    expect(await ids("select id from public.subcontract_lot_contacts($1, $2)", [c.orgId, outro])).toEqual([]);
    expect(await ids("select id from public.contractor_details($1, $2)", [c.orgId, [c.contractorId]])).toEqual([c.contractorId]);
    // Id de outra organização no pedido não traz nada.
    const orgFora = (await direto<{ org_id: string }>("select org_id from public.org_members where user_id = $1", [c.fora.id]))[0]!.org_id;
    expect(await rows(c.fora, "select * from public.product_values($1, $2)", [orgFora, [c.productId]])).toEqual([]);
    expect(await rows(c.fora, "select * from public.tech_pack_data($1, $2)", [orgFora, [c.packId]])).toEqual([]);
  });

  it("lavanderia é só sim ou não, para todo membro", async () => {
    const c = await cenario();
    const sem = await produto(c, "Blusa");
    const r = await rows<{ id: string; has_laundry: boolean }>(c.equipe.leitura, "select * from public.products_laundry($1)", [c.orgId]);
    expect(Object.fromEntries(r.map((x) => [x.id, x.has_laundry]))).toEqual({ [c.productId]: true, [sem]: false });
    expect(Object.keys(r[0]!)).toEqual(["id", "has_laundry"]);
  });

  it("sem login e o login de IA não recebem nada, e nenhuma função nova está na lista da IA", async () => {
    const c = await cenario();
    const todas = [...leituras(c), ...contatos(c), ...deTodos(c)].map(([fn, p]) => [fn, p] as const);
    for (const [fn, p] of todas) await expect(rows(null, `select * from ${fn}`, p)).rejects.toThrow(/permission denied/);
    await as(db, c.dono, async (q) => {
      await q.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: c.dono.id, email: c.dono.email, role: "authenticated", client_id: "ia" })]);
      for (const [fn, p] of todas) expect([fn, (await q.query(`select * from ${fn}`, p)).rows]).toEqual([fn, []]);
      expect((await q.query<{ s: unknown }>("select public.tech_pack_sketch($1, $2) s", [c.orgId, c.productId])).rows[0]!.s).toBeNull();
    });
    const novas = [...todas.map(([fn]) => /public\.(\w+)/.exec(fn)![1]!), "tech_pack_sketch", "save_roi_settings", "inherit_product_box"];
    const lista = JSON.stringify(await direto("select private.ai_functions() f"));
    for (const n of novas) expect(lista).not.toContain(n);
  });
});

describe("a ficha", () => {
  it("com o acesso vem igual à gravada; sem ele, sem os valores e com o resto igual", async () => {
    const c = await cenario();
    const ler = (u: User) => um<{ data: TechPackData; values_hidden: boolean }>(u, "select data, values_hidden from public.tech_pack_data($1, $2)", [c.orgId, [c.packId]]);
    expect(await ler(c.leituraCom)).toEqual({ data: FICHA, values_hidden: false });
    const { data, values_hidden } = await ler(c.equipe.leitura);
    expect(values_hidden).toBe(true);

    const valores = campos(FICHA).filter(([k, v]) => /Cents[^.]*$/.test(k) && v !== null);
    // A ficha do teste tem de ter os valores todos, senão ele não prova nada.
    for (const k of ["priceCents", "pricePerKgCents", "unitPriceCents", "totalCents", "materialCentsBySize", "sewingCents", "laundryCents", "targetPriceCents", "costCeilingCents", "minuteCostCents"])
      expect([k, valores.some(([p]) => p.endsWith(`.${k}`))]).toEqual([k, true]);
    for (const [k, v] of campos(data)) if (/Cents[^.]*$/.test(k)) expect([k, v === null || Object.keys(v as object).length === 0]).toEqual([k, true]);
    expect(JSON.stringify(data)).not.toMatch(/R\$/);

    // Fora dos valores (e do alerta do custo-minuto), nada muda, nem a lista de campos.
    const resto = (d: unknown) => Object.fromEntries(campos(d).filter(([k, v]) => !/Cents/.test(k) && !k.endsWith(".belowMinuteCostAlert") && typeof v !== "object"));
    expect(resto(data)).toEqual(resto(FICHA));
    expect(Object.keys(data).sort()).toEqual(Object.keys(FICHA).sort());
    expect(data.sketch).toEqual(FICHA.sketch);
    expect(FICHA.sketch).toBeTruthy();
    expect((await um<{ s: unknown }>(c.equipe.leitura, "select public.tech_pack_sketch($1, $2) s", [c.orgId, c.productId])).s).toEqual(FICHA.sketch);
    expect((await um<{ s: unknown }>(c.fora, "select public.tech_pack_sketch($1, $2) s", [c.orgId, c.productId])).s).toBeNull();
  });

  it("o resumo traz a última de cada produto, e o custo da peça sai dele como sai da ficha", async () => {
    const c = await cenario();
    await rows(c.dono, "select public.create_tech_pack($1, 1, $2)", [c.productId, JSON.stringify(FICHA)]);
    const ler = (u: User) => rows<{ product_id: string; number: number; data: TechPackData; values_hidden: boolean }>(u, "select product_id, number, data, values_hidden from public.tech_pack_summaries($1, $2)", [c.orgId, [c.productId]]);
    const [com, ...mais] = await ler(c.dono);
    expect(mais).toEqual([]);
    expect(com).toMatchObject({ product_id: c.productId, number: 2, values_hidden: false });
    expect(packCost(com!.data)).toEqual(packCost(FICHA));
    expect(packCost(FICHA).cents).toBeGreaterThan(0);
    const [sem] = await ler(c.equipe.leitura);
    expect(sem!.values_hidden).toBe(true);
    expect(packCost(sem!.data)).toMatchObject({ cents: null, complete: false });
    expect(Object.keys(sem!.data).sort()).toEqual(["consumption", "materialCentsBySize", "operations", "pattern", "trims"]);
  });

  it("gerar pede o acesso; o lacre da piloto não, e a ficha dele sai depois", async () => {
    const c = await cenario();
    const gerar = (u: User) => um<{ id: string }>(u, "select id from public.create_tech_pack($1, 1, $2)", [c.productId, JSON.stringify(FICHA)]);
    await expect(gerar(c.restrita)).rejects.toThrow(/Gerar a ficha pede o acesso "Ver valores"/);
    await rows(
      c.restrita,
      "insert into public.product_fittings (org_id, product_id, number, result) values ($1, $2, 1, 'aprovada')",
      [c.orgId, c.productId],
    );
    await rows(c.restrita, "select public.seal_product($1)", [c.productId]);
    expect((await direto<{ s: boolean }>("select sealed_at is not null s from public.products where id = $1", [c.productId]))[0]!.s).toBe(true);
    const ficha = await gerar(c.equipe.modelista);
    expect((await um<{ ok: boolean }>(c.equipe.modelista, "select public.attach_seal_tech_pack($1, $2) ok", [c.productId, ficha.id])).ok).toBe(true);
  });
});

describe("escrever valores", () => {
  const colunas = (c: Ctx): [string, string, string, number][] => [
    ["fabrics", c.fabricId, "price_cents", 3993],
    ["fabrics", c.fabricId, "price_per_kg_cents", 9517],
    ["product_trims", c.trimId, "unit_price_cents", 257],
    ["products", c.productId, "sewing_cents", 613],
    ["products", c.productId, "laundry_cents", 419],
    ["products", c.productId, "target_price_cents", 29991],
    ["products", c.productId, "cost_ceiling_cents", 1400],
    ["collections", c.collectionId, "cost_ceiling_cents", 1511],
    ["product_subcontract_lots", c.lotId, "rate_cents", 850],
  ];

  it("sem o acesso, a coluna é recusada com qualquer número, também o que já estava; o resto da linha passa", async () => {
    const c = await cenario();
    for (const [t, id, col, atual] of colunas(c)) {
      for (const v of [atual, atual + 1, null]) await expect(rows(c.restrita, `update public.${t} set ${col} = $2 where id = $1`, [id, v]), `${t}.${col}`).rejects.toThrow(SEM_ACESSO);
      expect((await direto<Row>(`select ${col} v from public.${t} where id = $1`, [id]))[0]).toEqual({ v: atual });
    }
    expect(await rows(c.restrita, "update public.fabrics set name = 'Sarja 2', width_mm = 1500 where id = $1 returning name", [c.fabricId])).toHaveLength(1);
    expect(await rows(c.restrita, "update public.product_trims set quantity = 2 where id = $1 returning id", [c.trimId])).toHaveLength(1);
    expect(await rows(c.restrita, "update public.products set name = 'Saia 2', waste_pct = 4 where id = $1 returning id", [c.productId])).toHaveLength(1);
    expect(await rows(c.restrita, "update public.collections set name = 'Verão 2' where id = $1 returning id", [c.collectionId])).toHaveLength(1);
    expect(await rows(c.restrita, "update public.product_subcontract_lots set returned_first_qty = 3 where id = $1 returning id", [c.lotId])).toHaveLength(1);
  });

  it("sem o acesso, cria tudo sem os valores, e com valor é recusado", async () => {
    const c = await cenario();
    const criar = (t: string, cols: Row) => {
      const k = Object.keys(cols);
      return rows(c.restrita, `insert into public.${t} (org_id, ${k.join(", ")}) values ($1, ${k.map((_, i) => `$${i + 2}`).join(", ")}) returning id`, [c.orgId, ...Object.values(cols)]);
    };
    const casos: [string, Row, string][] = [
      ["fabrics", { name: "Linho" }, "price_cents"],
      ["products", { name: "Blusa" }, "target_price_cents"],
      ["collections", { name: "Inverno" }, "cost_ceiling_cents"],
      ["product_trims", { product_id: c.productId, name: "Botão", quantity: 2, unit: "un" }, "unit_price_cents"],
    ];
    for (const [t, base, col] of casos) {
      expect(await criar(t, { ...base, [col]: null })).toHaveLength(1);
      await expect(criar(t, { ...base, name: "Com valor", [col]: 100 }), t).rejects.toThrow(SEM_ACESSO);
    }
  });

  it("com o acesso, as gravações das telas passam em cada papel", async () => {
    const c = await cenario();
    for (const papel of ["owner", "admin", "modelista", "estilista"] as const) {
      const u = c.equipe[papel];
      for (const [t, id, col, atual] of colunas(c)) expect(await rows(u, `update public.${t} set ${col} = $2 where id = $1 returning id`, [id, atual]), `${papel} ${t}.${col}`).toHaveLength(1);
      const p = await um<{ id: string }>(u, "insert into public.products (org_id, name, pattern_id, sewing_cents, target_price_cents) values ($1, $2, null, 500, 9000) returning id", [c.orgId, papel]);
      await rows(u, "insert into public.fabrics (org_id, name, price_cents) values ($1, $2, 100)", [c.orgId, papel]);
      await rows(u, "insert into public.collections (org_id, name, cost_ceiling_cents) values ($1, $2, 100)", [c.orgId, papel]);
      await rows(u, "insert into public.product_trims (org_id, product_id, name, quantity, unit, unit_price_cents) values ($1, $2, 'Botão', 1, 'un', 10)", [c.orgId, p.id]);
      await rows(u, "select public.create_tech_pack($1, 1, $2)", [c.productId, JSON.stringify(FICHA)]);
      await lacrarPiloto(db, p.id);
      const op = await um<{ id: string }>(u, "select id from public.create_production_order(p_org_id => $1, p_product_id => $2, p_quantities => '{\"M\": 10}')", [c.orgId, p.id]);
      // Remessa como o app grava: sem valor informado, 0.
      for (const [n, valor] of [[1, 0], [2, 850]] as const) {
        const lote = await um<{ id: string }>(u, "insert into public.product_subcontract_lots (org_id, product_id, number, order_id, contractor_name, rate_cents, sent_quantities) values ($1, $2, $3, $4, 'Facção Ana', $5, '{\"M\": 5}') returning id", [c.orgId, p.id, n, op.id, valor]);
        expect(await direto("select rate_cents from public.product_subcontract_lots where id = $1", [lote.id])).toEqual([{ rate_cents: valor }]);
      }
    }
    await expect(rows(c.equipe.leitura, "insert into public.products (org_id, name) values ($1, 'x')", [c.orgId])).rejects.toThrow(/row-level security/);
    // O serviço (sem pessoa logada) não passa pela trava.
    await db.query("update public.fabrics set price_cents = 1 where id = $1", [c.fabricId]);
  }, 30_000);

  it("Resultados: só dono e admin, pela função e direto, com os limites da tabela", async () => {
    const c = await cenario();
    const salvar = (u: User, meta: number | null, aproveitamento = 80) => rows(u, "select public.save_roi_settings($1, 5, 2500, 4300, 7.5, 3100, 600000, $2, $3)", [c.orgId, aproveitamento, meta]);
    await salvar(c.equipe.admin, null);
    expect((await direto("select pilots_per_month, fabric_per_pilot_mm, price_per_meter_cents, hour_rate_cents, goal_monthly_cents from public.roi_settings where org_id = $1", [c.orgId]))[0]).toEqual({
      pilots_per_month: 5, fabric_per_pilot_mm: 2500, price_per_meter_cents: 4300, hour_rate_cents: 3100, goal_monthly_cents: null,
    });
    for (const u of [c.equipe.modelista, c.equipe.estilista, c.leituraCom, c.fora]) await expect(salvar(u, 1)).rejects.toThrow(/Só dono e admin/);
    await expect(salvar(c.dono, 1, 500)).rejects.toMatchObject({ code: "23514" });
    await rows(
      c.dono,
      `insert into public.roi_settings (org_id, pilots_per_month, fabric_per_pilot_mm, price_per_meter_cents, hours_per_pilot, hour_rate_cents, monthly_fabric_mm)
       values ($1, 6, 2500, 4300, 7, 3100, 600000) on conflict (org_id) do update set pilots_per_month = excluded.pilots_per_month`,
      [c.orgId],
    );
    expect((await direto("select pilots_per_month from public.roi_settings where org_id = $1", [c.orgId]))[0]).toEqual({ pilots_per_month: 6 });
  });
});

describe("a remessa com valor a combinar", () => {
  const valorDe = async (id: string) => (await direto<{ v: number | null }>("select rate_cents v from public.product_subcontract_lots where id = $1", [id]))[0]!.v;
  /** Cria a remessa e diz o valor que ficou no banco. */
  const remessa = async (c: Ctx, u: User, numero: number, valor: number | null) => {
    const { id } = await um<{ id: string }>(
      u,
      "insert into public.product_subcontract_lots (org_id, product_id, number, contractor_id, contractor_name, rate_cents, sent_quantities) values ($1, $2, $3, $4, 'x', $5, '{\"M\": 5}') returning id",
      [c.orgId, c.productId, numero, c.contractorId, valor],
    );
    return { id, valor: await valorDe(id) };
  };

  it("quem não vê valores cria sempre a combinar, e quem cuida dos dois é avisado", async () => {
    const c = await cenario();
    await mudar(c.dono, c.orgId, c.equipe.modelista, "modelista", { producao: false });
    for (const [n, valor] of [[2, 0], [3, 613]] as const) expect((await remessa(c, c.restrita, n, valor)).valor).toBeNull();
    const avisos = (u: User) => contar(db, u, "select 1 from public.my_notifications() where title = 'Remessa com valor a combinar'");
    const recebem: [User, number][] = [[c.dono, 2], [c.equipe.admin, 2], [c.equipe.estilista, 2], [c.equipe.modelista, 0], [c.equipe.leitura, 0], [c.leituraCom, 0], [c.restrita, 0], [c.fora, 0]];
    for (const [u, n] of recebem) expect([u.email, await avisos(u)]).toEqual([u.email, n]);
    const [aviso] = await rows<{ body: string; link: string }>(c.dono, "select body, link from public.my_notifications() where title like 'Remessa%' order by body");
    expect(aviso).toEqual({ body: "Facção Ana · romaneio nº 2: falta o valor por peça.", link: `/painel/${c.orgId}/produtos/${c.productId}?aba=producao` });
  });

  it("depois, quem vê valores informa; quem não vê, não", async () => {
    const c = await cenario();
    const { id } = await remessa(c, c.restrita, 2, 0);
    const mudarValor = (u: User) => rows(u, "update public.product_subcontract_lots set rate_cents = 700 where id = $1 returning id", [id]);
    await expect(mudarValor(c.restrita)).rejects.toThrow(SEM_ACESSO);
    expect(await mudarValor(c.equipe.estilista)).toEqual([{ id }]);
    expect(await valorDe(id)).toBe(700);
  });

  it("quem vê valores e não informa continua gravando 0, sem aviso", async () => {
    const c = await cenario();
    expect((await remessa(c, c.equipe.estilista, 2, 0)).valor).toBe(0);
    expect(await contar(db, c.dono, "select 1 from public.my_notifications() where title like 'Remessa%'")).toBe(0);
  });
});

describe("o link da facção", () => {
  const criar = (c: Ctx, u: User) => um<{ id: string; token: string }>(u, "select id, token from public.create_contractor_link($1)", [c.contractorId]);
  const ativos = (c: Ctx, u: User) => rows<{ id: string }>(u, "select id from public.contractor_links where contractor_id = $1 and revoked_at is null", [c.contractorId]);

  it("pede Produção e Ver valores, e o pedido de quem não tem os dois não derruba o link ativo", async () => {
    const c = await cenario();
    const link = await criar(c, c.equipe.estilista);
    for (const u of [c.dono, c.equipe.admin, c.equipe.modelista, c.equipe.estilista]) expect(await ativos(c, u)).toEqual([{ id: link.id }]);
    await expect(criar(c, c.restrita)).rejects.toThrow(/O link da facção pede o acesso "Ver valores"/);
    await expect(criar(c, c.leituraCom)).rejects.toThrow(/sem permissão/);
    for (const u of [c.restrita, c.leituraCom, c.equipe.leitura, c.fora]) expect(await ativos(c, u)).toEqual([]);
    expect(await ativos(c, c.dono)).toEqual([{ id: link.id }]);
    expect(await rows(null, "select public.public_contractor($1) r", [link.token])).toHaveLength(1);
  });

  it("cancelar continua com quem cadastra facções", async () => {
    const c = await cenario();
    const link = await criar(c, c.dono);
    await rows(c.restrita, "select public.revoke_contractor_link($1)", [link.id]);
    expect(await ativos(c, c.dono)).toEqual([]);
  });
});

describe("herdar da caixa", () => {
  const herdar = (u: User, para: string, de: string) => um<{ n: number }>(u, "select public.inherit_product_box($1, $2) n", [para, de]);
  const ler = async (id: string) => ({
    ...(await direto("select sewing_cents, laundry_cents, waste_pct::float8 waste_pct from public.products where id = $1", [id]))[0],
    trims: await direto("select name, unit_price_cents from public.product_trims where product_id = $1 order by name", [id]),
  });

  it("copia custos e aviamentos, sem repetir o que já existe nem apagar com vazio", async () => {
    const c = await cenario();
    const novo = await produto(c, "Saia nova");
    await rows(c.dono, "update public.products set waste_pct = 7, sewing_cents = 1 where id = $1", [novo]);
    await rows(c.dono, "insert into public.product_trims (org_id, product_id, name, quantity, unit, unit_price_cents) values ($1, $2, 'BOTÃO', 1, 'un', 9), ($1, $3, 'Botão', 4, 'un', 30)", [c.orgId, novo, c.productId]);
    expect((await herdar(c.equipe.estilista, novo, c.productId)).n).toBe(1);
    expect(await ler(novo)).toEqual({ sewing_cents: 613, laundry_cents: 419, waste_pct: 7, trims: [{ name: "BOTÃO", unit_price_cents: 9 }, { name: "Zíper", unit_price_cents: 257 }] });
    expect((await herdar(c.equipe.estilista, novo, c.productId)).n).toBe(0);
  });

  it("funciona sem Ver valores: leva os valores e devolve só a quantidade", async () => {
    const c = await cenario();
    const novo = await produto(c, "Saia nova");
    expect(await herdar(c.restrita, novo, c.productId)).toEqual({ n: 1 });
    expect(await ler(novo)).toMatchObject({ sewing_cents: 613, trims: [{ name: "Zíper", unit_price_cents: 257 }] });
  });

  it("recusa quem não edita, outra organização, o próprio produto e a piloto lacrada", async () => {
    const c = await cenario();
    const novo = await produto(c, "Saia nova");
    const outro = await cenario();
    await expect(herdar(c.equipe.leitura, novo, c.productId)).rejects.toThrow(/sem permissão/);
    await expect(herdar(c.fora, novo, c.productId)).rejects.toThrow(/sem permissão/);
    await expect(herdar(c.dono, novo, outro.productId)).rejects.toThrow(/Modelo de origem inválido/);
    await expect(herdar(c.dono, novo, novo)).rejects.toThrow(/Modelo de origem inválido/);
    await lacrarPiloto(db, novo);
    await expect(herdar(c.dono, novo, c.productId)).rejects.toThrow(/lacrad/i);
  });
});
