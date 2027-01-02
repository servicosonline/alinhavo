/** "Dá para aceitar esse pedido?": as contas e os textos, e a consulta inteira no banco de verdade com o login de IA. */
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { as, createDb } from "../../../../../supabase/tests-pglite/db";
import { restClient, type RestCall } from "../../../test/pglite-rest";
import { leaks } from "../../../test/product-scenario";
import { screenScenario } from "../../../test/screen-scenario";
import { todayInBrazil } from "../collection";
import type { OrderMarker } from "../new-order";
import { readClientId } from "./info";
import { checkAsk, findProduct, pastTimes, requestText, type PastOrder, type RequestFacts } from "./request";
import { handleConnector } from "./server";

const HOJE = "2026-12-04";
const risco = (m: Partial<OrderMarker> = {}): OrderMarker => ({
  id: "m", number: 3, fabric_role: null, pattern_version: 1, width_mm: 1500, used_width_mm: 1480, lengthMm: 5970, demand: { P: 1, M: 2, G: 1 }, stale: null, ...m,
});
const rolo = (meters: number, color: string | null = "Preto", width_mm = 1500) => ({ id: `r${meters}`, lot_code: "L1", width_mm, meters, color });
const op = (dias: number, pecas = 100): PastOrder => ({
  created_at: "2026-10-01T12:00:00Z", quantities: { M: pecas }, events: [{ stage: "corte", entered_at: "2026-10-01T12:00:00Z" }, { stage: "pronto", entered_at: new Date(Date.parse("2026-10-01T12:00:00Z") + dias * 86_400_000).toISOString() }],
});
const fatos = (f: Partial<RequestFacts> = {}): RequestFacts => ({
  product: { id: "p", name: "Calça", reference: "C9", sealed_at: "2026-11-01", sourcing_mode: "propria", sketch_board_decision: "aprovado" },
  ask: { pecas: 200, cor: "preto", entrega: "2026-12-20" },
  colorways: [{ name: "Preto", quantities: {} }],
  markers: [risco()],
  fabric: "Sarja",
  rolls: { kind: "ok", registered: 1, free: [rolo(240)] },
  rivals: [],
  past: { product: [op(14), op(18), op(22)], all: [] },
  openOrders: { total: 5, product: [] },
  ...f,
});
const texto = (f: Partial<RequestFacts> = {}) => requestText("Sol", fatos(f), "https://x/nova", HOJE);

describe("achar o produto", () => {
  const lista = [{ name: "Calça reta", reference: "C1" }, { name: "Calça reta preta", reference: "C10" }, { name: "Vestido Azul", reference: null }];
  it("referência, nome inteiro e depois parte, sem acento", () => {
    expect(findProduct(lista, "c1").reference).toBe("C1");
    expect(findProduct(lista, "calca reta").reference).toBe("C1");
    expect(findProduct(lista, "azul vestido").name).toBe("Vestido Azul");
  });
  it("na dúvida pergunta, e sem achar não conclui nada", () => {
    expect(() => findProduct(lista, "calça")).toThrow(/2 produtos.*C1 · Calça reta; C10/);
    expect(() => findProduct(lista, "saia")).toThrow(/não quer dizer que o pedido não cabe/);
    expect(() => findProduct(lista, " ")).toThrow(/Diga o nome/);
  });
});

it("recusa pedido sem quantidade, total que não bate e data que passou ou não existe", () => {
  expect(() => checkAsk({}, HOJE)).toThrow(/quantas peças/);
  expect(() => checkAsk({ pecas: 50, grade: [{ tamanho: "P", pecas: 40 }] }, HOJE)).toThrow(/soma 40 peças.*50/);
  expect(() => checkAsk({ pecas: 1, entrega: "2026-12-03" }, HOJE)).toThrow(/já passou/);
  expect(() => checkAsk({ pecas: 1, entrega: "2026-02-31" }, HOJE)).toThrow(/dia que existe/);
  expect(checkAsk({ pecas: 1, entrega: HOJE }, HOJE)).toEqual({ total: 1, due: HOJE });
});

