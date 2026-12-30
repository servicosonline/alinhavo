import { describe, expect, it } from "vitest";
import { examplePants, exampleTee } from "./examples";
import { blankDraft, blankItem, chosenBlock, fittingFormData, readFittingDraft, regionsFor, writeFittingDraft, type FittingDraft, type FittingPatternBlock } from "./fitting-draft";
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
