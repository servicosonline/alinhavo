/**
 * Fase 21.4 · O ciclo inteiro de um ajuste, pelo código da tela e pelo banco de verdade (PGlite com as migrações):
 * pedido na prova, versão do molde, "Ainda não", pedido novo, versão, "Resolveu", e o diário contando em ordem.
 */
import type { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createDb, createUser, type User } from "../../../../supabase/tests-pglite/db";
import { entrarComo, novaOrg } from "../../../../supabase/tests-pglite/helpers";
import { checkFittingItemWith, sealOpenError } from "./fitting-check";
import { diaryAdjustments, pendingAdjustments } from "./fitting-diary";
import { answerCheck, blankDraft, blankItem, fittingFormData, repeatItem, type FittingDraft, type FittingPatternBlock } from "./fitting-draft";
import { registerFittingWith } from "./fitting-register";
import type { FittingItemRow, FittingRequestRow } from "./supabase/database.types";

let db: PGlite;
beforeAll(async () => {
  db = await createDb();
}, 60_000);
afterAll(async () => {
  await db?.close();
});

/** Só o que o registro e a conferência usam: o `rpc` com parâmetros por nome. */
const client = (user: User) =>
  ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      const keys = Object.keys(args);
      const list = keys.map((k, n) => `${k} => $${n + 1}`).join(", ");
      const values = keys.map((k) => (k !== "p_photos" && args[k] && typeof args[k] === "object" ? JSON.stringify(args[k]) : args[k]));
      try {
        const data = await as(db, user, async (q) => (await q.query(`select * from public.${name}(${list})`, values)).rows[0]);
        return { data, error: null };
      } catch (e) {
        return { data: null, error: e as { code?: string; message?: string } };
      }
    },
    from: () => {
      const none: Record<string, unknown> = {};
      Object.assign(none, { select: () => none, eq: () => none, maybeSingle: async () => ({ data: null, error: null }) });
      return none;
    },
    storage: { from: () => ({ remove: async () => ({ error: null }) }) },
  }) as never;

const doc = JSON.stringify({ schema: 9, unit: "mm", sizes: ["M"], baseSize: "M", pieces: [], seams: [] });

async function scenario() {
  const [owner, patternMaker, stylist] = [
    await createUser(db, `dono-${randomUUID()}@f.com`),
    await createUser(db, `mod-${randomUUID()}@f.com`),
    await createUser(db, `est-${randomUUID()}@f.com`),
  ];
  const { id: orgId } = await novaOrg(db, owner);
  await entrarComo(db, owner, orgId, patternMaker, "modelista");
  await entrarComo(db, owner, orgId, stylist, "estilista");
  const { patternId, productId } = await as(db, owner, async (q) => {
    const pattern = (await q.query<{ id: string }>("insert into public.patterns (org_id, name) values ($1, 'Calça') returning id", [orgId])).rows[0]!.id;
    await q.query("select public.save_pattern_version($1, $2, 'editor', 0)", [pattern, doc]);
    const product = (
      await q.query<{ id: string }>("insert into public.products (org_id, name, pattern_id) values ($1, 'Calça', $2) returning id", [orgId, pattern])
    ).rows[0]!.id;
    return { patternId: pattern, productId: product };
  });
  return { orgId, patternId, productId, patternMaker, stylist };
}
type Scenario = Awaited<ReturnType<typeof scenario>>;

/** As linhas como o app as lê (datas em texto, números como número). */
async function rows(s: Scenario) {
  const read = async <T>(table: string) =>
    (await db.query<{ row: T }>(`select to_jsonb(t) as row from public.${table} t where product_id = $1`, [s.productId])).rows.map((r) => r.row);
  return [await read<FittingRequestRow>("fitting_requests"), await read<FittingItemRow>("fitting_request_items")] as const;
}

const block = (s: Scenario, currentVersion: number): FittingPatternBlock[] => [
  { patternId: s.patternId, label: "", currentVersion, baseSize: "M", sizes: ["M"], regions: [], shrunk: [] },
];

const register = (s: Scenario, draft: FittingDraft, version: number, sealed = false) =>
  registerFittingWith(client(s.stylist), s.orgId, s.productId, fittingFormData(draft, { blocks: block(s, version), paths: new Map(), sealed }));

const saveVersion = (s: Scenario, expected: number, items: string[]) =>
  as(db, s.patternMaker, (q) => q.query("select public.save_pattern_version($1, $2, 'editor', $3, null, $4)", [s.patternId, doc, expected, items]));

const hips = (): FittingDraft => ({
  ...blankDraft(randomUUID()),
  items: [{ ...blankItem("a"), region: "quadril", action: "soltar", cm: "2" }],
});

