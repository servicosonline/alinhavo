import { describe, expect, it } from "vitest";
import { splitSegment } from "./edit";
import { calcaDoc, documento, saiaReta } from "./fixtures";
import {
  acrossSeam,
  addAntiTwistNotches,
  notchPairIssues,
  pairNotchAcrossSeam,
  realignNotchPair,
  unlinkNotch,
} from "./notch-pairs";
import { addNotch, removeNotch, updateNotch } from "./notches-darts";
import { pieceAtSize, validatePattern, type PatternDocument } from "./pattern";
import { addSeam, seamIssuesAcrossSizes, seamLengths, setSeamEase, setSeamTolerance } from "./seams";
import { segmentPolyline } from "./finishes";

/** Saia com frente e costas iguais, laterais costuradas no sentido pedido. */
function saia(direction: "opposite" | "same"): PatternDocument {
  const costas = { ...saiaReta(), id: "costas", name: "Costas" };
  return addSeam(documento([saiaReta(), costas]), { piece: "frente", segment: 1 }, { piece: "costas", segment: 1 }, direction).doc;
}

const notch = (doc: PatternDocument, piece: string, id: string) => doc.pieces.find((p) => p.id === piece)!.notches!.find((n) => n.id === id)!;

describe("embebimento e tolerância por costura", () => {
  it("a diferença que é embebimento combinado não vira aviso; o que passa da tolerância vira", () => {
    // Frente 600 mm, costas 612 mm na lateral (a costas embebe 12 mm).
    let doc = saia("opposite");
    const costas = doc.pieces[1]!;
    doc = { ...doc, pieces: [doc.pieces[0]!, { ...costas, points: { ...costas.points, C: { x: 200, y: 612 } } }] };
    expect(seamIssuesAcrossSizes(doc)).toHaveLength(1);
    const len = seamLengths(doc).get("costura1")!;
    expect(len.diff).toBeCloseTo(-12, 6);

    // O lado b (costas) é o maior: embebimento negativo.
    const eased = setSeamEase(doc, "costura1", -12);
    expect(eased.seams[0]!.ease).toBe(-12);
    expect(seamIssuesAcrossSizes(eased)).toEqual([]);
    expect(seamLengths(eased).get("costura1")!.off).toBeCloseTo(0, 6);
    expect(validatePattern(eased)).toEqual([]);

    // Embebimento com o sinal trocado dobra a diferença.
    expect(seamIssuesAcrossSizes(setSeamEase(doc, "costura1", 12))).toHaveLength(1);

    // 11 mm de embebimento: sobra 1 mm, passa dos 0,5 mm padrão e cabe em 1 mm.
    const short = setSeamEase(doc, "costura1", -11);
    expect(seamIssuesAcrossSizes(short)[0]!.bySize.M!.off).toBeCloseTo(-1, 6);
    expect(seamIssuesAcrossSizes(setSeamTolerance(short, "costura1", 1))).toEqual([]);
  });

  it("zero tira o embebimento; a tolerância padrão não fica gravada; valores fora da faixa são recusados", () => {
    const doc = saia("opposite");
    const eased = setSeamEase(doc, "costura1", 15);
    expect(setSeamEase(eased, "costura1", 0).seams[0]!.ease).toBeUndefined();
    expect(setSeamEase(doc, "costura1", 101)).toBe(doc);
    expect(setSeamEase(doc, "costura1", Number.NaN)).toBe(doc);
    expect(setSeamEase(doc, "nada", 5)).toBe(doc);

    const tol = setSeamTolerance(doc, "costura1", 2);
    expect(tol.seams[0]!.tolerance).toBe(2);
    expect(setSeamTolerance(tol, "costura1", 0.5).seams[0]!.tolerance).toBeUndefined();
    expect(setSeamTolerance(tol, "costura1", null).seams[0]!.tolerance).toBeUndefined();
    expect(setSeamTolerance(doc, "costura1", -1)).toBe(doc);
    expect(setSeamTolerance(doc, "costura1", 21)).toBe(doc);
  });

  it("vale em todos os tamanhos: a gradação que muda a diferença acusa o tamanho", () => {
    // Costas com a lateral 12 mm maior no M e crescendo 2 mm por tamanho a mais que a frente.
    let doc = saia("opposite");
    const costas = doc.pieces[1]!;
    doc = {
      ...doc,
      pieces: [
        doc.pieces[0]!,
        { ...costas, points: { ...costas.points, C: { x: 200, y: 612 } }, grading: { ...costas.grading, C: { P: { x: -10, y: -17 }, G: { x: 10, y: 17 } } } },
      ],
    };
    const issues = seamIssuesAcrossSizes(setSeamEase(doc, "costura1", -12));
    expect(Object.keys(issues[0]!.bySize).sort()).toEqual(["G", "P"]);
  });
});

