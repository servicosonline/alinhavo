import {
  addAntiTwistNotches,
  addSeam,
  cutPiece,
  cubicPoint,
  distance,
  duplicatePiece,
  emptyDocument,
  segmentLengths,
  setInternal,
  splitContour,
  stepGrading,
  translatePiece,
  type ContourPosition,
  type PatternDocument,
  type Piece,
  type Point,
  type Seam,
} from "@alinhavo/geometry";
import { samplePattern } from "./sample-pattern";

/**
 * Moldes de exemplo, para começar um molde novo e para a demonstração.
 * Medidas em mm, grade P, M, G (base M). No M vestem a tabela de
 * demonstração (busto 88, cintura 72, quadril 90 cm) e o corpo padrão da
 * Prova; cada tamanho anda 1 cm por quarto (4 cm na volta), como a tabela.
 *
 * Desenho visto pelo lado de fora: na frente esquerda da calça o centro fica
 * à esquerda; nas costas esquerda, à direita (de trás, a esquerda do corpo
 * fica à esquerda de quem olha). Ver packages/cloth/src/test-garments.ts.
 */

export type ExampleId = "saia" | "calca" | "calca-completa" | "conjunto" | "blusa" | "vestido" | "short" | "camiseta" | "blusa-manga" | "manga";

export const EXAMPLES: { id: ExampleId; name: string; description: string }[] = [
  { id: "saia", name: "Saia-base", description: "Frente e costas na dobra, laterais costuradas." },
  { id: "calca", name: "Calça", description: "Frente e costas em par, gancho, entrepernas e laterais." },
  { id: "calca-completa", name: "Calça completa", description: "A calça com cós anatômico, bolso faca, vista e pertingal, pronta para a ficha." },
  { id: "conjunto", name: "Conjunto calça + top", description: "A calça e um top de alças, para provar juntos." },
  { id: "blusa", name: "Blusa sem manga", description: "Frente e costas na dobra, ombro e lateral costurados, cava sem manga." },
  { id: "vestido", name: "Vestido sem manga", description: "Corpo da blusa até o joelho, marcando a cintura e abrindo no quadril." },
  { id: "short", name: "Short", description: "A calça cortada acima do joelho: frente e costas em par, gancho e entrepernas." },
  { id: "camiseta", name: "Camiseta", description: "Corpo da blusa com manga curta em par, costurada na cava (prove em malha)." },
  { id: "blusa-manga", name: "Blusa com manga longa", description: "Corpo da blusa com manga longa até o punho, em par." },
  { id: "manga", name: "Manga base", description: "Manga longa sozinha, em par, para costurar na cava de outro molde." },
];

const SIZES = ["P", "M", "G"];
const g = (x: number, y = 0) => stepGrading(SIZES, "M", { x, y });
const line = (to: string) => ({ kind: "line" as const, to });

function calcaFrente(): Piece {
  return {
    id: "calca-frente",
    name: "Calça frente",
    points: {
      A: { x: 0, y: 0 }, // centro da frente na cintura
      B: { x: 190, y: 0 }, // lateral na cintura
      C: { x: 245, y: 197 }, // lateral no quadril
      F: { x: 200, y: 980 }, // lateral na barra
      G: { x: 5, y: 980 }, // entrepernas na barra
      E: { x: -42, y: 281 }, // ponta do gancho
    },
    start: "A",
    outline: [
      line("B"), // 0 cintura
      { kind: "cubic", c1: { x: 222, y: 40 }, c2: { x: 245, y: 120 }, to: "C" }, // 1 lateral do quadril
      line("F"), // 2 lateral da perna
      line("G"), // 3 barra
      line("E"), // 4 entrepernas
      { kind: "cubic", c1: { x: -5, y: 270 }, c2: { x: 0, y: 220 }, to: "A" }, // 5 gancho
    ],
    grading: { B: g(10), C: g(10), F: g(5), G: g(-5), E: g(-3) },
    seamAllowance: 10,
    seamAllowanceByEdge: { 3: 30 },
    grainline: { from: { x: 100, y: 330 }, to: { x: 100, y: 900 } },
    cutPair: true,
    placement: { side: "frente", anchor: "cintura", offset: 0, leg: "esquerda" },
  };
}

