/**
 * Fase 21.5 · O pedido da Prova 3D inteiro, pelo código da tela e pelo banco de verdade (PGlite com as migrações):
 * a estilista ajusta e pede, a modelista aplica e salva, e a versão nova é o desenho que a estilista viu.
 */
import type { PGlite } from "@electric-sql/pglite";
import { migratePattern, type PatternDocument, type SeamEdge } from "@alinhavo/geometry";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "../../../../supabase/tests-pglite/db";
import { entrarComo, lacrarPiloto, novaOrg } from "../../../../supabase/tests-pglite/helpers";
import { examplePants } from "./examples";
import { checkFittingItemWith } from "./fitting-check";
import { diaryAdjustments, pendingAdjustments } from "./fitting-diary";
import { repeatItem } from "./fitting-draft";
import { applyProvaAdjustment, edgeTitle } from "./prova/adjustment";
import { canApplyRequest, readAdjustments, recordAdjustment, replayAdjustments } from "./prova/adjustment-request";
import { requestAdjustmentWith } from "./prova/adjustment-request-send";
import { sameDocument } from "./prova/handoff";
import { addPreview, type PendingAdjustment } from "./prova/pending";
import type { FittingItemRow, FittingRequestRow } from "./supabase/database.types";

let db: PGlite;
beforeAll(async () => {
  db = await createDb();
}, 60_000);
afterAll(async () => {
  await db?.close();
});

/** Só o que o envio e a conferência usam: `rpc` por nome e a leitura de uma versão, com a RLS de quem pede. */
const client = (user: User) =>
  ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      const keys = Object.keys(args);
      const list = keys.map((k, n) => `${k} => $${n + 1}`).join(", ");
      const values = keys.map((k) => (args[k] && typeof args[k] === "object" ? JSON.stringify(args[k]) : args[k]));
      try {
        return { data: await as(db, user, async (q) => (await q.query(`select * from public.${name}(${list})`, values)).rows[0]), error: null };
      } catch (e) {
        return { data: null, error: e as { code?: string; message?: string } };
      }
    },
    from: (table: string) => {
      const where: [string, unknown][] = [];
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => {
          where.push([column, value]);
          return query;
        },
        maybeSingle: async () => {
          const sql = `select * from public.${table} where ${where.map(([c], n) => `${c} = $${n + 1}`).join(" and ")}`;
          return { data: (await as(db, user, (q) => q.query(sql, where.map(([, v]) => v)))).rows[0] ?? null, error: null };
        },
      };
      return query;
    },
  }) as never;

const pants = examplePants();
const named = (doc: PatternDocument, name: string): SeamEdge[] =>
  doc.pieces.flatMap((p) => p.outline.map((_, segment) => ({ piece: p.id, segment })).filter((e) => edgeTitle(doc, e).includes(name)));

async function scenario({ linked = true } = {}) {
  const [owner, patternMaker, stylist, reader] = await Promise.all(["dono", "mod", "est", "lei"].map((n) => createUser(db, `${n}-${randomUUID()}@f.com`)));
  const { id: orgId } = await novaOrg(db, owner!);
  await entrarComo(db, owner!, orgId, patternMaker!, "modelista");
  await entrarComo(db, owner!, orgId, stylist!, "estilista");
  await entrarComo(db, owner!, orgId, reader!, "leitura");
  const { patternId, productId } = await as(db, owner!, async (q) => {
    const pattern = (await q.query<{ id: string }>("insert into public.patterns (org_id, name) values ($1, 'Calça') returning id", [orgId])).rows[0]!.id;
    await q.query("select public.save_pattern_version($1, $2, 'editor', 0)", [pattern, JSON.stringify(pants)]);
    const product = (
      await q.query<{ id: string }>("insert into public.products (org_id, name, pattern_id) values ($1, 'Calça', $2) returning id", [orgId, linked ? pattern : null])
    ).rows[0]!.id;
    return { patternId: pattern, productId: product };
  });
  return { orgId, patternId, productId, owner: owner!, patternMaker: patternMaker!, stylist: stylist!, reader: reader! };
}
type Scenario = Awaited<ReturnType<typeof scenario>>;

