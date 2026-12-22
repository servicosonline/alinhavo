import { describe, expect, it } from "vitest";
import { edgeNames } from "./edge-names";
import { segmentPolyline } from "./finishes";
import { documento, moletomDoc, saiaReta } from "./fixtures";
import { garmentMeasurements } from "./garment-measurements";
import { segmentLengths, validatePattern, type PatternDocument, type Piece } from "./pattern";
import { addSeam } from "./seams";
import { garmentAtSize, pairCopy, PAIR_SUFFIX } from "./unfold";

/** O molde com o capuz desenhado nas duas metades, sem cortar par (o jeito de antes). */
function capuzSeparado(): PatternDocument {
  const doc = moletomDoc();
  const esquerda = doc.pieces[2]!;
  const direita: Piece = { ...esquerda, id: "capuz-d", name: "Capuz direito", placement: { ...esquerda.placement!, side: "direita" } };
  delete esquerda.cutPair;
  delete direita.cutPair;
  doc.pieces.push(direita);
  doc.seams = doc.seams.map((s) => (s.a.piece === "capuz" && s.b.piece === "capuz" ? { ...s, b: { ...s.b, piece: "capuz-d" } } : s));
  return doc;
}

describe("capuz em par no decote cortado na dobra", () => {
  it("o molde de teste é válido e a base do capuz mede o mesmo que o decote", () => {
    const doc = moletomDoc();
    expect(validatePattern(doc)).toEqual([]);
    const g = garmentAtSize(doc, "M");
    const len = (e: { piece: string; segment: number }) => segmentLengths(g.pieces.find((p) => p.id === e.piece)!)[e.segment]!;
    for (const s of g.seams) expect(Math.abs(len(s.a) - len(s.b))).toBeLessThan(0.5);
  });

  it("a cópia veste o outro lado; na manga, só o braço troca", () => {
    const capuz = moletomDoc().pieces[2]!;
    expect(pairCopy(capuz).piece.placement).toEqual({ side: "direita", anchor: "ombro", offset: 330 });
    expect(pairCopy({ ...capuz, placement: { ...capuz.placement!, side: "direita" } }).piece.placement?.side).toBe("esquerda");
    const manga: Piece = { ...saiaReta(), cutPair: true, placement: { side: "esquerda", anchor: "ombro", offset: 0, arm: "esquerda" } };
    expect(pairCopy(manga).piece.placement).toEqual({ side: "esquerda", anchor: "ombro", offset: 0, arm: "direita" });
    const frente: Piece = { ...saiaReta(), cutPair: true, placement: { side: "frente", anchor: "ombro", offset: 0 } };
    expect(pairCopy(frente).piece.placement?.side).toBe("frente");
  });

  it.each(["esquerda", "direita"] as const)("desenhado no lado %s: cada metade do capuz costura no meio decote do seu lado, no sentido certo", (side) => {
    const doc = moletomDoc();
    // Desenhado para o lado direito, o capuz é o espelho: usa a própria cópia do par como parte do molde.
    if (side === "direita") {
      const { piece, origin } = pairCopy(doc.pieces[2]!);
      doc.pieces[2] = { ...piece, id: "capuz", name: "Capuz", cutPair: true };
      const at = (segment: number) => origin.findIndex((o) => o.segment === segment);
      const flip = { same: "opposite", opposite: "same" } as const;
      doc.seams = doc.seams.map((s) => {
        if (s.a.piece !== "capuz") return s;
        const a = { ...s.a, segment: at(s.a.segment) };
        return s.b.piece === "capuz" ? { ...s, a, b: a } : { ...s, a, direction: flip[s.direction] };
      });
    }
    const g = garmentAtSize(doc, "M");
    const ids = g.seams.map((s) => s.id);
    expect(ids.filter((id) => id.startsWith("decote")).sort()).toEqual(["decote-costas", "decote-costas~par", "decote-frente", "decote-frente~par"]);
    expect(ids.filter((id) => id.startsWith("nuca") || id.startsWith("alto"))).toHaveLength(2);

    // Vista de fora, a direita de quem olha a frente é a esquerda do corpo; nas costas, ao contrário.
    const centerX = 0;
    for (const s of g.seams.filter((x) => x.id.startsWith("decote"))) {
      const body = g.pieces.find((p) => p.id === s.b.piece)!;
      const hood = g.pieces.find((p) => p.id === s.a.piece)!;
      const line = segmentPolyline(body, s.b.segment);
      const right = line[Math.floor(line.length / 2)]!.x > centerX;
      expect(s.b.piece === "frente" ? right : !right).toBe(hood.placement?.side === "esquerda");
      // O sentido: a ponta do capuz no meio do corpo (rosto ou nuca) encontra o centro do decote, não o ombro.
      const edge = segmentPolyline(hood, s.a.segment);
      const xs = Object.values(hood.points).map((p) => p.x);
      const outer = (x: number) => Math.min(Math.abs(x - Math.min(...xs)), Math.abs(x - Math.max(...xs)));
      const hoodStartsAtCenter = outer(edge[0]!.x) < outer(edge.at(-1)!.x);
      const bodyStartsAtCenter = Math.abs(line[0]!.x) < Math.abs(line.at(-1)!.x);
      expect(hoodStartsAtCenter === bodyStartsAtCenter).toBe(s.direction === "same");
    }
  });

  it("par na frente ou nas costas, sem membro, continua costurando só a parte desenhada", () => {
    const corpo: Piece = { ...saiaReta(), id: "corpo", fold: 3, placement: { side: "costas", anchor: "ombro", offset: 0 } };
    const frente: Piece = { ...saiaReta(), id: "frente", cutPair: true, placement: { side: "frente", anchor: "ombro", offset: 0 } };
    const g = garmentAtSize(addSeam(documento([corpo, frente]), { piece: "frente", segment: 1 }, { piece: "corpo", segment: 1 }, "same").doc, "M");
    expect(g.seams.map((s) => [s.a.piece, s.b.piece])).toEqual([["frente", "corpo"]]);
    expect(g.pieces.some((p) => p.id === "frente" + PAIR_SUFFIX)).toBe(true);
  });
});

