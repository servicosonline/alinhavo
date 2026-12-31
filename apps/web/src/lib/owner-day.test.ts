import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ownerDay,
  type DayApproval,
  type DayLot,
  type DayMilestone,
  type DayOrder,
  type DayPatternProduct,
  type DayProduct,
  type OwnerDayData,
} from "./owner-day";
import { readOwnerDay } from "./owner-day-read";

const HOJE = "2026-12-29";
const vazio: OwnerDayData = { lots: [], orders: [], reservations: [], approvals: { requests: [], versions: [], products: [] }, products: [], milestones: [], payments: [] };
const dia = (d: Partial<OwnerDayData>, hoje = HOJE) => ownerDay("org", { ...vazio, ...d }, hoje);
const textos = (d: Partial<OwnerDayData>, hoje = HOJE) => dia(d, hoje).lines.map((l) => l.text.replace(/\u00a0/g, " "));

const calca = { name: "Calça", reference: null };
const lote = (p: Partial<DayLot>): DayLot => ({
  id: "l1", number: 8, product_id: "p1", order_id: null, contractor_id: "f1", contractor_name: "Maria", status: "enviado", rate_cents: 1000, second_quality_pct: 0,
  sent_quantities: { M: 40 }, returned_first_qty: 0, returned_second_qty: 0, lost_qty: 0, due_on: null, declared_at: null, return_checked_at: null, products: calca, contractors: { name: "Maria" }, ...p,
});
const op = (p: Partial<DayOrder>): DayOrder => ({ id: "o1", number: 12, stage: "costura", due_on: "2026-12-27", laundry_due_on: null, products: calca, ...p });
const produto = (p: Partial<DayProduct>): DayProduct => ({ id: "p9", name: "Saia midi", reference: null, status: "modelagem", due_on: "2026-12-25", sketch_board_decision: "aprovado", collections: null, ...p });
const etapa = (p: Partial<DayMilestone>): DayMilestone => ({ id: "m1", collection_id: "c1", title: "Fechar mostruário", due_on: "2026-12-28", done_at: null, collections: { name: "Verão", archived_at: null }, ...p });
const resposta = (p: Partial<DayApproval>): DayApproval => ({ pattern_id: "t1", status: "ajustes", created_at: "2026-12-20T12:00:00Z", decided_at: "2026-12-28T12:00:00Z", patterns: { name: "Molde da blusa", archived_at: null }, ...p });
const doMolde = (p: Partial<DayPatternProduct>): DayPatternProduct => ({ id: "p5", name: "Blusa", reference: "B1", pattern_id: "t1", sketch_board_decision: "aprovado", collections: null, ...p });
const respostas = (requests: DayApproval[], versions: { pattern_id: string; created_at: string }[] = [], products: DayPatternProduct[] = [doMolde({})]) => ({ approvals: { requests, versions, products } });

