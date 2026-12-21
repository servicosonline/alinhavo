import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, SUPABASE_STUB, type User } from "./db";
import { novaOrg } from "./helpers";

// Fase 14.8: o risco com peça a 90° (no contrafio) fica marcado por `markers.cross_grain_pieces`.

const MIGRATION = "20261221110000_pecas_no_contrafio.sql";
const MIGRATIONS_DIR = join(import.meta.dirname, "..", "migrations");
const DOC = { schema: 4, unit: "mm", sizes: ["M"], baseSize: "M", pieces: [], seams: [] };

const posicoes = (giros: number[]) => giros.map((rotation, copy) => ({ pieceId: "frente", copy, rotation, mirrored: false, transform: [1, 0, 0, 1, 0, 0] }));

async function cenario(db: PGlite, n: number) {
  const dono = await createUser(db, `dono-cf${n}@f.com`);
  const { id: orgId } = await novaOrg(db, dono);
  await db.query("update public.org_subscriptions set plan_id = 'confeccao', status = 'cortesia' where org_id = $1", [orgId]);
  const produto = await as(db, dono, async (q) => {
    const one = async (sql: string, params: unknown[]) => (await q.query<{ id: string }>(sql, params)).rows[0]!.id;
    const molde = await one("insert into public.patterns (org_id, name) values ($1, 'Blusa') returning id", [orgId]);
    await q.query("select public.save_pattern_version($1, $2, 'editor', 0)", [molde, JSON.stringify(DOC)]);
    return one("insert into public.products (org_id, name, pattern_id) values ($1, 'Blusa', $2) returning id", [orgId, molde]);
  });
  return { dono, produto };
}

const risco = (db: PGlite, c: { dono: User; produto: string }, giros: number[]) =>
  as(db, c.dono, async (q) =>
    (
      await q.query<{ id: string; cross_grain_pieces: number }>(
        "select id, cross_grain_pieces from public.create_marker($1, 1, null, 1500, '{\"M\": 1}', 1000, 0.8, $2)",
        [c.produto, JSON.stringify({ schema: 1, pieces: [], placements: posicoes(giros) })],
      )
    ).rows[0]!,
  );

describe("peças no contrafio", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = await createDb();
  }, 60_000);
  afterAll(async () => {
    await db?.close();
  });

  it("conta as peças a 90° e a 270°", async () => {
    const c = await cenario(db, 1);
    expect((await risco(db, c, [0, 90, 180, 270, 90])).cross_grain_pieces).toBe(3);
  });

  it("risco só a 0° e 180°, ou sem posições, fica em zero", async () => {
    const c = await cenario(db, 2);
    expect((await risco(db, c, [0, 180, 0])).cross_grain_pieces).toBe(0);
    expect((await risco(db, c, [])).cross_grain_pieces).toBe(0);
  });

  it("todo membro lê a coluna, e ninguém a escreve", async () => {
    const c = await cenario(db, 3);
    const { id } = await risco(db, c, [90]);
    const lido = await as(db, c.dono, (q) => q.query<{ cross_grain_pieces: number }>("select cross_grain_pieces from public.markers where id = $1", [id]));
    expect(lido.rows[0]!.cross_grain_pieces).toBe(1);
    await expect(db.query("update public.markers set cross_grain_pieces = 0 where id = $1", [id])).rejects.toThrow();
  });
});

describe("risco salvo antes da migração", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_STUB);
    const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith(".sql")).sort();
    for (const file of files.filter((f) => f < MIGRATION)) await db.exec(await readFile(join(MIGRATIONS_DIR, file), "utf8"));
  }, 60_000);
  afterAll(async () => {
    await db?.close();
  });

  it("ganha a marca sem ser alterado (o risco é imutável)", async () => {
    const c = await cenario(db, 4);
    const { id } = await as(db, c.dono, async (q) =>
      (
        await q.query<{ id: string }>("select id from public.create_marker($1, 1, null, 1500, '{\"M\": 1}', 1000, 0.8, $2)", [
          c.produto,
          JSON.stringify({ schema: 1, pieces: [], placements: posicoes([90, 0]) }),
        ])
      ).rows[0]!,
    );
    await db.exec(await readFile(join(MIGRATIONS_DIR, MIGRATION), "utf8"));
    const { rows } = await db.query<{ cross_grain_pieces: number }>("select cross_grain_pieces from public.markers where id = $1", [id]);
    expect(rows[0]!.cross_grain_pieces).toBe(1);
  });
});
