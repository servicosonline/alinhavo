import { afterEach, describe, expect, it, vi } from "vitest";
import { challenge, resourceMetadata, returnPlace, safeReturnUrl } from "./info";
import type { ConnectorDb } from "./read";
import { handleConnector, type ConnectorDeps } from "./server";
import { lateText, orderText, pickOrg, READ, type LateProduct, type Membership, type OrderFacts } from "./tools";

const HOJE = "2026-12-22";
const A: Membership = { orgId: "11111111-1111-4111-8111-111111111111", role: "owner", name: "Confecção Sol", enabled: true };
const B: Membership = { ...A, orgId: "22222222-2222-4222-8222-222222222222", name: "Ateliê Lua" };

describe("de qual organização é", () => {
  it("uma só: ela, mesmo desligada (o banco diz o motivo)", () => {
    expect(pickOrg([{ ...A, enabled: false }], undefined).orgId).toBe(A.orgId);
  });
  it("mais de uma: só escolhe sozinho quando uma única funciona", () => {
    expect(pickOrg([A, { ...B, enabled: false }], undefined)).toBe(A);
    expect(pickOrg([A, { ...B, role: "leitura" }], " ")).toBe(A);
    expect(() => pickOrg([A, B], undefined)).toThrow(/qual organização.*Confecção Sol.*Ateliê Lua/);
    expect(() => pickOrg([{ ...A, enabled: false }, { ...B, enabled: false }], undefined)).toThrow(/não está ligado/);
  });
  it("pelo nome sem acento ou pelo id, e nunca adivinha", () => {
    expect(pickOrg([A, B], "atelie lua")).toBe(B);
    expect(pickOrg([A, B], A.orgId)).toBe(A);
    expect(() => pickOrg([A, B], "Estrela")).toThrow(/Não achei/);
    expect(() => pickOrg([A, { ...B, name: "confeccao sol" }], "Confecção Sol")).toThrow(/mais de uma/);
    expect(() => pickOrg([], undefined)).toThrow(/nenhuma organização/);
  });
});

const produto = (p: Partial<LateProduct>): LateProduct => ({
  name: "Saia", reference: "S1", status: "prova", due_on: "2026-12-20", sketch_board_decision: "aprovado", collections: { name: "Verão", archived_at: null }, ...p,
});

describe("atrasos", () => {
  it("diz o que atrasou e por quantos dias, sem arquivada, descartado e o que está no prazo", () => {
    const t = lateText("Sol", {
      orders: [
        { number: 1, stage: "costura", due_on: "2026-12-21", laundry_due_on: null, products: { name: "Calça", reference: null } },
        { number: 2, stage: "lavanderia", due_on: null, laundry_due_on: "2026-12-12", products: null },
        { number: 3, stage: "corte", due_on: HOJE, laundry_due_on: "2026-12-01", products: null },
      ],
      products: [produto({}), produto({ name: "Fora", collections: { name: "Velha", archived_at: "2026-01-01" } }), produto({ name: "Desc", sketch_board_decision: "descartado" }), produto({ name: "Solto", collections: null })],
      milestones: [{ title: "Fechar\n  mostruário", due_on: "2026-12-01", done_at: null, collections: { name: "Verão", archived_at: null } }],
    }, HOJE);
    expect(t).toContain("Atrasos em Sol, em 22/12/2026.");
    expect(t).toContain("Ordens de produção atrasadas: 2\n- OP 2 · produto · em Lavanderia · volta da lavanderia era 12/12/2026, 10 dias de atraso\n- OP 1 · Calça · em Costura interna · entrega era 21/12/2026, 1 dia de atraso");
    expect(t).toContain("Produtos atrasados: 2\n- S1 · Saia · coleção Verão · em Prova · prazo era 20/12/2026, 2 dias de atraso\n- S1 · Solto · em Prova");
    expect(t).toContain("- Fechar mostruário · coleção Verão");
    expect(t).not.toMatch(/Fora|Desc ·|OP 3/);
  });
  it("sem atraso diz nenhum; lista cortada avisa", () => {
    expect(lateText("Sol", { orders: [], products: [], milestones: [] }, HOJE).match(/: nenhum\./g)).toHaveLength(3);
    const muitos = lateText("Sol", { orders: [], products: Array.from({ length: 45 }, () => produto({})), milestones: [] }, HOJE);
    expect(muitos).toContain("Produtos atrasados: 45");
    expect(muitos).toContain("e mais 5.");
    const cheio = lateText("Sol", { orders: [], products: Array.from({ length: READ }, () => produto({ sketch_board_decision: "descartado" })), milestones: [] }, HOJE);
    expect(cheio).toContain("Produtos atrasados: pelo menos 0");
    expect(cheio).toContain("há mais");
  });
});

