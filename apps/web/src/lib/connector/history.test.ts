/** "O que já aconteceu com a peça?": o texto, e a consulta inteira no banco de verdade com o login de IA. */
import type { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { as, createDb, type User } from "../../../../../supabase/tests-pglite/db";
import { novaOrg } from "../../../../../supabase/tests-pglite/helpers";
import { restClient, type RestCall } from "../../../test/pglite-rest";
import { leaks } from "../../../test/product-scenario";
import { screenScenario } from "../../../test/screen-scenario";
import { HISTORY_SHOW, historyText, type HistoryFacts } from "./history";
import { handleConnector } from "./server";

const produto: HistoryFacts["product"] = {
  id: "p",
  name: "Vestido Azul",
  reference: "V1",
  status: "producao",
  sealed_at: "2026-10-05T13:00:00Z",
  sourcing_mode: "propria",
  sketch_board_decision: "aprovado",
  pattern_id: "m",
  created_at: "2026-10-01T13:00:00Z",
};
const fatos = (f: Partial<HistoryFacts> = {}): HistoryFacts => ({
  product: produto,
  statuses: [],
  patterns: [{ id: "m", block_label: null }],
  versions: [],
  fittings: [],
  virtuals: [],
  seals: [],
  overrides: [],
  orders: [],
  ...f,
});
const texto = (f: Partial<HistoryFacts> = {}) => historyText("Sol", fatos(f), "https://x/p", "2026-12-31");
const linhas = (t: string) => t.split("\n").filter((l) => /^- \d\d\/\d\d\/\d{4}:/.test(l));

describe("o texto", () => {
  it("usa o dia de Brasília e a data informada da prova, e ordena por dia", () => {
    const t = texto({
      // 01:00 em UTC ainda é o dia anterior no Brasil.
      versions: [{ id: "v", pattern_id: "m", number: 2, origin: "prova", created_at: "2026-10-03T01:00:00Z" }],
      fittings: [
        { id: "f", number: 1, fitted_on: "2026-10-02", result: "ajustar", size: "M", pattern_id: "m", pattern_version: 1, created_at: "2026-10-04T15:00:00Z" },
      ],
    });
    expect(linhas(t)).toEqual([
      "- 01/10/2026: Produto cadastrado.",
      "- 02/10/2026: 1ª prova física: pede ajustes, tamanho M, sobre a versão 1 do molde. Registrada em 04/10/2026.",
      "- 02/10/2026: Molde: versão 2 salva por ajuste na Prova 3D.",
    ]);
  });

  it("o que o banco grava junto sai sempre na mesma ordem, sem repetir a primeira etapa da OP", () => {
    const quando = "2026-10-06T13:00:00Z";
    const t = texto({
      statuses: [{ id: 5, status: "producao", entered_at: quando, backfilled: false }],
      overrides: [{ id: "x", kind: "op_sem_piloto", order_id: "o", created_at: quando }],
      orders: [
        {
          id: "o",
          number: 4,
          stage: "costura",
          colorway_name: "Azul",
          quantities: { M: 10 },
          due_on: "2026-11-20",
          created_at: quando,
          events: [
            { stage: "costura", entered_at: "2026-10-08T13:00:00Z" },
            { stage: "corte", entered_at: quando },
          ],
        },
      ],
    });
    expect(linhas(t).slice(1)).toEqual([
      "- 06/10/2026: OP 4 criada, em Corte.",
      "- 06/10/2026: Produto passou a Produção.",
      "- 06/10/2026: Exceção registrada: a OP 4 foi criada sem a piloto lacrada.",
      "- 08/10/2026: OP 4 passou para Costura interna.",
    ]);
    expect(t).toContain("- OP 4: Costura interna · cor Azul · 10 peças (M 10) · entrega 20/11/2026");
    expect(t).toContain("Hoje: estágio Produção; piloto lacrada em 05/10/2026.");
  });

  it("estágio de antes do registro, OP apagada, lacre aberto, molde trocado e os dois blocos", () => {
    const t = texto({
      patterns: [
        { id: "m", block_label: "regular" },
        { id: "g", block_label: "plus" },
      ],
      statuses: [{ id: 1, status: "prova", entered_at: "2026-10-02T13:00:00Z", backfilled: true }],
      versions: [{ id: "v", pattern_id: "g", number: 1, origin: "editor", created_at: "2026-10-03T13:00:00Z" }],
      virtuals: [{ id: "a", number: 1, size: "Maria", pattern_id: "velho", pattern_version: 3, created_at: "2026-10-04T13:00:00Z" }],
      seals: [
        { id: "s", revision: 1, action: "lacre", pattern_version: 2, created_at: "2026-10-05T13:00:00Z" },
        { id: "t", revision: 2, action: "destrave", pattern_version: null, created_at: "2026-10-06T13:00:00Z" },
      ],
      overrides: [{ id: "x", kind: "rolo_estreito", order_id: null, created_at: "2026-10-07T13:00:00Z" }],
    });
    expect(t).toContain("Já estava em Prova quando o registro de estágios começou.");
    expect(t).toContain("Molde: versão 1 do bloco plus salva no editor.");
    // O tamanho digitado que não é tamanho fica de fora.
    expect(t).toContain("Prova virtual (3D) nº 1 registrada, sobre um molde que não é o ligado hoje.");
    expect(t).not.toContain("Maria");
    expect(t).toContain("Piloto lacrada, na versão 2 do molde ligado na época.");
    expect(t).toContain("Lacre da piloto aberto.");
    expect(t).toContain("Exceção registrada: baixa de um rolo mais estreito que o risco.");
  });

  it("o estágio do cadastro não vira mudança, e a prova de molde apagado diz isso", () => {
    const t = texto({
      statuses: [{ id: 1, status: "ideia", entered_at: produto.created_at, backfilled: false }],
      fittings: [{ id: "f", number: 1, fitted_on: "2026-10-02", result: "aprovada", size: null, pattern_id: null, pattern_version: 3, created_at: "2026-10-02T15:00:00Z" }],
    });
    expect(linhas(t)).toEqual([
      "- 01/10/2026: Produto cadastrado, em Ideia.",
      "- 02/10/2026: 1ª prova física: aprovada, sobre a versão 3 de um molde que foi apagado.",
    ]);
  });

  it("corta os mais antigos, sem buraco entre as fontes, e diz", () => {
    const versions = Array.from({ length: HISTORY_SHOW + 10 }, (_, i) => ({
      id: `v${i}`,
      pattern_id: "m",
      number: i + 1,
      origin: "editor" as const,
      created_at: new Date(Date.UTC(2026, 9, 2, 13, i)).toISOString(),
    }));
    const t = texto({ versions, seals: [{ id: "s", revision: 1, action: "lacre", pattern_version: 1, created_at: "2026-11-01T13:00:00Z" }] });
    expect(linhas(t)).toHaveLength(HISTORY_SHOW);
    expect(t).toContain("A resposta foi cortada: há 12 mais antigos");
    expect(t).not.toContain("versão 11 salva");
    expect(t).toContain("versão 12 salva");
    expect(linhas(t).at(-1)).toContain("Piloto lacrada");
    expect(texto()).not.toContain("cortada");
  });

  it("sem molde diz que não há molde, e não que nunca houve versão", () => {
    const t = texto({ product: { ...produto, pattern_id: null, sealed_at: null, status: "ideia", sketch_board_decision: "descartado", sourcing_mode: "private_label" }, patterns: [] });
    expect(t).toContain("Não há molde ligado a este produto");
    expect(t).toContain("descartado na banca");
    expect(t).toContain("comprado pronto");
    expect(t).toContain("Nenhuma OP.");
    expect(t).not.toContain("molde ligado hoje ao produto");
    expect(t).toContain("Não entram: a resposta da cliente");
  });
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
    // Textos livres em tudo o que a ferramenta lê de perto: nenhum pode sair.
    await as(db, s.owner, (q) =>
      q.query("select public.save_pattern_version($1, (select document from public.pattern_versions where pattern_id = $1 and number = 1), 'editor', 1, 'SECRETO do molde')", [s.patternId]),
    );
    await db.query("update public.production_orders set notes = 'SECRETO da OP' where org_id = $1", [s.orgId]);
    await db.query(
      `insert into public.product_fittings (org_id, product_id, number, fitted_on, result, size, note, hang_note, fitted_by)
       values ($1, $2, 3, '2026-10-02', 'ajustar', 'M', 'SECRETO da prova', 'SECRETO do assentamento', $3)`,
      [s.orgId, s.productId, s.owner.id],
    );
    await db.query(
      `insert into public.product_virtual_fittings (org_id, product_id, number, pattern_id, pattern_version, photos, note, setup)
       values ($1, $2, 1, $3, 1, array[$4], 'SECRETO virtual', '{"nota": "SECRETO"}')`,
      [s.orgId, s.productId, s.patternId, `${s.orgId}/${s.productId}/a.jpg`],
    );
    await db.query(
      `insert into public.process_overrides (org_id, kind, product_id, order_id, reason, details, created_by)
       values ($1, 'rolo_estreito', $2, $3, 'SECRETO motivo', '{"lote": "SECRETO"}', $4)`,
      [s.orgId, s.productId, s.orderId, s.owner.id],
    );
    await db.query(
      `insert into public.product_seals (org_id, product_id, revision, action, reason, pattern_version, created_by)
       values ($1, $2, 1, 'destrave', 'SECRETO do destrave', null, $3), ($1, $2, 2, 'lacre', null, 1, $3)`,
      [s.orgId, s.productId, s.owner.id],
    );
  }, 120_000);
  afterAll(() => db.close());

  async function perguntar(user: User = s.owner, args: object = { produto: "sa-01" }, fail = new Set<string>(), calls: RestCall[] = []) {
    const client = restClient(db, user, calls, fail, { clientId: CLIENTE, key });
    const r = await handleConnector(
      new Request("https://app.x/api/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer a.b.c" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "historia_da_peca", arguments: args } }),
      }),
      { origin: "https://app.x", claims: async () => ({ sub: user.id, client_id: CLIENTE }), db: () => client },
    );
    const raw = await r.text();
    const json = raw.startsWith("{") ? raw : raw.split("\n").find((l) => l.startsWith("data: {"))!.slice(6);
    const { isError, content } = JSON.parse(json).result as { isError?: boolean; content: { text: string }[] };
    return { isError, text: content[0]!.text };
  }

  it("conta a história do banco, sem valor, observação, motivo nem pessoa", async () => {
    const calls: RestCall[] = [];
    const { isError, text } = await perguntar(s.owner, undefined, undefined, calls);
    expect(isError, text).toBeFalsy();
    expect(text).toContain("História de SA-01 · Saia reta");
    for (const parte of [
      "Produto cadastrado, em Ideia.",
      "Molde: versão 1 salva no editor.",
      "3ª prova física: pede ajustes, tamanho M",
      "Prova virtual (3D) nº 1 registrada, sobre a versão 1 do molde.",
      "Piloto lacrada, na versão 1 do molde ligado na época.",
      "Lacre da piloto aberto.",
      "OP 1 criada, em Corte.",
      "OP 1 passou para Costura interna.",
      "Exceção registrada: baixa de um rolo mais estreito que o risco, na OP 1.",
      `/produtos/${s.productId}`,
    ])
      expect(text).toContain(parte);
    expect(leaks(text)).toEqual([]);
    expect(text).not.toMatch(/SECRET|R\$|@/);
    const selects = calls.map((c) => c.select).join();
    expect(selects).not.toMatch(/\*|document|message|reason|details|note|cents|setup|created_by|fitted_by|changed_by/);
    expect(calls.every((c) => c.method === "GET" || c.target === "ai_tool_start")).toBe(true);
    expect(calls.map((c) => c.target)).not.toEqual(expect.arrayContaining(["approvals"]));
    expect(calls.map((c) => c.target).join()).not.toMatch(/approvals|fitting_request/);
  });

  it("quem não vê valores nem tem Produção recebe a mesma história que a dona", async () => {
    const dona = (await perguntar(s.owner)).text;
    await as(db, s.owner, (q) => q.query("select public.set_member_access($1, $2, 'estilista', '{\"valores\": false, \"producao\": false}')", [s.orgId, s.stylist.id]));
    expect((await perguntar(s.stylist)).text).toBe(dona);
  });

  it("não acha produto de outra organização", async () => {
    const outra = await novaOrg(db, s.owner);
    const id = randomUUID();
    await db.query("insert into public.products (id, org_id, name, reference) values ($1, $2, 'Blusa alheia', 'XX-9')", [id, outra.id]);
    const r = await perguntar(s.owner, { produto: "XX-9", organizacao: s.orgId });
    expect(r).toMatchObject({ isError: true });
    expect(r.text).toContain('Não achei o produto "XX-9". Isso não quer dizer que não aconteceu nada');
  });

  it("falha em qualquer leitura interrompe, nunca vira história vazia", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const t of [
      "products",
      "patterns",
      "pattern_versions",
      "product_status_events",
      "product_fittings",
      "product_virtual_fittings",
      "product_seals",
      "process_overrides",
      "production_orders",
      "production_order_events",
    ]) {
      const r = await perguntar(s.owner, undefined, new Set([t]));
      expect(r, t).toMatchObject({ isError: true });
      expect(r.text, t).toContain("Isto é uma falha");
    }
    vi.restoreAllMocks();
  });
});