describe("as linhas do dia", () => {
  it("cada pendência, na ordem do plano, com o botão e o endereço", () => {
    const { lines, failed } = dia({
      payments: [{ contractorId: "f2", amountCents: 1000 }],
      milestones: [etapa({})],
      products: [produto({})],
      ...respostas([resposta({})]),
      reservations: [{ production_orders: { id: "o2", number: 11, stage: "costura", products: calca } }],
      orders: [op({})],
      lots: [
        lote({ id: "l2", number: 3, due_on: "2026-12-26" }),
        lote({ id: "l1", declared_at: "2026-12-28T12:00:00Z" }),
        lote({ id: "l3", contractor_id: "f2", status: "concluido", returned_first_qty: 40 }),
      ],
    });
    expect(failed).toEqual([]);
    expect(lines.map((l) => [l.tone, l.text.replace(/\u00a0/g, " "), l.action, l.href])).toEqual([
      ["acao", "Maria informou o retorno do romaneio nº 8 · Calça", "Conferir", "/painel/org/faccoes/f1#a-conferir"],
      ["atraso", "Remessa nº 3 · Calça · Maria: 40 peças, 3 dias de atraso", "Ver a facção", "/painel/org/faccoes/f1"],
      ["atraso", "OP nº 12 · Calça: 2 dias de atraso, em Costura interna", "Abrir a OP", "/painel/org/producao/o1"],
      ["acao", "OP nº 11 · Calça: falta confirmar os metros dos rolos", "Confirmar", "/painel/org/producao/o2#rolos-op"],
      ["acao", "A cliente pediu ajuste: B1 · Blusa", "Abrir as aprovações", "/painel/org/produtos/p5?aba=aprovacoes"],
      ["atraso", "Saia midi: prazo venceu há 4 dias, em Modelagem", "Abrir o produto", "/painel/org/produtos/p9"],
      ["atraso", "Fechar mostruário · coleção Verão: prazo venceu há 1 dia", "Abrir o cronograma", "/painel/org/colecoes/c1?aba=cronograma"],
      ["aviso", "Você deve R$ 390,00 a 1 facção", "Registrar pagamento", "/painel/org/faccoes"],
    ]);
  });

  it("nada pendente, e nada do que vence hoje", () => {
    expect(dia({})).toEqual({ lines: [], failed: [] });
    expect(textos({ orders: [op({ due_on: HOJE })], products: [produto({ due_on: HOJE })], milestones: [etapa({ due_on: HOJE })], lots: [lote({ due_on: HOJE })] })).toEqual([]);
  });

  it("coleção arquivada, produto descartado, OP pronta ou cancelada e etapa concluída ficam de fora", () => {
    const arquivada = { name: "Velha", archived_at: "2026-01-01" };
    expect(
      textos({
        orders: [op({ stage: "pronto" }), op({ stage: "cancelada" })],
        products: [produto({ collections: arquivada }), produto({ sketch_board_decision: "descartado" }), produto({ status: "producao" })],
        milestones: [etapa({ collections: arquivada }), etapa({ done_at: "2026-12-28T00:00:00Z" })],
      }),
    ).toEqual([]);
  });

  it("OP atrasada na lavanderia diz que o atraso é da volta", () => {
    const o = op({ stage: "lavanderia", due_on: null, laundry_due_on: "2026-12-24" });
    expect(textos({ orders: [o] })).toEqual(["OP nº 12 · Calça: volta da lavanderia com 5 dias de atraso, em Lavanderia"]);
    expect(textos({ orders: [{ ...o, due_on: "2026-12-28" }] })).toEqual(["OP nº 12 · Calça: 1 dia de atraso, volta da lavanderia com 5 dias de atraso, em Lavanderia"]);
  });

  it("rolos: uma linha por OP, também na pronta; no corte e na cancelada, nenhuma", () => {
    const r = (stage: DayOrder["stage"], id = "o1") => ({ production_orders: { id, number: 11, stage, products: calca } });
    expect(textos({ reservations: [r("pronto"), r("pronto"), r("corte", "o2"), r("cancelada", "o3"), { production_orders: null }] })).toEqual(["OP nº 11 · Calça: falta confirmar os metros dos rolos"]);
  });
});

describe("remessas", () => {
  const atrasada = lote({ order_id: "o1", due_on: "2026-12-26" });
  it("remessa e OP atrasadas juntas ficam numa linha, com as duas informações", () => {
    expect(textos({ orders: [op({})], lots: [atrasada] })).toEqual(["Remessa nº 8 · Calça · Maria: 40 peças, 3 dias de atraso · OP nº 12 também atrasada (2 dias de atraso)"]);
    // Só a OP atrasou: é ela que aparece.
    expect(textos({ orders: [op({})], lots: [{ ...atrasada, due_on: null }] })).toEqual(["OP nº 12 · Calça: 2 dias de atraso, em Costura interna"]);
  });
  it("atrasada e com retorno a conferir: uma linha só, em vermelho", () => {
    const { lines } = dia({ lots: [{ ...atrasada, declared_at: "2026-12-28T12:00:00Z" }] });
    expect(lines).toMatchObject([{ tone: "atraso", action: "Conferir", text: "Maria informou o retorno do romaneio nº 8 · Calça: 40 peças, 3 dias de atraso" }]);
  });
  it("a mais atrasada primeiro; já conferida, concluída e cancelada não aparecem", () => {
    expect(
      textos({
        payments: null,
        lots: [
          lote({ id: "a", number: 1, due_on: "2026-12-28", status: "parcial", returned_first_qty: 39 }),
          lote({ id: "b", number: 2, due_on: "2026-12-20" }),
          lote({ id: "c", due_on: "2026-12-01", status: "concluido" }),
          lote({ id: "d", due_on: "2026-12-01", status: "cancelado", declared_at: "2026-12-28T12:00:00Z" }),
          lote({ id: "e", declared_at: "2026-12-27T12:00:00Z", return_checked_at: "2026-12-28T12:00:00Z" }),
        ],
      }),
    ).toEqual(["Remessa nº 2 · Calça · Maria: 40 peças, 9 dias de atraso", "Remessa nº 1 · Calça · Maria: 1 peça, 1 dia de atraso"]);
  });
  it("romaneio antigo sem facção ligada leva ao produto", () => {
    expect(dia({ lots: [lote({ contractor_id: null, contractors: null, contractor_name: "Zefa", due_on: "2026-12-28" })] }).lines).toMatchObject([
      { action: "Abrir o produto", href: "/painel/org/produtos/p1?aba=producao", text: expect.stringContaining("Zefa") },
    ]);
  });
});

