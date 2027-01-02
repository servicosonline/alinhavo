/** A nova autorização de ponta a ponta: o banco de verdade e um Supabase Auth imitado, que pula a tela a quem já permitiu. */
import type { PGlite } from "@electric-sql/pglite";
import { createHash } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { as, createDb, type User } from "../../../../../supabase/tests-pglite/db";
import { restClient, type RestCall } from "../../../test/pglite-rest";
import { screenScenario } from "../../../test/screen-scenario";
import { answerAuthorization, openConsent } from "./consent";
import { handleConnector } from "./server";

const CLAUDE = "22222222-2222-4222-8222-222222222222";
const OUTRA_IA = "33333333-3333-4333-8333-333333333333";
const VOLTA = "https://claude.ai/api/mcp/auth_callback?code=1";

let db: PGlite;
let s: Awaited<ReturnType<typeof screenScenario>>;
let key: string;
beforeAll(async () => {
  db = await createDb();
  s = await screenScenario(db);
  await as(db, s.owner, (q) => q.query("select public.set_ai_connector($1, true)", [s.orgId]));
  key = (await db.query<{ k: string }>("select private.ai_connector_key_new('teste') as k")).rows[0]!.k;
}, 90_000);
afterAll(() => db.close());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await db.query("delete from private.ai_permission_accepts");
  await db.query("delete from auth.oauth_consents");
});
afterEach(() => vi.restoreAllMocks());

const permitido = (user: User, clientId: string) => db.query("insert into auth.oauth_consents (user_id, client_id) values ($1, $2)", [user.id, clientId]);

/** O navegador da pessoa. `auth` imita o servidor OAuth do Supabase, e `passos` guarda a ordem dos pedidos a ele. */
function pessoa(user: User, { revokeError, fail = [], clientId = CLAUDE }: { revokeError?: { status: number }; fail?: string[]; clientId?: string } = {}) {
  const passos: string[] = [];
  const client = restClient(db, user, [], new Set(fail));
  let lido = false;
  const vivo = async () => (await db.query("select 1 from auth.oauth_consents where user_id = $1 and client_id = $2 and revoked_at is null", [user.id, clientId])).rows.length > 0;
  const ok = (data: unknown) => ({ data, error: null });
  client.auth.oauth = {
    revokeGrant: async ({ clientId: c }: { clientId: string }) => {
      passos.push(`desfaz ${c}`);
      if (revokeError) return { data: null, error: revokeError };
      await db.query("update auth.oauth_consents set revoked_at = now() where user_id = $1 and client_id = $2", [user.id, c]);
      return ok({});
    },
    getAuthorizationDetails: async () => {
      passos.push("detalhes");
      // Só a primeira leitura confere a permissão: com ela viva, devolve o acesso sem tela.
      if (!lido && (await vivo())) return ok({ redirect_url: VOLTA });
      lido = true;
      return ok({ authorization_id: "a1", client: { id: clientId, name: "Claude" }, redirect_uri: "https://claude.ai/api/mcp/auth_callback" });
    },
    approveAuthorization: async () => {
      passos.push("permite");
      await db.query("delete from auth.oauth_consents where user_id = $1 and client_id = $2", [user.id, clientId]);
      await permitido(user, clientId);
      return ok({ redirect_url: VOLTA });
    },
    denyAuthorization: async () => {
      passos.push("nega");
      return ok({ redirect_url: "https://claude.ai/api/mcp/auth_callback?error=access_denied" });
    },
  } as never;
  return { client, passos };
}