describe("pique repetido do outro lado da costura", () => {
  it("em costura oposta o t vira 1 − t; em costura igual fica t; os dois ficam ligados", () => {
    for (const direction of ["opposite", "same"] as const) {
      const base = addNotch(saia(direction), "frente", { segment: 1, t: 0.3, count: 2, label: "quadril" });
      const r = pairNotchAcrossSeam(base.doc, "frente", base.notchId!);
      expect(r.error).toBeUndefined();
      expect(r.partner).toEqual({ piece: "costas", notch: "N1" });
      const other = notch(r.doc, "costas", "N1");
      expect(other.t).toBeCloseTo(direction === "opposite" ? 0.7 : 0.3, 9);
      expect(other).toMatchObject({ segment: 1, count: 2, label: "quadril", pairOf: { piece: "frente", notch: "N1" } });
      expect(notch(r.doc, "frente", "N1").pairOf).toEqual({ piece: "costas", notch: "N1" });
      expect(validatePattern(r.doc)).toEqual([]);
      expect(notchPairIssues(r.doc)).toEqual([]);
    }
  });

  it("o par cai no mesmo ponto da costura costurada: as duas pontas do pique se encontram", () => {
    // Costura oposta: começo de um com fim do outro. A distância do pique ao começo
    // de um lado é a distância ao fim do outro, nos três tamanhos.
    const base = addNotch(saia("opposite"), "frente", { segment: 1, t: 0.25 });
    const doc = pairNotchAcrossSeam(base.doc, "frente", "N1").doc;
    for (const size of doc.sizes) {
      const f = seamLengths(doc, size).get("costura1")!;
      expect(0.25 * f.a).toBeCloseTo((1 - notch(doc, "costas", "N1").t) * f.b, 6);
    }
  });

  it("com embebimento o par fica na mesma fração: o embebimento se divide por igual", () => {
    let doc = saia("same");
    const costas = doc.pieces[1]!;
    doc = { ...doc, pieces: [doc.pieces[0]!, { ...costas, points: { ...costas.points, C: { x: 200, y: 620 } } }] };
    doc = setSeamEase(doc, "costura1", -20);
    const base = addNotch(doc, "frente", { segment: 1, t: 0.5 });
    const r = pairNotchAcrossSeam(base.doc, "frente", "N1");
    const len = seamLengths(r.doc).get("costura1")!;
    // Até o pique: 300 mm de um lado, 310 do outro (metade dos 20 mm de embebimento).
    expect(0.5 * len.a).toBeCloseTo(300, 6);
    expect(notch(r.doc, "costas", "N1").t * len.b).toBeCloseTo(310, 6);
  });

  it("aproveita um pique solto que já está no lugar, em vez de criar outro", () => {
    let doc = addNotch(saia("opposite"), "frente", { segment: 1, t: 0.3 }).doc;
    doc = addNotch(doc, "costas", { segment: 1, t: 0.701, label: "já estava" }).doc;
    const r = pairNotchAcrossSeam(doc, "frente", "N1");
    expect(r.doc.pieces[1]!.notches).toHaveLength(1);
    expect(notch(r.doc, "costas", "N1")).toMatchObject({ t: 0.7, label: "já estava", pairOf: { piece: "frente", notch: "N1" } });
  });

  it("recusa segmento sem costura e costura com o próprio par (gancho)", () => {
    const solto = addNotch(documento(), "frente", { segment: 1, t: 0.5 });
    expect(pairNotchAcrossSeam(solto.doc, "frente", "N1").error).toMatch(/não está costurado/);
    const gancho = addNotch(calcaDoc(), "calca-frente", { segment: 5, t: 0.5 });
    expect(pairNotchAcrossSeam(gancho.doc, "calca-frente", "N1").error).toMatch(/próprio par/);
    expect(acrossSeam(calcaDoc(), { piece: "calca-frente", segment: 5, t: 0.5 })).toBeNull();
  });

  it("mover um lado desencontra o par (aviso em mm); realinhar devolve; o vínculo sobrevive à edição", () => {
    const base = addNotch(saia("opposite"), "frente", { segment: 1, t: 0.3 });
    let doc = pairNotchAcrossSeam(base.doc, "frente", "N1").doc;
    doc = updateNotch(doc, "frente", "N1", { t: 0.31, label: "quadril" });
    expect(notch(doc, "frente", "N1").pairOf).toEqual({ piece: "costas", notch: "N1" });
    const issues = notchPairIssues(doc);
    expect(issues).toHaveLength(1);
    // 1% de 615 mm (o maior tamanho, G: 600 + 15).
    expect(issues[0]).toMatchObject({ kind: "desencontrado", mm: 6.2, toleranceMm: 0.5 });
    // A tolerância da costura também vale para o pique.
    expect(notchPairIssues(setSeamTolerance(doc, "costura1", 7))).toEqual([]);
    const fixed = realignNotchPair(doc, "frente", "N1");
    expect(notch(fixed, "costas", "N1").t).toBeCloseTo(0.69, 9);
    expect(notchPairIssues(fixed)).toEqual([]);
  });

  it("apagar um lado tira o vínculo do outro; desligar solta os dois; segmento dividido vira aviso", () => {
    const base = addNotch(saia("opposite"), "frente", { segment: 1, t: 0.3 });
    const doc = pairNotchAcrossSeam(base.doc, "frente", "N1").doc;
    const removed = removeNotch(doc, "frente", "N1");
    expect(notch(removed, "costas", "N1").pairOf).toBeUndefined();
    expect(notchPairIssues(removed)).toEqual([]);

    const unlinked = unlinkNotch(doc, "costas", "N1");
    expect(notch(unlinked, "frente", "N1").pairOf).toBeUndefined();
    expect(notch(unlinked, "costas", "N1").pairOf).toBeUndefined();

    // Dividir a lateral da frente desfaz a costura e o pique de lá: o das costas fica com o vínculo quebrado.
    const split = splitSegment(doc, "frente", 1).doc;
    expect(validatePattern(split)).toEqual([]);
    expect(notchPairIssues(split)).toEqual([expect.objectContaining({ piece: "costas", notch: "N1", kind: "sumiu" })]);
  });

  it("desfazer a costura deixa o par 'fora' da costura", () => {
    const base = addNotch(saia("opposite"), "frente", { segment: 1, t: 0.3 });
    const doc = pairNotchAcrossSeam(base.doc, "frente", "N1").doc;
    const unsewn = { ...doc, seams: [] };
    expect(notchPairIssues(unsewn)).toEqual([expect.objectContaining({ kind: "fora" })]);
  });
});

