import { describe, expect, it } from "vitest";
import { calcaDoc, documento, saiaCurva, saiaReta } from "./fixtures";
import { applyGrade, copyGradingFrom, copyPointGrading, gradingSource, blockBreakIndex, blockBreakWarning, sizeRange, splitBlocks, linearStep, setBaseSize, setPointGrading, setPointStepGrading, setSizes } from "./grading";
import { pieceAtSize, stepGrading, validatePattern, type PatternDocument, type Piece } from "./pattern";

const peca = (doc: PatternDocument) => doc.pieces[0]!;

/** Desenho de uma parte num tamanho: pontos e alças, para comparar. */
function desenho(piece: Piece, size: string) {
  const p = pieceAtSize(piece, size);
  return { points: p.points, outline: p.outline };
}

describe("linearStep", () => {
  it("reconhece passo regular, ponto parado e gradação irregular", () => {
    const p = saiaReta();
    const sizes = ["P", "M", "G"];
    expect(linearStep(p, "C", sizes, "M")).toEqual({ x: 10, y: 15 });
    expect(linearStep(p, "A", sizes, "M")).toEqual({ x: 0, y: 0 });
    const torto = { ...p, grading: { ...p.grading, C: { P: { x: -10, y: -15 }, G: { x: 12, y: 15 } } } };
    expect(linearStep(torto, "C", sizes, "M")).toBeNull();
  });
});

describe("gradação por ponto", () => {
  it("define o passo do ponto em todos os tamanhos", () => {
    const doc = setPointStepGrading(documento(), "frente", "A", { x: 0, y: -5 });
    expect(peca(doc).grading?.A).toEqual({ P: { x: 0, y: 5 }, G: { x: 0, y: -5 } });
    expect(pieceAtSize(peca(doc), "G").points.A).toEqual({ x: 0, y: -5 });
  });

  it("passo zero tira a gradação do ponto", () => {
    const doc = setPointStepGrading(documento(), "frente", "C", { x: 0, y: 0 });
    expect(peca(doc).grading?.C).toBeUndefined();
  });

  it("edita um tamanho só, e o base não aceita deslocamento", () => {
    const doc = setPointGrading(documento(), "frente", "C", "G", { x: 12, y: 15 });
    expect(peca(doc).grading?.C).toEqual({ P: { x: -10, y: -15 }, G: { x: 12, y: 15 } });
    expect(linearStep(peca(doc), "C", doc.sizes, doc.baseSize)).toBeNull();
    expect(setPointGrading(doc, "frente", "C", "M", { x: 1, y: 1 })).toBe(doc);
    const semG = setPointGrading(doc, "frente", "C", "G", null);
    expect(peca(semG).grading?.C).toEqual({ P: { x: -10, y: -15 } });
  });
});

describe("setSizes", () => {
  it("tamanho novo ganha o passo dos pontos regulares", () => {
    const doc = setSizes(documento(), ["PP", "P", "M", "G", "GG"]);
    expect(doc.sizes).toEqual(["PP", "P", "M", "G", "GG"]);
    expect(peca(doc).grading?.C?.GG).toEqual({ x: 20, y: 30 });
    expect(peca(doc).grading?.C?.PP).toEqual({ x: -20, y: -30 });
    expect(validatePattern(doc)).toEqual([]);
  });

  it("tirar um tamanho apaga a gradação dele, e pontos irregulares guardam os outros", () => {
    const irregular = setPointGrading(documento(), "frente", "C", "G", { x: 12, y: 15 });
    const doc = setSizes(irregular, ["M", "G"]);
    expect(peca(doc).grading?.C).toEqual({ G: { x: 12, y: 15 } });
    expect(peca(doc).grading?.B).toEqual({ G: { x: 10, y: 0 } });
    expect(validatePattern(doc)).toEqual([]);
  });

  it("recusa grade sem o base, vazia ou com repetidos", () => {
    const doc = documento();
    expect(setSizes(doc, ["P", "G"])).toBe(doc);
    expect(setSizes(doc, [])).toBe(doc);
    expect(setSizes(doc, ["M", "M"])).toBe(doc);
    expect(setSizes(doc, ["P", "M", "G"])).toBe(doc);
  });
});

