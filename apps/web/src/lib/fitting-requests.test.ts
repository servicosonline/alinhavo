import { describe, expect, it } from "vitest";
import { FITTING_REQUEST_MAX_PHOTOS, fittingItemText, fittingMeasure, groupFittingItems, openItemsText, readFittingRequest } from "./fitting-requests";
import { FITTING_MAX_PHOTOS } from "./fittings";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

it("aceita as mesmas fotos que o diário de provas", () => {
  expect(FITTING_REQUEST_MAX_PHOTOS).toBe(FITTING_MAX_PHOTOS);
});

describe("texto do ajuste", () => {
  const text = (o: Partial<Parameters<typeof fittingItemText>[0]>) => {
    const item = { region: "quadril", side: "ambos", label: null, action: "soltar", mm: 20, ...o } as Parameters<typeof fittingItemText>[0];
    return fittingItemText({ ...item, measure: item.mm === null ? null : (o.measure ?? fittingMeasure(item.action, item.side!)) });
  };

  it("diz do que é o centímetro", () => {
    expect(text({})).toBe("Quadril, frente e costas: soltar 2 cm na volta");
    expect(text({ region: "coxa", action: "apertar", mm: 15 })).toBe("Coxa, frente e costas: apertar 1,5 cm na volta de uma perna");
    expect(text({ region: "punho" })).toBe("Punho, frente e costas: soltar 2 cm na volta de uma manga");
    expect(text({ side: "costas" })).toBe("Quadril, costas: soltar 2 cm no total das costas");
    expect(text({ region: "barra", action: "encurtar", mm: 5 })).toBe("Barra, frente e costas: encurtar 0,5 cm na borda");
  });

  it("sem medida, outro e o pedido da Prova 3D", () => {
    expect(text({ mm: null })).toBe("Quadril, frente e costas: soltar, sem medida");
    expect(text({ region: "outro", side: "frente", action: "outro", mm: null })).toBe("Outro lugar, frente: outro ajuste, sem medida");
    expect(text({ action: "outro" })).toBe("Quadril, frente e costas: outro ajuste 2 cm");
    expect(text({ region: null, side: null, label: "Calça frente · barra", measure: "borda" })).toBe(
      "Calça frente · barra: soltar 2 cm em cada borda",
    );
  });

  it("quantos em aberto", () => {
    expect([openItemsText(0), openItemsText(1), openItemsText(3)]).toEqual(["", "1 ajuste em aberto", "3 ajustes em aberto"]);
  });
});

