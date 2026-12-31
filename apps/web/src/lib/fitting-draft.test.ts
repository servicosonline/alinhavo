import { describe, expect, it } from "vitest";
import { examplePants, exampleTee } from "./examples";
import { answerCheck, blankDraft, blankItem, chosenBlock, fittingFormData, readFittingDraft, reconcileChecks, regionsFor, repeatItem, writeFittingDraft, type FittingDraft, type FittingPatternBlock } from "./fitting-draft";
import { pruneDrafts } from "./editor/draft";

function store(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
    key: (i) => [...map.keys()][i] ?? null,
    clear: () => map.clear(),
    get length() {
      return map.size;
    },
  };
}

const block: FittingPatternBlock = {
  patternId: "regular",
  label: "Bloco regular",
  currentVersion: 6,
  baseSize: "M",
  sizes: ["P", "M", "G"],
  regions: [],
  shrunk: [6],
};
const plus: FittingPatternBlock = { ...block, patternId: "plus", label: "Bloco plus", currentVersion: 2, baseSize: "GG", sizes: ["GG", "XG"], shrunk: [] };

const typed = (): FittingDraft => ({
  ...blankDraft("envio"),
  note: "Barra torta",
  items: [{ ...blankItem("a", "foto1"), region: "quadril" as const, action: "soltar" as const, cm: "2", x: 0.4, y: 0.6 }],
});

describe("rascunho da prova", () => {
  it("volta depois de recarregar, sem as fotos, e avisa", () => {
    const s = store();
    writeFittingDraft("u", "p", { ...typed(), hadPhotos: true }, s);
    const read = readFittingDraft("u", "p", [], s)!;
    expect(read.photosLost).toBe(true);
    expect(read.draft.note).toBe("Barra torta");
    expect(read.draft.id).toBe("envio");
    expect(read.draft.items[0]).toMatchObject({ region: "quadril", action: "soltar", cm: "2", photo: null, x: null, y: null });
    expect(readFittingDraft("outra", "p", [], s)).toBeNull();
  });

  it("sai se a prova dele já foi registrada (só a resposta se perdeu)", () => {
    const s = store();
    writeFittingDraft("u", "p", typed(), s);
    expect(readFittingDraft("u", "p", ["envio"], s)).toBeNull();
    expect(s.length).toBe(0);
  });

  it("não guarda formulário em branco, e a limpeza do editor não o apaga", () => {
    const s = store();
    writeFittingDraft("u", "p", blankDraft("x"), s);
    expect(s.length).toBe(0);
    writeFittingDraft("u", "p", typed(), s);
    pruneDrafts(Date.now() + 10 ** 12, s);
    expect(s.length).toBe(1);
  });
});

describe("formulário da prova", () => {
  it("abre no tamanho-base e na versão atual; o tamanho diz o bloco", () => {
    expect(chosenBlock([block, plus], { size: null, version: null })).toMatchObject({ size: "M", version: 6, shrunk: true });
    expect(chosenBlock([block, plus], { size: "XG", version: null })).toMatchObject({ block: { patternId: "plus" }, version: 2 });
    expect(chosenBlock([block], { size: "M", version: 4 })).toMatchObject({ version: 4, shrunk: false });
    expect(chosenBlock([], { size: null, version: null })).toBeNull();
  });

  it("prova descartada e piloto lacrada não mandam ajustes; cartão em branco fica de fora", () => {
    const items = (over: Partial<FittingDraft>, sealed = false) =>
      JSON.parse(String(fittingFormData({ ...typed(), ...over }, { blocks: [block], paths: new Map(), sealed }).get("items"))) as unknown[];
    expect(items({})).toHaveLength(1);
    expect(items({ result: "descartar" })).toHaveLength(0);
    expect(items({}, true)).toHaveLength(0);
    expect(items({ items: [blankItem("b", "foto1")] })).toHaveLength(0);
  });

  it("oferece primeiro as regiões que combinam com o molde", () => {
    const pants = regionsFor(examplePants());
    expect(pants).toEqual(expect.arrayContaining(["gancho", "coxa", "boca", "cintura"]));
    expect(pants).not.toContain("decote");
    const shirt = regionsFor(exampleTee());
    expect(shirt).toEqual(expect.arrayContaining(["ombro", "cava", "manga", "punho"]));
    expect(shirt).not.toContain("gancho");
  });
});