describe("tecido", () => {
  it("só com o total usa a proporção do risco e diz isso", () => {
    const t = texto();
    expect(t).toContain("Piloto lacrada, cor e risco: prontos para este pedido.");
    expect(t).toContain("Enfesto: 50 folhas do risco nº 3, 300 m.");
    expect(t).toContain("são 200 peças cortadas para 200 pedidas");
    expect(t).toContain("A grade não foi informada");
    expect(t).toContain("Você tem 240 m em rolos que servem. Faltam 60 m.");
  });
  it("com a grade conta pelo tamanho que mais pede, e aceita o tamanho em minúscula", () => {
    const t = texto({ ask: { grade: [{ tamanho: "g", pecas: 30 }, { tamanho: "M", pecas: 20 }] } });
    expect(t).toContain("Peças: 50 (M 20 · G 30)");
    expect(t).toContain("Enfesto: 30 folhas do risco nº 3, 180 m.");
    expect(t).toContain("são 120 peças cortadas para 50 pedidas");
    expect(t).not.toContain("A grade não foi informada");
  });
  it("sem risco que sirva não inventa metro", () => {
    for (const f of [{ markers: [] }, { markers: [risco({ stale: "versao-antiga" })] }, { ask: { grade: [{ tamanho: "GG", pecas: 5 }] } }, { rolls: { kind: "ok" as const, registered: 1, free: [rolo(99, null, 1400)] } }]) {
      const t = texto(f);
      expect(t).toContain("não dá para contar o tecido");
      expect(t).toMatch(/Falta (antes de produzir: o risco do encaixe|um risco que sirva)/);
      expect(t).not.toMatch(/Enfesto|Estoque|prontos para este pedido/);
    }
  });
  it("rolos de cores misturadas saem por cor, nunca como tem tecido", () => {
    const t = texto({ rolls: { kind: "ok", registered: 2, free: [rolo(290), rolo(50, "Azul")] } });
    expect(t).toContain("290 m Preto e 50 m Azul");
    expect(t).not.toContain("Tem tecido");
  });
  it("avisa das OPs que disputam o tecido, e quais não dá para contar", () => {
    const rivals = [{ number: 7, quantities: { M: 40 }, marker: risco() }, { number: 8, quantities: { M: 40 }, marker: null }];
    const t = texto({ rolls: { kind: "ok", registered: 1, free: [rolo(400)] }, rivals });
    expect(t).toContain("Atenção: 2 OPs no corte com este tecido e sem rolo reservado (nº 7, 8).");
    expect(t).toContain("parte delas pede 120 m. 1 sem risco que permita contar os metros.");
    expect(t).toContain("Se saírem dos mesmos rolos, faltam 20 m para este pedido.");
  });
});

describe("tempo", () => {
  it("compara o prazo com a faixa, sem prometer", () => {
    expect(texto()).toContain("As 3 OPs prontas mais novas deste produto levaram de 14 a 22 dias");
    expect(texto()).toContain("daqui a 16 dias.");
    expect(texto()).toContain("Prazo: apertado");
    expect(texto()).toContain("pode levar mais");
    expect(texto({ ask: { pecas: 10, entrega: "2026-12-10" } })).toContain("Prazo: mais curto");
    expect(texto({ ask: { pecas: 10, entrega: "2026-12-26" } })).toContain("Prazo: igual ou maior");
    expect(texto({ ask: { pecas: 10 } })).not.toContain("Prazo:");
  });
  it("com poucas do produto usa as da confecção e diz; com poucas no total não estima", () => {
    expect(texto({ past: { product: [op(5)], all: [op(5), op(6), op(7)] } })).toMatch(/poucas OPs prontas \(1\)\. As 3 mais novas da confecção/);
    const t = texto({ past: { product: [op(5)], all: [op(5), op(6)] } });
    expect(t).toContain("não dá para estimar. Só há 2 OPs prontas");
    expect(t).not.toContain("Prazo:");
  });
  it("vale a última vez pronta, e a OP lançada e pronta no mesmo dia fica de fora", () => {
    const reaberta = op(5);
    reaberta.events.unshift({ stage: "pronto", entered_at: "2026-10-20T12:00:00Z" });
    expect(pastTimes([reaberta, op(0), { ...op(3), events: [] }])).toEqual([{ days: 19, pieces: 100 }]);
  });
});

it("diz o que falta antes de produzir, a cor sem cadastro, o descartado e o comprado pronto", () => {
  const p = fatos().product;
  const t = texto({ product: { ...p, sealed_at: null, sketch_board_decision: "descartado" }, markers: [], ask: { pecas: 5, cor: "Rosa" }, openOrders: { total: 2, product: [4] } });
  expect(t).toContain("Falta antes de produzir: a piloto lacrada; o risco do encaixe.");
  expect(t).toContain("A cor Rosa não está cadastrada neste produto. Cadastradas: Preto.");
  expect(texto({ ask: { pecas: 5, cor: "Rosa" } })).not.toContain("prontos para este pedido");
  expect(t).toContain("descartado na banca");
  expect(t).toContain("Deste produto: nº 4.");
  const pronto = texto({ product: { ...p, sourcing_mode: "private_label" } });
  expect(pronto).toContain("comprado pronto");
  expect(pronto).not.toMatch(/Enfesto|Tempo:/);
});