function calcaCostas(): Piece {
  return {
    id: "calca-costas",
    name: "Calça costas",
    points: {
      P: { x: 0, y: 0 }, // lateral na cintura
      Q: { x: 205, y: -15 }, // centro das costas na cintura
      S: { x: 312, y: 282 }, // ponta do gancho
      V: { x: 252, y: 980 }, // entrepernas na barra
      U: { x: 37, y: 980 }, // lateral na barra
      T: { x: -40, y: 199.5 }, // lateral no quadril
    },
    start: "P",
    outline: [
      line("Q"), // 0 cintura
      { kind: "cubic", c1: { x: 220, y: 150 }, c2: { x: 245, y: 280 }, to: "S" }, // 1 gancho
      line("V"), // 2 entrepernas
      line("U"), // 3 barra
      line("T"), // 4 lateral da perna
      { kind: "cubic", c1: { x: -44, y: 120 }, c2: { x: -34, y: 40 }, to: "P" }, // 5 lateral do quadril
    ],
    grading: { P: g(-10), T: g(-10), U: g(-5), V: g(5), S: g(3) },
    seamAllowance: 10,
    seamAllowanceByEdge: { 3: 30 },
    grainline: { from: { x: 145, y: 340 }, to: { x: 145, y: 900 } },
    cutPair: true,
    placement: { side: "costas", anchor: "cintura", offset: 0, leg: "esquerda" },
  };
}

const CALCA_SEAMS: Seam[] = [
  { id: "costura1", a: { piece: "calca-frente", segment: 1 }, b: { piece: "calca-costas", segment: 5 }, direction: "opposite" },
  { id: "costura2", a: { piece: "calca-frente", segment: 2 }, b: { piece: "calca-costas", segment: 4 }, direction: "opposite" },
  { id: "costura3", a: { piece: "calca-frente", segment: 4 }, b: { piece: "calca-costas", segment: 2 }, direction: "opposite" },
  { id: "costura4", a: { piece: "calca-frente", segment: 5 }, b: { piece: "calca-frente", segment: 5 }, direction: "same" },
  { id: "costura5", a: { piece: "calca-costas", segment: 1 }, b: { piece: "calca-costas", segment: 1 }, direction: "same" },
];

/** Top de alças, frente e costas na dobra (centro em u = 0, metade à direita). */
function topPart(front: boolean): Piece {
  const neck = front ? 150 : 60; // profundidade do decote
  const dx = front ? 0 : 380; // costas ao lado da frente na mesa
  const p = (x: number, y: number) => ({ x: x + dx, y });
  return {
    id: front ? "top-frente" : "top-costas",
    name: front ? "Top frente" : "Top costas",
    points: { N: p(0, neck), S1: p(85, 0), S2: p(125, 0), A: p(235, 175), H: p(225, 400), C: p(0, 400) },
    start: "N",
    outline: [
      { kind: "cubic", c1: p(50, neck), c2: p(85, neck * 0.4), to: "S1" }, // 0 decote
      line("S2"), // 1 ponta da alça
      { kind: "cubic", c1: p(130, 110), c2: p(200, 175), to: "A" }, // 2 cava
      line("H"), // 3 lateral
      line("C"), // 4 barra
      line("N"), // 5 dobra
    ],
    grading: { A: g(10), H: g(10) },
    seamAllowance: 10,
    seamAllowanceByEdge: { 4: 20, 5: 0 },
    grainline: { from: p(60, 200), to: p(60, 360) },
    fold: 5,
    placement: { side: front ? "frente" : "costas", anchor: "ombro", offset: 0 },
  };
}

const TOP_SEAMS: Seam[] = [
  { id: "costura6", a: { piece: "top-frente", segment: 1 }, b: { piece: "top-costas", segment: 1 }, direction: "same" },
  { id: "costura7", a: { piece: "top-frente", segment: 3 }, b: { piece: "top-costas", segment: 3 }, direction: "same" },
];

/**
 * Corpo de cima com ombro e cava (blusa e vestido sem manga), frente e costas
 * na dobra. No M, o alto do ombro (y = 0) fica no pescoço do corpo padrão;
 * busto ~200 mm abaixo, cintura ~360, quadril ~560. Frente e costas só mudam
 * no decote, então ombro e lateral têm o mesmo comprimento.
 *
 * Contorno: 0 decote, 1 ombro, 2 cava, 3… lateral (da cava para baixo), barra, dobra.
 */
