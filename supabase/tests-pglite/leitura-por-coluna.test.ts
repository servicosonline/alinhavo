import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";
import { entrarComo, novaOrg } from "./helpers";

// Leitura por coluna: valores em reais e dados das facções saem só pelas funções
// (migrações 20261231160000_dados_da_faccao.sql e 20261231180000_valores_pelas_funcoes.sql).

const RECUSA = /permission denied/;
const VISITANTE = null;

/**
 * As tabelas lidas por coluna e as colunas que saem só por função. Coluna nova numa delas: `grant select (coluna)` na
 * migração que a cria; se levar valor em reais ou dado da facção, entra aqui e sai por uma função.
 */
const PELA_FUNCAO: Record<string, string[]> = {
  collections: ["cost_ceiling_cents"],
  contractors: ["contact", "document", "notes"],
  fabrics: ["price_cents", "price_per_kg_cents"],
  orgs: ["minute_cost_cents"],
  product_subcontract_lots: ["contractor_contact", "rate_cents"],
  product_trims: ["unit_price_cents"],
  products: ["cost_ceiling_cents", "laundry_cents", "sewing_cents", "target_price_cents"],
  roi_settings: ["goal_monthly_cents", "hour_rate_cents", "price_per_meter_cents"],
  tech_packs: ["data"],
};

/** Colunas com nome de valor, contato ou documento que o app lê direto, e por quê. */
const LEITURA_DIRETA: Record<string, string> = {
  "contractor_payments.amount_cents": "acesso Pagamentos às facções, pela RLS",
  "org_billing_details.document": "dados da nota, só o dono da organização",
  "org_billing_details.document_type": "dados da nota, só o dono da organização",
  "pattern_versions.document": "é o desenho do molde",
  "profiles.document": "o perfil da própria pessoa",
  "profiles.document_type": "o perfil da própria pessoa",
  "referral_settings.month_cap_cents": "regra do programa de indicação, mostrada a todos em Minha conta",
};

let db: PGlite;
beforeAll(async () => {
  db = await createDb();
}, 60_000);
afterAll(async () => {
  await db?.close();
});

const rows = <T = Record<string, unknown>>(u: User | null, sql: string, p: unknown[] = []) => as(db, u, async (q) => (await q.query<T>(sql, p)).rows);

type Coluna = { tabela: string; coluna: string; app: boolean; visitante: boolean; servico: boolean };
/** Todas as colunas de tabelas e vistas de `public`, com quem as lê. */
const colunas = async () =>
  (
    await db.query<Coluna>(
      `select c.relname tabela, a.attname coluna,
         has_column_privilege('authenticated', c.oid, a.attnum, 'select') app,
         has_column_privilege('anon', c.oid, a.attnum, 'select') visitante,
         has_column_privilege('service_role', c.oid, a.attnum, 'select') servico
       from pg_attribute a join pg_class c on c.oid = a.attrelid
       where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f') and a.attnum > 0 and not a.attisdropped
       order by 1, 2`,
    )
  ).rows;

describe("o catálogo", () => {
  it("nas tabelas lidas por coluna, só as da lista ficam de fora, e o visitante não lê nenhuma", async () => {
    const todas = await colunas();
    for (const [tabela, fechadas] of Object.entries(PELA_FUNCAO)) {
      const dela = todas.filter((c) => c.tabela === tabela);
      expect([tabela, dela.filter((c) => !c.app).map((c) => c.coluna)]).toEqual([tabela, fechadas]);
      expect([tabela, dela.filter((c) => c.visitante)]).toEqual([tabela, []]);
      expect(dela.every((c) => c.servico)).toBe(true);
    }
  });

  it("nenhuma outra coluna de valor, contato ou documento é lida direto, fora as exceções", async () => {
    const suspeita = /cents|price|cost(?!ing)|contact|document/;
    const lidas = (await colunas()).filter((c) => suspeita.test(c.coluna) && (c.app || c.visitante)).map((c) => `${c.tabela}.${c.coluna}`);
    expect(lidas).toEqual(Object.keys(LEITURA_DIRETA));
  });

  it("coluna criada depois numa destas tabelas nasce sem leitura, até a migração dela liberar", async () => {
    await db.exec("begin; alter table public.fabrics add column nova_teste integer");
    try {
      const nova = () => colunas().then((cs) => cs.find((c) => c.tabela === "fabrics" && c.coluna === "nova_teste")!.app);
      expect(await nova()).toBe(false);
      await db.exec("grant select (nova_teste) on public.fabrics to authenticated");
      expect(await nova()).toBe(true);
    } finally {
      await db.exec("rollback");
    }
  });
});