describe("setBaseSize", () => {
  it("trocar o base não muda nenhum tamanho (retas e curvas)", () => {
    for (const piece of [saiaReta(), saiaCurva()]) {
      const antes = documento([piece]);
      const depois = setBaseSize(antes, "G");
      expect(depois.baseSize).toBe("G");
      for (const size of antes.sizes) {
        expect(desenho(peca(depois), size), `${piece.name} ${size}`).toEqual(desenho(peca(antes), size));
      }
      expect(validatePattern(depois)).toEqual([]);
    }
  });

  it("as coordenadas passam a ser as do novo base", () => {
    const doc = setBaseSize(documento(), "G");
    expect(peca(doc).points.C).toEqual({ x: 210, y: 615 });
    expect(peca(doc).grading?.C?.M).toEqual({ x: -10, y: -15 });
    expect(peca(doc).grading?.C?.G).toBeUndefined();
  });

  it("ida e volta devolve o documento original", () => {
    const doc = documento([saiaCurva()]);
    expect(setBaseSize(setBaseSize(doc, "P"), "M")).toEqual(doc);
  });

  it("ignora base fora da grade ou igual ao atual", () => {
    const doc = documento();
    expect(setBaseSize(doc, "GG")).toBe(doc);
    expect(setBaseSize(doc, "M")).toBe(doc);
  });
});

describe("applyGrade", () => {
  it("adota a grade da tabela trocando o base sem mudar os tamanhos existentes", () => {
    const antes = documento([saiaCurva()]);
    const r = applyGrade(antes, ["PP", "P", "M", "G", "GG"], "G");
    expect("doc" in r).toBe(true);
    if (!("doc" in r)) return;
    expect(r.doc.sizes).toEqual(["PP", "P", "M", "G", "GG"]);
    expect(r.doc.baseSize).toBe("G");
    for (const size of antes.sizes) expect(desenho(peca(r.doc), size)).toEqual(desenho(peca(antes), size));
    expect(validatePattern(r.doc)).toEqual([]);
  });

  it("explica quando o base da tabela não existe no molde", () => {
    const r = applyGrade(documento(), ["38", "40", "42"], "40");
    expect(r).toEqual({ error: expect.stringContaining("O molde não tem o tamanho 40") });
    expect(applyGrade(documento(), ["P", "P"], "P")).toEqual({ error: "A tabela não tem uma grade válida." });
  });
});

describe("blockBreakWarning", () => {
  it("não avisa em grade só regular ou só plus size", () => {
    expect(blockBreakWarning(["PP", "P", "M", "G"])).toBeNull();
    expect(blockBreakWarning(["36", "38", "40", "42", "44"])).toBeNull();
    expect(blockBreakWarning(["46", "48", "50", "52"])).toBeNull();
  });

  it("avisa quando a mesma grade cruza da faixa regular para o plus size", () => {
    expect(blockBreakWarning(["PP", "P", "M", "G", "GG", "XG"])).toContain("Quebra de bloco recomendada");
    expect(blockBreakWarning(["36", "38", "40", "42", "44", "46", "48", "50"])).toContain("alométrica");
  });
});


describe("separar em dois blocos (12.10)", () => {
  const GRADE = ["36", "38", "40", "42", "44", "46", "48", "50"];
  function grande(base = "40"): PatternDocument {
    const p = saiaCurva();
    p.grading = {
      B: stepGrading(GRADE, "40", { x: 10, y: 0 }),
      C: stepGrading(GRADE, "40", { x: 12, y: 15 }),
      D: stepGrading(GRADE, "40", { x: 0, y: 15 }),
    };
    const doc: PatternDocument = { ...documento([p]), sizes: [...GRADE], baseSize: "40" };
    return setBaseSize(doc, base);
  }

  it("acha a quebra só quando a grade cruza para o plus", () => {
    expect(blockBreakIndex(GRADE)).toBe(5);
    expect(blockBreakIndex(["PP", "P", "M", "G", "GG", "XG"])).toBe(4);
    expect(blockBreakIndex(["36", "38", "40"])).toBeNull();
    expect(splitBlocks(documento())).toHaveProperty("error");
  });

  it("cada bloco fica com a sua faixa e o base no meio do plus; nenhum tamanho muda", () => {
    const doc = grande();
    const r = splitBlocks(doc);
    if ("error" in r) throw new Error(r.error);
    expect(r.regular.sizes).toEqual(["36", "38", "40", "42", "44"]);
    expect(r.regular.baseSize).toBe("40");
    expect(r.plus.sizes).toEqual(["46", "48", "50"]);
    expect(r.plus.baseSize).toBe("48");
    for (const s of r.regularSizes) expect(desenho(r.regular.pieces[0]!, s)).toEqual(desenho(doc.pieces[0]!, s));
    for (const s of r.plusSizes) expect(desenho(r.plus.pieces[0]!, s)).toEqual(desenho(doc.pieces[0]!, s));
    expect(validatePattern(r.regular)).toEqual([]);
    expect(validatePattern(r.plus)).toEqual([]);
    expect(sizeRange(r.plusSizes)).toBe("46–50");
  });

  it("base que estava no plus: o regular ganha o do meio da faixa dele", () => {
    const r = splitBlocks(grande("48"));
    if ("error" in r) throw new Error(r.error);
    expect(r.regular.baseSize).toBe("40");
    expect(r.plus.baseSize).toBe("48");
  });
});