function bodicePart(opts: { front: boolean; prefix: string; name: string; side: { to: Point; c1?: Point; c2?: Point }[]; hemY: number; hemAllowance: number }): Piece {
  const { front, prefix, name, side, hemY, hemAllowance } = opts;
  const neck = front ? 110 : 30; // profundidade do decote
  const dx = front ? 0 : 380; // costas ao lado da frente na mesa
  const p = (q: Point) => ({ x: q.x + dx, y: q.y });
  const points: Record<string, Point> = { N: p({ x: 0, y: neck }), S1: p({ x: 85, y: 0 }), S2: p({ x: 150, y: 25 }), A: p({ x: 232, y: 200 }) };
  const grading: NonNullable<Piece["grading"]> = { S2: g(5), A: g(10) };
  const sideSegs: Piece["outline"] = side.map((s, i) => {
    const id = `L${i + 1}`;
    points[id] = p(s.to);
    grading[id] = g(10);
    return s.c1 && s.c2 ? { kind: "cubic" as const, c1: p(s.c1), c2: p(s.c2), to: id } : line(id);
  });
  points.C = p({ x: 0, y: hemY });
  const hem = 3 + side.length;
  return {
    id: `${prefix}-${front ? "frente" : "costas"}`,
    name: `${name} ${front ? "frente" : "costas"}`,
    points,
    start: "N",
    outline: [
      { kind: "cubic", c1: p({ x: 50, y: neck }), c2: p({ x: 85, y: neck * 0.4 }), to: "S1" }, // 0 decote
      line("S2"), // 1 ombro
      { kind: "cubic", c1: p({ x: 150, y: 110 }), c2: p({ x: 190, y: 200 }), to: "A" }, // 2 cava
      ...sideSegs, // 3… lateral
      line("C"), // barra
      line("N"), // dobra
    ],
    grading,
    seamAllowance: 10,
    seamAllowanceByEdge: { [hem]: hemAllowance, [hem + 1]: 0 },
    grainline: { from: p({ x: 70, y: 220 }), to: p({ x: 70, y: hemY - 60 }) },
    fold: hem + 1,
    placement: { side: front ? "frente" : "costas", anchor: "ombro", offset: 0 },
  };
}

/** Ombro e cada trecho da lateral, frente com costas (as duas partes na dobra). */
function bodiceSeams(prefix: string, sideCount: number): Seam[] {
  return [1, ...Array.from({ length: sideCount }, (_, i) => 3 + i)].map((segment, i) => ({
    id: `costura${i + 1}`,
    a: { piece: `${prefix}-frente`, segment },
    b: { piece: `${prefix}-costas`, segment },
    direction: "same" as const,
  }));
}

/** Blusa sem manga até o quadril, abrindo um pouco na barra. */
export function exampleBlouse(): PatternDocument {
  const doc = emptyDocument(SIZES, "M");
  const side = [{ to: { x: 252, y: 640 } }];
  doc.pieces = [true, false].map((front) => bodicePart({ front, prefix: "blusa", name: "Blusa", side, hemY: 640, hemAllowance: 20 }));
  doc.seams = bodiceSeams("blusa", side.length);
  return doc;
}

/** Vestido sem manga: o corpo da blusa marcando a cintura, abrindo no quadril, até o joelho. */
export function exampleDress(): PatternDocument {
  const doc = emptyDocument(SIZES, "M");
  const side = [
    { to: { x: 205, y: 363 } }, // cintura
    { to: { x: 245, y: 563 }, c1: { x: 215, y: 430 }, c2: { x: 240, y: 500 } }, // quadril
    { to: { x: 300, y: 950 } }, // barra
  ];
  doc.pieces = [true, false].map((front) => bodicePart({ front, prefix: "vestido", name: "Vestido", side, hemY: 950, hemAllowance: 30 }));
  doc.seams = bodiceSeams("vestido", side.length);
  return doc;
}

/**
 * Short: a calça de exemplo cortada uns 15 cm abaixo do gancho. A lateral e a
 * entreperna de frente e costas são cortadas na mesma fração do comprimento
 * (e a gradação dos pontos novos, interpolada), então as costuras continuam
 * com os dois lados iguais em todos os tamanhos.
 */
export function exampleShorts(): PatternDocument {
  const frente = calcaFrente();
  const costas = calcaCostas();
  const cut = (piece: Piece, id: string, from: string, to: string, f: number, step: number) => {
    const a = piece.points[from]!;
    const b = piece.points[to]!;
    piece.points[id] = { x: Math.round((a.x + (b.x - a.x) * f) * 10) / 10, y: Math.round((a.y + (b.y - a.y) * f) * 10) / 10 };
    piece.grading = { ...piece.grading, [id]: g(step) };
  };
  const side = 0.2976; // lateral: do quadril até a barra da calça
  const inseam = 0.2132; // entreperna: do gancho até a barra da calça
  // Frente: C → F (lateral), E → G (entreperna, percorrida de G para E).
  cut(frente, "F", "C", "F", side, 8.5);
  cut(frente, "G", "E", "G", inseam, -3.4);
  // Costas: T → U (lateral, percorrida de U para T), S → V (entreperna).
  cut(costas, "U", "T", "U", side, -8.5);
  cut(costas, "V", "S", "V", inseam, 3.4);
  for (const piece of [frente, costas]) {
    piece.id = piece.id.replace("calca", "short");
    piece.name = piece.name.replace("Calça", "Short");
    piece.grainline = { from: { x: piece.grainline!.from.x, y: 260 }, to: { x: piece.grainline!.from.x, y: 400 } };
  }
  const doc = emptyDocument(SIZES, "M");
  doc.pieces = [frente, shiftPiece(costas, 420, 0)];
  doc.seams = CALCA_SEAMS.map((s) => ({
    ...s,
    a: { ...s.a, piece: s.a.piece.replace("calca", "short") },
    b: { ...s.b, piece: s.b.piece.replace("calca", "short") },
  }));
  return doc;
}