let seq = 0;
const pessoa = (nome: string) => createUser(db, `${nome}${++seq}@por-coluna.com`);

async function cenario() {
  const dono = await pessoa("dono");
  const { id: orgId } = await novaOrg(db, dono);
  await db.query("update public.org_subscriptions set plan_id = 'confeccao', status = 'cortesia' where org_id = $1", [orgId]);
  const estilista = await pessoa("estilista");
  await entrarComo(db, dono, orgId, estilista, "estilista");
  const leitura = await pessoa("leitura");
  await entrarComo(db, dono, orgId, leitura, "leitura");
  const id = async (sql: string, p: unknown[]) => (await rows<{ id: string }>(dono, `${sql} returning id`, p))[0]!.id;
  const fabricId = await id("insert into public.fabrics (org_id, name, price_cents, price_per_kg_cents) values ($1, 'Sarja', 3993, 9517)", [orgId]);
  const collectionId = await id("insert into public.collections (org_id, name, cost_ceiling_cents) values ($1, 'Verão', 1511)", [orgId]);
  const productId = await id(
    `insert into public.products (org_id, name, fabric_id, collection_id, sewing_cents, laundry_cents, target_price_cents, cost_ceiling_cents)
     values ($1, 'Saia', $2, $3, 613, 419, 29991, 1400)`,
    [orgId, fabricId, collectionId],
  );
  const trimId = await id("insert into public.product_trims (org_id, product_id, name, quantity, unit, unit_price_cents) values ($1, $2, 'Zíper', 1, 'un', 257)", [orgId, productId]);
  const lotId = await id(
    "insert into public.product_subcontract_lots (org_id, product_id, number, contractor_name, rate_cents, sent_quantities) values ($1, $2, 1, 'Facção Ana', 850, '{\"M\": 10}')",
    [orgId, productId],
  );
  await rows(dono, "update public.orgs set minute_cost_cents = 83 where id = $1", [orgId]);
  await rows(dono, "select public.save_roi_settings($1, 4, 2000, 4200, 6, 3000, 500000, 82, 90000)", [orgId]);
  return { orgId, dono, estilista, leitura, fabricId, collectionId, productId, trimId, lotId };
}