const pedir = (user: User, method: string, params: object = {}, calls: RestCall[] = [], clientId = CLAUDE) =>
  handleConnector(
    new Request("https://app.x/api/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer a.b.c" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
    { origin: "https://app.x", claims: async () => ({ sub: user.id, client_id: clientId }), db: () => restClient(db, user, calls, new Set(), { clientId, key }) },
  );
async function consultar(user: User, calls: RestCall[] = [], clientId = CLAUDE) {
  const r = await pedir(user, "tools/call", { name: "o_que_comprar", arguments: {} }, calls, clientId);
  if (r.status !== 200) return { status: r.status, erro: true, texto: "" };
  const t = await r.text();
  const { result } = JSON.parse(t.startsWith("{") ? t : t.split("\n").find((l) => l.startsWith("data: {"))!.slice(6)) as { result: { isError?: boolean; content: { text: string }[] } };
  return { status: 200, erro: result.isError === true, texto: result.content[0]!.text };
}
async function autorizar(user: User, clientId = CLAUDE) {
  const p = pessoa(user, { clientId });
  const aberto = await openConsent(p.client, "a1");
  if (!("ask" in aberto)) throw new Error(JSON.stringify(aberto));
  expect(await answerAuthorization(p.client, "a1", true, aberto.ask.permission.version)).toEqual({ goTo: VOLTA });
  return { ...p, ask: aberto.ask };
}

describe("a IA com a permissão velha", () => {
  it("recebe em português o que fazer, não lê nada e não entra em ciclo de login; aceitar de novo volta com o mesmo token", async () => {
    await permitido(s.owner, CLAUDE);
    const calls: RestCall[] = [];
    const velha = await consultar(s.owner, calls);
    expect(velha).toMatchObject({ status: 200, erro: true });
    expect(velha.texto).toMatch(/autorizar de novo.*https:\/\/app\.x\/painel\/conta.*Desligar.*Permitir/);
    // Só a primeira leitura, que o banco recusa. Nenhum dado, nem o nome da organização.
    expect(calls.map((c) => c.target)).toEqual(["org_members"]);
    const lista = await pedir(s.owner, "tools/list");
    expect(lista.status).toBe(200);
    expect(await lista.text()).toContain("atrasos");

    await autorizar(s.owner);
    expect(await consultar(s.owner)).toMatchObject({ erro: false, texto: expect.stringMatching(/^O que comprar/) });
  });

  it("a lista muda no meio do pedido: a mesma mensagem, sem resposta pela metade", async () => {
    await autorizar(s.owner);
    const real = restClient(db, s.owner, [], new Set(), { clientId: CLAUDE, key });
    const rpc = vi.spyOn(real, "rpc").mockResolvedValue({ data: null, error: { code: "IA001", message: "x" } } as never);
    const r = await handleConnector(
      new Request("https://app.x/api/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer a.b.c" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "o_que_comprar", arguments: {} } }),
      }),
      { origin: "https://app.x", claims: async () => ({ sub: s.owner.id, client_id: CLAUDE }), db: () => real },
    );
    expect(rpc).toHaveBeenCalled();
    expect(await r.text()).toMatch(/autorizar de novo/);
  });

  it("depois de Desligar em Minha conta, a IA recebe o pedido de login (401)", async () => {
    await permitido(s.owner, CLAUDE);
    await pessoa(s.owner).client.auth.oauth.revokeGrant({ clientId: CLAUDE });
    const r = await pedir(s.owner, "tools/list");
    expect(r.status).toBe(401);
    expect(r.headers.get("WWW-Authenticate")).toContain("resource_metadata=");
  });

  it("outra pessoa e outra IA não mudam", async () => {
    await autorizar(s.stylist);
    await autorizar(s.owner, OUTRA_IA);
    await permitido(s.owner, CLAUDE);
    expect((await consultar(s.owner)).erro).toBe(true);
    expect(await consultar(s.stylist)).toMatchObject({ erro: false });
    expect((await consultar(s.owner, [], OUTRA_IA)).erro).toBe(false);
    const { ask, passos } = await autorizar(s.owner);
    expect(ask.renewed).toBe(true);
    expect(passos).not.toContain(`desfaz ${OUTRA_IA}`);
    expect((await consultar(s.owner, [], OUTRA_IA)).erro).toBe(false);
  });
});