/**
 * Manga em par no braço esquerdo (a cópia veste o direito), centro em u = 0.
 * Vista de fora, u > 0 vai para as costas. Cada metade da cabeça mede o mesmo
 * que a cava do corpo (`bodicePart`) em todos os tamanhos (a gradação do
 * ponto da axila foi achada para isso).
 * Contorno: 0 cabeça de trás, 1 lateral de trás, 2 barra, 3 lateral da frente, 4 cabeça da frente.
 */
function sleevePart(prefix: string, long: boolean, dx = 0): Piece {
  const hem = long ? { x: 96, y: 580 } : { x: 165, y: 220 };
  const p = (x: number, y: number) => ({ x: x + dx, y });
  return {
    id: `${prefix}-manga`,
    name: long ? "Manga longa" : "Manga curta",
    points: { T: p(0, 0), B1: p(175, 95), C1: p(hem.x, hem.y), C2: p(-hem.x, hem.y), B2: p(-175, 95) },
    start: "T",
    outline: [
      { kind: "cubic", c1: p(74, 0), c2: p(142, 46), to: "B1" }, // 0 cabeça de trás
      line("C1"), // 1 lateral de trás
      line("C2"), // 2 barra
      line("B2"), // 3 lateral da frente
      { kind: "cubic", c1: p(-142, 46), c2: p(-74, 0), to: "T" }, // 4 cabeça da frente
    ],
    grading: { B1: g(1.5, 2), B2: g(-1.5, 2), C1: g(3), C2: g(-3) },
    seamAllowance: 10,
    seamAllowanceByEdge: { 2: 20 },
    grainline: { from: p(0, 60), to: p(0, hem.y - 40) },
    cutPair: true,
    placement: { side: "esquerda", anchor: "ombro", offset: 0, arm: "esquerda" },
  };
}

/** Lateral da manga e, com o corpo, as duas metades da cabeça nas cavas de frente e costas. */
function sleeveSeams(prefix: string, first: number, body?: string): Seam[] {
  const manga = `${prefix}-manga`;
  const seams: Seam[] = [{ id: `costura${first}`, a: { piece: manga, segment: 1 }, b: { piece: manga, segment: 3 }, direction: "opposite" }];
  if (body) {
    seams.push(
      { id: `costura${first + 1}`, a: { piece: manga, segment: 0 }, b: { piece: `${body}-costas`, segment: 2 }, direction: "same" },
      { id: `costura${first + 2}`, a: { piece: manga, segment: 4 }, b: { piece: `${body}-frente`, segment: 2 }, direction: "opposite" },
    );
  }
  return seams;
}

/** Corpo da blusa (até o quadril) com a manga curta ou longa. */
function sleevedTop(prefix: string, name: string, long: boolean): PatternDocument {
  const doc = emptyDocument(SIZES, "M");
  const side = [{ to: { x: 252, y: 640 } }];
  doc.pieces = [
    ...[true, false].map((front) => bodicePart({ front, prefix, name, side, hemY: 640, hemAllowance: 20 })),
    sleevePart(prefix, long, 900),
  ];
  const body = bodiceSeams(prefix, side.length);
  doc.seams = [...body, ...sleeveSeams(prefix, body.length + 1, prefix)];
  return doc;
}

/** Camiseta: o corpo da blusa e a manga curta. */
export function exampleTee(): PatternDocument {
  return sleevedTop("camiseta", "Camiseta", false);
}

/** Blusa com manga longa até o punho. */
export function exampleLongSleeveBlouse(): PatternDocument {
  return sleevedTop("blusa-manga", "Blusa", true);
}

/** Manga longa sozinha (base para costurar na cava de outro molde). */
export function exampleSleeve(): PatternDocument {
  const doc = emptyDocument(SIZES, "M");
  doc.pieces = [sleevePart("base", true)];
  doc.seams = sleeveSeams("base", 1);
  return doc;
}