describe("leitura do formulário", () => {
  const read = (items: unknown, checks: unknown = [], opts?: Parameters<typeof readFittingRequest>[1]) => {
    const fd = new FormData();
    fd.set("items", JSON.stringify(items));
    fd.set("checks", JSON.stringify(checks));
    return readFittingRequest(fd, opts);
  };
  const item = { region: "quadril", action: "soltar", cm: "2" };

  it("lê o ajuste completo e completa o lado", () => {
    expect(read([item])).toEqual({ items: [{ region: "quadril", side: "ambos", action: "soltar", mm: 20 }], checks: [] });
    expect(read([{ ...item, side: "costas", cm: " 1,5 ", note: "  repuxa ", photo: "f.webp", x: 0.25, y: 1 }], [], { photos: ["f.webp"] })).toEqual({
      items: [{ region: "quadril", side: "costas", action: "soltar", mm: 15, note: "repuxa", photo: "f.webp", x: 0.25, y: 1 }],
      checks: [],
    });
  });

  it("sem ajuste nenhum e sem saber quanto também valem", () => {
    expect(readFittingRequest(new FormData())).toEqual({ items: [], checks: [] });
    expect(read([{ ...item, cm: "" }])).toEqual({ items: [{ region: "quadril", side: "ambos", action: "soltar" }], checks: [] });
  });

  it.each([
    ["sem o lugar", { action: "soltar" }, /onde é/],
    ["sem a ação", { region: "quadril" }, /Quadril: escolha o que fazer/],
    ["valor negativo", { ...item, cm: "-2" }, /maior que zero/],
    ["valor zero", { ...item, cm: "0" }, /maior que zero/],
    ["valor ilegível", { ...item, cm: "dois" }, /digite o valor/],
    ["valor acima de 50 cm", { ...item, cm: "51" }, /até 50/],
    ["outro sem recado", { ...item, action: "outro", note: "  " }, /escreva o recado/],
    ["lugar outro sem recado", { ...item, region: "outro" }, /escreva o recado/],
    ["recado comprido", { ...item, note: "a".repeat(301) }, /até 300/],
    ["foto de fora", { ...item, photo: "outra.webp" }, /fotos desta prova/],
    ["ponto sem foto", { ...item, x: 0.5, y: 0.5 }, /formato inválido/],
    ["lado desconhecido", { ...item, side: "dentro" }, /formato inválido/],
    ["anterior que não foi conferido", { ...item, previous: A }, /formato inválido/],
  ])("recusa: %s", (_, raw, message) => {
    expect(read([raw])).toEqual({ error: expect.stringMatching(message) });
  });

  it("recusa ponto pela metade, JSON quebrado e ajuste demais", () => {
    expect(read([{ ...item, photo: "f.webp", x: 0.5 }], [], { photos: ["f.webp"] })).toHaveProperty("error");
    const fd = new FormData();
    fd.set("items", "[{");
    expect(readFittingRequest(fd)).toHaveProperty("error");
    expect(read({ a: 1 })).toHaveProperty("error");
    expect(read([null])).toHaveProperty("error");
    expect(read(Array(31).fill(item))).toEqual({ error: "Mande até 30 ajustes por vez." });
  });

  it("cada 'Ainda não' pede um ajuste novo que o repita", () => {
    const checks = [{ item: A, result: "ainda_nao" }, { item: B, result: "resolveu" }];
    expect(read([item], checks)).toEqual({ error: expect.stringMatching(/Ainda não/) });
    expect(read([{ ...item, previous: A }], checks)).toMatchObject({ items: [{ previous: A }], checks });
    expect(read([{ ...item, previous: B }, { ...item, previous: A }], checks)).toHaveProperty("error");
    expect(read([], [checks[1], checks[1]])).toHaveProperty("error");
  });

  it("a prova descartada confere, mas não manda ajuste", () => {
    const checks = [{ item: A, result: "ainda_nao" }];
    expect(read([], checks, { discarded: true })).toEqual({ items: [], checks });
    expect(read([item], [], { discarded: true })).toEqual({ error: expect.stringMatching(/descartada/) });
  });
});

describe("agrupamento", () => {
  it("separa pelo que falta fazer, o envio mais novo primeiro e na ordem anotada", () => {
    const requests = [
      { id: "velho", created_at: "2026-12-30T10:00:00+00:00" },
      { id: "novo", created_at: "2026-12-31T10:00:00+00:00" },
    ];
    const item = (request_id: string, position: number, status: string, check_result: string | null = null) =>
      ({ request_id, position, status, check_result }) as Parameters<typeof groupFittingItems>[1][number];
    const g = groupFittingItems(requests, [
      item("velho", 2, "aberto"),
      item("velho", 1, "aberto"),
      item("novo", 1, "aberto"),
      item("velho", 3, "feito"),
      item("velho", 4, "feito", "resolveu"),
      item("novo", 2, "nao_feito"),
      item("novo", 3, "cancelado"),
      item("novo", 4, "encerrado_no_lacre"),
      item("sumiu", 1, "aberto"),
    ]);
    const ids = (list: typeof g.open) => list.map((x) => [x.request.id, x.items.map((i) => i.position)]);
    expect(ids(g.open)).toEqual([["novo", [1]], ["velho", [1, 2]]]);
    expect(ids(g.toCheck)).toEqual([["velho", [3]]]);
    expect(ids(g.closed)).toEqual([["novo", [2, 3, 4]], ["velho", [4]]]);
  });
});
