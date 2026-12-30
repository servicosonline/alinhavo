/**
 * Moldes vestidos nas imagens da página inicial (ver `gerar.mjs`). O conjunto de moletom só existe aqui: não é
 * um exemplo do app. Medidas em mm, tamanho M da tabela de demonstração (busto 88 cm).
 */
import { emptyDocument, segmentLengths, stepGrading, validatePattern, type PatternDocument, type Piece, type Point } from "../../packages/geometry/src/index";
import { exampleOutfit, examplePants } from "../../apps/web/src/lib/examples";

const SIZES = ["P", "M", "G"];
const g = (x: number, y = 0) => stepGrading(SIZES, "M", { x, y });
const line = (to: string) => ({ kind: "line" as const, to });

const BODY = { half: 262, armhole: 222, hem: 426, shoulder: { x: 168, y: 36 }, neck: 82 };
const RIB = 62;
const MANGA = { half: 205, hem: 122, cuff: 98, length: 450 };
/** Quanto o elástico recolhe a cintura da calça, por parte. Sem ele, no moletom, a calça escorrega do quadril. */
const ELASTICO = 34;

function corpo(front: boolean): Piece {
  const neck = front ? 88 : 24;
  const { half, armhole, hem, shoulder } = BODY;
  return {
    id: front ? "moletom-frente" : "moletom-costas",
    name: front ? "Moletom frente" : "Moletom costas",
    points: { N: { x: 0, y: neck }, S1: { x: BODY.neck, y: 0 }, S2: shoulder, A: { x: half, y: armhole }, L: { x: half, y: hem }, C: { x: 0, y: hem } },
    start: "N",
    outline: [
      { kind: "cubic", c1: { x: 48, y: neck }, c2: { x: BODY.neck, y: neck * 0.45 }, to: "S1" }, // 0 decote
      line("S2"), // 1 ombro
      { kind: "cubic", c1: { x: shoulder.x, y: 125 }, c2: { x: 212, y: armhole }, to: "A" }, // 2 cava
      line("L"), // 3 lateral
      line("C"), // 4 barra
      line("N"), // 5 dobra
    ],
    grading: { S2: g(5), A: g(10), L: g(10) },
    seamAllowance: 10,
    seamAllowanceByEdge: { 5: 0 },
    grainline: { from: { x: 70, y: 130 }, to: { x: 70, y: 370 } },
    fold: 5,
    placement: { side: front ? "frente" : "costas", anchor: "ombro", offset: 0 },
  };
}

/** Faixa na dobra (barra ou gola): 0 alto, 1 lateral, 2 baixo, 3 dobra. */
function faixa(id: string, name: string, front: boolean, top: number, bottom: number, height: number, offset: number, step: number): Piece {
  return {
    id,
    name,
    points: { T: { x: 0, y: 0 }, R: { x: top, y: 0 }, B: { x: bottom, y: height }, C: { x: 0, y: height } },
    start: "T",
    outline: [line("R"), line("B"), line("C"), line("T")],
    grading: { R: g(step), B: g(step) },
    seamAllowance: 10,
    seamAllowanceByEdge: { 3: 0 },
    fold: 3,
    placement: { side: front ? "frente" : "costas", anchor: "ombro", offset },
  };
}

/** O punho sai na própria manga: em parte solta, a faixa de 6 cm virava para cima ao costurar. */
function manga(cava: number): Piece {
  const { half, hem, cuff, length } = MANGA;
  const cap = (y: number): Piece => ({
    id: "moletom-manga",
    name: "Manga",
    points: {
      T: { x: 0, y: 0 },
      B1: { x: half, y },
      C1: { x: hem, y: length },
      K1: { x: cuff, y: length + 10 },
      P1: { x: cuff - 4, y: length + RIB },
      P2: { x: 4 - cuff, y: length + RIB },
      K2: { x: -cuff, y: length + 10 },
      C2: { x: -hem, y: length },
      B2: { x: -half, y },
    },
    start: "T",
    outline: [
      { kind: "cubic", c1: { x: 80, y: 0 }, c2: { x: 160, y: y * 0.7 }, to: "B1" }, // 0 cabeça de trás
      line("C1"), // 1 costura de baixo
      line("K1"), // 2 franzido
      line("P1"), // 3 punho
      line("P2"), // 4 boca
      line("K2"),
      line("C2"),
      line("B2"),
      { kind: "cubic", c1: { x: -160, y: y * 0.7 }, c2: { x: -80, y: 0 }, to: "T" }, // 8 cabeça da frente
    ],
    grading: { B1: g(1.5, 2), B2: g(-1.5, 2), C1: g(3), K1: g(3), P1: g(3), P2: g(-3), K2: g(-3), C2: g(-3) },
    seamAllowance: 10,
    grainline: { from: { x: 0, y: 60 }, to: { x: 0, y: 410 } },
    cutPair: true,
    placement: { side: "esquerda", anchor: "ombro", offset: 0, arm: "esquerda" },
  });
  // Altura da cabeça em que cada metade mede o mesmo que a cava.
  let [lo, hi] = [0, 200];
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (segmentLengths(cap(mid))[0]! < cava) lo = mid;
    else hi = mid;
  }
  return cap(Math.round(hi * 10) / 10);
}