/** Desloca a parte na mesa (pontos, alças e fio), sem mudar a forma. */
function shiftPiece(piece: Piece, dx: number, dy: number): Piece {
  const mv = (p: { x: number; y: number }) => ({ x: p.x + dx, y: p.y + dy });
  return {
    ...piece,
    points: Object.fromEntries(Object.entries(piece.points).map(([id, p]) => [id, mv(p)])),
    outline: piece.outline.map((seg) => (seg.kind === "cubic" ? { ...seg, c1: mv(seg.c1), c2: mv(seg.c2) } : seg)),
    ...(piece.grainline ? { grainline: { from: mv(piece.grainline.from), to: mv(piece.grainline.to) } } : {}),
  };
}

/** Calça de exemplo (as partes ficam lado a lado na mesa). */
export function examplePants(): PatternDocument {
  const doc = emptyDocument(SIZES, "M");
  // Costas à direita da frente na mesa.
  doc.pieces = [calcaFrente(), shiftPiece(calcaCostas(), 420, 0)];
  doc.seams = CALCA_SEAMS.map((s) => ({ ...s, a: { ...s.a }, b: { ...s.b } }));
  return doc;
}

/** Altura do cós pronto e medidas do bolso e da braguilha da calça completa, em mm. */
const COS = 40;
const BOCA_BOLSO = { waist: 50, side: 130 };
const SACO = { width: 150, below: 110 };
const VISTA = { width: 40, height: 170 };

/**
 * Calça completa (Fase 13.14): a calça de exemplo com o cós anatômico
 * recortado do alto dela (a altura total não muda), o bolso faca recortado na
 * lateral da frente e as peças de dentro.
 *
 * - Costuradas e na Prova: frente, costas, cós da frente e das costas (em par,
 *   com costura no centro) e espelho do bolso.
 * - Peças internas (`internal`; só no corte, no encaixe e na ficha): o cós de
 *   dentro, o saco do bolso (forro), a vista e o pertingal. O formato aceita uma
 *   costura por borda, então elas não entram na lista de costuras: a montagem
 *   delas é da sequência operacional.
 */
