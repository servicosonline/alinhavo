import { CURRENT_SCHEMA, stepGrading, type PatternDocument, type Piece } from "./pattern";

/** Peças de exemplo para os testes. Medidas em mm. */

export const SIZES = ["P", "M", "G"];

/** Retângulo 200 × 600 (meia frente de saia reta), cantos A B C D no sentido horário da tela. */
export function saiaReta(): Piece {
  return {
    id: "frente",
    name: "Frente",
    points: {
      A: { x: 0, y: 0 },
      B: { x: 200, y: 0 },
      C: { x: 200, y: 600 },
      D: { x: 0, y: 600 },
    },
    start: "A",
    outline: [
      { kind: "line", to: "B" }, // 0: cintura
      { kind: "line", to: "C" }, // 1: lateral
      { kind: "line", to: "D" }, // 2: barra
      { kind: "line", to: "A" }, // 3: centro da frente
    ],
    grading: {
      B: stepGrading(SIZES, "M", { x: 10, y: 0 }),
      C: stepGrading(SIZES, "M", { x: 10, y: 15 }),
      D: stepGrading(SIZES, "M", { x: 0, y: 15 }),
    },
    seamAllowance: 10,
    seamAllowanceByEdge: { 2: 30 }, // barra com 3 cm
  };
}

/** Mesma saia com a lateral curva (quadril). */
export function saiaCurva(): Piece {
  const p = saiaReta();
  p.outline[1] = { kind: "cubic", c1: { x: 230, y: 120 }, c2: { x: 230, y: 300 }, to: "C" };
  return p;
}

export function documento(pieces: Piece[] = [saiaReta()]): PatternDocument {
  return { schema: CURRENT_SCHEMA, unit: "mm", sizes: [...SIZES], baseSize: "M", pieces, seams: [] };
}

const g = (x: number, y = 0) => stepGrading(SIZES, "M", { x, y });

/**
 * Calça de jeans simples (a mesma do exemplo do app): frente e costas em
 * par, lateral em dois trechos (quadril curvo e perna), entreperna e gancho.
 * Laterais e entreperna costuradas; ganchos com o próprio par.
 */
export function calcaDoc(): PatternDocument {
  const frente: Piece = {
    id: "calca-frente",
    name: "Calça frente",
    points: { A: { x: 0, y: 0 }, B: { x: 190, y: 0 }, C: { x: 245, y: 197 }, F: { x: 200, y: 980 }, G: { x: 5, y: 980 }, E: { x: -42, y: 281 } },
    start: "A",
    outline: [
      { kind: "line", to: "B" }, // 0 cintura
      { kind: "cubic", c1: { x: 222, y: 40 }, c2: { x: 245, y: 120 }, to: "C" }, // 1 lateral do quadril
      { kind: "line", to: "F" }, // 2 lateral da perna
      { kind: "line", to: "G" }, // 3 barra
      { kind: "line", to: "E" }, // 4 entrepernas
      { kind: "cubic", c1: { x: -5, y: 270 }, c2: { x: 0, y: 220 }, to: "A" }, // 5 gancho
    ],
    grading: { B: g(10), C: g(10), F: g(5), G: g(-5), E: g(-3) },
    seamAllowance: 10,
    cutPair: true,
    placement: { side: "frente", anchor: "cintura", offset: 0, leg: "esquerda" },
  };
  const costas: Piece = {
    id: "calca-costas",
    name: "Calça costas",
    points: { P: { x: 0, y: 0 }, Q: { x: 205, y: -15 }, S: { x: 312, y: 282 }, V: { x: 252, y: 980 }, U: { x: 37, y: 980 }, T: { x: -40, y: 199.5 } },
    start: "P",
    outline: [
      { kind: "line", to: "Q" }, // 0 cintura
      { kind: "cubic", c1: { x: 220, y: 150 }, c2: { x: 245, y: 280 }, to: "S" }, // 1 gancho
      { kind: "line", to: "V" }, // 2 entrepernas
      { kind: "line", to: "U" }, // 3 barra
      { kind: "line", to: "T" }, // 4 lateral da perna
      { kind: "cubic", c1: { x: -44, y: 120 }, c2: { x: -34, y: 40 }, to: "P" }, // 5 lateral do quadril
    ],
    grading: { P: g(-10), T: g(-10), U: g(-5), V: g(5), S: g(3) },
    seamAllowance: 10,
    cutPair: true,
    placement: { side: "costas", anchor: "cintura", offset: 0, leg: "esquerda" },
  };
  return {
    ...documento([frente, costas]),
    seams: [
      { id: "costura1", a: { piece: "calca-frente", segment: 1 }, b: { piece: "calca-costas", segment: 5 }, direction: "opposite" },
      { id: "costura2", a: { piece: "calca-frente", segment: 2 }, b: { piece: "calca-costas", segment: 4 }, direction: "opposite" },
      { id: "costura3", a: { piece: "calca-frente", segment: 4 }, b: { piece: "calca-costas", segment: 2 }, direction: "opposite" },
      { id: "costura4", a: { piece: "calca-frente", segment: 5 }, b: { piece: "calca-frente", segment: 5 }, direction: "same" },
      { id: "costura5", a: { piece: "calca-costas", segment: 1 }, b: { piece: "calca-costas", segment: 1 }, direction: "same" },
    ],
  };
}

