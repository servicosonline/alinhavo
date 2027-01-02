/** "O que preciso comprar?": as contas e os textos, e a consulta inteira no banco de verdade com o login de IA. */
import { computeSpreadPlan } from "@alinhavo/export/cut-order-pdf";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { as, createDb } from "../../../../../supabase/tests-pglite/db";
import { lacrarPiloto, novaOrg } from "../../../../../supabase/tests-pglite/helpers";
import { restClient, type RestCall } from "../../../test/pglite-rest";
import { leaks } from "../../../test/product-scenario";
import { screenScenario } from "../../../test/screen-scenario";
import { orderSpread, type OrderMarker } from "../new-order";
import { cutNeeds, fabricShortage, purchaseText, type PurchaseFacts, type PurchaseOrder, type PurchaseRoll } from "./purchase";
import { handleConnector } from "./server";

const HOJE = "2026-12-31";
const LINKS = { orders: "https://x/producao", fabrics: "https://x/tecidos" };
const risco = (m: Partial<OrderMarker> = {}): OrderMarker => ({
  id: "m", number: 3, fabric_role: null, pattern_version: 1, width_mm: 1500, used_width_mm: 1480, lengthMm: 5970, demand: { P: 1, M: 2, G: 1 }, stale: null, ...m,
});
const calca = { id: "p1", name: "Calça", reference: "C9", fabric_id: "sarja", sourcing_mode: "propria" };
/** 40 peças M = 20 folhas de 6 m = 120 m. */
const op = (number: number, o: Partial<PurchaseOrder> = {}): PurchaseOrder => ({
  id: `o${number}`, number, stage: "corte", due_on: null, colorway_name: "Preto", colorwayFabric: null, quantities: { M: 40 }, product: calca, marker: risco(), ...o,
});
const rolo = (id: string, meters: number, color: string | null = "Preto", width_mm = 1500, fabric_id = "sarja"): PurchaseRoll => ({ id, fabric_id, lot_code: "L1", width_mm, meters, color });
const reserva = (roll_id: string, order_id: string, used_m: number | null = null) => ({ roll_id, order_id, used_m, confirmed_at: used_m === null ? null : "2026-12-30T12:00:00Z" });
const fatos = (f: Partial<PurchaseFacts> = {}): PurchaseFacts => ({ orders: [op(1)], fabrics: [{ id: "sarja", name: "Sarja" }], rolls: [], reservations: [], trims: [], ...f });
const texto = (f: Partial<PurchaseFacts> = {}) => purchaseText("Sol", fatos(f), LINKS, HOJE);