export function exampleFullPants(): PatternDocument {
  let doc = examplePants();
  // Os piques antitorção saem da calça inteira: as alturas do quadril e do joelho contam a partir da cintura.
  doc = addAntiTwistNotches(doc, "calca-frente").doc;
  const get = (id: string) => doc.pieces.find((p) => p.id === id)!;
  const change = (id: string, fn: (p: Piece) => Piece) => {
    doc = { ...doc, pieces: doc.pieces.map((p) => (p.id === id ? fn(p) : p)) };
  };
  const cut = (id: string, a: ContourPosition, b: ContourPosition, part: { id: string; name: string }) => {
    const { name } = get(id);
    const r = cutPiece(doc, id, a, b);
    if (!r.pieces) throw new Error(r.error);
    const made = r.pieces[1];
    const rename = (e: { piece: string; segment: number }) => (e.piece === made ? { ...e, piece: part.id } : e);
    doc = {
      ...r.doc,
      seams: r.doc.seams.map((s) => ({ ...s, a: rename(s.a), b: rename(s.b) })),
      pieces: r.doc.pieces.map((p) => ({
        ...(p.id === made ? { ...p, ...part } : p.id === id ? { ...p, name } : p),
        ...(p.notches ? { notches: p.notches.map((n) => (n.pairOf?.piece === made ? { ...n, pairOf: { ...n.pairOf, piece: part.id } } : n)) } : {}),
      })),
    };
  };
  const sew = (a: [string, number], b: [string, number]) => {
    const r = addSeam(doc, { piece: a[0], segment: a[1] }, { piece: b[0], segment: b[1] }, a[0] === b[0] ? "same" : "opposite");
    if (!r.seamId) throw new Error(`Costura recusada: ${a.join(" ")} com ${b.join(" ")}`);
    doc = r.doc;
  };

  // Cós: a faixa de cima das duas partes, com a mesma altura na lateral.
  cut("calca-frente", { segment: 1, t: paramAt(get("calca-frente"), 1, COS) }, { segment: 5, t: paramAt(get("calca-frente"), 5, COS, true) }, { id: "cos-frente", name: "Cós frente" });
  cut("calca-costas", { segment: 1, t: paramAt(get("calca-costas"), 1, COS) }, { segment: 5, t: paramAt(get("calca-costas"), 5, COS, true) }, { id: "cos-costas", name: "Cós costas" });

  // Bolso faca: a boca vai da cintura à lateral. A frente, agora: 0 lateral do quadril, 1 perna, 2 barra, 3 entrepernas, 4 gancho, 5 cintura.
  const waist = segmentLengths(get("calca-frente"))[5]!;
  const mouth = 1 - BOCA_BOLSO.waist / waist;
  cut("calca-frente", { segment: 0, t: paramAt(get("calca-frente"), 0, BOCA_BOLSO.side) }, { segment: 5, t: mouth }, { id: "espelho-bolso", name: "Espelho do bolso" });

  // A borda do outro lado de cada corte, dividida na mesma medida: o cós de baixo na boca do bolso, e a lateral das costas.
  const divide = (id: string, at: ContourPosition) => {
    const r = splitContour(doc, id, [at]);
    if ("error" in r) throw new Error(r.error);
    doc = r.doc;
  };
  divide("cos-frente", { segment: 3, t: 1 - mouth });
  divide("calca-costas", { segment: 4, t: paramAt(get("calca-costas"), 4, BOCA_BOLSO.side, true) });

  // Frente: 0 lateral abaixo do bolso, 1 perna, 2 barra, 3 entrepernas, 4 gancho, 5 cintura, 6 boca do bolso.
  // Costas: 0 gancho, 1 entrepernas, 2 barra, 3 perna, 4 lateral, 5 lateral do bolso, 6 cintura.
  // Cós frente: 0 centro, 1 alto, 2 lateral, 3 baixo no espelho, 4 baixo na frente. Cós costas: 0 lateral, 1 alto, 2 centro, 3 baixo.
  // Espelho: 0 cintura, 1 lateral, 2 boca.
  sew(["calca-frente", 4], ["calca-frente", 4]);
  sew(["calca-costas", 0], ["calca-costas", 0]);
  sew(["cos-frente", 0], ["cos-frente", 0]);
  sew(["cos-costas", 2], ["cos-costas", 2]);
  sew(["calca-frente", 0], ["calca-costas", 4]);
  sew(["espelho-bolso", 1], ["calca-costas", 5]);
  sew(["cos-frente", 2], ["cos-costas", 0]);
  sew(["cos-frente", 4], ["calca-frente", 5]);
  sew(["cos-frente", 3], ["espelho-bolso", 0]);

  // O cós fica na cintura do corpo, e o resto logo abaixo dele.
  for (const id of ["calca-frente", "calca-costas"]) change(id, (p) => ({ ...p, placement: { ...p.placement!, offset: -COS } }));
  change("espelho-bolso", (p) => ({ ...p, placement: { side: "frente", anchor: "cintura", offset: -COS }, seamAllowanceByEdge: { 2: 30 } })); // passa por baixo da boca
  for (const id of ["cos-frente", "cos-costas"]) change(id, (p) => ({ ...p, placement: { side: p.placement!.side, anchor: "cintura", offset: 0 } }));
  // Fio de cada parte recortada, no comprido dela.
  const grain = (id: string, from: Point, to: Point) => change(id, (p) => ({ ...p, grainline: { from, to } }));
  grain("cos-frente", { x: 100, y: 8 }, { x: 100, y: 32 });
  grain("cos-costas", { x: 520, y: 4 }, { x: 520, y: 28 });
  grain("espelho-bolso", { x: 204, y: 52 }, { x: 204, y: 110 });

  // O zíper, do cós até 1 cm antes do fim da vista.
  const fly = segmentLengths(get("calca-frente"))[4]!;
  change("calca-frente", (p) => ({ ...p, finishes: [{ id: "ziper1", kind: "ziper", segment: 4, from: Math.round((1 - (VISTA.height - 10) / fly) * 1000) / 1000, to: 1 }] }));

  doc = { ...doc, pieces: [...doc.pieces, pocketBag(get("espelho-bolso")), flyFacing(), flyShield()] };
  for (const [from, name] of [["cos-frente", "Cós frente (de dentro)"], ["cos-costas", "Cós costas (de dentro)"]] as const) {
    const r = duplicatePiece(doc, from, { x: 0, y: -120 });
    doc = setInternal(r.doc, r.pieceId!, true);
    change(r.pieceId!, (p) => ({ ...p, id: `${from}-dentro`, name }));
  }
  // Na mesa: o cós acima da calça, o espelho entre as duas pernas e as peças de dentro à direita.
  for (const id of ["cos-frente", "cos-costas", "cos-frente-dentro", "cos-costas-dentro"]) doc = translatePiece(doc, id, { x: 0, y: -70 });
  for (const id of ["calca-costas", "cos-costas", "cos-costas-dentro"]) doc = translatePiece(doc, id, { x: 160, y: 0 });
  doc = translatePiece(doc, "espelho-bolso", { x: 130, y: 0 });
  doc = { ...doc, seams: doc.seams.map((s, i) => ({ ...s, id: `costura${i + 1}` })) };
  return doc;
}

