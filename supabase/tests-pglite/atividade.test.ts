import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";
import { contar, entrarComo, novaOrg } from "./helpers";

let db: PGlite;

beforeAll(async () => {
  db = await createDb();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

const DOC = { schema: 5, unit: "mm", sizes: ["M"], baseSize: "M", pieces: [], seams: [] };
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString("base64");

let seq = 0;
async function equipe() {
  const n = ++seq;
  const dono = await createUser(db, `adono${n}@a.com`);
  const admin = await createUser(db, `aadmin${n}@a.com`);
  const modelista = await createUser(db, `amod${n}@a.com`);
  const fora = await createUser(db, `afora${n}@a.com`);
  const { id: orgId } = await novaOrg(db, dono);
  await entrarComo(db, dono, orgId, admin, "admin");
  await entrarComo(db, dono, orgId, modelista, "modelista");
  return { dono, admin, modelista, fora, orgId };
}

const acoes = (user: User, orgId: string) =>
  as(db, user, (q) => q.query<{ action: string; user_id: string | null }>("select action, user_id from public.activity_log where org_id = $1 order by id", [orgId])).then(
    (r) => r.rows,
  );

describe("registro de atividade", () => {
  it("o banco registra as ações de negócio com quem fez", async () => {
    const { dono, modelista, orgId } = await equipe();
    const token = await as(db, modelista, async (q) => {
      const p = await q.query<{ id: string }>("insert into public.patterns (org_id, name) values ($1, 'Saia') returning id", [orgId]);
      await q.query("select public.save_pattern_version($1, $2, 'editor', 0)", [p.rows[0]!.id, JSON.stringify(DOC)]);
      const a = await q.query<{ token: string }>("select token from public.create_approval($1, 1, '{}', $2, 14)", [
        p.rows[0]!.id,
        JSON.stringify([{ angle: "frente", data: JPEG }]),
      ]);
      return a.rows[0]!.token;
    });
    // A cliente decide pelo link, sem conta.
    await as(db, null, (q) => q.query("select public.decide_approval($1, 'aprovado', 'Cliente', null)", [token]));

    const rows = await acoes(dono, orgId);
    const nomes = rows.map((r) => r.action);
    expect(nomes).toEqual(
      expect.arrayContaining(["membro_entrou", "convite_criado", "molde_criado", "versao_salva", "aprovacao_pedida", "aprovacao_decidida"]),
    );
    expect(rows.find((r) => r.action === "molde_criado")!.user_id).toBe(modelista.id);
    expect(rows.find((r) => r.action === "aprovacao_decidida")!.user_id).toBeNull();
  });

  it("produto: criado e mudança de status", async () => {
    const { dono, orgId } = await equipe();
    await as(db, dono, async (q) => {
      const c = await q.query<{ id: string }>("insert into public.collections (org_id, name) values ($1, 'Verão') returning id", [orgId]);
      const p = await q.query<{ id: string }>("insert into public.products (org_id, collection_id, name) values ($1, $2, 'Vestido') returning id", [
        orgId,
        c.rows[0]!.id,
      ]);
      await q.query("update public.products set status = 'modelagem' where id = $1", [p.rows[0]!.id]);
      await q.query("update public.products set name = 'Vestido Lia' where id = $1", [p.rows[0]!.id]);
    });
    const nomes = (await acoes(dono, orgId)).map((r) => r.action);
    expect(nomes).toEqual(expect.arrayContaining(["colecao_criada", "produto_criado", "produto_status"]));
    expect(nomes.filter((a) => a === "produto_status")).toHaveLength(1);
  });

  it("só dono e admin leem, e só da própria organização", async () => {
    const { dono, admin, modelista, fora, orgId } = await equipe();
    const sql = "select 1 from public.activity_log where org_id = $1";
    expect(await contar(db, dono, sql, [orgId])).toBeGreaterThan(0);
    expect(await contar(db, admin, sql, [orgId])).toBeGreaterThan(0);
    expect(await contar(db, modelista, sql, [orgId])).toBe(0);
    expect(await contar(db, fora, sql, [orgId])).toBe(0);
  });

  it("ninguém escreve direto na tabela", async () => {
    const { dono, orgId } = await equipe();
    await expect(
      as(db, dono, (q) => q.query("insert into public.activity_log (org_id, action) values ($1, 'molde_criado')", [orgId])),
    ).rejects.toThrow(/permission denied/);
    await expect(as(db, dono, (q) => q.query("delete from public.activity_log where org_id = $1", [orgId]))).rejects.toThrow(/permission denied/);
  });

  it("eventos de tela: lista fechada, só membros, com limite por minuto", async () => {
    const { dono, modelista, fora, orgId } = await equipe();
    await as(db, modelista, (q) => q.query("select public.log_event($1, 'prova_aberta')", [orgId]));
    await expect(as(db, modelista, (q) => q.query("select public.log_event($1, 'qualquer_coisa')", [orgId]))).rejects.toThrow(/Evento desconhecido/);
    await expect(as(db, fora, (q) => q.query("select public.log_event($1, 'prova_aberta')", [orgId]))).rejects.toThrow(/Sem permissão/);
    for (let i = 0; i < 40; i++) await as(db, modelista, (q) => q.query("select public.log_event($1, 'molde_exportado')", [orgId]));
    const n = (await acoes(dono, orgId)).filter((r) => r.user_id === modelista.id).length;
    expect(n).toBeLessThanOrEqual(30 + 1); // 30 por minuto (+ o membro_entrou dela)
  });

  it("primeiros passos marcam sozinhos pelo que a pessoa fez", async () => {
    const u = await createUser(db, `onb${++seq}@a.com`);
    const passo = () => as(db, u, (q) => q.query("select * from public.onboarding_progress()")).then((r) => r.rows[0]);
    expect(await passo()).toEqual({
      has_profile: false,
      has_org: false,
      has_pattern: false,
      has_prova: false,
      has_approval: false,
      has_invite: false,
      has_minute_cost: false,
      has_collection: false,
      has_colorway: false,
      has_fitting: false,
      has_cut_order: false,
    });
    await as(db, u, (q) => q.query("insert into public.profiles (first_name) values ('Rita')"));
    const { id: orgId } = await novaOrg(db, u);
    await as(db, u, (q) => q.query("insert into public.patterns (org_id, name) values ($1, 'Saia')", [orgId]));
    await as(db, u, (q) => q.query("select public.log_event($1, 'prova_aberta')", [orgId]));
    expect(await passo()).toMatchObject({ has_profile: true, has_org: true, has_pattern: true, has_prova: true, has_approval: false, has_invite: false });
    // Custo-minuto (Fase 11.4): conta quando a organização da pessoa tem o valor salvo.
    expect(await passo()).toMatchObject({ has_minute_cost: false });
    await as(db, u, (q) => q.query("update public.orgs set minute_cost_cents = 41 where id = $1", [orgId]));
    expect(await passo()).toMatchObject({ has_minute_cost: true });
  });

  it("primeiros passos da estilista: coleção, cores, prova e ordem de corte", async () => {
    const { dono, fora, orgId } = await equipe();
    const estilista = await createUser(db, `aest${++seq}@a.com`);
    await entrarComo(db, dono, orgId, estilista, "estilista");
    const passo = (u: User) => as(db, u, (q) => q.query("select has_collection, has_colorway, has_fitting, has_cut_order from public.onboarding_progress()")).then((r) => r.rows[0]);
    const nada = { has_collection: false, has_colorway: false, has_fitting: false, has_cut_order: false };
    expect(await passo(estilista)).toEqual(nada);

    const productId = await as(db, estilista, async (q) => {
      const c = await q.query<{ id: string }>("insert into public.collections (org_id, name) values ($1, 'Inverno') returning id", [orgId]);
      const p = await q.query<{ id: string }>("insert into public.products (org_id, collection_id, name) values ($1, $2, 'Jaqueta') returning id", [orgId, c.rows[0]!.id]);
      return p.rows[0]!.id;
    });
    expect(await passo(estilista)).toEqual({ ...nada, has_collection: true });
    await as(db, estilista, (q) => q.query("insert into public.product_colorways (org_id, product_id, name) values ($1, $2, 'Musgo')", [orgId, productId]));
    expect(await passo(estilista)).toEqual({ ...nada, has_collection: true, has_colorway: true });
    await as(db, estilista, (q) => q.query("insert into public.product_fittings (org_id, product_id, number, result) values ($1, $2, 1, 'ajustar')", [orgId, productId]));
    expect(await passo(estilista)).toMatchObject({ has_fitting: true, has_cut_order: false });
    // Baixar a ordem de corte é um evento de tela da própria pessoa: não marca o passo de outra.
    await as(db, estilista, (q) => q.query("select public.log_event($1, 'ordem_corte_baixada')", [orgId]));
    expect(await passo(estilista)).toEqual({ has_collection: true, has_colorway: true, has_fitting: true, has_cut_order: true });
    expect(await passo(dono)).toMatchObject({ has_colorway: true, has_cut_order: false });
    // O registro guarda só o evento, sem a peça; e quem é de outra organização não vê nem grava nada.
    expect(await contar(db, dono, "select 1 from public.activity_log where org_id = $1 and action = 'ordem_corte_baixada' and entity_id is null and meta = '{}'::jsonb", [orgId])).toBe(1);
    expect(await passo(fora)).toEqual(nada);
    await expect(as(db, fora, (q) => q.query("select public.log_event($1, 'ordem_corte_baixada')", [orgId]))).rejects.toThrow(/Sem permissão/);
    await expect(as(db, null, (q) => q.query("select * from public.onboarding_progress()"))).rejects.toThrow();
  });

  it("apagar a organização não quebra no registro dos membros que saem", async () => {
    const { dono, orgId } = await equipe();
    await db.query("delete from public.orgs where id = $1", [orgId]);
    expect(await contar(db, dono, "select 1 from public.activity_log where org_id = $1", [orgId])).toBe(0);
  });
});