describe("a consulta direta", () => {
  it("é recusada para todo mundo, dono inclusive, por qualquer caminho até a coluna", async () => {
    const c = await cenario();
    for (const [tabela, fechadas] of Object.entries(PELA_FUNCAO)) {
      const t = `public.${tabela}`;
      const consultas = [
        `select * from ${t}`,
        `select t from ${t} t`,
        `select to_jsonb(t) from ${t} t`,
        ...fechadas.flatMap((x) => [
          `select ${x} from ${t}`,
          `select 1 from ${t} where ${x} is not null`,
          `select 1 from ${t} order by ${x}`,
          `select count(${x}) from ${t}`,
          `select 1 from public.orgs o join ${t} t on t.${x} is not null`,
        ]),
      ];
      for (const u of [c.dono, c.estilista, c.leitura, VISITANTE]) for (const sql of consultas) await expect(rows(u, sql), sql).rejects.toThrow(RECUSA);
    }
    for (const sql of [
      "update public.fabrics set price_cents = 1 returning price_cents",
      "update public.fabrics set name = 'x' where price_cents > 0",
      "update public.products set waste_pct = sewing_cents",
      "delete from public.product_trims where unit_price_cents > 0",
    ])
      await expect(rows(c.dono, sql), sql).rejects.toThrow(RECUSA);
  }, 60_000);

  it("o resto continua saindo para a equipe, junções inclusive", async () => {
    const c = await cenario();
    for (const u of [c.dono, c.estilista, c.leitura]) {
      expect(
        await rows(
          u,
          `select o.name org, f.name tecido, k.name colecao, p.name produto, t.name aviamento, l.number remessa, r.pilots_per_month pilotos
             from public.products p join public.orgs o on o.id = p.org_id join public.fabrics f on f.id = p.fabric_id
             join public.collections k on k.id = p.collection_id join public.product_trims t on t.product_id = p.id
             join public.product_subcontract_lots l on l.product_id = p.id join public.roi_settings r on r.org_id = p.org_id
            where p.org_id = $1`,
          [c.orgId],
        ),
      ).toEqual([{ org: "Confecção Teste", tecido: "Sarja", colecao: "Verão", produto: "Saia", aviamento: "Zíper", remessa: 1, pilotos: 4 }]);
      expect(await rows(u, "select id, number from public.tech_packs where org_id = $1", [c.orgId])).toEqual([]);
    }
  });
});

describe("gravar e ler pelas funções", () => {
  it("quem vê valores continua gravando nas colunas, e a função traz o que foi gravado", async () => {
    const c = await cenario();
    for (const [u, n] of [[c.dono, 1], [c.estilista, 2]] as const) {
      const muda = (tabela: string, sets: string, id: string) => rows(u, `update public.${tabela} set ${sets} where id = $1 returning id`, [id]);
      expect(await muda("fabrics", `price_cents = ${4000 + n}, price_per_kg_cents = null`, c.fabricId)).toEqual([{ id: c.fabricId }]);
      expect(await muda("collections", `cost_ceiling_cents = ${1600 + n}`, c.collectionId)).toEqual([{ id: c.collectionId }]);
      expect(await muda("products", `sewing_cents = ${700 + n}, laundry_cents = null, target_price_cents = ${20000 + n}, cost_ceiling_cents = null`, c.productId)).toEqual([{ id: c.productId }]);
      expect(await muda("product_trims", `unit_price_cents = ${300 + n}`, c.trimId)).toEqual([{ id: c.trimId }]);
      expect(await muda("product_subcontract_lots", `rate_cents = ${900 + n}`, c.lotId)).toEqual([{ id: c.lotId }]);
      const ler = (f: string) => rows(u, `select * from public.${f}($1)`, [c.orgId]);
      expect(await ler("fabric_values")).toEqual([{ id: c.fabricId, price_cents: 4000 + n, price_per_kg_cents: null }]);
      expect(await ler("collection_values")).toEqual([{ id: c.collectionId, cost_ceiling_cents: 1600 + n }]);
      expect(await ler("product_values")).toEqual([{ id: c.productId, sewing_cents: 700 + n, laundry_cents: null, target_price_cents: 20000 + n, cost_ceiling_cents: null }]);
      expect(await ler("trim_values")).toEqual([{ id: c.trimId, product_id: c.productId, unit_price_cents: 300 + n }]);
      expect(await ler("subcontract_lot_values")).toEqual([{ id: c.lotId, product_id: c.productId, rate_cents: 900 + n }]);
      expect(await ler("org_values")).toEqual([{ id: c.orgId, minute_cost_cents: 83 }]);
      expect(await ler("roi_values")).toEqual([{ org_id: c.orgId, price_per_meter_cents: 4200, hour_rate_cents: 3000, goal_monthly_cents: 90000 }]);
    }
  });
});
