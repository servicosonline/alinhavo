import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";
import { entrarComo, novaOrg } from "./helpers";

// Fase 12.10: separar o molde em dois blocos (regular e plus) e o risco com peças dos dois.

let db: PGlite;

beforeAll(async () => {
  db = await createDb();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

const doc = (sizes: string[], baseSize: string) => ({ schema: 8, unit: "mm", sizes, baseSize, pieces: [], seams: [] });
const ORIGINAL = doc(["36", "38", "40", "42", "44", "46", "48", "50"], "40");
const REGULAR = doc(["36", "38", "40", "42", "44"], "40");
const PLUS = doc(["46", "48", "50"], "48");
const LAYOUT = { schema: 1, pieces: [], placements: [] };

type Cenario = { orgId: string; patternId: string; productId: string; dono: User; modelista: User; estilista: User; fora: User };

let seq = 0;
async function cenario(): Promise<Cenario> {
  const n = ++seq;
  const dono = await createUser(db, `dono-bloco${n}@e.com`);
  const modelista = await createUser(db, `modelista-bloco${n}@e.com`);
  const estilista = await createUser(db, `estilista-bloco${n}@e.com`);
  const fora = await createUser(db, `fora-bloco${n}@e.com`);
  const { id: orgId } = await novaOrg(db, dono);
  await entrarComo(db, dono, orgId, modelista, "modelista");
  await entrarComo(db, dono, orgId, estilista, "estilista");
  const { patternId, productId } = await as(db, dono, async (q) => {
    const pat = (await q.query<{ id: string }>("insert into public.patterns (org_id, name) values ($1, 'Calça') returning id", [orgId])).rows[0]!;
    await q.query("select public.save_pattern_version($1, $2, 'editor', 0)", [pat.id, JSON.stringify(ORIGINAL)]);
    const prod = (
      await q.query<{ id: string }>("insert into public.products (org_id, name, pattern_id) values ($1, 'Calça', $2) returning id", [orgId, pat.id])
    ).rows[0]!;
    return { patternId: pat.id, productId: prod.id };
  });
  return { orgId, patternId, productId, dono, modelista, estilista, fora };
}

const separar = (u: User, patternId: string, version = 1) =>
  as(db, u, async (q) =>
    (
      await q.query<{ id: string }>(
        "select public.split_pattern_blocks($1, $2, $3, $4, 'Calça (plus)', 'Bloco regular 36–44', 'Bloco plus 46–50') as id",
        [patternId, version, JSON.stringify(REGULAR), JSON.stringify(PLUS)],
      )
    ).rows[0]!.id,
  );

type Linha = { id: string; block_of: string | null; block_label: string | null; current_version: number; size_chart_id: string | null };
const moldes = (u: User, orgId: string) =>
  as(db, u, async (q) => (await q.query<Linha>("select id, block_of, block_label, current_version, size_chart_id from public.patterns where org_id = $1", [orgId])).rows);

describe("dois blocos (12.10)", () => {
  it("a modelista separa: o regular ganha versão nova, o plus nasce na versão 1 ligado a ele", async () => {
    const c = await cenario();
    const plusId = await separar(c.modelista, c.patternId);
    const rows = await moldes(c.dono, c.orgId);
    const regular = rows.find((r) => r.id === c.patternId)!;
    const plus = rows.find((r) => r.id === plusId)!;
    expect(regular).toMatchObject({ block_of: null, block_label: "regular", current_version: 2 });
    expect(plus).toMatchObject({ block_of: c.patternId, block_label: "plus", current_version: 1 });
    const docs = await as(db, c.dono, async (q) =>
      (await q.query<{ pattern_id: string; number: number; sizes: string[] }>(
        "select pattern_id, number, document -> 'sizes' as sizes from public.pattern_versions where org_id = $1 order by pattern_id, number",
        [c.orgId],
      )).rows,
    );
    expect(docs.find((d) => d.pattern_id === c.patternId && d.number === 2)!.sizes).toEqual(REGULAR.sizes);
    expect(docs.find((d) => d.pattern_id === plusId)!.sizes).toEqual(PLUS.sizes);
    // A ação fica no registro de atividade.
    const log = await as(db, c.dono, async (q) =>
      (await q.query<{ action: string }>("select action from public.activity_log where org_id = $1 and action = 'molde_blocos'", [c.orgId])).rows,
    );
    expect(log).toHaveLength(1);
  });

  it("não separa duas vezes, nem o plus, nem com a versão velha", async () => {
    const c = await cenario();
    await expect(separar(c.dono, c.patternId, 0)).rejects.toThrow(/alterado por outra pessoa/);
    const plusId = await separar(c.dono, c.patternId);
    await expect(separar(c.dono, c.patternId, 2)).rejects.toThrow(/já foi separado/);
    await expect(separar(c.dono, plusId, 1)).rejects.toThrow(/já foi separado/);
  });

  it("estilista e quem é de fora não separam", async () => {
    const c = await cenario();
    await expect(separar(c.estilista, c.patternId)).rejects.toThrow(/sem permissão/);
    await expect(separar(c.fora, c.patternId)).rejects.toThrow(/sem permissão/);
    expect((await moldes(c.dono, c.orgId)).every((r) => r.block_label === null)).toBe(true);
  });

  it("o app não mexe no vínculo direto, e quem é de fora não vê os blocos", async () => {
    const c = await cenario();
    const plusId = await separar(c.dono, c.patternId);
    await expect(as(db, c.dono, (q) => q.query("update public.patterns set block_of = null where id = $1", [plusId]))).rejects.toThrow(/permission denied/);
    expect(await moldes(c.fora, c.orgId)).toEqual([]);
    await expect(
      as(db, c.dono, (q) => q.query("insert into public.patterns (org_id, name, block_label) values ($1, 'Solto', 'regular')", [c.orgId])),
    ).rejects.toThrow(/permission denied/);
    await expect(
      as(db, c.dono, (q) => q.query("insert into public.patterns (org_id, name, block_of) values ($1, 'Solto', $2)", [c.orgId, c.patternId])),
    ).rejects.toThrow(/permission denied/);
  });

  it("sem login não separa nem salva risco com bloco", async () => {
    const c = await cenario();
    await expect(separar(null as unknown as User, c.patternId)).rejects.toThrow(/permission denied/);
    await expect(
      as(db, null, (q) =>
        q.query("select public.create_marker($1, 1, null, 1500, $2, 1000, 0.8, $3, 1)", [c.productId, JSON.stringify({ "40": 1 }), JSON.stringify(LAYOUT)]),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("no plano Grátis vencido não separa (seria um molde a mais)", async () => {
    const c = await cenario();
    await db.query("update public.org_subscriptions set trial_ends_at = now() - interval '1 day' where org_id = $1", [c.orgId]);
    await expect(separar(c.dono, c.patternId)).rejects.toThrow(/plano Grátis/);
  });

  it("o risco guarda a versão do outro bloco; versão que não existe é recusada", async () => {
    const c = await cenario();
    await separar(c.dono, c.patternId);
    const salvar = (blockVersion: number | null) =>
      as(db, c.dono, async (q) =>
        (
          await q.query<{ block_pattern_id: string | null; block_version: number | null }>(
            "select block_pattern_id, block_version from public.create_marker($1, 2, null, 1500, $2, 1000, 0.8, $3, $4)",
            [c.productId, JSON.stringify({ "40": 1, "48": 1 }), JSON.stringify(LAYOUT), blockVersion],
          )
        ).rows[0]!,
      );
    const m = await salvar(1);
    expect(m.block_version).toBe(1);
    expect(m.block_pattern_id).not.toBeNull();
    await expect(salvar(9)).rejects.toThrow(/outro bloco não existe/);
    // Sem o outro bloco, continua como antes (8 argumentos, como a fila de encaixes chama).
    const sem = await as(db, c.dono, async (q) =>
      (await q.query<{ block_version: number | null }>(
        "select block_version from public.create_marker($1, 2, null, 1500, $2, 1000, 0.8, $3)",
        [c.productId, JSON.stringify({ "40": 1 }), JSON.stringify(LAYOUT)],
      )).rows[0]!,
    );
    expect(sem.block_version).toBeNull();
  });

  it("risco com versão de bloco num molde sem blocos é recusado", async () => {
    const c = await cenario();
    await expect(
      as(db, c.dono, (q) =>
        q.query("select public.create_marker($1, 1, null, 1500, $2, 1000, 0.8, $3, 1)", [c.productId, JSON.stringify({ "40": 1 }), JSON.stringify(LAYOUT)]),
      ),
    ).rejects.toThrow(/outro bloco não existe/);
  });
});
