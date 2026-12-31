/** Fase 21.1 · Ajustes da prova: pedir, resolver ao salvar a versão, recusar, conferir e encerrar no lacre. */
import type { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FITTING_ACTIONS, FITTING_REGIONS, FITTING_SIDES, fittingMeasure } from "../../apps/web/src/lib/fitting-requests";
import { as, createDb, createUser, type User } from "./db";
import { entrarComo, lacrarPiloto, novaOrg } from "./helpers";

let db: PGlite;

beforeAll(async () => {
  db = await createDb();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

const doc = (sizes = ["P", "M", "G"], baseSize = "M") => JSON.stringify({ schema: 9, unit: "mm", sizes, baseSize, pieces: [], seams: [] });
const QUADRIL = { region: "quadril", side: "ambos", action: "soltar", mm: 20 };
const BARRA = { region: "barra", side: "frente", action: "encurtar", mm: 5 };
const GANCHO = { region: "gancho", side: "costas", action: "descer" };

type Papel = "dono" | "admin" | "modelista" | "estilista" | "leitura" | "fora";
type Cenario = Record<Papel, User> & { orgId: string; patternId: string; productId: string };
type Item = {
  id: string; request_id: string; position: number; region: string | null; label: string | null; action: string; mm: string | null;
  measure: string | null; note: string | null; photo: string | null; status: string; resolved_pattern_id: string | null;
  resolved_version: number | null; decline_reason: string | null; seal_revision: number | null; check_result: string | null;
  previous_item_id: string | null; closed_by: string | null;
};
type Envio = {
  id: string; origin: string; fitting_id: string | null; pattern_id: string | null; pattern_version: number | null;
  size: string | null; pilot_washed: boolean | null; adjustments: unknown; created_by: string | null;
};

let seq = 0;
async function cenario({ semModelista = false } = {}): Promise<Cenario> {
  const n = ++seq;
  const novo = (nome: string) => createUser(db, `${nome}-aj${n}@f.com`);
  const [dono, admin, modelista, estilista, leitura, fora] = [
    await novo("dono"), await novo("admin"), await novo("modelista"), await novo("estilista"), await novo("leitura"), await novo("fora"),
  ];
  const { id: orgId } = await novaOrg(db, dono);
  await novaOrg(db, fora, "Outra");
  await entrarComo(db, dono, orgId, admin, "admin");
  if (!semModelista) await entrarComo(db, dono, orgId, modelista, "modelista");
  await entrarComo(db, dono, orgId, estilista, "estilista");
  await entrarComo(db, dono, orgId, leitura, "leitura");
  const { patternId, productId } = await as(db, dono, async (q) => {
    const pat = (await q.query<{ id: string }>("insert into public.patterns (org_id, name) values ($1, 'Calça') returning id", [orgId])).rows[0]!.id;
    await q.query("select public.save_pattern_version($1, $2, 'editor', 0)", [pat, doc()]);
    const prod = (
      await q.query<{ id: string }>("insert into public.products (org_id, name, pattern_id) values ($1, 'Calça', $2) returning id", [orgId, pat])
    ).rows[0]!.id;
    return { patternId: pat, productId: prod };
  });
  return { orgId, patternId, productId, dono, admin, modelista, estilista, leitura, fora };
}

type Prova = {
  id?: string; productId?: string; result?: string; size?: string; criteria?: object; photos?: string[]; patternId?: string;
  version?: number; washed?: boolean; items?: unknown; checks?: unknown;
};
const registrar = (u: User, c: Cenario, p: Prova = {}) =>
  as(db, u, async (q) =>
    (
      await q.query<{ id: string; number: number; fitted_by: string; grain_note: string | null }>(
        `select * from public.register_fitting($1, $2, $3, p_size => $4, p_criteria => $5::jsonb, p_photos => $6, p_pattern_id => $7,
          p_pattern_version => $8, p_pilot_washed => $9, p_items => $10::jsonb, p_checks => $11::jsonb)`,
        [
          p.id ?? randomUUID(), p.productId ?? c.productId, p.result ?? "ajustar", p.size ?? null, JSON.stringify(p.criteria ?? {}), p.photos ?? [],
          p.patternId ?? null, p.version ?? null, p.washed ?? null, JSON.stringify(p.items ?? []), JSON.stringify(p.checks ?? []),
        ],
      )
    ).rows[0]!,
  );

const AJUSTE_3D = { edges: [{ piece: "frente", segment: 2 }, { piece: "costas", segment: 0 }], mm: 20, label: "Frente · lateral e Costas · lateral" };
const pedir3d = (u: User, patternId: string, o: { id?: string; version?: number; adjustments?: unknown; note?: string } = {}) =>
  as(db, u, async (q) =>
    (
      await q.query<Envio & { product_id: string }>("select * from public.request_pattern_adjustment($1, $2, $3, $4::jsonb, 'M', $5)", [
        o.id ?? randomUUID(), patternId, o.version ?? 1, JSON.stringify(o.adjustments ?? [AJUSTE_3D]), o.note ?? null,
      ])
    ).rows[0]!,
  );

const salvar = (u: User, patternId: string, expected: number, items?: (string | null)[] | null) =>
  as(db, u, async (q) =>
    (
      await q.query<{ number: number }>(
        "select number from public.save_pattern_version(p_pattern_id => $1, p_document => $2, p_origin => 'editor', p_expected_version => $3, p_message => 'x', p_resolved_items => $4)",
        [patternId, doc(), expected, items ?? null],
      )
    ).rows[0]!.number,
  );
const recusar = (u: User, id: string, motivo: string | null) => as(db, u, (q) => q.query("select public.decline_fitting_item($1, $2)", [id, motivo]));
const cancelar = (u: User, id: string) => as(db, u, (q) => q.query("select public.cancel_fitting_item($1)", [id]));
const conferir = (u: User, id: string, resposta: string, novo: unknown = null, envio: string | null = null) =>
  as(db, u, (q) => q.query("select public.check_fitting_item($1, $2, $3::jsonb, $4)", [id, resposta, novo && JSON.stringify(novo), envio]));
const lacrar = (u: User, productId: string) =>
  as(db, u, async (q) => (await q.query<{ r: number }>("select public.seal_product($1::uuid) as r", [productId])).rows[0]!.r);

const itens = async (productId: string) =>
  (
    await db.query<Item>(
      `select i.* from public.fitting_request_items i join public.fitting_requests r on r.id = i.request_id
        where i.product_id = $1 order by r.created_at, i.position`,
      [productId],
    )
  ).rows;
const envios = async (productId: string) =>
  (await db.query<Envio>("select * from public.fitting_requests where product_id = $1 order by created_at", [productId])).rows;
const provas = async (productId: string) =>
  (await db.query("select 1 from public.product_fittings where product_id = $1", [productId])).rows.length;
const versao = async (patternId: string) =>
  (await db.query<{ v: number }>("select current_version as v from public.patterns where id = $1", [patternId])).rows[0]!.v;
const avisos = async (u: User) =>
  (
    await db.query<{ title: string; body: string; link: string }>(
      "select title, body, link from public.notifications where audience = 'pessoa' and audience_value = $1 order by created_at",
      [u.id],
    )
  ).rows;
const atividade = async (productId: string) =>
  (
    await db.query<{ action: string; meta: unknown }>(
      "select action, meta from public.activity_log where entity_id = $1 and action like 'ajuste%' order by id",
      [productId],
    )
  ).rows;

/** Uma prova com ajustes; devolve os itens, na ordem. */
async function comItens(c: Cenario, items: unknown[] = [QUADRIL, BARRA, GANCHO], por: User = c.estilista) {
  const f = await registrar(por, c, { items });
  return (await itens(c.productId)).filter((i) => i.request_id === f.id);
}

describe("registrar a prova com ajustes", () => {
  it("grava a prova, o envio e cada ajuste, com o molde, a versão e a medida certa", async () => {
    const c = await cenario();
    const foto = `${c.orgId}/${c.productId}/1/quadril.webp`;
    const f = await registrar(c.estilista, c, {
      size: "M", washed: true, photos: [foto], criteria: { grain_note: " fio torto ", ease_note: null },
      items: [{ ...QUADRIL, photo: foto, x: 0.5, y: 0.25, note: " repuxa " }, BARRA, GANCHO],
    });
    expect(f).toMatchObject({ number: 1, fitted_by: c.estilista.id, grain_note: "fio torto" });
    expect(await envios(c.productId)).toEqual([
      expect.objectContaining({
        id: f.id, origin: "prova", fitting_id: f.id, pattern_id: c.patternId, pattern_version: 1, size: "M", pilot_washed: true,
        adjustments: null, created_by: c.estilista.id,
      }),
    ]);
    const lista = await itens(c.productId);
    expect(lista.map((i) => [i.position, i.region, i.action, i.mm, i.measure, i.status])).toEqual([
      [1, "quadril", "soltar", "20.0", "volta", "aberto"],
      [2, "barra", "encurtar", "5.0", "borda", "aberto"],
      [3, "gancho", "descer", null, null, "aberto"],
    ]);
    expect(lista[0]).toMatchObject({ photo: foto, note: "repuxa" });
  });

  it("a regra da medida é a mesma do app", async () => {
    for (const action of FITTING_ACTIONS)
      for (const side of FITTING_SIDES) {
        const { rows } = await db.query<{ m: string | null }>("select private.fitting_measure($1, $2) as m", [action, side]);
        expect(rows[0]!.m, `${action} ${side}`).toBe(fittingMeasure(action, side));
      }
  });

  it("o banco aceita todas as opções das listas do app", async () => {
    const c = await cenario();
    await registrar(c.estilista, c, { items: FITTING_REGIONS.map((region) => ({ ...QUADRIL, region, note: "x" })) });
    await registrar(c.estilista, c, { items: FITTING_ACTIONS.flatMap((action) => FITTING_SIDES.map((side) => ({ ...QUADRIL, action, side, note: "x" }))) });
    expect(await itens(c.productId)).toHaveLength(FITTING_REGIONS.length + FITTING_ACTIONS.length * FITTING_SIDES.length);
  });

  it("dono, admin, modelista e estilista registram; leitura e quem é de fora, não", async () => {
    for (const papel of ["dono", "admin", "modelista", "estilista"] as const) {
      const c = await cenario();
      expect((await registrar(c[papel], c, { items: [QUADRIL] })).number).toBe(1);
      for (const u of [c.leitura, c.fora]) await expect(registrar(u, c, { items: [QUADRIL] })).rejects.toThrow(/sem permissão/);
    }
  });

  it("ajuste errado não grava nem a prova", async () => {
    const c = await cenario();
    for (const [ruim, erro] of [
      [{ ...QUADRIL, region: "pescoço" }, /formato inválido/],
      [{ ...QUADRIL, mm: 501 }, /até 50 cm/],
      [{ ...QUADRIL, mm: -5 }, /até 50 cm/],
      [{ ...QUADRIL, mm: "20" }, /formato inválido/],
      [{ ...QUADRIL, status: "feito" }, /formato inválido/],
      [{ ...QUADRIL, action: "outro" }, /"outro"/],
      [{ ...QUADRIL, region: "outro", note: "  " }, /"outro"/],
      [{ ...QUADRIL, note: "a".repeat(301) }, /até 300/],
      [{ ...QUADRIL, photo: "outra.webp" }, /fotos desta prova/],
      [{ ...QUADRIL, x: 0.5, y: 0.5 }, /formato inválido/],
      [{ ...QUADRIL, previous: randomUUID() }, /Ainda não/],
      ["quadril", /formato inválido/],
    ] as const) {
      await expect(registrar(c.estilista, c, { items: [BARRA, ruim] }), JSON.stringify(ruim)).rejects.toThrow(erro);
    }
    expect([await provas(c.productId), await itens(c.productId), await envios(c.productId)]).toEqual([0, [], []]);
    expect(await avisos(c.modelista)).toEqual([]);
  });

  it("as fotos ficam na pasta do produto e da rodada", async () => {
    const c = await cenario();
    const outro = await cenario();
    for (const p of [`${c.orgId}/${c.productId}/2/a.webp`, `${outro.orgId}/${outro.productId}/1/a.webp`, "a.webp"]) {
      await expect(registrar(c.estilista, c, { photos: [p] })).rejects.toThrow(/pasta desta rodada/);
    }
  });

  it("o mesmo envio de novo devolve a mesma prova, também na 3ª, sem ajustes e com a piloto lacrada", async () => {
    const c = await cenario();
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    const mandar = (n: number) => registrar(c.estilista, c, { id: ids[n], items: n === 1 ? [] : [QUADRIL], result: n === 2 ? "aprovada" : "ajustar" });
    for (const n of [0, 1, 2]) {
      expect((await mandar(n)).number).toBe(n + 1);
      expect((await mandar(n)).number).toBe(n + 1);
    }
    await lacrar(c.estilista, c.productId);
    expect((await mandar(2)).number).toBe(3);
    expect([await provas(c.productId), (await itens(c.productId)).length, (await avisos(c.modelista)).length]).toEqual([3, 2, 2]);
    await expect(registrar(c.estilista, c, {})).rejects.toThrow(/terceira prova é o limite|limite/);
    // O id de uma prova de outra organização não revela nada nem se aproveita.
    const d = await cenario();
    await expect(registrar(d.estilista, d, { id: ids[0] })).rejects.toThrow(/Recarregue a página/);
  });

  it("'ajustar' sem ajustes grava só a prova; 'descartar' não manda nada", async () => {
    const c = await cenario();
    await registrar(c.estilista, c);
    await expect(registrar(c.estilista, c, { result: "descartar", items: [QUADRIL] })).rejects.toThrow(/descartada/);
    await registrar(c.estilista, c, { result: "descartar" });
    expect([await provas(c.productId), await envios(c.productId), await avisos(c.modelista), await atividade(c.productId)]).toEqual([2, [], [], []]);
  });

  it("produto sem molde guarda a lista, e o molde ligado depois resolve", async () => {
    const c = await cenario();
    await db.query("update public.products set pattern_id = null where id = $1", [c.productId]);
    await expect(registrar(c.estilista, c, { items: [QUADRIL], version: 1 })).rejects.toThrow(/ainda não tem molde/);
    const [item] = await comItens(c, [QUADRIL]);
    expect((await envios(c.productId))[0]).toMatchObject({ pattern_id: null, pattern_version: null });
    expect((await avisos(c.modelista))[0]!.link).toBe(`/painel/${c.orgId}/produtos/${c.productId}`);
    await expect(salvar(c.modelista, c.patternId, 1, [item!.id])).rejects.toThrow(/não é deste molde/);
    await db.query("update public.products set pattern_id = $2 where id = $1", [c.productId, c.patternId]);
    expect(await salvar(c.modelista, c.patternId, 1, [item!.id])).toBe(2);
  });

  it("a prova guarda a versão, o tamanho e a lavagem, também aprovada e sem ajustes", async () => {
    const c = await cenario();
    await salvar(c.modelista, c.patternId, 1);
    const guardado = async () =>
      (
        await db.query(
          "select number, size, pattern_id, pattern_version, pilot_washed from public.product_fittings where product_id = $1 order by number",
          [c.productId],
        )
      ).rows;
    // A de antes: gravada direto, sem dizer a versão. Continua sem.
    await as(db, c.estilista, (q) =>
      q.query("insert into public.product_fittings (org_id, product_id, number, result) values ($1, $2, 1, 'ajustar')", [c.orgId, c.productId]),
    );
    await registrar(c.estilista, c, { result: "aprovada", size: "G", version: 1, washed: false });
    await registrar(c.estilista, c, { items: [QUADRIL], size: "M", washed: true });
    expect(await envios(c.productId)).toHaveLength(1);
    const provado = [
      { number: 1, size: null, pattern_id: null, pattern_version: null, pilot_washed: null },
      { number: 2, size: "G", pattern_id: c.patternId, pattern_version: 1, pilot_washed: false },
      { number: 3, size: "M", pattern_id: c.patternId, pattern_version: 2, pilot_washed: true },
    ];
    expect(await guardado()).toEqual(provado);
    // Ninguém muda depois, e o molde apagado deixa só a versão.
    await expect(
      as(db, c.dono, (q) => q.query("update public.product_fittings set pattern_version = 2 where product_id = $1", [c.productId])),
    ).rejects.toThrow(/permission denied/);
    await db.query("update public.products set pattern_id = null where id = $1", [c.productId]);
    await db.query("delete from public.patterns where id = $1", [c.patternId]);
    expect(await guardado()).toEqual(provado.map((p) => ({ ...p, pattern_id: null })));
  });

  it("cita uma versão anterior, mas não uma que não existe nem outro molde", async () => {
    const c = await cenario();
    await salvar(c.modelista, c.patternId, 1);
    await registrar(c.estilista, c, { items: [QUADRIL], version: 1 });
    await registrar(c.estilista, c, { items: [QUADRIL] });
    expect((await envios(c.productId)).map((e) => e.pattern_version)).toEqual([1, 2]);
    await expect(registrar(c.estilista, c, { items: [QUADRIL], version: 9 })).rejects.toThrow(/versão do molde não existe/);
    await expect(registrar(c.estilista, c, { items: [QUADRIL], patternId: (await cenario()).patternId })).rejects.toThrow(/não é o molde ligado/);
  });

  it("piloto lacrada não recebe ajuste novo", async () => {
    const c = await cenario();
    await lacrarPiloto(db, c.productId);
    await expect(registrar(c.estilista, c, { items: [QUADRIL] })).rejects.toThrow(/lacrada/);
    await expect(pedir3d(c.estilista, c.patternId)).rejects.toThrow(/lacrada/);
    expect(await provas(c.productId)).toBe(0);
  });
});

describe("pedido pela Prova 3D", () => {
  const trecho = {
    edges: [{ piece: "frente", segment: 3 }], at: [{ piece: "frente", segment: 3, at: 0.4 }], mm: -7.5, place: "do joelho",
    washed: { warpPct: 3, weftPct: 2, appliedAt: "2026-12-20T10:00:00.000Z" }, label: "Frente · lateral, só na altura do joelho",
  };

  it("cada ajuste vira um item, na ordem; não conta como prova nem deixa lacrar", async () => {
    const c = await cenario();
    const id = randomUUID();
    const r = await pedir3d(c.estilista, c.patternId, { id, adjustments: [AJUSTE_3D, trecho] });
    expect(r).toMatchObject({ origin: "prova_3d", product_id: c.productId, fitting_id: null, pattern_id: c.patternId, pattern_version: 1 });
    const semTexto = ({ label: _, ...a }: Record<string, unknown>) => a;
    expect(r.adjustments).toEqual([semTexto(AJUSTE_3D), semTexto(trecho)]);
    expect((await itens(c.productId)).map((i) => [i.label, i.region, i.action, i.mm, i.measure])).toEqual([
      [AJUSTE_3D.label, null, "soltar", "20.0", "borda"],
      [trecho.label, null, "apertar", "7.5", "borda"],
    ]);
    // De novo com o mesmo id: nada a mais.
    expect((await pedir3d(c.estilista, c.patternId, { id })).id).toBe(id);
    expect([(await itens(c.productId)).length, (await avisos(c.modelista)).length, await provas(c.productId)]).toEqual([2, 1, 0]);
    await expect(lacrar(c.estilista, c.productId)).rejects.toThrow(/última prova aprovada/);
    expect((await registrar(c.estilista, c)).number).toBe(1);
  });

  it("o que o ajuste é vem do app, combinando com o sentido do valor; sem ele, soltar ou apertar", async () => {
    const c = await cenario();
    const barra = { edges: [{ piece: "frente", segment: 4 }], mm: -20, label: "Frente · barra" };
    const r = await pedir3d(c.estilista, c.patternId, {
      adjustments: [{ ...barra, action: "encurtar" }, { ...barra, mm: 20, action: "alongar" }, barra],
    });
    expect((await itens(c.productId)).map((i) => [i.action, i.mm])).toEqual([["encurtar", "20.0"], ["alongar", "20.0"], ["apertar", "20.0"]]);
    expect(JSON.stringify(r.adjustments)).not.toMatch(/action|label/);
    for (const action of ["alongar", "soltar", "descer", "", null, 1]) {
      await expect(pedir3d(c.estilista, c.patternId, { adjustments: [{ ...barra, action }] }), String(action)).rejects.toThrow(/formato inválido/);
    }
  });

  it("quem edita produtos pede; leitura e quem é de fora, não; e o molde precisa de produto", async () => {
    const c = await cenario();
    for (const u of [c.dono, c.admin, c.modelista, c.estilista]) await pedir3d(u, c.patternId);
    for (const u of [c.leitura, c.fora]) await expect(pedir3d(u, c.patternId)).rejects.toThrow(/sem permissão/);
    await db.query("update public.products set pattern_id = null where id = $1", [c.productId]);
    await expect(pedir3d(c.estilista, c.patternId)).rejects.toThrow(/Ligue este molde a um produto/);
  });

  it("recusa formato inválido e versão que não existe", async () => {
    const c = await cenario();
    await expect(pedir3d(c.estilista, c.patternId, { version: 2 })).rejects.toThrow(/versão do molde não existe/);
    for (const ruim of [
      [], {}, [{ ...AJUSTE_3D, edges: [] }], [{ ...AJUSTE_3D, mm: 0 }], [{ ...AJUSTE_3D, mm: 900 }], [{ ...AJUSTE_3D, label: " " }],
      [{ ...AJUSTE_3D, document: {} }], [{ ...AJUSTE_3D, edges: [{ piece: "frente", segment: 1.5 }] }], [{ ...AJUSTE_3D, edges: [null] }],
      [{ ...trecho, at: [{ piece: "frente", segment: 9, at: 0.4 }] }], [{ ...trecho, at: [{ piece: "frente", segment: 3, at: 2 }] }],
      [{ ...trecho, at: [{ at: 0.4 }] }], [{ ...trecho, washed: { warpPct: 3 } }],
    ]) {
      await expect(pedir3d(c.estilista, c.patternId, { adjustments: ruim }), JSON.stringify(ruim)).rejects.toThrow(/formato inválido/);
    }
    expect(await envios(c.productId)).toEqual([]);
  });
});

describe("salvar a versão marcando o que ela resolve", () => {
  it("a chamada de hoje, com cinco argumentos, funciona igual, e só existe uma função com o nome", async () => {
    const c = await cenario();
    await comItens(c);
    const nomeados = await as(db, c.modelista, (q) =>
      q.query<{ number: number; origin: string; message: string; created_by: string }>(
        "select * from public.save_pattern_version(p_pattern_id => $1, p_document => $2, p_origin => 'prova', p_expected_version => 1, p_message => ' nota ')",
        [c.patternId, doc()],
      ),
    );
    expect(nomeados.rows[0]).toMatchObject({ number: 2, origin: "prova", message: "nota", created_by: c.modelista.id });
    await as(db, c.modelista, (q) => q.query("select public.save_pattern_version($1, $2, 'editor', 2, null)", [c.patternId, doc()]));
    expect((await itens(c.productId)).every((i) => i.status === "aberto")).toBe(true);
    const { rows } = await db.query(
      `select has_function_privilege('anon', oid, 'execute') as anon, has_function_privilege('authenticated', oid, 'execute') as app
         from pg_proc where proname = 'save_pattern_version'`,
    );
    expect(rows).toEqual([{ anon: false, app: true }]);
  });

  it("marca 2 de 3 e avisa quem pediu, uma vez", async () => {
    const c = await cenario();
    const [a, b, g] = await comItens(c);
    expect(await salvar(c.modelista, c.patternId, 1, [a!.id, b!.id, a!.id, null])).toBe(2);
    expect((await itens(c.productId)).map((i) => [i.status, i.resolved_pattern_id, i.resolved_version, i.closed_by])).toEqual([
      ["feito", c.patternId, 2, c.modelista.id],
      ["feito", c.patternId, 2, c.modelista.id],
      ["aberto", null, null, null],
    ]);
    expect(await avisos(c.estilista)).toEqual([
      { title: "Ajustes da prova: Calça", body: "Versão 2 do molde: 2 de 3 ajustes feitos.", link: `/painel/${c.orgId}/produtos/${c.productId}` },
    ]);
    expect(await salvar(c.modelista, c.patternId, 2, [g!.id])).toBe(3);
    expect((await avisos(c.estilista)).map((x) => x.body)[1]).toBe("Versão 3 do molde: 1 de 1 ajuste feito.");
  });

  it("cada pessoa que pediu recebe a sua conta; quem salva e quem saiu da equipe, nada", async () => {
    const c = await cenario();
    const daEstilista = await comItens(c);
    const doDono = await comItens(c, [QUADRIL], c.dono);
    const daModelista = await comItens(c, [BARRA], c.modelista);
    await db.query("delete from public.org_members where org_id = $1 and user_id = $2", [c.orgId, c.estilista.id]);
    const antes = (await avisos(c.modelista)).length;
    await salvar(c.modelista, c.patternId, 1, [daEstilista[0]!, doDono[0]!, daModelista[0]!].map((i) => i.id));
    expect((await avisos(c.dono)).map((x) => x.body)).toEqual(["Versão 2 do molde: 1 de 1 ajuste feito."]);
    expect(await avisos(c.estilista)).toEqual([]);
    expect(await avisos(c.modelista)).toHaveLength(antes);
  });

  it("conflito de versão não marca nada; ajuste inválido não grava versão", async () => {
    const c = await cenario();
    const [a, b] = await comItens(c);
    await salvar(c.dono, c.patternId, 1);
    await expect(salvar(c.modelista, c.patternId, 1, [a!.id])).rejects.toThrow(/alterado por outra pessoa/);
    expect((await itens(c.productId))[0]!.status).toBe("aberto");

    const outro = await cenario();
    const [alheio] = await comItens(outro, [QUADRIL]);
    const segundo = await as(db, c.dono, async (q) =>
      (await q.query<{ id: string }>("insert into public.products (org_id, name) values ($1, 'Saia') returning id", [c.orgId])).rows[0]!.id,
    );
    await registrar(c.estilista, c, { productId: segundo, items: [QUADRIL] });
    await recusar(c.modelista, b!.id, "não precisa");
    for (const id of [alheio!.id, (await itens(segundo))[0]!.id, b!.id, randomUUID()]) {
      await expect(salvar(c.modelista, c.patternId, 2, [a!.id, id])).rejects.toThrow(/não é deste molde/);
    }
    expect([await versao(c.patternId), (await itens(c.productId))[0]!.status, (await itens(outro.productId))[0]!.status]).toEqual([2, "aberto", "aberto"]);
  });

  it("estilista, leitura e quem é de fora não salvam versão", async () => {
    const c = await cenario();
    const [a] = await comItens(c, [QUADRIL]);
    for (const u of [c.estilista, c.leitura, c.fora]) await expect(salvar(u, c.patternId, 1, [a!.id])).rejects.toThrow(/sem permissão/);
    for (const [u, v] of [[c.dono, 1], [c.admin, 2]] as const) expect(await salvar(u, c.patternId, v)).toBe(v + 1);
  });

  it("molde em dois blocos: qualquer um resolve, e a prova e o pedido podem ser do plus", async () => {
    const c = await cenario();
    const plus = await as(db, c.modelista, async (q) =>
      (
        await q.query<{ id: string }>("select public.split_pattern_blocks($1, 1, $2, $3, 'Calça (plus)', 'r', 'p') as id", [
          c.patternId, doc(["P", "M"]), doc(["GG", "XG"], "GG"),
        ])
      ).rows[0]!.id,
    );
    await registrar(c.estilista, c, { items: [QUADRIL, BARRA], size: "GG", patternId: plus });
    expect((await pedir3d(c.estilista, plus)).product_id).toBe(c.productId);
    expect((await envios(c.productId)).map((e) => [e.pattern_id, e.pattern_version])).toEqual([[plus, 1], [plus, 1]]);
    const [a, b] = await itens(c.productId);
    expect(await salvar(c.modelista, plus, 1, [a!.id])).toBe(2);
    expect(await salvar(c.modelista, c.patternId, 2, [b!.id])).toBe(3);
    expect((await itens(c.productId)).map((i) => [i.status, i.resolved_pattern_id, i.resolved_version])).toEqual([
      ["feito", plus, 2],
      ["feito", c.patternId, 3],
      ["aberto", null, null],
    ]);
  });
});

describe("não vou fazer e cancelar", () => {
  it("quem edita moldes recusa com motivo e avisa quem pediu, sem o motivo no aviso", async () => {
    const c = await cenario();
    const [a, b, g] = await comItens(c);
    for (const u of [c.estilista, c.leitura, c.fora]) await expect(recusar(u, a!.id, "não dá")).rejects.toThrow(/sem permissão/);
    await expect(recusar(c.modelista, a!.id, " ")).rejects.toThrow(/motivo/);
    await expect(recusar(c.modelista, a!.id, null)).rejects.toThrow(/motivo/);
    await recusar(c.modelista, a!.id, " o tecido cede ");
    await recusar(c.dono, b!.id, "já está certo");
    await recusar(c.admin, g!.id, "já está certo");
    await expect(recusar(c.modelista, a!.id, "de novo")).rejects.toThrow(/já foi respondido/);
    expect((await itens(c.productId))[0]).toMatchObject({ status: "nao_feito", decline_reason: "o tecido cede" });
    const recebidos = await avisos(c.estilista);
    expect(recebidos).toHaveLength(3);
    expect(JSON.stringify(recebidos)).not.toContain("cede");
  });

  it("quem edita produtos cancela o que está em aberto", async () => {
    const c = await cenario();
    const [a, b, g] = await comItens(c);
    for (const u of [c.leitura, c.fora]) await expect(cancelar(u, a!.id)).rejects.toThrow(/sem permissão/);
    await cancelar(c.estilista, a!.id);
    await cancelar(c.estilista, a!.id);
    await cancelar(c.modelista, b!.id);
    await salvar(c.modelista, c.patternId, 1, [g!.id]);
    await expect(cancelar(c.estilista, g!.id)).rejects.toThrow(/já foi respondido/);
    expect((await itens(c.productId)).map((i) => i.status)).toEqual(["cancelado", "cancelado", "feito"]);
  });
});

describe("conferir", () => {
  it("na prova seguinte: 'Resolveu', e 'Ainda não' com o ajuste novo, juntos com ela", async () => {
    const c = await cenario();
    const [a, b, g] = await comItens(c);
    await salvar(c.modelista, c.patternId, 1, [a!.id, b!.id]);
    const checks = [{ item: a!.id, result: "resolveu" }, { item: b!.id, result: "ainda_nao" }];
    await expect(registrar(c.estilista, c, { checks, items: [QUADRIL] })).rejects.toThrow(/Ainda não/);
    await expect(registrar(c.estilista, c, { checks })).rejects.toThrow(/Ainda não/);
    await expect(registrar(c.estilista, c, { checks: [{ item: g!.id, result: "resolveu" }] })).rejects.toThrow(/ainda não foi feito/);
    await expect(registrar(c.estilista, c, { checks: [checks[0], checks[0]] })).rejects.toThrow(/já foi conferido/);
    expect(await provas(c.productId)).toBe(1);
    await registrar(c.estilista, c, { checks, items: [{ ...BARRA, previous: b!.id }] });
    const lista = await itens(c.productId);
    expect(lista.map((i) => [i.status, i.check_result, i.previous_item_id])).toEqual([
      ["feito", "resolveu", null],
      ["feito", "ainda_nao", null],
      ["aberto", null, null],
      ["aberto", null, b!.id],
    ]);
    await expect(registrar(c.estilista, c, { checks: [checks[0]] })).rejects.toThrow(/já foi conferido/);
  });

  it("não confere ajuste de outro produto nem de outra organização", async () => {
    const [c, d] = [await cenario(), await cenario()];
    const [alheio] = await comItens(d, [QUADRIL]);
    await salvar(d.modelista, d.patternId, 1, [alheio!.id]);
    await expect(registrar(c.estilista, c, { checks: [{ item: alheio!.id, result: "resolveu" }] })).rejects.toThrow(/já foi conferido/);
    await expect(
      registrar(c.estilista, c, { checks: [{ item: alheio!.id, result: "ainda_nao" }], items: [{ ...QUADRIL, previous: alheio!.id }] }),
    ).rejects.toThrow(/já foi conferido/);
    for (const u of [c.dono, d.leitura]) await expect(conferir(u, alheio!.id, "resolveu")).rejects.toThrow(/sem permissão/);
    expect([await provas(c.productId), (await itens(d.productId))[0]!.check_result]).toEqual([0, null]);
  });

  it("depois da 3ª prova, fora dela: 'Ainda não' vira um envio ligado à última prova e à versão que resolveu", async () => {
    const c = await cenario();
    await registrar(c.estilista, c);
    await registrar(c.estilista, c);
    const terceira = await registrar(c.estilista, c, { items: [QUADRIL, BARRA], size: "M", washed: false });
    const [a, b] = await itens(c.productId);
    await expect(conferir(c.estilista, a!.id, "resolveu")).rejects.toThrow(/ainda não foi feito/);
    await salvar(c.modelista, c.patternId, 1, [a!.id, b!.id]);
    await conferir(c.estilista, a!.id, "resolveu");
    await conferir(c.estilista, a!.id, "resolveu");
    await expect(conferir(c.estilista, a!.id, "ainda_nao", QUADRIL, randomUUID())).rejects.toThrow(/já foi conferido/);
    await expect(conferir(c.estilista, b!.id, "ainda_nao")).rejects.toThrow(/Anote o ajuste/);
    await expect(conferir(c.estilista, b!.id, "ainda_nao", BARRA)).rejects.toThrow(/Recarregue/);
    await expect(conferir(c.estilista, b!.id, "ainda_nao", { ...BARRA, mm: 900 }, randomUUID())).rejects.toThrow(/até 50 cm/);
    expect((await itens(c.productId))[1]!.check_result).toBeNull();
    const envio = randomUUID();
    await conferir(c.estilista, b!.id, "ainda_nao", BARRA, envio);
    await conferir(c.estilista, b!.id, "ainda_nao", BARRA, envio);
    expect((await envios(c.productId))[1]).toMatchObject({
      id: envio, origin: "prova", fitting_id: terceira.id, pattern_id: c.patternId, pattern_version: 2, size: "M", pilot_washed: false,
    });
    const lista = await itens(c.productId);
    expect(lista).toHaveLength(3);
    expect(lista[2]).toMatchObject({ status: "aberto", previous_item_id: b!.id });
    expect((await avisos(c.modelista)).map((x) => x.body)).toEqual(["2 ajustes pedidos na prova 3.", "1 ajuste pedido na prova 3."]);
  });
});

describe("lacre com ajustes em aberto", () => {
  it("encerra os abertos, guarda a revisão e não mexe nos outros; a versão não pode mais marcá-los", async () => {
    const c = await cenario();
    const f = await registrar(c.estilista, c, { result: "aprovada", items: [QUADRIL, BARRA, GANCHO] });
    const [a, b, g] = await itens(c.productId);
    await salvar(c.modelista, c.patternId, 1, [a!.id]);
    expect(await lacrar(c.estilista, c.productId)).toBe(1);
    expect((await itens(c.productId)).map((i) => [i.status, i.seal_revision, i.closed_by])).toEqual([
      ["feito", null, c.modelista.id],
      ["encerrado_no_lacre", 1, c.estilista.id],
      ["encerrado_no_lacre", 1, c.estilista.id],
    ]);
    await expect(salvar(c.modelista, c.patternId, 2, [b!.id])).rejects.toThrow(/já foi respondido/);
    await expect(recusar(c.modelista, g!.id, "não precisa")).rejects.toThrow(/já foi respondido/);
    expect(await versao(c.patternId)).toBe(2);
    // Lacrada: "Ainda não" pediria ajuste novo, então não; "Resolveu" vale.
    await expect(conferir(c.estilista, a!.id, "ainda_nao", QUADRIL, randomUUID())).rejects.toThrow(/lacrada/);
    await conferir(c.estilista, a!.id, "resolveu");
    expect(f.number).toBe(1);
    expect(await atividade(c.productId)).toContainEqual({ action: "ajustes_encerrados", meta: { quantidade: 2, revisao: 1 } });
  });

  it("sem ajustes em aberto, nada a mais na Atividade", async () => {
    const c = await cenario();
    await registrar(c.estilista, c, { result: "aprovada" });
    await lacrar(c.estilista, c.productId);
    expect(await atividade(c.productId)).toEqual([]);
  });
});

describe("quem recebe o aviso", () => {
  it("com modelista: só quem tem esse papel, um aviso por envio, com o molde no link", async () => {
    const c = await cenario();
    await comItens(c);
    expect(await avisos(c.modelista)).toEqual([
      { title: "Ajustes da prova: Calça", body: "3 ajustes pedidos na prova 1.", link: `/painel/${c.orgId}/moldes/${c.patternId}` },
    ]);
    await pedir3d(c.estilista, c.patternId);
    expect((await avisos(c.modelista))[1]!.body).toBe("1 ajuste pedido pela Prova 3D.");
    for (const u of [c.dono, c.admin, c.estilista, c.leitura]) expect(await avisos(u)).toEqual([]);
  });

  it("sem modelista: o dono e os admins, menos quem pediu", async () => {
    const c = await cenario({ semModelista: true });
    await comItens(c, [QUADRIL]);
    expect([(await avisos(c.dono)).length, (await avisos(c.admin)).length]).toEqual([1, 1]);
    await comItens(c, [QUADRIL], c.dono);
    expect([(await avisos(c.dono)).length, (await avisos(c.admin)).length]).toEqual([1, 2]);
  });

  it("a única modelista pedindo a si mesma não avisa ninguém", async () => {
    const c = await cenario();
    await comItens(c, [QUADRIL], c.modelista);
    for (const u of [c.modelista, c.dono, c.admin]) expect(await avisos(u)).toEqual([]);
  });
});

describe("leitura, escrita direta e Atividade", () => {
  it("todo membro lê; quem é de fora não; ninguém escreve direto", async () => {
    const c = await cenario();
    await comItens(c, [QUADRIL]);
    const ler = (u: User) =>
      as(db, u, async (q) => [
        (await q.query("select 1 from public.fitting_requests where org_id = $1", [c.orgId])).rows.length,
        (await q.query("select 1 from public.fitting_request_items where org_id = $1", [c.orgId])).rows.length,
      ]);
    expect(await ler(c.leitura)).toEqual([1, 1]);
    expect(await ler(c.fora)).toEqual([0, 0]);
    for (const sql of [
      "update public.fitting_request_items set status = 'cancelado'",
      "delete from public.fitting_request_items",
      "delete from public.fitting_requests",
      "insert into public.fitting_requests (id, org_id, product_id, origin) select gen_random_uuid(), org_id, product_id, 'prova' from public.fitting_requests",
    ]) {
      await expect(as(db, c.dono, (q) => q.query(sql))).rejects.toThrow(/permission denied/);
    }
  });

  it("visitante não chama nenhuma das funções, e as internas são fechadas", async () => {
    const { rows } = await db.query<{ f: string; anon: boolean; app: boolean }>(
      `select n.nspname || '.' || p.proname as f, has_function_privilege('anon', p.oid, 'execute') as anon,
          has_function_privilege('authenticated', p.oid, 'execute') as app
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where p.proname in ('register_fitting', 'request_pattern_adjustment', 'decline_fitting_item', 'cancel_fitting_item', 'check_fitting_item',
          'seal_product', 'fitting_measure', 'fitting_version', 'add_fitting_items', 'fitting_request_sent', 'notify_fitting_requester',
          'valid_fitting_adjustments')`,
    );
    expect(rows).toHaveLength(12);
    for (const r of rows) expect([r.f, r.anon, r.app]).toEqual([r.f, false, r.f.startsWith("public.")]);
  });

  it("o insert direto na prova, do app de antes, continua valendo", async () => {
    const c = await cenario();
    await as(db, c.estilista, (q) =>
      q.query("insert into public.product_fittings (org_id, product_id, number, result) values ($1, $2, 1, 'ajustar')", [c.orgId, c.productId]),
    );
    expect((await registrar(c.estilista, c, { items: [QUADRIL] })).number).toBe(2);
  });

  it("a Atividade leva só contagens, nunca o recado nem o motivo", async () => {
    const c = await cenario();
    const [a, b, g] = await comItens(c, [{ ...QUADRIL, note: "segredo da cliente" }, BARRA, GANCHO]);
    await salvar(c.modelista, c.patternId, 1, [a!.id]);
    await recusar(c.modelista, b!.id, "segredo do motivo");
    await cancelar(c.estilista, g!.id);
    await conferir(c.estilista, a!.id, "resolveu");
    expect(await atividade(c.productId)).toEqual([
      { action: "ajustes_pedidos", meta: { quantidade: 3, origem: "prova", versao: 1 } },
      { action: "ajustes_feitos", meta: { quantidade: 1, versao: 2 } },
      { action: "ajuste_recusado", meta: {} },
      { action: "ajuste_cancelado", meta: {} },
      { action: "ajustes_conferidos", meta: { resolveu: 1, ainda_nao: 0 } },
    ]);
    const tudo = JSON.stringify((await db.query("select title, body from public.notifications")).rows);
    expect(tudo).not.toContain("segredo");
  });

  it("apagar a conta, a prova, o molde ou o produto não trava nem quebra a lista", async () => {
    const c = await cenario();
    const [a, b] = await comItens(c);
    await salvar(c.modelista, c.patternId, 1, [a!.id]);
    await conferir(c.estilista, a!.id, "resolveu");
    await cancelar(c.estilista, b!.id);
    await db.query("delete from public.org_members where user_id = $1", [c.estilista.id]);
    await db.query("delete from auth.users where id = $1", [c.estilista.id]);
    await db.query("delete from public.product_fittings where product_id = $1", [c.productId]);
    await db.query("update public.products set pattern_id = null where id = $1", [c.productId]);
    await db.query("delete from public.patterns where id = $1", [c.patternId]);
    expect((await envios(c.productId))[0]).toMatchObject({ fitting_id: null, pattern_id: null, pattern_version: 1, created_by: null });
    const lista = await itens(c.productId);
    expect(lista[0]).toMatchObject({ status: "feito", resolved_pattern_id: null, resolved_version: 2, check_result: "resolveu" });
    expect(lista[1]).toMatchObject({ status: "cancelado", closed_by: null });
    await db.query("delete from public.products where id = $1", [c.productId]);
    expect(await itens(c.productId)).toEqual([]);
  });
});
