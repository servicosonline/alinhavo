/** "E se o tecido for a R$ 32?": os textos, e a consulta inteira no banco de verdade com o login de IA. */
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { as, createDb, type User } from "../../../../../supabase/tests-pglite/db";
import { ligarIA } from "../../../../../supabase/tests-pglite/helpers";
import { restClient, type RestCall } from "../../../test/pglite-rest";
import { CENTS, leaks } from "../../../test/product-scenario";
import { screenScenario } from "../../../test/screen-scenario";
import { formatMoney } from "../money";
import { readPatternDocument } from "../pattern-document";
import { productPackMarker, productPieceCost } from "../product-piece-cost";
import { readLastPack, readProductValues, withPrices } from "../product-values";
import { handleConnector } from "./server";
import { checkWhatIf, simulationText, type SimulationFacts, type WhatIf } from "./simulate";

/** Espaço comum no lugar do que o R$ usa. */
const plain = (s: string) => s.replace(/\u00a0/g, " ");
const fatos = (f: Partial<SimulationFacts> = {}, p: Partial<SimulationFacts["product"]> = {}): SimulationFacts => ({
  product: {
    name: "Calça", reference: "C9", sourcing_mode: "propria", sketch_board_decision: "aprovado",
    sewing_cents: 1200, laundry_cents: null, waste_pct: 10, operational_sequence: null, pilot_consumption_m: 1.5, ...p,
  },
  fabric: { name: "Sarja", width_mm: 1500, price_cents: 4000 },
  doc: null,
  packMarker: null,
  lastPack: null,
  trims: [{ id: "z", name: "Zíper", unit: "un", quantity: 1, unit_price_cents: 300 }, { id: "b", name: "Botão de pressão", unit: "un", quantity: 4, unit_price_cents: 50 }],
  minuteCostCents: null,
  productCeilingCents: 7000,
  collectionCeilingCents: 9000,
  targetPriceCents: 20000,
  ...f,
});
const texto = (w: WhatIf, f: Partial<SimulationFacts> = {}, p: Partial<SimulationFacts["product"]> = {}) => plain(simulationText("Sol", fatos(f, p), w, "https://x/p"));

describe("a resposta", () => {
  it("tecido a 32 e costura a 9: antes, depois, diferença, teto e preço-alvo", () => {
    // Hoje: 60 de tecido + 6 de perda + 5 de aviamentos + 12 de costura = 83. Depois: 48 + 4,80 + 5 + 9 = 66,80.
    const t = texto({ preco_tecido: 32, costura: 9 });
    expect(t).toContain("- Tecido Sarja: de R$ 40,00 para R$ 32,00 por metro");
    expect(t).toContain("- Costura: de R$ 12,00 para R$ 9,00 por peça");
    expect(t).toContain("com o que está cadastrado: R$ 83,00\n- Tecido: R$ 60,00 (1,5 m medidos na piloto)");
    expect(t).toContain("na simulação: R$ 66,80");
    expect(t).toContain("Diferença: R$ 16,20 a menos por peça.");
    expect(t).toContain("Teto de custo do produto: R$ 70,00. Hoje, passa do teto em R$ 13,00. Na simulação, fica R$ 3,20 abaixo do teto.");
    expect(t).toContain("Preço-alvo: R$ 200,00. Hoje, sobram R$ 117,00, 58,5% do preço. Na simulação, sobram R$ 133,20, 66,6% do preço.");
    expect(t).toContain("impostos, frete e despesas de venda");
    expect(t).toContain("Nada foi gravado");
    expect(t).not.toMatch(/aceite|não aceit|vale a pena|recomend/i);
  });

  it("consumo, perda e aviamento, sem chamar o consumo simulado de piloto", () => {
    const t = texto({ consumo_m: 1.2, perda_pct: 0, aviamentos: [{ nome: "botao", preco: 0.8, quantidade: 5 }] });
    expect(t).toContain("Consumo: 1,2 m de tecido por peça (hoje: 1,5 m medidos na piloto)");
    expect(t).toContain("Perda de corte: de 10% para 0% do tecido");
    expect(t).toContain("Botão de pressão: de R$ 0,50 para R$ 0,80 por un; de 4 para 5 un por peça");
    // 48 + 3 + 4 + 12
    expect(t).toContain("na simulação: R$ 67,00\n- Tecido: R$ 48,00 (1,2 m informados nesta simulação)");
  });

  it("no teto exato, acima do preço-alvo, teto da coleção e sem teto nem preço-alvo", () => {
    expect(texto({ costura: 9 }, { productCeilingCents: 8000 })).toContain("Na simulação, fica exatamente no teto.");
    expect(texto({ costura: 200 })).toContain("Na simulação, o custo passa do preço-alvo em R$ 71,00.");
    expect(texto({ costura: 9 }, { productCeilingCents: null })).toContain("Teto de custo da coleção: R$ 90,00.");
    const sem = texto({ costura: 9 }, { productCeilingCents: null, collectionCeilingCents: null, targetPriceCents: null });
    expect(sem).toContain("Teto de custo: não cadastrado");
    expect(sem).toContain("Preço-alvo: não cadastrado");
  });
});