describe("tecido", () => {
  it("os metros são os da Nova OP e os da Ordem de Corte", () => {
    const m = risco();
    const need = cutNeeds(fatos()).counted[0]!.need;
    expect(need).toBe(orderSpread(m, { M: 40 }).meters);
    const corte = computeSpreadPlan(
      {
        generatedAt: "", product: { reference: "C9", name: "Calça", collection: null, sealedAt: null, boughtReady: false }, pattern: null,
        fabric: null, marker: { number: 3, widthMm: 1500, usedWidthMm: 1480, lengthMm: m.lengthMm, efficiency: 0.8 }, markerDemand: m.demand,
        colorways: [{ name: "Preto", quantities: { M: 40 } } as never],
      },
      40,
    )!;
    expect(need).toBe(corte.totalMeters);
    expect(texto()).toContain("Os riscos pedem 120 m.");
  });

  it("o rolo disputado por duas OPs vai para uma só", () => {
    const orders = [op(1), op(2)];
    const t = texto({ orders, rolls: [rolo("a", 150)] });
    expect(t).toContain("Os riscos pedem 240 m.");
    expect(t).toContain("Falta comprar: 120 m, com pelo menos 148 cm úteis.");
    expect(t).toContain("Sobram 30 m nos rolos contados");
    const r = fabricShortage(cutNeeds(fatos({ orders })).counted, [rolo("a", 150)], true);
    expect([r.rolls, r.missing, r.spare]).toEqual([1, 120, 30]);
  });

  it("rolo reservado abate só a OP dele, e a sobra não passa para outra", () => {
    const t = texto({ orders: [op(1), op(2)], rolls: [rolo("a", 500)], reservations: [reserva("a", "o1")] });
    expect(t).toContain("Rolo reservado e baixa já feita cobrem 120 m. Falta cobrir 120 m.");
    expect(t).toContain("Falta comprar: 120 m");
    expect(t).toContain("Devem sobrar 380 m em rolos reservados para outras OPs");
  });

  it("baixa de só um rolo com a OP no corte não a tira da conta", () => {
    const t = texto({ reservations: [reserva("x", "o1", 30)] });
    expect(t).toContain("cobrem 30 m. Falta cobrir 90 m.");
    expect(t).toContain("Nenhum rolo deste tecido cadastrado");
    expect(t).toContain("ficam 90 m");
    expect(t).toContain("OP 1: baixa de 30 m já feita; se o corte terminou, passe a OP de etapa.");
    const comRolo = texto({ rolls: [rolo("a", 10)], reservations: [reserva("x", "o1", 20)] });
    expect(comRolo).toContain("Falta comprar: 90 m");
    expect(texto({ orders: [op(1, { marker: null })], reservations: [reserva("x", "o1", 30)] })).toContain("não há risco escolhido na OP (baixa de 30 m já feita)");
  });

  it("rolo preso por OP que já passou do corte não está livre", () => {
    const t = texto({ orders: [op(1), op(2, { stage: "costura" })], rolls: [rolo("a", 500)], reservations: [reserva("a", "o2")] });
    expect(t).toContain("Falta comprar: 120 m");
    expect(t).toContain("No corte: 1. Já passaram do corte (fora da conta do tecido): 1.");
  });

  it("OP já cortada fica fora: pela etapa ou pela baixa com ela ainda no corte", () => {
    const t = texto({ orders: [op(1, { stage: "acabamento" }), op(2)], reservations: [reserva("x", "o2", 120)] });
    expect(t).toContain("mas com a baixa dos rolos já feita (fora da conta do tecido): OPs nº 2.");
    expect(t).toContain("nenhuma OP no corte com metragem");
    expect(t).not.toContain("Falta comprar");
    // Baixa de um rolo e outro ainda reservado: abate os dois.
    const parcial = texto({ rolls: [rolo("a", 10)], reservations: [reserva("z", "o1", 100), reserva("a", "o1")] });
    expect(parcial).toContain("cobrem 110 m. Falta cobrir 10 m.");
  });

  it("OP sem risco ou com risco que não serve vai à parte, sem metragem", () => {
    const t = texto({
      orders: [
        op(1, { marker: null }),
        op(2, { marker: risco({ fabric_role: "all" }) }),
        op(3, { quantities: { GG: 5 } }),
        op(4, { product: { ...calca, fabric_id: null } }),
        op(5, { product: { ...calca, sourcing_mode: "private_label" } }),
        op(6, { quantities: {} }),
      ],
      rolls: [rolo("a", 500)],
    });
    expect(t).toContain("6 OPs ficaram sem metragem");
    expect(t).toContain("OP 1 · C9 · Calça: não há risco escolhido na OP");
    expect(t).toContain("OP 2 · C9 · Calça: o risco nº 3 da OP não é só do tecido principal");
    expect(t).toContain("OP 3 · C9 · Calça: o risco nº 3 da OP não tem o tamanho GG");
    expect(t).toContain("sem tecido ligado");
    expect(t).toContain("comprado pronto");
    expect(t).toContain("sem grade");
    expect(t).not.toMatch(/Os riscos pedem|Falta comprar/);
  });

  it("risco de molde antigo conta e avisa", () => {
    const t = texto({ orders: [op(1, { marker: risco({ stale: "versao-antiga" }), colorwayFabric: "Linho cru" })] });
    expect(t).toContain("Os riscos pedem 120 m.");
    expect(t).toContain("OP 1: a variante de cor anota o tecido \"Linho cru\"; a conta usa Sarja; O risco nº 3 é da versão 1 do molde");
  });

  it("rolo estreito não serve, e o reservado estreito não abate", () => {
    const t = texto({ rolls: [rolo("a", 500, "Preto", 1400)] });
    expect(t).toContain("Falta comprar: 120 m, com pelo menos 148 cm úteis.");
    expect(t).toContain("Estreitos demais para esses riscos, fora da conta: 1 rolo, 500 m.");
    const misto = texto({ rolls: [rolo("a", 500, "Preto", 1400), rolo("b", 30)] });
    expect(misto).toContain("rolos livres que servem, com essa cor escrita: 30 m; falta comprar 90 m");
    expect(misto).toContain("- Rolos livres que servem, pela cor escrita: 30 m Preto.");
    const reservado = texto({ rolls: [rolo("a", 500, "Preto", 1400)], reservations: [reserva("a", "o1")] });
    expect(reservado).toContain("Falta cobrir 120 m.");
    expect(reservado).toContain("mais estreito que o risco, que não foi descontado");
  });

  it("o risco mais largo escolhe primeiro, para o rolo estreito ficar com quem cabe nele", () => {
    const fino = op(1, { marker: risco({ used_width_mm: 1200 }) });
    const largo = op(2);
    const r = fabricShortage(cutNeeds(fatos({ orders: [fino, largo] })).counted, [rolo("a", 120, "Preto", 1500), rolo("b", 120, "Preto", 1300)], true);
    expect(r.missing).toBe(0);
  });

  it("cores diferentes: diz o que falta só com a cor igual e se as outras servirem", () => {
    const orders = [op(1), op(2, { colorway_name: "Azul" })];
    const t = texto({ orders, rolls: [rolo("a", 120, " preto "), rolo("b", 90, "Cru"), rolo("c", 30, null)] });
    expect(t).toContain("Falta comprar: 120 m");
    expect(t).toContain("Se os outros servirem (90 m Cru; 30 m sem cor anotada), não falta. Confira a cor antes de comprar.");
    expect(t).toContain("- Preto: falta cobrir 120 m; rolos livres que servem, com essa cor escrita: 120 m; falta comprar 0 m");
    expect(t).toContain("- Azul: falta cobrir 120 m; rolos livres que servem, com essa cor escrita: 0 m; falta comprar 120 m");
    expect(t).toContain("A cor é texto livre");
  });

  it("separa por tecido e não mistura os rolos", () => {
    const linho = { ...calca, id: "p2", fabric_id: "linho" };
    const t = texto({ orders: [op(1), op(2, { product: linho })], fabrics: [{ id: "sarja", name: "Sarja" }, { id: "linho", name: "Linho" }], rolls: [rolo("a", 500)] });
    expect(t).toMatch(/Tecido Linho[\s\S]*Nenhum rolo deste tecido cadastrado[\s\S]*ficam 120 m/);
    expect(t).toMatch(/Tecido Sarja[\s\S]*os rolos livres cobrem \(1 rolo contado, 500 m\)/);
  });
});

