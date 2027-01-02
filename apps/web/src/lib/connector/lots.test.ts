/** "Cobra a Maria": as contas e os textos, e a consulta inteira no banco com o login de IA, contra a tela de Facções. */
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { as, createDb, type User } from "../../../../../supabase/tests-pglite/db";
import { ligarIA } from "../../../../../supabase/tests-pglite/helpers";
import { restClient, type RestCall } from "../../../test/pglite-rest";
import { productScenario } from "../../../test/product-scenario";
import { todayInBrazil } from "../collection";
import { CONTRACTOR_LOT_COLUMNS, contractorSummaries, lotFromRow, lotState } from "../contractors";
import type { AiContractorLot, AiContractorLots } from "../supabase/database.types";
import { findContractor, lotsText, openLot } from "./lots";
import { handleConnector } from "./server";
import { SHOW } from "./tools";

const HOJE = "2027-01-02";
const MARIA = { id: "m", name: "Maria", active: true };
const JOANA = { id: "j", name: "Joana Costuras", active: true };
const remessa = (r: Partial<AiContractorLot> = {}): AiContractorLot => ({
  contractor_id: "m", number: 1, product_name: "Calça reta", product_reference: "C9", order_number: 12, colorway_name: "Preto", status: "enviado",
  sent_on: "2026-12-10", due_on: "2026-12-28", sent_quantities: { P: 40, M: 60 }, received_quantities: null,
  returned_first_qty: 0, returned_second_qty: 0, lost_qty: 0, returned_by_size: null,
  declared_first_qty: null, declared_second_qty: null, declared_lost_qty: null, declared_by_size: null, declared_at: null, return_checked_at: null, ...r,
});
const informado = (first: number, second = 0, lost = 0): Partial<AiContractorLot> => ({
  declared_first_qty: first, declared_second_qty: second, declared_lost_qty: lost, declared_at: "2026-12-30T02:00:00Z",
});
const texto = (lots: AiContractorLot[], asked?: string, contractors: AiContractorLots["contractors"] = [MARIA, JOANA]) => lotsText("Sol", { contractors, lots }, asked, "https://x/faccoes", HOJE);

describe("a facção pelo nome", () => {
  const lista = ["Maria", "Maria Helena", "Mariana", "José", "Jose", "Costuras Ana Lima", "Costuras Ana Paula"].map((name) => ({ id: name, name, active: true }));
  const acha = (n: string) => findContractor(lista, n).found.name;
  it("nome igual decide e avisa das parecidas; parte do nome serve se for uma só", () => {
    const r = findContractor(lista, " maria ");
    expect([r.found.name, r.others.map((o) => o.name)]).toEqual(["Maria", ["Maria Helena", "Mariana"]]);
    expect(acha("helena")).toBe("Maria Helena");
    expect(acha("José")).toBe("José");
    expect(acha("jose")).toBe("Jose");
    expect(acha("JOSÉ")).toBe("José");
  });
  it("mais de uma: pergunta. Meio de palavra não conta. Não achou não é não ter atraso", () => {
    expect(() => acha("ana")).toThrow(/Há 2 facções.*Pergunte à pessoa qual é.*Ana Lima; Costuras Ana Paula/);
    expect(() => acha("riana")).toThrow(/Não achei a facção "riana".*não quer dizer que não há remessa atrasada/);
    expect(() => findContractor([{ id: "1", name: "JOSÉ", active: true }, { id: "2", name: "jóse", active: true }], "jose")).toThrow(/Há 2 facções/);
    expect(() => findContractor([], "Maria")).toThrow(/Não achei/);
  });
});