/**
 * Corpo de moletom na dobra com capuz em par (só a metade esquerda desenhada,
 * vista de fora: o rosto em u = 0 e a nuca à direita).
 * Corpo: 0 decote, 1 ombro, 2 cava, 3 lateral, 4 barra, 5 dobra.
 * Capuz: 0 alto, 1 nuca, 2 base nas costas, 3 base na frente, 4 abertura do rosto.
 */
export function moletomDoc(): PatternDocument {
  const corpo = (front: boolean): Piece => {
    const neck = front ? 110 : 30;
    return {
      id: front ? "frente" : "costas",
      name: front ? "Frente" : "Costas",
      points: { N: { x: 0, y: neck }, S1: { x: 85, y: 0 }, S2: { x: 150, y: 25 }, A: { x: 232, y: 200 }, H: { x: 250, y: 600 }, C: { x: 0, y: 600 } },
      start: "N",
      outline: [
        { kind: "cubic", c1: { x: 50, y: neck }, c2: { x: 85, y: neck * 0.4 }, to: "S1" },
        { kind: "line", to: "S2" },
        { kind: "cubic", c1: { x: 150, y: 110 }, c2: { x: 190, y: 200 }, to: "A" },
        { kind: "line", to: "H" },
        { kind: "line", to: "C" },
        { kind: "line", to: "N" },
      ],
      seamAllowance: 10,
      fold: 5,
      placement: { side: front ? "frente" : "costas", anchor: "ombro", offset: 0 },
    };
  };
  const capuz: Piece = {
    id: "capuz",
    name: "Capuz",
    points: { T1: { x: 20, y: 0 }, T2: { x: 200, y: 15 }, N: { x: 246.2, y: 340 }, S: { x: 151.7, y: 340 }, F: { x: 0, y: 340 } },
    start: "T1",
    outline: [
      { kind: "line", to: "T2" },
      { kind: "cubic", c1: { x: 262, y: 30 }, c2: { x: 262, y: 220 }, to: "N" },
      { kind: "line", to: "S" },
      { kind: "line", to: "F" },
      { kind: "line", to: "T1" },
    ],
    seamAllowance: 10,
    cutPair: true,
    placement: { side: "esquerda", anchor: "ombro", offset: 330 },
  };
  return {
    ...documento([corpo(true), corpo(false), capuz]),
    seams: [
      { id: "ombro", a: { piece: "frente", segment: 1 }, b: { piece: "costas", segment: 1 }, direction: "same" },
      { id: "lateral", a: { piece: "frente", segment: 3 }, b: { piece: "costas", segment: 3 }, direction: "same" },
      { id: "alto", a: { piece: "capuz", segment: 0 }, b: { piece: "capuz", segment: 0 }, direction: "same" },
      { id: "nuca", a: { piece: "capuz", segment: 1 }, b: { piece: "capuz", segment: 1 }, direction: "same" },
      { id: "decote-costas", a: { piece: "capuz", segment: 2 }, b: { piece: "costas", segment: 0 }, direction: "same" },
      { id: "decote-frente", a: { piece: "capuz", segment: 3 }, b: { piece: "frente", segment: 0 }, direction: "opposite" },
    ],
  };
}