it("situação da OP", () => {
  const op: OrderFacts = {
    id: "x", number: 7, stage: "costura", due_on: "2026-12-19", laundry_due_on: null, laundry_sent_on: null, colorway_name: "Preto", quantities: { G: 5, P: 10 },
    products: { name: "Calça", reference: "C9" },
    events: [{ stage: "costura", entered_at: "2026-12-18T12:00:00Z" }, { stage: "corte", entered_at: "2026-12-10T12:00:00Z" }],
  };
  expect(orderText("Sol", op, "https://x/op", HOJE, new Date("2026-12-22T13:00:00Z"))).toBe(
    ["OP 7 de Sol, em 22/12/2026.", "Produto: C9 · Calça · cor Preto", "Peças: 15 (P 10 · G 5)", "Etapa: Costura interna, há 4 dias", "Entrega: 19/12/2026, 3 dias de atraso", "Caminho: Corte em 10/12/2026 → Costura interna em 18/12/2026", "Abrir: https://x/op"].join("\n"),
  );
  expect(orderText("Sol", { ...op, stage: "pronto" }, "l", HOJE, new Date())).not.toContain("atraso");
});

describe("endereços", () => {
  it("metadados, desafio e volta", () => {
    expect(resourceMetadata("https://app.x", "https://r.supabase.co")).toMatchObject({ resource: "https://app.x/api/mcp", authorization_servers: ["https://r.supabase.co/auth/v1"] });
    expect(challenge("https://app.x", false)).toBe('Bearer resource_metadata="https://app.x/.well-known/oauth-protected-resource/api/mcp"');
    expect(returnPlace("https://claude.ai/api/callback")).toBe("claude.ai");
    expect(returnPlace("http://localhost:9999/cb")).toBe("um programa neste computador");
    expect(returnPlace("cursor://a/b")).toBe("o aplicativo cursor");
    expect(safeReturnUrl("cursor://a/b?code=1")).toBe("cursor://a/b?code=1");
    for (const u of ["javascript:alert(1)", "JAVASCRIPT:alert(1)", "data:text/html,x", "nada"]) expect(safeReturnUrl(u)).toBeNull();
  });
});