describe("o que dá para cobrar", () => {
  const cobra = (r: Partial<AiContractorLot>) => {
    const l = openLot(remessa(r), HOJE);
    return { conferido: l.state.pendingQty, informado: l.declared?.state.pendingQty ?? null, cobrar: l.claimQty, tamanhos: l.claimBySize };
  };
  it("sem retorno: tudo; o que não chegou à facção não se cobra", () => {
    expect(cobra({})).toEqual({ conferido: 100, informado: null, cobrar: 100, tamanhos: { P: 40, M: 60 } });
    expect(cobra({ received_quantities: { P: 40, M: 55 } })).toMatchObject({ cobrar: 95, tamanhos: { P: 40, M: 55 } });
  });
  it("o que ela informou só diminui a cobrança, e entra no lugar do conferido, sem somar", () => {
    expect(cobra(informado(70))).toEqual({ conferido: 100, informado: 30, cobrar: 30, tamanhos: null });
    expect(cobra(informado(98, 1, 1))).toMatchObject({ conferido: 100, informado: 0, cobrar: 0 });
    // Conferido por tamanho e informado só no total: a divisão antiga não pode esconder o informado.
    const porTamanho = { returned_first_qty: 50, returned_by_size: { P: { first: 40, second: 0, lost: 0 }, M: { first: 10, second: 0, lost: 0 } } };
    expect(cobra({ ...porTamanho, ...informado(80) })).toEqual({ conferido: 50, informado: 20, cobrar: 20, tamanhos: null });
    expect(cobra({ ...porTamanho, ...informado(90), declared_by_size: { P: { first: 40, second: 0, lost: 0 }, M: { first: 50, second: 0, lost: 0 } } })).toMatchObject({ cobrar: 10, tamanhos: { M: 10 } });
    // Informou menos do que já foi conferido: vale o conferido.
    expect(cobra({ ...porTamanho, ...informado(30) })).toMatchObject({ conferido: 50, informado: 70, cobrar: 50, tamanhos: { M: 50 } });
  });
  it("informado antes da última conferência já foi contado", () => {
    expect(cobra({ ...informado(70), returned_first_qty: 60, return_checked_at: "2026-12-30T03:00:00Z" })).toMatchObject({ informado: null, cobrar: 40 });
  });
});

describe("a resposta com o nome", () => {
  it("atrasada: prazo, dias, peças, e quem envia é a pessoa", () => {
    expect(texto([remessa({ returned_first_qty: 30, returned_second_qty: 2, lost_qty: 1, status: "parcial", received_quantities: { P: 40, M: 59 } })], "maria")).toBe(
      [
        "Remessas com a facção Maria, de Sol, em 02/01/2027.",
        "Com ela agora, pelo que a confecção conferiu: 66 peças em 1 remessa. Atrasadas: 1 remessa.",
        [
          "Atrasadas, com peças para cobrar: 1 remessa",
          "- C9 · Calça reta · romaneio nº 1 · OP 12 · cor Preto",
          "  Enviada em 10/12/2026: 100 peças (P 40, M 60). Prazo: 28/12/2026, 5 dias de atraso.",
          "  Recebimento informado pela facção: 99 peças. Não chegaram a ela: 1 peça (M 1); não entram na cobrança.",
          "  Conferido pela confecção: 32 peças devolvidas (30 de 1ª, 2 de 2ª) e 1 extraviada. Ainda com a facção: 66 peças.",
          "  Para cobrar: 66 peças.",
        ].join("\n"),
        "Nenhuma mensagem foi enviada: a Sartelia só deu os dados. Quem escreve o texto é você, a partir destes números, e a pessoa confere e envia. Valores, saldo e pagamentos não entram nesta consulta.",
        "Abrir: https://x/faccoes/m",
      ].join("\n\n"),
    );
  });

  it("ela informou parte: as duas contas separadas, e cobra só o que falta nas duas", () => {
    const t = texto([remessa(informado(69, 0, 1))], "Maria");
    // 02:00 de 30/12 em UTC ainda é 29/12 em Brasília.
    expect(t).toContain("Conferido pela confecção: nenhuma peça devolvida. Ainda com a facção: 100 peças (P 40, M 60).");
    expect(t).toContain("Só informado pela facção em 29/12/2026, ainda sem conferência: 69 peças devolvidas (69 de 1ª, 0 de 2ª) e 1 extraviada até agora. Se estiver certo, faltam 30 peças.");
    expect(t).toContain("Para cobrar: 30 peças.");
  });

  it("ela informou tudo: manda conferir, não cobrar", () => {
    const t = texto([remessa(informado(100))], "Maria");
    expect(t).toContain("Atrasadas, mas a facção informou que não tem mais peças (confira o retorno antes de cobrar): 1 remessa");
    expect(t).toContain("não falta nenhuma");
    expect(t).not.toMatch(/Para cobrar|Quem escreve o texto/);
  });

  it("vence hoje e sem data não é atraso, e a resposta não sugere cobrança", () => {
    const t = texto([remessa({ due_on: HOJE }), remessa({ number: 2, due_on: null, order_number: null, colorway_name: null })], "Maria");
    expect(t).toContain("200 peças em 2 remessas. Nenhuma remessa atrasada.");
    expect(t).toContain("No prazo: 1 remessa\n- C9 · Calça reta · romaneio nº 1");
    expect(t).toContain("Sem data combinada (não contam como atraso): 1 remessa\n- C9 · Calça reta · romaneio nº 2\n");
    expect(t).toContain("Prazo: sem data combinada.");
    expect(t).toContain("Nenhuma mensagem foi enviada");
    expect(t).not.toMatch(/cobr|dias? de atraso/i);
  });

  it("nada com ela, desativada, nome parecido e nome cadastrado com quebra de linha", () => {
    const t = texto([remessa({ contractor_id: "x" })], "maria", [{ ...MARIA, active: false }, { id: "x", name: "Maria\nHelena", active: true }]);
    expect(t).toContain("a facção Maria (desativada)");
    expect(t).toContain("nome parecido: Maria Helena. Confirme com a pessoa");
    expect(t).toContain("Nenhuma peça com ela agora");
    expect(t).not.toMatch(/Calça|cobr/i);
  });

  it("lista longa: mostra as mais atrasadas, conta todas e avisa", () => {
    const muitas = Array.from({ length: SHOW + 5 }, (_, i) => remessa({ number: i + 1, sent_quantities: { U: 1 }, due_on: i === 44 ? "2026-11-01" : "2026-12-28" }));
    const t = texto([...muitas, remessa({ number: 99, due_on: null })], "Maria");
    expect(t).toContain("145 peças em 46 remessas. Atrasadas: 45 remessas.");
    expect(t.indexOf("romaneio nº 45")).toBeLessThan(t.indexOf("romaneio nº 1 "));
    expect(t).toContain("e mais 5, que não couberam");
    expect(t).toMatch(/Sem data combinada.*: 1 remessa\n- e mais 1, que não couberam/);
    expect(t.match(/romaneio nº/g)).toHaveLength(SHOW);
  });
});

