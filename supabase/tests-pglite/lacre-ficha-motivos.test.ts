import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";
import { contar, entrarComo, novaOrg } from "./helpers";

// Fase 13.3: a ficha entra no lacre depois dele, e lacrar com medida fora da tolerância pede o motivo.

let db: PGlite;

beforeAll(async () => {
  db = await createDb();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

const DOC = { schema: 4, unit: "mm", sizes: ["M"], baseSize: "M", pieces: [], seams: [] };
const FICHA = { schema: 1, product: { name: "Calça" } };
const FORA = {
  tamanho: "M",
  lavada: false,
  medidas: [{ chave: "quadril", molde_mm: 1000, piloto_mm: 1016, diferenca_mm: 16, tolerancia_mm: 10 }],
};

type Cenario = { orgId: string; productId: string; patternId: string; dono: User; estilista: User; leitura: User; fora: User };

let seq = 0;
async function cenario(aprovada = true): Promise<Cenario> {
  const n = ++seq;
  const [dono, estilista, leitura, fora] = await Promise.all(["dono", "est", "lei", "fora"].map((p) => createUser(db, `${p}-lf${n}@f.com`)));
  const { id: orgId } = await novaOrg(db, dono!);
  await entrarComo(db, dono!, orgId, estilista!, "estilista");
  await entrarComo(db, dono!, orgId, leitura!, "leitura");
  const ids = await as(db, dono!, async (q) => {
    const pat = (await q.query<{ id: string }>("insert into public.patterns (org_id, name) values ($1, 'Calça') returning id", [orgId])).rows[0]!;
    await q.query("select public.save_pattern_version($1, $2, 'editor', 0)", [pat.id, JSON.stringify(DOC)]);
    const prod = (
      await q.query<{ id: string }>("insert into public.products (org_id, name, pattern_id) values ($1, 'Calça', $2) returning id", [orgId, pat.id])
    ).rows[0]!;
    if (aprovada) {
      await q.query("insert into public.product_fittings (org_id, product_id, number, result) values ($1, $2, 1, 'aprovada')", [orgId, prod.id]);
    }
    return { patternId: pat.id, productId: prod.id };
  });
  return { orgId, ...ids, dono: dono!, estilista: estilista!, leitura: leitura!, fora: fora! };
}

const lacrar = (u: User, c: Cenario, fora: unknown = null, motivo: string | null = null) =>
  as(db, u, async (q) =>
    (await q.query<{ r: number }>("select public.seal_product($1, $2::jsonb, $3) as r", [c.productId, fora === null ? null : JSON.stringify(fora), motivo]))
      .rows[0]!.r,
  );
const gerar = (u: User, productId: string, version = 1) =>
  as(db, u, async (q) =>
    (await q.query<{ id: string }>("select id from public.create_tech_pack($1, $2, $3)", [productId, version, JSON.stringify(FICHA)])).rows[0]!.id,
  );
const ligar = (u: User, productId: string, pack: string) =>
  as(db, u, async (q) => (await q.query<{ r: boolean }>("select public.attach_seal_tech_pack($1, $2) as r", [productId, pack])).rows[0]!.r);
const lacres = async (productId: string) =>
  (
    await db.query<{ revision: number; tech_pack_id: string | null; pattern_version: number | null }>(
      "select revision, tech_pack_id, pattern_version from public.product_seals where product_id = $1 order by revision",
      [productId],
    )
  ).rows;

describe("a ficha entra no lacre depois dele", () => {
  it("lacra guardando a versão do molde e liga a ficha uma vez só", async () => {
    const c = await cenario();
    await lacrar(c.estilista, c);
    expect(await lacres(c.productId)).toEqual([{ revision: 1, tech_pack_id: null, pattern_version: 1 }]);
    const ficha = await gerar(c.estilista, c.productId);
    expect(await ligar(c.estilista, c.productId, ficha)).toBe(true);
    const outra = await gerar(c.estilista, c.productId);
    expect(await ligar(c.estilista, c.productId, outra)).toBe(false);
    expect((await lacres(c.productId))[0]!.tech_pack_id).toBe(ficha);
  });

  it("recusa ficha de antes do lacre, de outro produto, sem lacre e de quem não edita", async () => {
    const c = await cenario();
    const antes = await gerar(c.dono, c.productId);
    await expect(ligar(c.dono, c.productId, antes)).rejects.toThrow(/não está lacrada/);
    await lacrar(c.dono, c);
    await expect(ligar(c.dono, c.productId, antes)).rejects.toThrow(/antes do lacre/);
    const outro = await cenario();
    await expect(ligar(c.dono, c.productId, await gerar(outro.dono, outro.productId))).rejects.toThrow(/não é deste produto/);
    const depois = await gerar(c.dono, c.productId);
    for (const u of [c.leitura, c.fora]) await expect(ligar(u, c.productId, depois)).rejects.toThrow(/Sem permissão/);
  });

  it("recusa a ficha de outra versão do molde; lacrar de novo resolve", async () => {
    const c = await cenario();
    await lacrar(c.dono, c);
    await as(db, c.dono, (q) => q.query("select public.save_pattern_version($1, $2, 'editor', 1)", [c.patternId, JSON.stringify(DOC)]));
    await expect(ligar(c.dono, c.productId, await gerar(c.dono, c.productId, 2))).rejects.toThrow(/versão nova depois do lacre/);
    await as(db, c.dono, (q) => q.query("select public.unseal_product($1, 'molde novo')", [c.productId]));
    expect(await lacrar(c.dono, c)).toBe(3);
    const ficha = await gerar(c.dono, c.productId, 2);
    expect(await ligar(c.dono, c.productId, ficha)).toBe(true);
    expect((await lacres(c.productId)).map((l) => l.tech_pack_id)).toEqual([null, null, ficha]);
  });

  it("o histórico continua fixo: nem a ficha ligada troca", async () => {
    const c = await cenario();
    await lacrar(c.dono, c);
    await ligar(c.dono, c.productId, await gerar(c.dono, c.productId));
    const outra = await gerar(c.dono, c.productId);
    await expect(db.query("update public.product_seals set tech_pack_id = $2 where product_id = $1", [c.productId, outra])).rejects.toThrow(
      /não podem ser alteradas/,
    );
    await expect(db.query("update public.product_seals set pattern_version = 9 where product_id = $1", [c.productId])).rejects.toThrow(
      /não podem ser alteradas/,
    );
  });

  it("produto lacrado com ficha e motivo ainda pode ser apagado", async () => {
    const c = await cenario();
    await lacrar(c.dono, c, FORA, "folga combinada");
    await ligar(c.dono, c.productId, await gerar(c.dono, c.productId));
    await db.query("delete from public.products where id = $1", [c.productId]);
    expect(await lacres(c.productId)).toEqual([]);
    expect((await db.query("select 1 from public.process_overrides where product_id = $1", [c.productId])).rows).toHaveLength(0);
  });
});

describe("medida fora da tolerância pede o motivo", () => {
  it("sem motivo não lacra nem registra; com motivo, lacra e guarda quem, quando e o quê", async () => {
    const c = await cenario();
    for (const motivo of [null, "  ", "ab", "x".repeat(501)]) await expect(lacrar(c.estilista, c, FORA, motivo)).rejects.toThrow(/informe o motivo/);
    expect(await lacres(c.productId)).toEqual([]);
    await lacrar(c.estilista, c, FORA, "  folga combinada  ");
    const { rows } = await as(db, c.leitura, (q) =>
      q.query("select kind, product_id, order_id, reason, details, created_by from public.process_overrides where org_id = $1", [c.orgId]),
    );
    expect(rows).toEqual([
      {
        kind: "lacre_fora_tolerancia",
        product_id: c.productId,
        order_id: null,
        reason: "folga combinada",
        details: { ...FORA, revisao: 1 },
        created_by: c.estilista.id,
      },
    ]);
  });

  it("o motivo não passa por cima da prova aprovada", async () => {
    const c = await cenario(false);
    await expect(lacrar(c.dono, c, FORA, "com pressa")).rejects.toThrow(/última prova aprovada/);
    expect(await contar(db, c.dono, "select 1 from public.process_overrides where product_id = $1", [c.productId])).toBe(0);
  });

  it("sem medida fora não registra exceção, mesmo com texto no motivo", async () => {
    const c = await cenario();
    await lacrar(c.dono, c, null, "nada a declarar");
    expect(await contar(db, c.dono, "select 1 from public.process_overrides where product_id = $1", [c.productId])).toBe(0);
  });

  it("recusa lista em formato inválido", async () => {
    const c = await cenario();
    const m = FORA.medidas[0]!;
    for (const ruim of [
      {},
      { ...FORA, medidas: [] },
      { ...FORA, extra: 1 },
      { ...FORA, medidas: [{ ...m, nota: "texto" }] },
      { ...FORA, medidas: [{ ...m, diferenca_mm: "16" }] },
      { ...FORA, medidas: [{ chave: "quadril" }] },
    ]) {
      await expect(lacrar(c.dono, c, ruim, "motivo bom")).rejects.toThrow(/formato inválido/);
    }
  });

  it("gente de fora não lê, ninguém grava direto e o registro não muda", async () => {
    const c = await cenario();
    await lacrar(c.dono, c, FORA, "folga combinada");
    expect(await contar(db, c.fora, "select 1 from public.process_overrides where product_id = $1", [c.productId])).toBe(0);
    for (const sql of [
      "insert into public.process_overrides (org_id, product_id, kind, reason) select org_id, id, 'lacre_fora_tolerancia', 'direto' from public.products where id = $1",
      "update public.process_overrides set reason = 'outro' where product_id = $1",
      "delete from public.process_overrides where product_id = $1",
    ]) {
      await expect(as(db, c.dono, (q) => q.query(sql, [c.productId]))).rejects.toThrow(/permission denied/);
    }
    await expect(db.query("update public.process_overrides set reason = 'outro' where product_id = $1", [c.productId])).rejects.toThrow(
      /não pode ser alterado/,
    );
  });

  it("vai para a atividade sem o motivo", async () => {
    const c = await cenario();
    await lacrar(c.dono, c, FORA, "folga combinada");
    const { rows } = await db.query("select entity, entity_id, meta from public.activity_log where action = 'excecao_registrada' and org_id = $1", [c.orgId]);
    expect(rows).toEqual([{ entity: "product", entity_id: c.productId, meta: { tipo: "lacre_fora_tolerancia", medidas: 1 } }]);
  });
});