/**
 * Saco do bolso faca, em forro, dobrado ao meio: à direita da dobra, a metade
 * que vai no espelho (inteira até a cintura); à esquerda, a que vai na frente,
 * com o canto cortado pela boca. A lateral é a curva do espelho.
 */
function pocketBag(espelho: Piece): Piece {
  const [mouth, side, end] = [espelho.points[espelho.start]!, espelho.points[espelho.outline[0]!.to]!, espelho.points[espelho.outline[1]!.to]!];
  const hip = espelho.outline[1]!;
  if (hip.kind !== "cubic") throw new Error("A lateral do espelho é uma curva.");
  const left = 1110;
  const crease = side.x - SACO.width;
  const right = (p: Point): Point => ({ x: left + SACO.width + (p.x - crease), y: p.y });
  const mirror = (p: Point): Point => ({ x: left + SACO.width - (p.x - crease), y: p.y });
  const low = { x: end.x, y: end.y + SACO.below };
  // A boca anda menos que a lateral na grade: o canto acompanha o espelho de cada tamanho.
  const delta = (size: string) => {
    const d = (id: string) => espelho.grading?.[id]?.[size]?.x ?? 0;
    return Math.round((d(espelho.start) - d(espelho.outline[0]!.to)) * 10) / 10;
  };
  return {
    id: "saco-bolso",
    name: "Saco do bolso",
    points: { A: right({ x: crease, y: side.y }), B: right(side), C: right(end), D: right(low), E: mirror(low), F: mirror(end), G: mirror(mouth) },
    start: "A",
    outline: [line("B"), { kind: "cubic", c1: right(hip.c1), c2: right(hip.c2), to: "C" }, line("D"), line("E"), line("F"), line("G"), line("A")],
    grading: { G: { P: { x: -delta("P"), y: 0 }, G: { x: -delta("G"), y: 0 } } },
    seamAllowance: 10,
    grainline: { from: { x: left + SACO.width + 60, y: 80 }, to: { x: left + SACO.width + 60, y: 240 } },
    lines: [{ id: "linha1", from: { anchor: "A", offset: { x: 0, y: 0 } }, to: { anchor: "A", offset: { x: 0, y: low.y - side.y } }, label: "dobra do saco" }],
    cutPair: true,
    fabricRole: "forro",
    internal: true,
  };
}

/** Vista da braguilha: uma só, com a ponta de baixo arredondada. O lado reto vai na frente. */
function flyFacing(): Piece {
  const [x, y] = [1130, 380];
  const { width: w, height: h } = VISTA;
  return {
    id: "vista",
    name: "Vista da braguilha",
    points: { A: { x, y }, B: { x: x + w, y }, C: { x: x + w, y: y + h - 50 }, D: { x, y: y + h } },
    start: "A",
    outline: [line("B"), line("C"), { kind: "cubic", c1: { x: x + w, y: y + h - 20 }, c2: { x: x + 20, y: y + h }, to: "D" }, line("A")],
    seamAllowance: 10,
    grainline: { from: { x: x + 18, y: y + 30 }, to: { x: x + 18, y: y + 120 } },
    internal: true,
  };
}

/** Pertingal: a aba atrás do zíper, cortada na dobra (pronta, 3,5 cm). */
function flyShield(): Piece {
  const [x, y] = [1330, 380];
  const h = VISTA.height + 10;
  return {
    id: "pertingal",
    name: "Pertingal",
    points: { A: { x, y }, B: { x: x + 35, y }, C: { x: x + 35, y: y + h }, D: { x, y: y + h } },
    start: "A",
    outline: [line("B"), line("C"), line("D"), line("A")],
    seamAllowance: 10,
    seamAllowanceByEdge: { 3: 0 },
    fold: 3,
    grainline: { from: { x: x + 17, y: y + 30 }, to: { x: x + 17, y: y + 130 } },
    internal: true,
  };
}

/** O parâmetro do segmento a `mm` do começo dele (ou do fim), medidos ao longo da borda. */
function paramAt(piece: Piece, segment: number, mm: number, fromEnd = false): number {
  const seg = piece.outline[segment]!;
  const p0 = piece.points[segment === 0 ? piece.start : piece.outline[segment - 1]!.to]!;
  const p3 = piece.points[seg.to]!;
  const at = (t: number): Point => (seg.kind === "cubic" ? cubicPoint({ p0, c1: seg.c1, c2: seg.c2, p3 }, t) : { x: p0.x + (p3.x - p0.x) * t, y: p0.y + (p3.y - p0.y) * t });
  const steps = 2000;
  let walked = 0;
  let last = at(fromEnd ? 1 : 0);
  for (let i = 1; i <= steps; i++) {
    const t = fromEnd ? 1 - i / steps : i / steps;
    const q = at(t);
    const step = distance(last, q);
    if (walked + step >= mm) return t + ((fromEnd ? 1 : -1) * (walked + step - mm)) / step / steps;
    walked += step;
    last = q;
  }
  return fromEnd ? 0 : 1;
}