export function moletom(): PatternDocument {
  const doc = emptyDocument(SIZES, "M");
  const [frente, costas] = [corpo(true), corpo(false)];
  const decote = (p: Piece) => segmentLengths(p)[0]!;
  const gola = (front: boolean, p: Piece) => {
    const w = Math.round(decote(p) * 0.93);
    return faixa(front ? "gola-frente" : "gola-costas", front ? "Gola frente" : "Gola costas", front, Math.round(w * 0.88), w, 24, 22, 0);
  };
  const barra = (front: boolean) =>
    faixa(front ? "barra-frente" : "barra-costas", front ? "Barra frente" : "Barra costas", front, 205, 192, RIB, -(BODY.hem + 2), 10);
  // A calça de exemplo, abaixo do blusão na mesa. Um molde só: por cima da calça no look, a manga longa
  // começa afastada demais do braço e o punho fecha fora dele.
  const calca = examplePants();
  for (const [id, cintura, dx, barra] of [["calca-frente", "B", -ELASTICO, ["F", "G"]], ["calca-costas", "P", ELASTICO, ["U", "V"]]] as const) {
    const { points } = calca.pieces.find((p) => p.id === id)!;
    points[cintura]!.x += dx;
    for (const p of barra) points[p]!.y -= 45; // mais curta, para não embolar no pé
  }
  doc.pieces = [frente, costas, manga(segmentLengths(frente)[2]!), barra(true), barra(false), gola(true, frente), gola(false, costas), ...calca.pieces];
  let n = 0;
  const seam = (a: string, sa: number, b: string, sb: number, direction: "same" | "opposite") => {
    const len = (id: string, s: number) => segmentLengths(doc.pieces.find((p) => p.id === id)!)[s]!;
    const ease = Math.round((len(a, sa) - len(b, sb)) * 10) / 10;
    return { id: `costura${++n}`, a: { piece: a, segment: sa }, b: { piece: b, segment: sb }, direction, tolerance: 5, ...(Math.abs(ease) > 0.5 ? { ease } : {}) };
  };
  doc.seams = [
    seam("moletom-frente", 1, "moletom-costas", 1, "same"),
    seam("moletom-frente", 3, "moletom-costas", 3, "same"),
    seam("moletom-manga", 1, "moletom-manga", 7, "opposite"),
    seam("moletom-manga", 2, "moletom-manga", 6, "opposite"),
    seam("moletom-manga", 3, "moletom-manga", 5, "opposite"),
    seam("moletom-manga", 0, "moletom-costas", 2, "same"),
    seam("moletom-manga", 8, "moletom-frente", 2, "opposite"),
    seam("barra-frente", 1, "barra-costas", 1, "same"),
    seam("moletom-frente", 4, "barra-frente", 0, "opposite"),
    seam("moletom-costas", 4, "barra-costas", 0, "opposite"),
    seam("gola-frente", 1, "gola-costas", 1, "same"),
    seam("moletom-frente", 0, "gola-frente", 2, "opposite"),
    seam("moletom-costas", 0, "gola-costas", 2, "opposite"),
    ...calca.seams.map((s) => ({ ...s, id: `calca-${s.id}` })),
  ];
  return doc;
}

export function moldes(): Record<"jeans" | "moletom", PatternDocument> {
  const docs = { jeans: exampleOutfit(), moletom: moletom() };
  for (const [nome, doc] of Object.entries(docs)) {
    const problemas = validatePattern(doc);
    if (problemas.length) throw new Error(`${nome}: ${JSON.stringify(problemas)}`);
  }
  return docs;
}