async function version(s: Scenario, number: number): Promise<PatternDocument> {
  const { rows } = await db.query<{ document: unknown }>("select document from public.pattern_versions where pattern_id = $1 and number = $2", [s.patternId, number]);
  return migratePattern(rows[0]!.document)!;
}
async function rows(s: Scenario) {
  const read = async <T>(table: string) =>
    (await db.query<{ row: T }>(`select to_jsonb(t) as row from public.${table} t where product_id = $1`, [s.productId])).rows.map((r) => r.row);
  return [await read<FittingRequestRow>("fitting_requests"), await read<FittingItemRow>("fitting_request_items")] as const;
}

/** A estilista solta 2 cm no quadril (as laterais inteiras) e aperta 1 cm só na altura do joelho. */
async function preview(s: Scenario) {
  const doc = await version(s, 1);
  const sides = named(doc, "· lateral");
  const first = { edges: sides, mm: 20 };
  const one = applyProvaAdjustment(doc, first);
  let pending: PendingAdjustment = addPreview(null, doc, one.message, recordAdjustment(first, one));
  const legs = named(one.doc, "· lateral, trecho 2");
  const second = { edges: legs, mm: -10, at: new Map(legs.map((e) => [`${e.piece}#${e.segment}`, 0.5])), place: "do joelho" };
  const two = applyProvaAdjustment(one.doc, second);
  pending = addPreview(pending, one.doc, two.message, recordAdjustment(second, two));
  return { seen: two.doc, adjustments: pending.adjustments };
}
const ask = (s: Scenario, user: User, adjustments: unknown, over: { id?: string; version?: number; note?: string } = {}) =>
  requestAdjustmentWith(client(user), s.orgId, s.patternId, over.version ?? 1, { id: over.id ?? randomUUID(), adjustments, size: "M", note: over.note ?? "" });
const save = (s: Scenario, doc: PatternDocument, expected: number, items: string[]) =>
  as(db, s.patternMaker, (q) => q.query("select public.save_pattern_version($1, $2, 'editor', $3, null, $4)", [s.patternId, JSON.stringify(doc), expected, items]));
const fitting = (s: Scenario) =>
  as(db, s.stylist, (q) =>
    q.query(
      "select public.register_fitting($1, $2, 'ajustar', null, null, '{}'::jsonb, '{}', $3, null, null, '[]'::jsonb, '[]'::jsonb)",
      [randomUUID(), s.productId, s.patternId],
    ),
  );