describe("aviamentos", () => {
  const trim = (name: string, quantity: number | string, unit = "un", product_id = "p1") => ({ product_id, name, quantity, unit });

  it("soma nome e unidade iguais de todas as OPs abertas, sem dizer quanto falta", () => {
    const t = texto({
      orders: [op(1), op(2, { stage: "costura", quantities: { M: 10 } })],
      trims: [trim("Botão", "4.00"), trim("botao", 1, "par"), trim("Elástico", 0.35, "m")],
    });
    expect(t).toContain("- Botão: 200 un (160 un de OPs ainda no corte)");
    expect(t).toContain("- botao: 50 par (40 par de OPs ainda no corte)");
    expect(t).toContain("- Elástico: 17,5 m (14 m de OPs ainda no corte)");
    expect(t).toContain("não diz quanto falta");
    expect(t).not.toMatch(/Aviamentos[^\n]*Falta/);
  });

  it("produto sem aviamento aparece como sem cadastro, nunca como zero, e o comprado pronto fica de fora", () => {
    const outro = { ...calca, id: "p2" };
    const t = texto({ orders: [op(1), op(2, { product: outro })], trims: [trim("Zíper", 1)] });
    expect(t).toContain("- Zíper: 40 un");
    expect(t).toContain("Sem aviamento cadastrado no produto, fora da soma: OPs nº 2.");
    expect(texto()).toContain("nenhum aviamento cadastrado");
  });

  it("lista longa é cortada com aviso", () => {
    const t = texto({ trims: Array.from({ length: 45 }, (_, i) => trim(`Item ${String(i).padStart(2, "0")}`, 1)) });
    expect(t).toContain("e mais 5, que não couberam");
    expect(t).not.toContain("Item 44");
  });
});