/** Todos os tamanhos de todas as partes, para comparar dois documentos. */
const grade = (doc: PatternDocument) => doc.sizes.map((s) => doc.pieces.map((p) => desenho(p, s)));

/** Trocar o base para cada tamanho da grade não muda tamanho nenhum. */
function baseNaoMuda(doc: PatternDocument) {
  for (const b of doc.sizes) expect(grade(setBaseSize(doc, b)), `base ${b}`).toEqual(grade(doc));
}

describe("copiar a gradação de um ponto (12.13)", () => {
  const origem = { pieceId: "frente", pointId: "C" };

  it("leva o mesmo ΔX/ΔY para os outros pontos, sem mexer no desenho do base", () => {
    const antes = documento([saiaCurva()]);
    const doc = copyPointGrading(antes, origem, [{ pieceId: "frente", pointId: "A" }, { pieceId: "frente", pointId: "B" }]);
    expect(peca(doc).grading?.A).toEqual(peca(antes).grading?.C);
    expect(peca(doc).grading?.B).toEqual(peca(antes).grading?.C);
    expect(peca(doc).grading?.D).toEqual(peca(antes).grading?.D);
    expect(desenho(peca(doc), "M")).toEqual(desenho(peca(antes), "M"));
    expect(validatePattern(doc)).toEqual([]);
    baseNaoMuda(doc);
  });

  it("espelhado em X troca só o sinal do ΔX, e vale para a gradação irregular", () => {
    const torto = setPointGrading(documento(), "frente", "C", "G", { x: 12, y: 18 });
    const doc = copyPointGrading(torto, origem, [{ pieceId: "frente", pointId: "D" }], "mirrorX");
    expect(peca(doc).grading?.D).toEqual({ P: { x: 10, y: -15 }, G: { x: -12, y: 18 } });
    baseNaoMuda(doc);
  });

  it("de uma parte para outra; ponto parado apaga a gradação do destino", () => {
    const calca = calcaDoc();
    const doc = copyPointGrading(calca, { pieceId: "calca-frente", pointId: "C" }, [{ pieceId: "calca-costas", pointId: "T" }], "mirrorX");
    expect(doc.pieces[1]!.grading?.T).toEqual({ P: { x: 10, y: 0 }, G: { x: -10, y: 0 } });
    expect(doc.pieces[0]).toBe(calca.pieces[0]);
    const zerado = copyPointGrading(calca, { pieceId: "calca-frente", pointId: "A" }, [{ pieceId: "calca-costas", pointId: "T" }]);
    expect(zerado.pieces[1]!.grading?.T).toBeUndefined();
  });

  it("ignora a própria origem e pontos que não existem", () => {
    const doc = documento();
    expect(copyPointGrading(doc, origem, [origem, { pieceId: "frente", pointId: "Z" }, { pieceId: "nada", pointId: "A" }])).toBe(doc);
    expect(copyPointGrading(doc, { pieceId: "frente", pointId: "Z" }, [{ pieceId: "frente", pointId: "A" }])).toBe(doc);
  });
});