describe("conferir na prova seguinte", () => {
  it("pedido, versão, 'Ainda não', pedido novo e 'Resolveu', com o diário em ordem", async () => {
    const s = await scenario();
    const first = hips();
    expect((await register(s, first, 1)).ok).toContain("Prova 1 registrada.");
    const [asked] = pendingAdjustments(...(await rows(s))).open;
    await saveVersion(s, 1, [asked!.id]);

    const [done] = pendingAdjustments(...(await rows(s))).toCheck;
    expect(done).toMatchObject({ id: asked!.id, version: 2, fittingId: first.id });
    const second = answerCheck(blankDraft(randomUUID()), done!, "ainda_nao", "novo");
    const sent = await register(s, second, 2);
    expect(sent.ok).toBe("Prova 2 registrada. 1 ajuste conferido. 1 ajuste foi anotado para o molde.");
    // Mandar de novo o mesmo não registra duas vezes nem confere de novo.
    expect((await register(s, second, 2)).ok).toContain("Prova 2 registrada.");

    const [again] = pendingAdjustments(...(await rows(s))).open;
    await saveVersion(s, 2, [again!.id]);
    const [last] = pendingAdjustments(...(await rows(s))).toCheck;
    const third = answerCheck(blankDraft(randomUUID()), last!, "resolveu", "-");
    expect((await register(s, third, 3)).ok).toBe("Prova 3 registrada. 1 ajuste conferido.");

    const diary = diaryAdjustments(...(await rows(s))).byFitting;
    expect(Object.keys(diary)).toEqual([first.id, second.id]);
    expect(diary[first.id]!.items.map((i) => [i.text, i.status])).toEqual([
      ["Quadril, frente e costas: soltar 2 cm na volta", "Feito na versão 2, ainda não resolveu"],
    ]);
    expect(diary[second.id]!.items.map((i) => [i.status, i.repeats])).toEqual([
      ["Feito na versão 3, resolveu", { fittingId: first.id, number: 1 }],
    ]);
    expect(pendingAdjustments(...(await rows(s)))).toEqual({ toCheck: [], open: [] });
  });

  it("conferir no diário, sem prova nova: o 'Ainda não' mandado duas vezes pede uma vez só", async () => {
    const s = await scenario();
    const first = hips();
    await register(s, first, 1);
    const [asked] = pendingAdjustments(...(await rows(s))).open;
    await saveVersion(s, 1, [asked!.id]);
    const [done] = pendingAdjustments(...(await rows(s))).toCheck;

    const fd = new FormData();
    fd.set("item", done!.id);
    fd.set("result", "ainda_nao");
    fd.set("request_id", randomUUID());
    fd.set("adjustment", JSON.stringify(repeatItem("novo", done!)));
    for (let i = 0; i < 2; i++) expect(await checkFittingItemWith(client(s.stylist), fd)).toMatchObject({ asked: true });

    const [requests, items] = await rows(s);
    expect(items).toHaveLength(2);
    const diary = diaryAdjustments(requests, items).byFitting[first.id]!;
    expect(diary.items.map((i) => [i.status, i.repeats?.number ?? null, i.version])).toEqual([
      ["Feito na versão 2, ainda não resolveu", null, null],
      ["Em aberto", 1, 2],
    ]);

    // Outra resposta para o mesmo ajuste é recusada, com a mensagem do banco.
    const other = new FormData();
    other.set("item", done!.id);
    other.set("result", "resolveu");
    expect((await checkFittingItemWith(client(s.stylist), other)).error).toMatch(/já foi conferido/);
  });

  it("resposta velha é recusada pelo banco, e a prova não é gravada", async () => {
    const s = await scenario();
    await register(s, hips(), 1);
    const [asked] = pendingAdjustments(...(await rows(s))).open;
    await saveVersion(s, 1, [asked!.id]);
    const [done] = pendingAdjustments(...(await rows(s))).toCheck;
    await register(s, answerCheck(blankDraft(randomUUID()), done!, "resolveu", "-"), 2);
    const stale = await register(s, answerCheck(blankDraft(randomUUID()), done!, "resolveu", "-"), 2);
    expect(stale.error).toMatch(/já foi conferido/);
  });

  it("o app só libera o lacre com a confirmação de todos os ajustes em aberto que a pessoa viu", async () => {
    const form = (seen: string[], confirmed: boolean) => {
      const fd = new FormData();
      for (const id of seen) fd.append("open_item", id);
      if (confirmed) fd.set("confirm_open", "sim");
      return fd;
    };
    expect(sealOpenError([], form([], false))).toBeNull();
    expect(sealOpenError(["a"], form(["a"], false))).toContain("1 ajuste em aberto");
    expect(sealOpenError(["a", "b"], form(["a"], true))).toContain("2 ajustes em aberto");
    expect(sealOpenError(["a"], form(["a", "b"], true))).toBeNull();
  });
});