describe("resposta da cliente", () => {
  it("pediu ajuste sai com versão nova, com outro pedido ou depois de 14 dias", () => {
    const r = resposta({});
    const depois = { pattern_id: "t1", created_at: "2026-12-28T13:00:00Z" };
    expect(textos(respostas([r]))).toHaveLength(1);
    expect(textos(respostas([r], [depois]))).toEqual([]);
    expect(textos(respostas([r, resposta({ status: "pendente", decided_at: null, created_at: depois.created_at })]))).toEqual([]);
    // Versão ou pedido de antes da resposta, ou de outro molde, não tira: a cliente respondeu a um link antigo.
    expect(textos(respostas([r, resposta({ status: "pendente", decided_at: null, created_at: "2026-12-27T00:00:00Z" })], [{ pattern_id: "t1", created_at: "2026-12-27T00:00:00Z" }, { ...depois, pattern_id: "t2" }]))).toHaveLength(1);
    expect(textos(respostas([r]), "2027-01-10")).toHaveLength(1);
    expect(textos(respostas([r]), "2027-01-11")).toEqual([]);
  });
  it("aprovou fica 7 dias, pelo dia de Brasília", () => {
    // 02h em UTC do dia 23 ainda é dia 22 em Brasília.
    const r = respostas([resposta({ status: "aprovado", decided_at: "2026-12-23T02:00:00Z" })]);
    expect(textos(r, "2026-12-28")).toEqual(["A cliente aprovou: B1 · Blusa"]);
    expect(textos(r, "2026-12-29")).toEqual([]);
  });
  it("uma linha por molde, com a última resposta; ajuste antes de aprovado", () => {
    expect(
      textos(respostas([resposta({ status: "aprovado", decided_at: "2026-12-27T12:00:00Z" }), resposta({}), resposta({ pattern_id: "t2", status: "aprovado", decided_at: "2026-12-29T12:00:00Z" })])),
    ).toEqual(["A cliente pediu ajuste: B1 · Blusa", "A cliente aprovou: Molde da blusa"]);
  });
  it("molde sem produto abre o molde; arquivado e descartado ficam de fora", () => {
    expect(dia(respostas([resposta({})], [], [])).lines).toMatchObject([{ href: "/painel/org/moldes/t1#aprovacoes" }]);
    expect(textos(respostas([resposta({ patterns: { name: "x", archived_at: "2026-12-01" } })]))).toEqual([]);
    expect(textos(respostas([resposta({})], [], [doMolde({ sketch_board_decision: "descartado" })]))).toEqual([]);
    expect(textos(respostas([resposta({})], [], [doMolde({ collections: { name: "Velha", archived_at: "2026-12-01" } })]))).toEqual([]);
  });
});

describe("saldo das facções", () => {
  const pago = (id: string, contractor_id: string, qtd: number) => lote({ id, contractor_id, status: "concluido", returned_first_qty: qtd });
  it("soma o que se deve; o adiantado a uma não desconta a dívida com outra", () => {
    const lots = [pago("a", "f1", 10), pago("b", "f2", 20)];
    expect(textos({ lots, payments: [{ contractorId: "f1", amountCents: 50000 }] })).toEqual(["Você deve R$ 200,00 a 1 facção"]);
    expect(textos({ lots, payments: [] })).toEqual(["Você deve R$ 300,00 a 2 facções"]);
    expect(textos({ lots: [], payments: [{ contractorId: "f1", amountCents: 50000 }] })).toEqual([]);
  });
  it("o declarado não entra, e quem não vê valores não vê a linha", () => {
    expect(textos({ lots: [lote({})], payments: [] })).toEqual([]);
    expect(textos({ lots: [pago("a", "f1", 10)], payments: null })).toEqual([]);
  });
});