describe("pedir pela Prova 3D", () => {
  it("a estilista pede, a modelista aplica e salva: a versão nova é o desenho que a estilista viu", async () => {
    const s = await scenario();
    const { seen, adjustments } = await preview(s);
    const id = randomUUID();
    // Mandar duas vezes o mesmo pedido vale por uma.
    for (let i = 0; i < 2; i++) expect(await ask(s, s.stylist, adjustments, { id, note: "ficou justo" })).toEqual({ ok: true, count: 2 });
    expect((await db.query("select 1 from public.pattern_versions where pattern_id = $1", [s.patternId])).rows).toHaveLength(1);

    const [requests, items] = await rows(s);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ id, origin: "prova_3d", pattern_version: 1, size: "M", note: "ficou justo", created_by: s.stylist.id });
    const open = pendingAdjustments(requests, items).open;
    expect(open.map((i) => i.text)).toEqual([
      "Calça frente · lateral, trecho 1 de 2, Calça frente · lateral, trecho 2 de 2, Calça costas · lateral, trecho 2 de 2 e Calça costas · lateral, trecho 1 de 2: soltar 2 cm em cada borda",
      "Calça frente · lateral, trecho 2 de 2 e Calça costas · lateral, trecho 2 de 2, só na altura do joelho: apertar 1 cm em cada borda",
    ]);

    // O que o editor recebe.
    const request = { id, patternId: requests[0]!.pattern_id, patternVersion: requests[0]!.pattern_version, adjustments: readAdjustments(requests[0]!.adjustments)! };
    expect(canApplyRequest(request, open.length, { patternId: s.patternId, version: 1, dirty: false })).toBe(true);
    const applied = replayAdjustments(await version(s, 1), request.adjustments)!;
    await save(s, applied.doc, 1, open.map((i) => i.id));
    expect(sameDocument(await version(s, 2), seen)).toBe(true);
    expect(canApplyRequest(request, open.length, { patternId: s.patternId, version: 2, dirty: false })).toBe(false);
    expect((await rows(s))[1].map((i) => [i.status, i.resolved_version])).toEqual([["feito", 2], ["feito", 2]]);
  });

  /** Sobe a barra 2 cm nas duas partes. */
  const shorter = async (s: Scenario) => {
    const doc = await version(s, 1);
    const hem = { edges: named(doc, "· barra"), mm: -20 };
    return [recordAdjustment(hem, applyProvaAdjustment(doc, hem))];
  };

  it("a barra que sobe chega como encurtar, e o desenho aplicado é o mesmo", async () => {
    const s = await scenario();
    const adjustments = await shorter(s);
    expect(await ask(s, s.stylist, adjustments)).toEqual({ ok: true, count: 1 });
    const [requests, items] = await rows(s);
    expect(pendingAdjustments(requests, items).open.map((i) => i.text)).toEqual(["Calça frente · barra e Calça costas · barra: encurtar 2 cm em cada borda"]);
    expect(diaryAdjustments(requests, items).loose[0]!.items[0]!.text).toContain("encurtar 2 cm");
    expect(requests[0]!.adjustments).toEqual(adjustments);
  });

  it("com o banco de antes da migração, que recusa o campo novo, o pedido vai do jeito antigo", async () => {
    const s = await scenario();
    const real = client(s.stylist) as unknown as { rpc: (name: string, args: { p_adjustments: object[] }) => Promise<unknown> };
    let calls = 0;
    const old = {
      ...real,
      rpc: async (name: string, args: { p_adjustments: object[] }) => {
        calls++;
        if (JSON.stringify(args.p_adjustments).includes(`"action"`)) return { data: null, error: { code: "22023", message: "Os ajustes vieram num formato inválido. Recarregue a página e tente de novo." } };
        return real.rpc(name, args);
      },
    };
    const input = { id: randomUUID(), adjustments: await shorter(s), size: "M", note: "" };
    expect(await requestAdjustmentWith(old as never, s.orgId, s.patternId, 1, input)).toEqual({ ok: true, count: 1 });
    expect([calls, (await rows(s))[1].map((i) => i.action)]).toEqual([2, ["apertar"]]);
  });

  it("sequência que não se aplica à versão é recusada, e nada é gravado", async () => {
    const s = await scenario();
    const { adjustments } = await preview(s);
    const lost = [{ ...adjustments[0]!, edges: [{ piece: "calca-frente", segment: 60 }] }, adjustments[1]!];
    expect(await ask(s, s.stylist, lost)).toMatchObject({ ok: false, error: expect.stringContaining("não se aplicam à versão 1") });
    expect(await ask(s, s.stylist, adjustments, { version: 9 })).toMatchObject({ ok: false });
    expect(await ask(s, s.stylist, [{ mm: 1 }])).toMatchObject({ ok: false });
    expect(await ask(s, s.stylist, adjustments, { note: "x".repeat(501) })).toMatchObject({ ok: false });
    expect((await rows(s))[0]).toEqual([]);
  });

  it("bloqueios do banco: só leitura, molde sem produto e piloto lacrada", async () => {
    const s = await scenario();
    const { adjustments } = await preview(s);
    expect(await ask(s, s.reader, adjustments)).toMatchObject({ ok: false, error: expect.stringContaining("Coleções") });
    await lacrarPiloto(db, s.productId);
    expect(await ask(s, s.stylist, adjustments)).toEqual({ ok: false, error: "Piloto lacrada: destrave para pedir ajustes." });
    const loose = await scenario({ linked: false });
    expect(await ask(loose, loose.stylist, adjustments)).toEqual({ ok: false, error: "Ligue este molde a um produto para pedir ajustes." });
  });
});