describe("nomes das bordas do capuz", () => {
  const capuz = ["alto do capuz", "nuca", "base do capuz, trecho 1 de 2", "base do capuz, trecho 2 de 2", "abertura do rosto"];

  it("em par: alto, nuca, base e abertura do rosto; no corpo, o decote continua decote", () => {
    const names = edgeNames(moletomDoc());
    expect([...names.capuz!].sort()).toEqual([...capuz].sort());
    expect([names.capuz![0], names.capuz![1], names.capuz![4]]).toEqual(["alto do capuz", "nuca", "abertura do rosto"]);
    expect(names.frente).toEqual(["decote", "ombro", "cava", "lateral", "barra", "centro da frente (dobra)"]);
    expect(names.costas).toEqual(["decote", "ombro", "cava", "lateral", "barra", "centro das costas (dobra)"]);
  });

  it("com as duas metades desenhadas, os mesmos nomes", () => {
    const names = edgeNames(capuzSeparado());
    expect(names.capuz![1]).toBe("nuca");
    expect(names.capuz![4]).toBe("abertura do rosto");
  });

  it("com a vista costurada na abertura do rosto, os nomes ficam", () => {
    const doc = moletomDoc();
    doc.pieces.push({ ...saiaReta(), id: "vista", name: "Vista", internal: true });
    doc.seams.push({ id: "vista", a: { piece: "capuz", segment: 4 }, b: { piece: "vista", segment: 1 }, direction: "same" });
    const names = edgeNames(doc);
    expect(names.capuz![4]).toBe("abertura do rosto");
    expect(names.capuz![1]).toBe("nuca");
    expect(names.frente![0]).toBe("decote");
  });

  it("o capuz não mexe na tabela da peça pronta", () => {
    const com = moletomDoc();
    const sem = { ...com, pieces: com.pieces.slice(0, 2), seams: com.seams.slice(0, 2) };
    expect(garmentMeasurements(com, "M")).toEqual(garmentMeasurements(sem, "M"));
    expect(garmentMeasurements(com, "M").values.decote).toBeCloseTo(2 * (151.7 + 94.5), 0);
  });

  it("gola em par e lateral de blusa em recortes não são capuz", () => {
    const gola = moletomDoc();
    const g = gola.pieces[2]!;
    gola.pieces[2] = { ...g, points: Object.fromEntries(Object.entries(g.points).map(([k, p]) => [k, { x: p.x, y: p.y * 0.2 }])) };
    expect(edgeNames(gola).capuz!.join()).not.toMatch(/capuz|rosto|nuca/);

    // Recorte lateral em par: em pé, costurado na frente e nas costas pelas bordas do comprido.
    const lado: Piece = { ...saiaReta(), id: "lado", name: "Lado", cutPair: true, placement: { side: "esquerda", anchor: "ombro", offset: 0 } };
    const sem = moletomDoc();
    const doc = {
      ...sem,
      pieces: [...sem.pieces.slice(0, 2), lado],
      seams: [sem.seams[0]!, { ...sem.seams[1]!, a: { piece: "lado", segment: 1 } }, { id: "x", a: { piece: "lado", segment: 3 }, b: { piece: "frente", segment: 3 }, direction: "same" as const }],
    };
    expect(edgeNames(doc).lado!.join()).not.toMatch(/capuz|rosto|nuca/);
  });
});