describe("copiar a gradação de outro molde (12.13)", () => {
  const plano = (doc: PatternDocument, de: PatternDocument, pairs?: Record<string, string | null>) => {
    const r = copyGradingFrom(doc, gradingSource(de), pairs);
    if ("error" in r) throw new Error(r.error);
    return r;
  };
  const semGradacao = (doc: PatternDocument): PatternDocument => ({
    ...doc,
    pieces: doc.pieces.map((p) => {
      const q = { ...p };
      delete q.grading;
      return q;
    }),
  });

  it("do próprio molde não muda nada; num molde sem gradação, refaz a grade inteira", () => {
    const calca = calcaDoc();
    expect(plano(calca, calca).doc).toBe(calca);
    const r = plano(semGradacao(calca), calca);
    expect(r.doc).toEqual(calca);
    expect(r.pieces.map((p) => p.sourceId)).toEqual(["calca-frente", "calca-costas"]);
    expect(r.pieces[0]!.changed).toEqual(["B", "C", "F", "G", "E"]);
    expect(r.unusedSources).toEqual([]);
  });

  it("o base e a ordem de trocar o base da origem não mudam o resultado, e o destino segue com a regra do base", () => {
    const destino = semGradacao(documento([saiaCurva()]));
    const origem = setPointGrading(documento(), "frente", "C", "G", { x: 12, y: 18 }); // irregular
    const esperado = plano(destino, origem).doc;
    for (const b of origem.sizes) expect(grade(plano(destino, setBaseSize(origem, b)).doc)).toEqual(grade(esperado));
    expect(desenho(peca(esperado), "M")).toEqual(desenho(peca(destino), "M"));
    expect(validatePattern(esperado)).toEqual([]);
    baseNaoMuda(esperado);
  });

  it("casa pelo ponto dentro da parte e diz o que ficou de fora", () => {
    const outra: Piece = { ...saiaReta(), id: "x1", name: " FRÉNTE ", points: { ...saiaReta().points, K: { x: 1, y: 1 } } };
    delete (outra.points as Record<string, unknown>).D;
    const costas: Piece = { ...saiaReta(), id: "costas", name: "Costas" };
    const doc = semGradacao(documento([saiaReta(), costas]));
    const r = plano(doc, documento([outra, { ...saiaReta(), id: "bolso", name: "Bolso" }]));
    expect(r.pieces[0]).toEqual({ pieceId: "frente", sourceId: "x1", matched: ["A", "B", "C"], changed: ["B", "C"], unmatched: ["D"], missing: ["K"] });
    expect(r.pieces[1]).toMatchObject({ pieceId: "costas", sourceId: null, unmatched: ["A", "B", "C", "D"] });
    expect(r.doc.pieces[1]).toBe(doc.pieces[1]);
    expect(r.unusedSources).toEqual(["bolso"]);
  });

  it("a parte da origem pode ser trocada ou tirada; id automático e nome repetido não casam sozinhos", () => {
    const doc = semGradacao(documento([{ ...saiaReta(), id: "parte1", name: "Saia A" }]));
    const de = documento([{ ...saiaReta(), id: "parte1", name: "Manga" }]);
    expect(plano(doc, de).pieces[0]!.sourceId).toBeNull();
    expect(plano(doc, de, { parte1: "parte1" }).pieces[0]!.changed).toEqual(["B", "C", "D"]);
    const repetidas = documento([{ ...saiaReta(), id: "a", name: "Saia A" }, { ...saiaReta(), id: "b", name: "Saia A" }]);
    expect(plano(doc, repetidas).pieces[0]!.sourceId).toBeNull();
    const saia = semGradacao(documento());
    expect(plano(saia, documento(), { frente: null }).doc).toBe(saia);
  });

  it("base diferente: reconta os deslocamentos a partir do base deste molde", () => {
    const destino = setBaseSize(semGradacao(documento()), "P");
    expect(peca(plano(destino, documento()).doc).grading?.C).toEqual({ M: { x: 10, y: 15 }, G: { x: 20, y: 30 } });
  });

  it("tamanho que a origem não tem: segue o passo regular; no irregular, fica como estava", () => {
    const cinco = setSizes(semGradacao(documento()), ["PP", "P", "M", "G", "GG"]);
    const regular = plano(cinco, documento());
    expect(peca(regular.doc).grading?.C).toEqual(stepGrading(["PP", "P", "M", "G", "GG"], "M", { x: 10, y: 15 }));
    expect(regular.extrapolated).toEqual(["PP", "GG"]);
    expect(regular.kept).toEqual([]);

    const comGG = setPointGrading(cinco, "frente", "C", "GG", { x: 33, y: 0 });
    const r = plano(comGG, setPointGrading(documento(), "frente", "C", "G", { x: 12, y: 18 }));
    expect(peca(r.doc).grading?.C).toEqual({ P: { x: -10, y: -15 }, G: { x: 12, y: 18 }, GG: { x: 33, y: 0 } });
    expect(r.kept).toEqual(["PP", "GG"]);
    baseNaoMuda(r.doc);
  });

  it("pula tamanhos do meio sem mudar o passo (36, 40, 44 a partir de 36 a 40)", () => {
    const origem: PatternDocument = { ...documento([{ ...saiaReta(), grading: { C: stepGrading(["36", "38", "40"], "38", { x: 5, y: 0 }) } }]), sizes: ["36", "38", "40"], baseSize: "38" };
    const destino: PatternDocument = { ...semGradacao(documento()), sizes: ["36", "40", "44"], baseSize: "40" };
    expect(peca(plano(destino, origem).doc).grading?.C).toEqual({ "36": { x: -10, y: 0 }, "44": { x: 10, y: 0 } });
  });

  it("recusa grade sem o base deste molde ou só com ele em comum", () => {
    const numerica: PatternDocument = { ...semGradacao(documento()), sizes: ["38", "40"], baseSize: "40" };
    expect(copyGradingFrom(numerica, gradingSource(documento()))).toEqual({ error: expect.stringContaining("não tem o tamanho 40") });
    const soM: PatternDocument = { ...semGradacao(documento()), sizes: ["M", "XG"] };
    expect(copyGradingFrom(soM, gradingSource(documento()))).toEqual({ error: expect.stringContaining("só têm em comum") });
  });
});