it("o código do Claude só aparece se for um código, nunca uma senha", () => {
  expect(readClientId(" 22222222-2222-4222-8222-222222222222 ")).toBe("22222222-2222-4222-8222-222222222222");
  for (const x of [undefined, "", "sb_secret_abc", "22222222-2222-4222-8222-222222222222x"]) expect(readClientId(x)).toBeNull();
});

describe("no banco, com o login de IA", () => {
  const CLIENTE = "22222222-2222-4222-8222-222222222222";
  let db: PGlite;
  let s: Awaited<ReturnType<typeof screenScenario>>;
  let key: string;
  beforeAll(async () => {
    db = await createDb();
    s = await screenScenario(db);
    await as(db, s.owner, (q) => q.query("select public.set_ai_connector($1, true)", [s.orgId]));
    key = (await db.query<{ k: string }>("select private.ai_connector_key_new('teste') as k")).rows[0]!.k;
    for (const u of [s.owner, s.stylist]) await db.query("insert into auth.oauth_consents (user_id, client_id) values ($1, $2)", [u.id, CLIENTE]);
    await as(db, s.owner, (q) =>
      q.query("insert into public.fabric_rolls (org_id, fabric_id, lot_code, width_mm, initial_meters, color, notes) values ($1, $2, 'P-1', 1500, 30, 'Cru', 'OBSERVACAO SECRETA')", [s.orgId, s.fabricId]),
    );
    // Outra OP da mesma saia, parada no corte: disputa o tecido.
    await as(db, s.owner, (q) => q.query("select public.create_production_order(p_org_id => $1, p_product_id => $2, p_quantities => '{\"M\": 10}')", [s.orgId, s.productId]));
  }, 120_000);
  afterAll(() => db.close());

  async function perguntar(user = s.owner, args: object = { produto: "sa-01", pecas: 20 }, fail = new Set<string>(), calls: RestCall[] = []) {
    const client = restClient(db, user, calls, fail, { clientId: CLIENTE, key });
    const r = await handleConnector(
      new Request("https://app.x/api/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer a.b.c" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "avaliar_pedido", arguments: args } }),
      }),
      { origin: "https://app.x", claims: async () => ({ sub: user.id, client_id: CLIENTE }), db: () => client },
    );
    const raw = await r.text();
    const json = raw.startsWith("{") ? raw : raw.split("\n").find((l) => l.startsWith("data: {"))!.slice(6);
    const { isError, content } = JSON.parse(json).result as { isError?: boolean; content: { text: string }[] };
    return { isError, text: content[0]!.text };
  }

  it("responde com o risco e os rolos de verdade, sem valor nem observação", async () => {
    const calls: RestCall[] = [];
    const { isError, text } = await perguntar(s.owner, { produto: "sa-01", grade: [{ tamanho: "M", pecas: 20 }], entrega: todayInBrazil(new Date(Date.now() + 10 * 86_400_000)) }, undefined, calls);
    expect(isError).toBeFalsy();
    expect(text).toContain("Produto: SA-01 · Saia reta");
    expect(text).toContain(`Enfesto: 10 folhas do risco nº ${s.riskNumber}`);
    expect(text).toMatch(/Estoque: .*30 m/);
    expect(text).toContain("Atenção: 1 OP no corte com este tecido e sem rolo reservado (nº 2).");
    expect(text).toContain("OPs abertas na confecção agora: 2.");
    expect(text).toContain("não dá para estimar");
    expect(text).toContain(`/producao/nova?produto=${s.productId}`);
    expect(leaks(text)).toEqual([]);
    expect(text).not.toMatch(/SECRETA|R\$/);
    expect(calls.map((c) => c.select).join()).not.toMatch(/notes|cents|\*/);
    expect(calls.every((c) => c.method === "GET" || c.target === "ai_tool_start")).toBe(true);
  });

  it("vale também para quem não vê valores nem tem Produção: o estoque é o mesmo", async () => {
    await as(db, s.owner, (q) => q.query("select public.set_member_access($1, $2, 'estilista', '{\"valores\": false, \"producao\": false}')", [s.orgId, s.stylist.id]));
    const { text } = await perguntar(s.stylist);
    expect(text).toContain("Enfesto: 10 folhas");
    expect(text).toMatch(/Estoque: .*30 m/);
  });

  it("falha em qualquer leitura interrompe, nunca vira falta de risco ou de rolo", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const t of ["products", "patterns", "markers", "product_colorways", "production_orders", "fabrics", "fabric_rolls", "fabric_roll_reservations"]) {
      const r = await perguntar(undefined, undefined, new Set([t]));
      expect(r, t).toMatchObject({ isError: true });
      expect(r.text, t).toContain("Isto é uma falha");
    }
    vi.restoreAllMocks();
  });
});