describe("conferir o pedido da Prova 3D no diário", () => {
  /** Pede um ajuste e a modelista o faz; devolve o que há para conferir. */
  async function done(s: Scenario, at = 1) {
    const { adjustments } = await preview(s);
    expect(await ask(s, s.stylist, [adjustments[0]!])).toMatchObject({ ok: true });
    const [item] = pendingAdjustments(...(await rows(s))).open;
    await save(s, replayAdjustments(await version(s, 1), [adjustments[0]!])!.doc, at, [item!.id]);
    return pendingAdjustments(...(await rows(s))).toCheck[0]!;
  }
  const answer = (s: Scenario, item: Awaited<ReturnType<typeof done>>, result: "resolveu" | "ainda_nao") => {
    const fd = new FormData();
    fd.set("item", item.id);
    fd.set("result", result);
    if (result === "ainda_nao") {
      fd.set("request_id", randomUUID());
      fd.set("adjustment", JSON.stringify({ ...repeatItem("novo", item), region: "quadril", action: "soltar", cm: "1" }));
    }
    return checkFittingItemWith(client(s.stylist), fd);
  };

  it("depois da 3ª prova: fica no diário, não conta como prova e se confere ali", async () => {
    const s = await scenario();
    for (let i = 0; i < 3; i++) await fitting(s);
    const item = await done(s);
    const count = async () => (await db.query("select 1 from public.product_fittings where product_id = $1", [s.productId])).rows.length;
    expect(await count()).toBe(3);
    const before = diaryAdjustments(...(await rows(s)));
    expect(before.byFitting).toEqual({});
    expect(before.loose.map((r) => [r.origin, r.items.map((i) => [i.id, i.status])])).toEqual([["prova_3d", [[item.id, "Feito na versão 2, falta conferir"]]]]);

    // "Ainda não" entra na última prova e diz de onde veio.
    expect(await answer(s, item, "ainda_nao")).toMatchObject({ asked: true });
    const after = diaryAdjustments(...(await rows(s)));
    expect(after.loose[0]!.items[0]!.status).toBe("Feito na versão 2, ainda não resolveu");
    expect(Object.values(after.byFitting).flatMap((r) => r.items.map((i) => [i.status, i.repeats]))).toEqual([["Em aberto", { fittingId: null, number: 1 }]]);
    // O ajuste cita a versão que tinha resolvido (2); a da prova é a que foi provada (1).
    const [proof] = Object.values(after.byFitting);
    expect([proof!.version, proof!.items[0]!.version]).toEqual([null, 2]);
    expect((await db.query("select distinct pattern_version as v from public.product_fittings where product_id = $1", [s.productId])).rows).toEqual([{ v: 1 }]);
    expect(await count()).toBe(3);
  });

  it("sem nenhuma prova no corpo: 'Resolveu' encerra, e o 'Ainda não' continua à vista", async () => {
    const s = await scenario();
    expect(await answer(s, await done(s), "ainda_nao")).toMatchObject({ asked: true });
    const { byFitting, loose } = diaryAdjustments(...(await rows(s)));
    expect(byFitting).toEqual({});
    expect(loose.map((r) => [r.origin, r.items[0]!.status, r.items[0]!.repeats])).toEqual([
      ["prova_3d", "Feito na versão 2, ainda não resolveu", null],
      ["prova", "Em aberto", { fittingId: null, number: 1 }],
    ]);

    const other = await scenario();
    expect(await answer(other, await done(other), "resolveu")).toEqual({ ok: "Marcado como resolvido." });
    expect(diaryAdjustments(...(await rows(other))).loose[0]!.items[0]!.status).toBe("Feito na versão 2, resolveu");
  });
});