describe("piques antitorção da perna", () => {
  const heightOf = (doc: PatternDocument, pieceId: string, id: string) => {
    const piece = pieceAtSize(doc.pieces.find((p) => p.id === pieceId)!, doc.baseSize);
    const n = notch(doc, pieceId, id);
    const poly = segmentPolyline(piece, n.segment);
    let total = 0;
    const lens = [0];
    for (let i = 1; i < poly.length; i++) lens.push((total += Math.hypot(poly[i]!.x - poly[i - 1]!.x, poly[i]!.y - poly[i - 1]!.y)));
    const d = n.t * total;
    let i = 1;
    while (i < poly.length - 1 && lens[i]! < d) i++;
    const f = (d - lens[i - 1]!) / (lens[i]! - lens[i - 1]!);
    return poly[i - 1]!.y + f * (poly[i]!.y - poly[i - 1]!.y);
  };

  it("divide os piques entre a lateral e a entreperna e repete cada um do outro lado", () => {
    const r = addAntiTwistNotches(calcaDoc(), "calca-frente");
    expect(r.error).toBeUndefined();
    expect(r.warnings).toEqual([]);
    expect(r.added).toBe(5);
    expect(r.paired).toBe(5);
    const front = r.doc.pieces[0]!.notches!;
    // Lateral = segmentos 1 e 2; entreperna = 4.
    expect(front.map((n) => [n.label, n.segment])).toEqual([
      ["quadril", 1],
      ["gancho", 2],
      ["joelho", 2],
      ["joelho", 4],
      ["barra", 4],
    ]);
    // Alturas: gancho na altura da ponta do gancho (E, y 281), joelho igual nas duas bordas.
    expect(heightOf(r.doc, "calca-frente", front[1]!.id)).toBeCloseTo(281, 0);
    expect(heightOf(r.doc, "calca-frente", front[2]!.id)).toBeCloseTo(heightOf(r.doc, "calca-frente", front[3]!.id), 0);
    expect(heightOf(r.doc, "calca-frente", front[4]!.id)).toBeCloseTo(880, 0);
    // Cada um tem o par nas costas, na costura certa.
    const back = r.doc.pieces[1]!.notches!;
    expect(back).toHaveLength(5);
    for (const n of front) {
      const other = notch(r.doc, "calca-costas", n.pairOf!.notch);
      expect(other.pairOf).toEqual({ piece: "calca-frente", notch: n.id });
      expect(other.label).toBe(n.label);
    }
    expect(back.map((n) => n.segment).sort()).toEqual([2, 2, 4, 4, 5]);
    expect(notchPairIssues(r.doc)).toEqual([]);
    expect(validatePattern(r.doc)).toEqual([]);
  });

  it("rodar de novo não duplica nada", () => {
    const once = addAntiTwistNotches(calcaDoc(), "calca-frente").doc;
    const twice = addAntiTwistNotches(once, "calca-frente");
    expect(twice.added).toBe(0);
    expect(twice.paired).toBe(0);
    expect(twice.doc).toEqual(once);
    // Pelas costas também: os piques já estão lá, ligados.
    expect(addAntiTwistNotches(once, "calca-costas").added).toBe(0);
  });

  it("perna curta fica sem joelho; parte que não é perna é recusada; sem costura avisa", () => {
    // Short: a barra sobe para y = 450 (perna de ~17 cm).
    const doc = calcaDoc();
    const cut = (p: PatternDocument["pieces"][number], keys: string[]) => ({
      ...p,
      points: Object.fromEntries(Object.entries(p.points).map(([k, v]) => [k, keys.includes(k) ? { x: v.x, y: 450 } : v])),
    });
    const short = { ...doc, pieces: [cut(doc.pieces[0]!, ["F", "G"]), cut(doc.pieces[1]!, ["U", "V"])] };
    const r = addAntiTwistNotches(short, "calca-frente");
    expect(r.doc.pieces[0]!.notches!.map((n) => n.label)).toEqual(["quadril", "gancho", "barra"]);
    expect(r.warnings.join(" ")).toMatch(/joelho/);

    expect(addAntiTwistNotches(documento(), "frente").error).toMatch(/perna da calça/);

    const semEntreperna = { ...doc, seams: doc.seams.filter((s) => s.id !== "costura3") };
    // Sem a costura da entreperna ela perde o nome: a parte não é reconhecida como perna.
    expect(addAntiTwistNotches(semEntreperna, "calca-frente").error).toMatch(/entreperna/);
  });
});