describe("a resposta sem nome", () => {
  it("a mais atrasada primeiro, com o que falta conferir, e pede o nome antes de escrever", () => {
    const t = texto([
      remessa({ due_on: null }),
      remessa({ number: 2, due_on: "2026-12-31", ...informado(100) }),
      remessa({ number: 3, contractor_id: "j", due_on: "2026-12-23" }),
      remessa({ number: 4, contractor_id: "sem", due_on: "2027-02-01" }),
    ], undefined, [MARIA, JOANA, { id: "sem", name: "Lia", active: true }, { id: "vazia", name: "Vazia", active: true }]);
    expect(t).toContain("Facções com peças agora: 3. Remessas atrasadas: 2.");
    expect(t).toContain("- Joana Costuras: 100 peças em 1 remessa · 1 atrasada, com 100 peças, até 10 dias de atraso\n- Maria: 200 peças em 2 remessas · 1 atrasada, com 100 peças, até 2 dias de atraso · retorno informado por ela e ainda sem conferência em 1 remessa · pelo que ela informou, só dá para cobrar 0 peças das atrasadas (1 atrasada não teria mais peças com ela)\n- Lia: 100 peças em 1 remessa · nenhuma atrasada");
    expect(t).toContain("consulte de novo com o nome da facção");
    expect(t).not.toContain("Vazia");
  });
  it("sem atraso ou sem remessa: diz, sem falar em cobrança; muitas facções avisam do corte", () => {
    const t = texto([remessa({ due_on: null })]);
    expect(t).toContain("Nenhuma remessa atrasada.");
    expect(t).not.toMatch(/cobr/i);
    expect(texto([])).toContain("Nenhuma facção tem peças agora.");
    const ids = Array.from({ length: SHOW + 3 }, (_, i) => ({ id: `f${i}`, name: `F${i}`, active: true }));
    const cheio = texto(ids.map((f) => remessa({ contractor_id: f.id })), " ", ids);
    expect(cheio).toContain(`Facções com peças agora: ${SHOW + 3}.`);
    expect(cheio).toContain("e mais 3 facções, que não couberam");
  });
});