it("sem OP aberta diz isso e dá o link", () => {
  const t = texto({ orders: [] });
  expect(t).toContain("Não há OPs abertas");
  expect(t).toContain(LINKS.orders);
});

describe("no banco, com o login de IA", () => {
  const CLIENTE = "22222222-2222-4222-8222-222222222222";
  let db: PGlite;
  let s: Awaited<ReturnType<typeof screenScenario>>;
  let key: string;
  let orgName: string;
  beforeAll(async () => {
    db = await createDb();
    s = await screenScenario(db);
    const owner = <T>(sql: string, p: unknown[] = []) => as(db, s.owner, async (q) => (await q.query<T>(sql, p)).rows[0]!);
    await owner("select public.set_ai_connector($1, true)", [s.orgId]);
    key = (await db.query<{ k: string }>("select private.ai_connector_key_new('teste') as k")).rows[0]!.k;
    for (const u of [s.owner, s.stylist]) await db.query("insert into auth.oauth_consents (user_id, client_id) values ($1, $2)", [u.id, CLIENTE]);
    orgName = (await db.query<{ name: string }>("select name from public.orgs where id = $1", [s.orgId])).rows[0]!.name;
    const roll = (lot: string, meters: number, width = 1500) =>
      owner<{ id: string }>(
        "insert into public.fabric_rolls (org_id, fabric_id, lot_code, width_mm, initial_meters, color, notes) values ($1, $2, $3, $4, $5, 'Cru', 'OBSERVACAO SECRETA') returning id",
        [s.orgId, s.fabricId, lot, width, meters],
      );
    await roll("P-1", 10);
    // Duas OPs no corte com o mesmo risco e o mesmo rolo livre: uma com o rolo reservado.
    const marker = (await db.query<{ id: string }>("select id from public.markers where org_id = $1", [s.orgId])).rows[0]!.id;
    const opNova = async () => {
      const { id } = await owner<{ id: string }>("select id from public.create_production_order(p_org_id => $1, p_product_id => $2, p_quantities => '{\"M\": 40}')", [s.orgId, s.productId]);
      await db.query("update public.production_orders set marker_id = $2 where id = $1", [id, marker]);
      return id;
    };
    const first = await opNova();
    await opNova();
    const reserved = await roll("P-2", 5);
    await owner("insert into public.fabric_roll_reservations (org_id, roll_id, order_id) values ($1, $2, $3) returning id", [s.orgId, reserved.id, first]);

    // A mesma dona em outra organização, com o que não pode aparecer.
    const other = await novaOrg(db, s.owner);
    await db.query("update public.org_subscriptions set plan_id = 'confeccao', status = 'cortesia' where org_id = $1", [other.id]);
    await owner("select public.set_ai_connector($1, true)", [other.id]);
    const fabric = await owner<{ id: string }>("insert into public.fabrics (org_id, name, width_mm) values ($1, 'TECIDO ALHEIO', 1500) returning id", [other.id]);
    const product = await owner<{ id: string }>("insert into public.products (org_id, name, fabric_id) values ($1, 'PRODUTO ALHEIO', $2) returning id", [other.id, fabric.id]);
    await owner("insert into public.product_trims (org_id, product_id, name, quantity, unit) values ($1, $2, 'AVIAMENTO ALHEIO', 1, 'un') returning id", [other.id, product.id]);
    await lacrarPiloto(db, product.id);
    await owner("select id from public.create_production_order(p_org_id => $1, p_product_id => $2, p_quantities => '{\"M\": 7}')", [other.id, product.id]);
  }, 120_000);
  afterAll(() => db.close());

  async function perguntar(user = s.owner, fail = new Set<string>(), calls: RestCall[] = []) {
    const client = restClient(db, user, calls, fail, { clientId: CLIENTE, key });
    const r = await handleConnector(
      new Request("https://app.x/api/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer a.b.c" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "o_que_comprar", arguments: { organizacao: s.orgId } } }),
      }),
      { origin: "https://app.x", claims: async () => ({ sub: user.id, client_id: CLIENTE }), db: () => client },
    );
    const raw = await r.text();
    const json = raw.startsWith("{") ? raw : raw.split("\n").find((l) => l.startsWith("data: {"))!.slice(6);
    const { isError, content } = JSON.parse(json).result as { isError?: boolean; content: { text: string }[] };
    return { isError, text: content[0]!.text };
  }

  it("responde com o risco, os rolos e os aviamentos de verdade, só desta organização, sem valor nem observação", async () => {
    const calls: RestCall[] = [];
    const { isError, text } = await perguntar(s.owner, undefined, calls);
    expect(isError, text).toBeFalsy();
    const m = (await db.query<{ length_mm: string; demand: Record<string, number> }>("select length_mm, demand from public.markers where org_id = $1", [s.orgId])).rows[0]!;
    const each = orderSpread(risco({ lengthMm: Number(m.length_mm), demand: m.demand }), { M: 40 }).meters;
    const br = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");
    expect(text).toContain(orgName);
    expect(text).toContain("OPs abertas: 3. No corte: 2. Já passaram do corte (fora da conta do tecido): 1.");
    expect(text).toContain(`Os riscos pedem ${br(2 * each)} m.`);
    expect(text).toContain("cobrem 5 m.");
    expect(text).toContain(`Falta comprar: ${br(2 * each - 15)} m`);
    expect(text).toContain("- Zíper: 120 un (80 un de OPs ainda no corte)");
    expect(text).toContain(`/painel/${s.orgId}/producao`);
    expect(text).not.toMatch(/ALHEIO|SECRETA|R\$/);
    expect(leaks(text)).toEqual([]);
    expect(calls.map((c) => c.select).join()).not.toMatch(/notes|cents|contact|\*/);
    expect(calls.every((c) => c.method === "GET" || c.target === "ai_tool_start")).toBe(true);
  });

  it("quem não vê valores nem tem Produção recebe a mesma resposta", async () => {
    const dona = (await perguntar()).text;
    await as(db, s.owner, (q) => q.query("select public.set_member_access($1, $2, 'estilista', '{\"valores\": false, \"producao\": false}')", [s.orgId, s.stylist.id]));
    const r = await perguntar(s.stylist);
    expect(r.isError, r.text).toBeFalsy();
    expect(r.text).toBe(dona);
  });

  it("falha em qualquer leitura interrompe, nunca vira nada a comprar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const t of ["ai_tool_start", "production_orders", "products", "patterns", "markers", "product_colorways", "fabrics", "fabric_rolls", "fabric_roll_reservations", "product_trims"]) {
      const r = await perguntar(undefined, new Set([t]));
      expect(r, t).toMatchObject({ isError: true });
      expect(r.text, t).toContain("Isto é uma falha");
    }
    vi.restoreAllMocks();
  }, 60_000);
});