describe("a tela de permissão", () => {
  it("desfaz a permissão velha antes de ler o pedido, senão o Supabase pularia a tela", async () => {
    await permitido(s.owner, CLAUDE);
    const { passos, ask } = await autorizar(s.owner);
    expect(passos).toEqual([`desfaz ${CLAUDE}`, "detalhes", "detalhes", "permite"]);
    expect(ask).toMatchObject({ appName: "Claude", renewed: true });
  });

  it("primeira vez: mostra a lista; já aceita a de agora: volta direto", async () => {
    expect((await autorizar(s.owner)).ask.renewed).toBe(false);
    const { client, passos } = pessoa(s.owner);
    expect(await openConsent(client, "a2")).toEqual({ goTo: VOLTA });
    expect(passos).toEqual(["detalhes"]);
  });

  it("quem já clicou em Desligar também lê que a lista mudou", async () => {
    await permitido(s.owner, CLAUDE);
    await pessoa(s.owner).client.auth.oauth.revokeGrant({ clientId: CLAUDE });
    const { ask, passos } = await autorizar(s.owner);
    expect(ask.renewed).toBe(true);
    expect(passos).not.toContain(`desfaz ${CLAUDE}`);
  });

  it("não deu para desfazer ou para ler a lista (o app no ar antes da migração): para antes do pedido", async () => {
    await permitido(s.owner, CLAUDE);
    for (const opcoes of [{ revokeError: { status: 500 } }, { fail: ["ai_permission"] }, { fail: ["my_outdated_ai_apps"] }]) {
      const { client, passos } = pessoa(s.owner, opcoes);
      expect(await openConsent(client, "a1")).toEqual({ error: expect.stringMatching(/Nada foi permitido/) });
      expect(passos).not.toContain("detalhes");
    }
    const jaDesfeita = pessoa(s.owner, { revokeError: { status: 404 } });
    await openConsent(jaDesfeita.client, "a1");
    expect(jaDesfeita.passos).toContain("detalhes");
  });

  it("sem o aceite gravado não permite: lista que mudou com a tela aberta, ou banco com erro", async () => {
    const velha = pessoa(s.owner);
    expect(await answerAuthorization(velha.client, "a1", true, 99)).toEqual({ error: expect.stringMatching(/mudou. Atualize a página/) });
    const erro = pessoa(s.owner, { fail: ["accept_ai_permission"] });
    expect(await answerAuthorization(erro.client, "a1", true, 1)).toEqual({ error: expect.stringMatching(/Nada foi permitido/) });
    for (const p of [velha, erro]) expect(p.passos).not.toContain("permite");
  });

  it("cancelar não grava aceite", async () => {
    const { client, passos } = pessoa(s.owner);
    expect(await answerAuthorization(client, "a1", false, 1)).toEqual({ goTo: expect.stringContaining("access_denied") });
    expect(passos).toEqual(["nega"]);
    expect((await db.query("select 1 from private.ai_permission_accepts")).rows).toEqual([]);
  });
});

/**
 * Falhou? O que a IA alcança, ou o texto da lista, mudou. Se a lista da tela de permissão precisa mudar, faça uma
 * migração com a versão seguinte em private.ai_permissions (quem já ligou uma IA autoriza de novo) e acerte aqui.
 * Nunca altere a linha de uma versão que já foi ao ar.
 */
it("a versão da lista acompanha o que a IA alcança", async () => {
  await autorizar(s.owner);
  const tools = [...(await (await pedir(s.owner, "tools/list")).text()).matchAll(/"name":"(\w+)"/g)].map((m) => m[1]);
  const lista = (await db.query<{ version: number; t: string }>("select version, array_to_string(can_see || cannot, '|') as t from private.ai_permissions order by version")).rows;
  const tabelas = (await db.query<{ t: string }>("select tablename as t from pg_policies where schemaname = 'public' and policyname = 'ia_ler' and qual like '%app_or_connector%' order by 1")).rows.map((r) => r.t);
  const funcoes = (await db.query<{ f: string[] }>("select private.ai_functions() as f")).rows[0]!.f;
  const resumo = (x: string) => createHash("sha256").update(x).digest("hex").slice(0, 12);
  expect({ versoes: lista.map((l) => [l.version, resumo(l.t)]), tools, funcoes, tabelas: [tabelas.length, resumo(tabelas.join())] }).toEqual({
    versoes: [[1, "4e335ea835a9"], [2, "43810a63bb09"], [3, "34c5b38ece01"]],
    tools: ["atrasos", "situacao_da_op", "avaliar_pedido", "historia_da_peca", "o_que_comprar", "simular_custo", "remessas_da_faccao"],
    funcoes: ["org_plan_status", "ai_tool_start", "ai_piece_cost_inputs", "ai_contractor_lots"],
    tabelas: [27, "a29679bcfd32"],
  });
});