describe("falha de leitura", () => {
  it.each(["lots", "orders", "reservations", "approvals", "products", "milestones", "payments"] as const)("%s que falhou é dita, e o resto continua", (parte) => {
    const { lines, failed } = dia({ milestones: [etapa({})], [parte]: "falhou" });
    expect(failed.length).toBeGreaterThan(0);
    expect(lines).toHaveLength(parte === "milestones" ? 0 : 1);
  });
  it("sem as remessas, o saldo também não aparece", () => {
    expect(dia({ lots: "falhou", payments: [{ contractorId: "f1", amountCents: 1 }] })).toEqual({ lines: [], failed: ["as remessas às facções", "o saldo das facções"] });
  });
});

describe("leitura do banco", () => {
  afterEach(() => vi.restoreAllMocks());
  /** Banco falso: cada tabela devolve o combinado, seja qual for o filtro. */
  function banco(respostas: Record<string, unknown[] | "erro"> = {}) {
    const lidas: string[] = [];
    const answer = (r: unknown[] | "erro") => {
      const fim = r === "erro" ? { data: null, error: { code: "57014" }, count: null } : { data: r, error: null, count: r.length };
      const q: object = new Proxy({}, { get: (_t, k) => (k === "then" ? (ok: (v: unknown) => void) => ok(fim) : () => q) });
      return q;
    };
    const from = (nome: string) => {
      lidas.push(nome);
      return answer(respostas[nome] ?? []);
    };
    // Os valores das remessas vêm da função; o padrão é o de cada remessa falsa.
    const rpc = (nome: string) => {
      lidas.push(nome);
      const lots = respostas.product_subcontract_lots;
      const r = respostas[nome] ?? (Array.isArray(lots) ? (lots as DayLot[]).map((l) => ({ id: l.id, product_id: l.product_id, rate_cents: l.rate_cents })) : []);
      return answer(r);
    };
    return { lidas, db: { from, rpc } as unknown as Parameters<typeof readOwnerDay>[0] };
  }
  const agora = new Date("2026-12-29T15:00:00Z");
  const dono = { role: "owner", access: {} } as const;

  it("no plano sem produção, só aprovações e prazos", async () => {
    const b = banco();
    expect(await readOwnerDay(b.db, "org", dono, "modelista", agora)).toEqual({ lines: [], failed: [] });
    expect(b.lidas.toSorted()).toEqual(["approvals", "milestones", "pattern_versions", "products"]);
  });
  it("sem o acesso a pagamentos, eles não são lidos", async () => {
    const b = banco({ product_subcontract_lots: [lote({ status: "concluido", returned_first_qty: 10 })] });
    expect((await readOwnerDay(b.db, "org", { role: "modelista", access: {} }, "confeccao", agora)).lines).toEqual([]);
    expect(b.lidas).not.toContain("contractor_payments");
    expect((await readOwnerDay(b.db, "org", dono, "confeccao", agora)).lines).toHaveLength(1);
  });
  it("o saldo lido pela função é o mesmo, e a combinar nunca vira R$ 0,00 (Fase 18.5)", async () => {
    const done = [lote({ status: "concluido", returned_first_qty: 40 }), lote({ id: "l2", number: 9, status: "concluido", returned_first_qty: 5 })];
    const values = (second: number | null) => [
      { id: "l1", product_id: "p1", rate_cents: 1000 },
      { id: "l2", product_id: "p1", rate_cents: second },
    ];
    const read = async (second: number | null) => {
      const b = banco({ product_subcontract_lots: done, subcontract_lot_values: values(second) });
      return (await readOwnerDay(b.db, "org", dono, "confeccao", agora)).lines.map((l) => l.text.replace(/\u00a0/g, " "));
    };
    expect(await read(1000)).toEqual(["Você deve R$ 450,00 a 1 facção"]);
    const lines = await read(null);
    expect(lines).toEqual(["Você deve R$ 400,00 a 1 facção", "1 remessa de facção com o valor por peça a combinar"]);
  });

  it("sem os valores, o saldo vira falha e o resto continua", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const late = lote({ due_on: "2026-12-26" });
    for (const values of ["erro" as const, []]) {
      const b = banco({ product_subcontract_lots: [late], subcontract_lot_values: values });
      const { lines, failed } = await readOwnerDay(b.db, "org", dono, "confeccao", agora);
      expect(failed).toEqual(["o saldo das facções"]);
      expect(lines).toHaveLength(1);
    }
  });

  it("erro do banco vira falha na parte dela", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { lines, failed } = await readOwnerDay(banco({ pattern_versions: "erro", milestones: [etapa({})] }).db, "org", dono, "confeccao", agora);
    expect(failed).toEqual(["as respostas das clientes"]);
    expect(lines).toHaveLength(1);
  });
});