describe("conferência no rascunho (Fase 21.4)", () => {
  const done = { id: "antigo", text: "Quadril, frente e costas: soltar 2 cm na volta", note: null, fittingId: "f1", version: 2 };
  const hips = { ...done, region: "quadril" as const, side: "ambos" as const, action: "soltar" as const, mm: 20 };

  it("'Ainda não' abre um ajuste preenchido e ligado; mudar a resposta o tira", () => {
    const asked = answerCheck(blankDraft("x"), hips, "ainda_nao", "n");
    expect(asked.items).toEqual([expect.objectContaining({ region: "quadril", side: "ambos", action: "soltar", cm: "2", previous: "antigo" })]);
    expect(answerCheck(asked, hips, "ainda_nao", "outro").items).toHaveLength(1);
    expect(answerCheck(asked, hips, "resolveu", "n")).toMatchObject({ items: [], checks: { antigo: "resolveu" } });
    expect(answerCheck(asked, hips, null, "n")).toMatchObject({ items: [], checks: {} });
  });

  it("o da Prova 3D não copia os centímetros: o texto vai no recado", () => {
    const item = repeatItem("n", { ...hips, region: null, side: null, text: "Frente · barra: soltar 2 cm em cada borda" });
    expect(item).toMatchObject({ region: "", cm: "", note: "Frente · barra: soltar 2 cm em cada borda", previous: "antigo" });
  });

  it("volta depois de recarregar, com a resposta e o ajuste ligado", () => {
    const s = store();
    writeFittingDraft("u", "p", answerCheck(blankDraft("x"), hips, "resolveu", "n"), s);
    expect(readFittingDraft("u", "p", [], s)!.draft.checks).toEqual({ antigo: "resolveu" });
    writeFittingDraft("u", "p", answerCheck(blankDraft("x"), hips, "ainda_nao", "n"), s);
    expect(readFittingDraft("u", "p", [], s)!.draft.items[0]!.previous).toBe("antigo");
  });

  it("outra pessoa já conferiu: a resposta sai e o ajuste anotado vira um ajuste comum", () => {
    const asked = answerCheck(blankDraft("x"), hips, "ainda_nao", "n");
    expect(reconcileChecks(asked, null).draft).toBe(asked);
    expect(reconcileChecks(asked, new Set(["antigo"]))).toMatchObject({ stale: 0 });
    const { draft, stale } = reconcileChecks(asked, new Set());
    expect(stale).toBe(1);
    expect(draft.checks).toEqual({});
    expect(draft.items[0]!.previous).toBeNull();
  });

  it("com o lacre só vai 'Resolveu'; descartada manda as respostas sem ajuste", () => {
    const draft = { ...answerCheck(blankDraft("x"), hips, "ainda_nao", "n"), checks: { antigo: "ainda_nao" as const, outro: "resolveu" as const } };
    const sent = (d: FittingDraft, sealed: boolean) => {
      const fd = fittingFormData(d, { blocks: [block], paths: new Map(), sealed });
      return { checks: JSON.parse(String(fd.get("checks"))) as { item: string }[], items: JSON.parse(String(fd.get("items"))) as unknown[] };
    };
    expect(sent(draft, false).checks).toHaveLength(2);
    expect(sent(draft, false).items).toHaveLength(1);
    expect(sent(draft, true)).toEqual({ checks: [{ item: "outro", result: "resolveu" }], items: [] });
    expect(sent({ ...draft, result: "descartar" }, true).checks).toHaveLength(2);
  });
});