describe("no banco, com o login de IA", () => {
  const CLIENTE = "22222222-2222-4222-8222-222222222222";
  const PROIBIDOS = ["47999990001", "52998224725", "OBS-", "73,13", "7313", "R$", "37,5", "88881"];
  const dia = (n: number) => new Date(Date.parse(`${todayInBrazil()}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  let db: PGlite;
  let s: Awaited<ReturnType<typeof productScenario>>;
  let key: string;
  let token: string;
  const ids = {} as Record<"Maria" | "Maria Helena" | "Joana", string>;

  beforeAll(async () => {
    db = await createDb();
    s = await productScenario(db);
    const novo = async (sql: string, p: unknown[]) => as(db, s.owner, async (q) => (await q.query<{ id: string }>(`${sql} returning id`, p)).rows[0]!.id);
    for (const nome of ["Maria", "Maria Helena", "Joana"] as const)
      ids[nome] = await novo("insert into public.contractors (org_id, name, contact, document, second_quality_pct, notes) values ($1, $2, '47999990001', '52998224725', 37.5, 'OBS-F')", [s.orgId, nome]);
    await as(db, s.owner, (q) => q.query("update public.contractors set active = false where id = $1", [ids.Joana]));
    await db.query("update public.products set sealed_at = now() where id = $1", [s.productId]);
    const op = (await as(db, s.owner, (q) => q.query<{ id: string }>("select id from public.create_production_order(p_org_id => $1, p_product_id => $2, p_quantities => '{\"M\": 40}')", [s.orgId, s.productId]))).rows[0]!.id;
    let n = 0;
    const remessa = async (faccao: string, due: number | null, sent: object, order: string | null = null) =>
      novo(
        `insert into public.product_subcontract_lots (org_id, product_id, number, contractor_id, contractor_name, order_id, sent_on, due_on, rate_cents, sent_quantities, seam_notes)
         values ($1, $2, $3, $4, 'x', $5, $6, $7, 7313, $8, 'OBS-C')`,
        [s.orgId, s.productId, ++n, faccao, order, dia(-40), due === null ? null : dia(due), JSON.stringify(sent)],
      );
    const conferir = (id: string, set: string) => as(db, s.owner, (q) => q.query(`update public.product_subcontract_lots set ${set} where id = $1`, [id]));
    // Maria: atrasada com retorno parcial, atrasada com retorno informado, sem data, e as encerradas que não contam.
    const parcial = await remessa(ids.Maria, -7, { P: 20, M: 30 }, op);
    const informada = await remessa(ids.Maria, -3, { M: 40 });
    await remessa(ids.Maria, null, { G: 11 });
    await conferir(await remessa(ids.Maria, -30, { M: 99 }), "status = 'concluido', returned_first_qty = 90");
    await conferir(await remessa(ids.Maria, -30, { M: 77 }), "status = 'cancelado'");
    await remessa(ids.Joana, -20, { U: 5 });
    token = (await as(db, s.owner, (q) => q.query<{ token: string }>("select token from public.create_contractor_link($1)", [ids.Maria]))).rows[0]!.token;
    await as(db, null, (q) => q.query("select public.contractor_confirm_receipt($1, $2, '{\"M\": 28}', 'OBS-R')", [token, parcial]));
    await conferir(parcial, "status = 'parcial', returned_by_size = '{\"P\": {\"first\": 15, \"second\": 1, \"lost\": 1}}'");
    await as(db, null, (q) => q.query("select public.contractor_report_return($1, $2, 25, 0, 2, 'OBS-I')", [token, informada]));
    await novo("insert into public.contractor_payments (org_id, contractor_id, amount_cents, paid_on, note) values ($1, $2, 88881, '2026-12-20', 'OBS-P')", [s.orgId, ids.Maria]);
    await as(db, s.owner, (q) => q.query("select public.set_ai_connector($1, true)", [s.orgId]));
    key = (await db.query<{ k: string }>("select private.ai_connector_key_new('teste') as k")).rows[0]!.k;
    for (const u of [s.owner, s.stylist]) await ligarIA(db, u, CLIENTE);
  }, 120_000);
  afterAll(() => db.close());
  afterEach(async () => {
    vi.restoreAllMocks();
    await db.query("delete from public.ai_connector_calls");
  });

  async function perguntar(args: object = {}, { user = s.owner as User, fail = new Set<string>(), calls = [] as RestCall[] } = {}) {
    const client = restClient(db, user, calls, fail, { clientId: CLIENTE, key });
    const r = await handleConnector(
      new Request("https://app.x/api/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer a.b.c" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "remessas_da_faccao", arguments: args } }),
      }),
      { origin: "https://app.x", claims: async () => ({ sub: user.id, client_id: CLIENTE }), db: () => client },
    );
    const raw = await r.text();
    const json = raw.startsWith("{") ? raw : raw.split("\n").find((l) => l.startsWith("data: {"))!.slice(6);
    const { isError, content } = JSON.parse(json).result as { isError?: boolean; content: { text: string }[] };
    return { isError, text: content[0]!.text };
  }

  /** O que a tela de Facções calcula: todas as remessas, com o login do app. */
  async function naTela() {
    const { data, error } = await restClient(db, s.owner).from("product_subcontract_lots").select(`${CONTRACTOR_LOT_COLUMNS}, number`).eq("org_id", s.orgId);
    if (error) throw new Error(error.message);
    const lots = data.map((l) => ({ number: l.number, lot: lotFromRow({ ...l, rate_cents: null }) }));
    return { lots, sums: contractorSummaries(Object.values(ids), lots.map((l) => l.lot), [], todayInBrazil()) };
  }

  it("os mesmos números da tela, com nome e sem nome", async () => {
    const { lots, sums } = await naTela();
    const m = sums.get(ids.Maria)!;
    expect([m.piecesHeld, m.openLots, m.lateLots]).toEqual([31 + 40 + 11, 3, 2]);
    const { isError, text } = await perguntar({ faccao: "maria" });
    expect(isError, text).toBeFalsy();
    expect(text).toContain(`${m.piecesHeld} peças em ${m.openLots} remessas. Atrasadas: ${m.lateLots} remessas.`);
    const blocos = text.split("\n- ").slice(1);
    for (const { number, lot } of lots) {
      const st = lotState(lot, todayInBrazil());
      const bloco = blocos.find((b) => b.includes(`romaneio nº ${number}`));
      if (lot.contractorId !== ids.Maria || st.pendingQty === 0) expect(bloco, `nº ${number}`).toBeUndefined();
      else {
        expect(bloco).toContain(`Ainda com a facção: ${st.pendingQty} peças`);
        if (st.late) expect(bloco).toContain(`${st.daysLate} dias de atraso`);
        else expect(bloco).not.toContain("atraso.");
      }
    }
    expect(text).toContain("SA-01 · Saia reta · romaneio nº 1 · OP 1");
    expect(text).toContain("Não chegaram a ela: 2 peças (M 2)");
    expect(text).toContain("Se estiver certo, faltam 13 peças.\n  Para cobrar: 13 peças.");
    expect(text).toContain("nome parecido: Maria Helena");
    expect(text).toContain(`https://app.x/painel/${s.orgId}/faccoes/${ids.Maria}`);

    const todas = (await perguntar()).text;
    const j = sums.get(ids.Joana)!;
    expect(todas).toContain(`- Joana: ${j.piecesHeld} peças em ${j.openLots} remessa · 1 atrasada, com 5 peças, até 20 dias de atraso\n- Maria: ${m.piecesHeld} peças em ${m.openLots} remessas · ${m.lateLots} atrasadas, com 71 peças, até 7 dias de atraso`);
    expect(todas).toContain("só dá para cobrar 44 peças das atrasadas");
    expect(todas).not.toContain("Maria Helena");
  });

  it("só lê, por uma função só, e nada proibido aparece, nem para quem não vê valores", async () => {
    const foto = async () => JSON.stringify((await db.query("select (select jsonb_agg(l order by l.id) from public.product_subcontract_lots l) l, (select jsonb_agg(c order by c.id) from public.contractors c) c, (select jsonb_agg(k) from public.contractor_links k) k")).rows);
    const antes = await foto();
    for (const user of [s.owner, s.stylist])
      for (const args of [{}, { faccao: "Maria" }]) {
        const calls: RestCall[] = [];
        const { isError, text } = await perguntar(args, { user, calls });
        expect(isError, text).toBeFalsy();
        expect(calls.map((c) => c.target)).toEqual(["org_members", "ai_tool_start", "ai_contractor_lots"]);
        for (const p of [...PROIBIDOS, token]) expect(text, p).not.toContain(p);
        expect(text).toContain("Nenhuma mensagem foi enviada");
      }
    expect(await foto()).toBe(antes);
    const { rows } = await db.query("select distinct tool from public.ai_connector_calls");
    expect(rows).toEqual([{ tool: "remessas_da_faccao" }]);
  });

  it("nome que serve para duas, ou para nenhuma: pergunta, sem número nenhum", async () => {
    const duas = await perguntar({ faccao: "mari" });
    expect(duas).toMatchObject({ isError: true, text: expect.stringMatching(/Há 2 facções.*Maria; Maria Helena/) });
    expect(duas.text).not.toMatch(/peças|atraso/);
    expect(await perguntar({ faccao: "Tereza" })).toMatchObject({ isError: true, text: expect.stringMatching(/Não achei a facção "Tereza"/) });
  });

  it("falha ou resposta vazia interrompe, nunca vira nenhuma remessa", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const fail of [new Set(["ai_tool_start"]), new Set(["ai_contractor_lots"])])
      expect(await perguntar({}, { fail })).toMatchObject({ isError: true, text: expect.stringContaining("Isto é uma falha") });
    const { contractorLots } = await import("./lots-read");
    for (const data of [null, {}, { contractors: [], lots: null }]) {
      const db2 = { rpc: async (f: string) => ({ data: f === "ai_tool_start" ? null : data, error: null }) } as never;
      await expect(contractorLots(db2, [{ orgId: s.orgId, role: "owner", name: "Sol", enabled: true }], {}, "https://x")).rejects.toThrow(/^banco: /);
    }
  });
});