describe("custo incompleto é piso", () => {
  it("diz pelo menos, o que falta, sem margem nem dentro do teto", () => {
    const t = texto({ preco_tecido: 32 }, {}, { sewing_cents: null });
    expect(t).toContain("com o que está cadastrado: pelo menos R$ 71,00");
    expect(t).toContain("na simulação: pelo menos R$ 57,80");
    expect(t).toContain("Custo incompleto. Falta: o valor da costura");
    expect(t).toContain("Diferença: R$ 13,20 a menos por peça, sem contar o que falta nos dois.");
    expect(t).toContain("Hoje, já passa do teto em pelo menos R$ 1,00. Na simulação, não dá para dizer se cabe no teto");
    expect(t).toContain("sem margem");
    expect(t).not.toMatch(/abaixo do teto|% do preço/);
    expect(texto({ preco_tecido: 200 }, {}, { sewing_cents: null })).toContain("o custo já passa do preço-alvo em pelo menos");
  });

  it("a simulação que preenche o que faltava não vira aumento", () => {
    const t = texto({ costura: 9 }, {}, { sewing_cents: null });
    expect(t).toContain("Costura: de sem valor cadastrado para R$ 9,00");
    expect(t).toContain("na simulação: R$ 80,00");
    expect(t).toContain("Diferença: não dá para dizer. A simulação preencheu");
  });

  it("mudança que não entra na conta é dita, nunca sai como diferença nenhuma", () => {
    const semMetros = texto({ preco_tecido: 32 }, {}, { pilot_consumption_m: null });
    expect(semMetros).toContain("- Tecido: sem valor");
    expect(semMetros).toContain("Não entrou na conta a mudança no tecido.");
    const semPreco = texto({ aviamentos: [{ nome: "Zíper", quantidade: 2 }] }, { trims: [{ id: "z", name: "Zíper", unit: "un", quantity: 1, unit_price_cents: null }] });
    expect(semPreco).toContain("Não entrou na conta a de Zíper, que está sem preço.");
    expect(semPreco).not.toMatch(/Aviamentos: R\$ 0|nenhuma\./);
  });

  it("sem tecido ligado, o preço simulado vale com o consumo; nada cadastrado não vira R$ 0,00", () => {
    const t = texto({ preco_tecido: 32, consumo_m: 1 }, { fabric: null });
    expect(t).toContain("Tecido: de sem tecido ligado para R$ 32,00 por metro");
    expect(t).toContain("na simulação: R$ 52,20");
    const vazio = texto({ perda_pct: 5 }, { fabric: null, trims: [] }, { sewing_cents: null, pilot_consumption_m: null });
    expect(vazio).toContain("ainda não dá para calcular");
    expect(vazio).not.toContain("R$ 0,00");
  });
});

it("pergunta quando falta ou sobra informação", () => {
  expect(() => checkWhatIf({})).toThrow(/Diga o que muda/);
  expect(() => checkWhatIf({ aviamentos: [{ nome: "Zíper" }] })).toThrow(/preço ou a quantidade nova de "Zíper"/);
  expect(() => texto({ aviamentos: [{ nome: "rebite", preco: 1 }] })).toThrow(/Não achei o aviamento "rebite".*Zíper; Botão de pressão/);
  expect(() => texto({ aviamentos: [{ nome: "zíper", preco: 1 }] }, { trims: [] })).toThrow(/não tem aviamento cadastrado/);
  const dois = [{ id: "1", name: "Botão P", unit: "un", quantity: 1, unit_price_cents: 1 }, { id: "2", name: "Botão G", unit: "un", quantity: 1, unit_price_cents: 1 }];
  expect(() => texto({ aviamentos: [{ nome: "botão", preco: 1 }] }, { trims: dois })).toThrow(/Há 2 aviamentos assim.*Botão P; Botão G/);
  expect(() => texto({ aviamentos: [{ nome: "zíper", preco: 1 }, { nome: "ziper", preco: 2 }] })).toThrow(/duas vezes/);
  expect(() => texto({ costura: 9.999 })).toThrow(/centavos/);
});