/** Calça + top num molde só (o "look" com várias peças vem na Fase 5). */
export function exampleOutfit(): PatternDocument {
  const doc = examplePants();
  // Tops acima da calça na mesa.
  const tops = [topPart(true), topPart(false)].map((p) => shiftPiece(p, 0, -520));
  doc.pieces = [...doc.pieces, ...tops];
  doc.seams = [...doc.seams, ...TOP_SEAMS.map((s) => ({ ...s, a: { ...s.a }, b: { ...s.b } }))];
  return doc;
}

/** Top de alças sozinho (o do conjunto), para vestir no look. */
export function exampleTop(): PatternDocument {
  const doc = emptyDocument(SIZES, "M");
  doc.pieces = [topPart(true), topPart(false)];
  doc.seams = TOP_SEAMS.map((s) => ({ ...s, a: { ...s.a }, b: { ...s.b } }));
  return doc;
}

/**
 * Saia ampla para vestir por cima da calça no look: cintura de 84 cm no M
 * (a da calça de exemplo tem uns 79; a saia-base, 72, não passa por cima dela).
 * Frente e costas na dobra; 0 cintura, 1 lateral do quadril, 2 lateral, 3 barra, 4 dobra.
 */
export function exampleWideSkirt(): PatternDocument {
  const doc = emptyDocument(SIZES, "M");
  const part = (front: boolean): Piece => {
    const dx = front ? 0 : 360; // costas ao lado da frente na mesa
    const p = (x: number, y: number) => ({ x: x + dx, y });
    return {
      id: front ? "saia-ampla-frente" : "saia-ampla-costas",
      name: front ? "Saia ampla frente" : "Saia ampla costas",
      points: { W: p(0, 0), L: p(210, 0), H: p(265, 190), B: p(300, 600), C: p(0, 600) },
      start: "W",
      outline: [line("L"), { kind: "cubic", c1: p(240, 50), c2: p(262, 120), to: "H" }, line("B"), line("C"), line("W")],
      grading: { L: g(10), H: g(10), B: g(12, 15), C: g(0, 15) },
      seamAllowance: 10,
      seamAllowanceByEdge: { 3: 30, 4: 0 },
      grainline: { from: p(80, 120), to: p(80, 480) },
      fold: 4,
      placement: { side: front ? "frente" : "costas", anchor: "cintura", offset: 0 },
    };
  };
  doc.pieces = [part(true), part(false)];
  doc.seams = [
    { id: "costura1", a: { piece: "saia-ampla-frente", segment: 1 }, b: { piece: "saia-ampla-costas", segment: 1 }, direction: "same" },
    { id: "costura2", a: { piece: "saia-ampla-frente", segment: 2 }, b: { piece: "saia-ampla-costas", segment: 2 }, direction: "same" },
  ];
  return doc;
}

/** Roupas de exemplo para vestir junto no look da demonstração. */
export function lookExamples(): { id: string; name: string; doc: PatternDocument; fabric?: "jeans" | "malha" }[] {
  // O tecido com que a roupa entra no look (como o do produto, no painel); sem ele, o do molde em prova.
  return [
    { id: "calca", name: "Calça", doc: examplePants(), fabric: "jeans" },
    { id: "top", name: "Top de alças", doc: exampleTop(), fabric: "malha" },
    { id: "saia-ampla", name: "Saia ampla (por cima da calça)", doc: exampleWideSkirt() },
    { id: "saia", name: "Saia-base", doc: samplePattern() },
    { id: "blusa", name: "Blusa sem manga", doc: exampleBlouse() },
    { id: "short", name: "Short", doc: exampleShorts() },
    { id: "camiseta", name: "Camiseta", doc: exampleTee(), fabric: "malha" },
  ];
}

/** O molde de exemplo pedido (sempre um documento novo). */
export function exampleDocument(id: ExampleId): PatternDocument {
  if (id === "calca") return examplePants();
  if (id === "calca-completa") return exampleFullPants();
  if (id === "conjunto") return exampleOutfit();
  if (id === "blusa") return exampleBlouse();
  if (id === "vestido") return exampleDress();
  if (id === "short") return exampleShorts();
  if (id === "camiseta") return exampleTee();
  if (id === "blusa-manga") return exampleLongSleeveBlouse();
  if (id === "manga") return exampleSleeve();
  return samplePattern();
}

export function isExampleId(v: unknown): v is ExampleId {
  return EXAMPLES.some((e) => e.id === v);
}