describe("a porta de entrada", () => {
  afterEach(() => vi.restoreAllMocks());
  const TOKEN = "a.b.c";
  const ACEITA = "application/json, text/event-stream";
  /** Banco falso: cada tabela devolve o que foi combinado, seja qual for o filtro. */
  function banco(respostas: Record<string, { data: unknown; error: unknown }>) {
    const pedidos: string[] = [];
    const consulta = (nome: string) => {
      pedidos.push(nome);
      const q: object = new Proxy({}, { get: (_t, k) => (k === "then" ? (ok: (v: unknown) => void) => ok(respostas[nome] ?? { data: [], error: null }) : () => q) });
      return q;
    };
    return { pedidos, db: { from: consulta, rpc: (fn: string) => consulta(fn) } as unknown as ConnectorDb };
  }
  const membro = { data: [{ org_id: A.orgId, role: "owner", orgs: { name: A.name, ai_connector_enabled: true } }], error: null };
  const deps = (db: ConnectorDb, claims: object | null = { sub: "u", client_id: "c" }): ConnectorDeps => ({ origin: "https://app.x", claims: async () => claims, db: () => db });
  const pedir = (d: ConnectorDeps, method: string, params: object = {}, auth: string | null = `Bearer ${TOKEN}`) =>
    handleConnector(
      new Request("https://app.x/api/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: ACEITA, ...(auth ? { Authorization: auth } : {}) },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      }),
      d,
    );
  const chamar = async (d: ConnectorDeps, name: string, args: object = {}) => {
    const texto = await (await pedir(d, "tools/call", { name, arguments: args })).text();
    const json = texto.startsWith("{") ? texto : texto.split("\n").find((l) => l.startsWith("data: {"))!.slice(6);
    return JSON.parse(json).result as { isError?: boolean; content: { text: string }[] };
  };

  it("sem token, com token ruim ou com o login do próprio app: 401 e nenhum pedido ao banco", async () => {
    const { db, pedidos } = banco({});
    for (const [d, auth] of [[deps(db), null], [deps(db), "Bearer x"], [deps(db, null), undefined], [deps(db, { sub: "u" }), undefined], [deps(db, { sub: "u", client_id: "" }), undefined]] as const) {
      const r = await pedir(d, "tools/list", {}, auth === undefined ? `Bearer ${TOKEN}` : auth);
      expect(r.status).toBe(401);
      expect(r.headers.get("WWW-Authenticate")).toContain("resource_metadata=");
    }
    expect(pedidos).toEqual([]);
  });

  it("aplicativo desligado pede a permissão de novo; banco fora do ar, não", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await pedir(deps(banco({ org_members: { data: null, error: { code: "42501" } } }).db), "tools/list")).status).toBe(401);
    expect((await pedir(deps(banco({ org_members: { data: null, error: { code: "57014" } } }).db), "tools/list")).status).toBe(503);
  });

  it("mostra só as sete consultas, marcadas como leitura", async () => {
    const texto = await (await pedir(deps(banco({ org_members: membro }).db), "tools/list")).text();
    expect([...texto.matchAll(/"name":"(\w+)"/g)].map((m) => m[1])).toEqual(["atrasos", "situacao_da_op", "avaliar_pedido", "historia_da_peca", "o_que_comprar", "simular_custo", "remessas_da_faccao"]);
    expect(texto.match(/"readOnlyHint":true/g)).toHaveLength(7);
  });

  it("abre o pedido no banco antes de ler, e a recusa dele chega à pessoa", async () => {
    const bom = banco({ org_members: membro, ai_tool_start: { data: null, error: null } });
    const r = await chamar(deps(bom.db), "atrasos");
    expect(r.content[0]!.text).toContain("Atrasos em Confecção Sol");
    expect(bom.pedidos.slice(0, 2)).toEqual(["org_members", "ai_tool_start"]);

    const cheio = banco({ org_members: membro, ai_tool_start: { data: null, error: { code: "54000", message: "Muitos pedidos em um minuto." } } });
    expect(await chamar(deps(cheio.db), "atrasos")).toMatchObject({ isError: true, content: [{ text: "Muitos pedidos em um minuto." }] });
    expect(cheio.pedidos).toEqual(["org_members", "ai_tool_start"]);
  });

  it("falha de leitura nunca vira nenhum atraso, nem mostra o erro do banco", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const tabela of ["production_orders", "products", "milestones"]) {
      const { db } = banco({ org_members: membro, [tabela]: { data: null, error: { code: "57014", message: "statement timeout" } } });
      const r = await chamar(deps(db), "atrasos");
      expect(r.isError).toBe(true);
      expect(r.content[0]!.text).toMatch(/Isto é uma falha/);
      expect(r.content[0]!.text).not.toMatch(/timeout|nenhum\./);
    }
  });

  it("OP que não existe", async () => {
    const { db } = banco({ org_members: membro, production_orders: { data: null, error: null } });
    expect(await chamar(deps(db), "situacao_da_op", { numero: 9 })).toMatchObject({ isError: true, content: [{ text: "Não achei a OP 9 em Confecção Sol." }] });
  });
});