it("compra pronta não tem custo de produção", () => {
  const t = texto({ costura: 9 }, {}, { sourcing_mode: "private_label" });
  expect(t).toContain("comprado pronto");
  expect(t).not.toContain("R$");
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
    for (const u of [s.owner, s.stylist]) await ligarIA(db, u, CLIENTE);
  }, 120_000);
  afterAll(() => db.close());
  afterEach(async () => {
    vi.restoreAllMocks();
    await db.query("delete from public.ai_connector_calls");
  });

  async function perguntar(user: User = s.owner, args: object = { produto: "sa-01", costura: 9 }, fail = new Set<string>(), calls: RestCall[] = []) {
    const client = restClient(db, user, calls, fail, { clientId: CLIENTE, key });
    const r = await handleConnector(
      new Request("https://app.x/api/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer a.b.c" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "simular_custo", arguments: args } }),
      }),
      { origin: "https://app.x", claims: async () => ({ sub: user.id, client_id: CLIENTE }), db: () => client },
    );
    const raw = await r.text();
    const json = raw.startsWith("{") ? raw : raw.split("\n").find((l) => l.startsWith("data: {"))!.slice(6);
    const { isError, content } = JSON.parse(json).result as { isError?: boolean; content: { text: string }[] };
    return { isError, text: plain(content[0]!.text) };
  }

  /** O custo que a aba Materiais mostra: as leituras da tela, com o login do app. */
  async function naTela() {
    const app = restClient(db, s.owner);
    const { data: p } = await app.from("products").select("id, pattern_id, fabric_id, collection_id, pilot_consumption_m, waste_pct, operational_sequence").eq("id", s.productId).single();
    const values = await readProductValues(app, s.orgId, p!);
    const lastPack = await readLastPack(app, s.orgId, s.productId);
    const { data: trims } = await app.from("product_trims").select("id, quantity").eq("product_id", s.productId);
    const { data: pattern } = await app.from("patterns").select("id, current_version").eq("id", s.patternId).is("archived_at", null).maybeSingle();
    const { data: fabric } = await app.from("fabrics").select("width_mm").eq("id", s.fabricId).single();
    const { data: markers } = await app.from("markers").select("id, number, pattern_version, width_mm, length_mm, efficiency, fabric_role:layout->>fabricRole").eq("product_id", s.productId);
    const { data: orders } = await app.from("production_orders").select("number, stage, marker_id").eq("product_id", s.productId);
    if (values === "falhou" || lastPack === "falhou") throw new Error("leitura");
    const priced = withPrices(trims!, values.trimPrices);
    if (priced === "falhou") throw new Error("leitura");
    return productPieceCost({
      product: { ...p!, ...values.product },
      fabric: p!.fabric_id ? { ...fabric!, ...values.fabric! } : null,
      doc: pattern ? (await readPatternDocument(app, pattern)).doc : null,
      packMarker: productPackMarker(pattern, fabric, markers!, orders!),
      lastPack,
      trims: priced,
      minuteCostCents: values.minuteCostCents,
    });
  }

  it("o custo de hoje é o da tela, em cada origem do consumo e da costura", async () => {
    const run = (sql: string, ...p: unknown[]) => db.query(sql, p);
    // Lacrado e com risco: o cenário mexe direto no banco, sem os gatilhos de quem edita.
    await run("update public.products set sealed_at = null where id = $1", s.productId);
    const origens: [string, RegExp, () => Promise<unknown>][] = [
      ["risco", /pelo risco nº \d+ \(/, async () => {}],
      ["risco de uma OP, em outra largura", /o da OP nº 1/, () => run("update public.fabrics set width_mm = 1600 where id = $1", s.fabricId)],
      ["minuto costurado", /pelo minuto costurado/, () => run("update public.products set sewing_cents = null where id = $1", s.productId)],
      ["piloto", /medidos na piloto/, async () => {
        await run("update public.production_orders set marker_id = null where id = $1", s.orderId);
        await run("update public.products set pilot_consumption_m = 0.913 where id = $1", s.productId);
      }],
      ["estimativa", /estimados com 80%/, () => run("update public.products set pilot_consumption_m = null where id = $1", s.productId)],
      ["última ficha", /da ficha nº 1/, async () => {
        await run("insert into public.tech_packs (org_id, product_id, number, data) values ($1, $2, 1, $3)", s.orgId, s.productId, JSON.stringify({ schema: 1, pattern: { baseSize: "M" }, consumption: { bySize: { M: { meters: 0.777 } } }, operations: { totalCentsBySize: { M: 4321 } } }));
        await run("update public.patterns set archived_at = now() where id = $1", s.patternId);
      }],
      ["incompleto", /Falta: o preço do metro/, () => run("update public.fabrics set price_cents = null where id = $1", s.fabricId)],
    ];
    for (const [nome, nota, preparar] of origens) {
      await preparar();
      const tela = await naTela();
      const { isError, text } = await perguntar();
      expect(isError, `${nome}: ${text}`).toBeFalsy();
      const hoje = /Custo da peça hoje[^]*?(?=\n\nCusto da peça na simulação)/.exec(text)![0];
      expect(hoje, nome).toMatch(nota);
      expect(hoje, nome).toContain(`cadastrado: ${tela.complete ? "" : "pelo menos "}${plain(formatMoney(tela.totalCents))}\n`);
      for (const l of tela.lines) expect(hoje, nome).toContain(`- ${l.label}: ${l.cents === null ? "sem valor" : plain(formatMoney(l.cents))}${l.note ? ` (${l.note})` : ""}`);
      expect(hoje.includes("Falta: "), nome).toBe(tela.missing.length > 0);
      if (tela.missing.length) expect(hoje).toContain(`Falta: ${tela.missing.join("; ")}.`);
      expect(text, nome).not.toContain("43,21");
    }
    await run("update public.fabrics set width_mm = 1500, price_cents = $2 where id = $1", s.fabricId, CENTS.fabric);
    await run("update public.patterns set archived_at = null where id = $1", s.patternId);
    await run("update public.products set sewing_cents = $2 where id = $1", s.productId, CENTS.sewing);
  }, 30_000);

  it("só lê, sem observação nem contato, e o cadastro fica como estava", async () => {
    const foto = async () => JSON.stringify((await db.query("select (select jsonb_agg(f) from public.fabrics f) f, (select jsonb_agg(p) from public.products p) p, (select jsonb_agg(t) from public.product_trims t) t")).rows);
    const antes = await foto();
    const calls: RestCall[] = [];
    const { isError, text } = await perguntar(s.owner, { produto: "sa-01", preco_tecido: 32, costura: 9, aviamentos: [{ nome: "ziper", preco: 3 }] }, undefined, calls);
    expect(isError, text).toBeFalsy();
    expect(text).toContain("Produto: SA-01 · Saia reta");
    expect(text).toContain(`/produtos/${s.productId}?aba=materiais`);
    expect(calls.every((c) => c.method === "GET" || ["ai_tool_start", "ai_piece_cost_inputs"].includes(c.target))).toBe(true);
    expect(calls.map((c) => c.select).join()).not.toMatch(/notes|cents|contact|\*/);
    expect(await foto()).toBe(antes);
  });

  it("sem Ver valores: o mesmo texto com preço, sem preço e para o produto que não existe, e nada é lido", async () => {
    const respostas = [];
    for (const produto of ["sa-01", "sa-02", "não existe"]) {
      const calls: RestCall[] = [];
      const r = await perguntar(s.stylist, { produto, costura: 9 }, undefined, calls);
      expect(r.isError).toBe(true);
      expect(leaks(r.text)).toEqual([]);
      expect(calls.map((c) => c.target)).toEqual(["org_members", "ai_tool_start", "ai_piece_cost_inputs"]);
      respostas.push(r.text);
    }
    expect(new Set(respostas).size).toBe(1);
    expect(respostas[0]).toContain('não inclui "Ver valores"');
  });

  it("produto ambíguo ou não achado: pergunta, sem valor nenhum", async () => {
    const r = await perguntar(s.owner, { produto: "saia", costura: 9 });
    expect(r).toMatchObject({ isError: true, text: expect.stringMatching(/2 produtos assim.*SA-0\d.*SA-0\d/) });
    expect(leaks(r.text)).toEqual([]);
    expect((await perguntar(s.owner, { produto: "bermuda", costura: 9 })).text).toContain("Não achei o produto");
    expect((await perguntar(s.owner, { produto: "sa-01" })).text).toContain("Diga o que muda");
  });

  it("recusa número negativo, consumo zero e perda acima do que a tela aceita", async () => {
    for (const w of [{ preco_tecido: -1 }, { costura: -1 }, { consumo_m: 0 }, { perda_pct: 51 }, { perda_pct: -1 }, { aviamentos: [{ nome: "Zíper", quantidade: 0 }] }, { aviamentos: [{ nome: "Zíper", preco: -1 }] }]) {
      const calls: RestCall[] = [];
      const r = await perguntar(s.owner, { produto: "sa-01", ...w }, undefined, calls);
      expect(r.isError, JSON.stringify(w)).toBe(true);
      expect(calls.map((c) => c.target)).not.toContain("ai_piece_cost_inputs");
    }
  });

  it("falha em qualquer leitura interrompe, nunca vira sem preço", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const t of ["products", "ai_piece_cost_inputs", "product_trims", "markers", "production_orders", "fabrics", "patterns", "pattern_versions"]) {
      const r = await perguntar(undefined, undefined, new Set([t]));
      expect(r, t).toMatchObject({ isError: true });
      expect(r.text, t).toContain("Isto é uma falha");
      expect(r.text, t).not.toContain("R$");
    }
  });
});
