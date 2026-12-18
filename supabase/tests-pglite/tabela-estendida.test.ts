import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "./db";
import { entrarComo, novaOrg } from "./helpers";

// Fase 12.15: estender a tabela de medidas, com as medidas marcadas como estimadas.

let db: PGlite;
let dono: User;
let modelista: User;
let estilista: User;
let fora: User;
let orgId: string;

beforeAll(async () => {
  db = await createDb();
  dono = await createUser(db, "dono-ext@e.com");
  modelista = await createUser(db, "modelista-ext@e.com");
  estilista = await createUser(db, "estilista-ext@e.com");
  fora = await createUser(db, "fora-ext@e.com");
  orgId = (await novaOrg(db, dono)).id;
  await entrarComo(db, dono, orgId, modelista, "modelista");
  await entrarComo(db, dono, orgId, estilista, "estilista");
}, 60_000);

afterAll(async () => {
  await db?.close();
});

/** Tabela 52 e 54 com a cintura; devolve a tabela e o id do 54. */
const tabela = () =>
  as(db, dono, async (q) => {
    const chart = (await q.query<{ id: string }>("insert into public.size_charts (org_id, name) values ($1, 'Plus') returning id", [orgId])).rows[0]!.id;
    const sizes = (
      await q.query<{ id: string }>(
        "insert into public.sizes (org_id, size_chart_id, label, position) values ($1, $2, '52', 0), ($1, $2, '54', 1) returning id",
        [orgId, chart],
      )
    ).rows;
    await q.query("insert into public.measurements (org_id, size_id, name, value_mm) values ($1, $2, 'cintura', 1010), ($1, $3, 'cintura', 1065)", [
      orgId,
      sizes[0]!.id,
      sizes[1]!.id,
    ]);
    return { chart, last: sizes[1]!.id };
  });

const NOVOS = [
  { label: "56", values: { cintura: 1120 } },
  { label: "58", values: { cintura: 1175.5 } },
];
const estender = (u: User | null, chart: string, last: string, sizes: unknown = NOVOS) =>
  as(db, u, async (q) =>
    (await q.query<{ n: number }>("select public.extend_size_chart($1, $2, $3::jsonb) as n", [chart, last, JSON.stringify(sizes)])).rows[0]!.n,
  );
const linhas = (u: User, chart: string) =>
  as(db, u, async (q) =>
    (
      await q.query<{ label: string; position: number; value: string; estimated: boolean }>(
        `select s.label, s.position, m.value_mm::text as value, m.estimated
           from public.sizes s join public.measurements m on m.size_id = s.id
          where s.size_chart_id = $1 order by s.position`,
        [chart],
      )
    ).rows,
  );

describe("estender a tabela de medidas (12.15)", () => {
  it("a modelista estende: tamanhos no fim, medidas marcadas, as medidas de antes não", async () => {
    const t = await tabela();
    expect(await estender(modelista, t.chart, t.last)).toBe(2);
    expect(await linhas(estilista, t.chart)).toEqual([
      { label: "52", position: 0, value: "1010.0", estimated: false },
      { label: "54", position: 1, value: "1065.0", estimated: false },
      { label: "56", position: 2, value: "1120.0", estimated: true },
      { label: "58", position: 3, value: "1175.5", estimated: true },
    ]);
    const log = await as(db, dono, async (q) =>
      (await q.query<{ meta: { tamanhos: string[] } }>("select meta from public.activity_log where action = 'tabela_estendida' and entity_id = $1", [t.chart])).rows,
    );
    expect(log).toHaveLength(1);
    expect(log[0]!.meta.tamanhos).toEqual(["56", "58"]);
  });

  it("digitar um valor tira a marca, mesmo que seja o mesmo; confirmar também tira", async () => {
    const t = await tabela();
    await estender(dono, t.chart, t.last);
    await as(db, modelista, async (q) => {
      await q.query(
        "update public.measurements set value_mm = 1120 where size_id = (select id from public.sizes where size_chart_id = $1 and label = '56')",
        [t.chart],
      );
    });
    expect((await linhas(dono, t.chart)).map((l) => l.estimated)).toEqual([false, false, false, true]);
    await as(db, modelista, async (q) => {
      await q.query(
        "update public.measurements set estimated = false where size_id = (select id from public.sizes where size_chart_id = $1 and label = '58')",
        [t.chart],
      );
    });
    expect((await linhas(dono, t.chart)).some((l) => l.estimated)).toBe(false);
  });

  it("estilista, gente de fora e quem não entrou não estendem", async () => {
    const t = await tabela();
    for (const u of [estilista, fora]) await expect(estender(u, t.chart, t.last)).rejects.toThrow(/sem permissão/);
    await expect(estender(null, t.chart, t.last)).rejects.toThrow(/permission denied/);
    expect(await linhas(dono, t.chart)).toHaveLength(2);
  });

  it("recusa tabela que mudou, tamanho repetido e lista vazia ou grande; nada fica pela metade", async () => {
    const t = await tabela();
    await estender(dono, t.chart, t.last, [NOVOS[0]]);
    await expect(estender(dono, t.chart, t.last)).rejects.toThrow(/A tabela mudou/);
    const u = await tabela();
    await expect(estender(dono, u.chart, u.last, [NOVOS[0], { label: "54", values: {} }])).rejects.toThrow(/já está/);
    await expect(estender(dono, u.chart, u.last, [])).rejects.toThrow(/1 a 6/);
    await expect(
      estender(dono, u.chart, u.last, Array.from({ length: 7 }, (_, i) => ({ label: String(60 + i), values: {} }))),
    ).rejects.toThrow(/1 a 6/);
    await expect(estender(dono, u.chart, u.last, [{ label: "56", values: { cintura: -5 } }])).rejects.toThrow(/check constraint/);
    expect(await linhas(dono, u.chart)).toHaveLength(2);
  });

  it("o manequim salvo guarda quais medidas eram estimativa", async () => {
    const r = await as(db, modelista, async (q) => {
      await q.query(
        "insert into public.body_presets (org_id, name, measurements, estimated) values ($1, 'Ana 60+', '{\"busto\": 957, \"cintura\": 829}', array['cintura'])",
        [orgId],
      );
      await q.query("insert into public.body_presets (org_id, name, measurements) values ($1, 'Bia', '{\"busto\": 900}')", [orgId]);
      return (await q.query<{ estimated: string[] }>("select estimated from public.body_presets where org_id = $1 order by name", [orgId])).rows;
    });
    expect(r.map((x) => x.estimated)).toEqual([["cintura"], []]);
  });
});
