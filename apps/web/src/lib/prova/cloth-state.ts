import { washedPattern, type PatternDocument } from "@alinhavo/geometry";
import { fabricHasShrinkage, formatPct, shrinkageWarnings, type EditorFabric } from "../editor/shrinkage";

/**
 * A Prova sabe da lavanderia (Fase 13.7): um molde com o encolhimento aplicado
 * está ampliado, e a peça só chega à medida depois de lavada. Por padrão a
 * Prova veste a peça lavada; "antes" é a peça como sai da costura.
 *
 * Só o que se veste muda: o molde em prova, o que se salva e o que se desfaz
 * continuam sendo o ampliado (o ajuste é convertido em `applyProvaAdjustment`).
 */
export type ClothState = "lavada" | "costurada";

export const CLOTH_STATES: { id: ClothState; name: string; text: string }[] = [
  { id: "costurada", name: "Antes de lavar", text: "peça antes de lavar" },
  { id: "lavada", name: "Depois de lavar", text: "peça depois de lavar" },
];

/** Lê o estado gravado numa rodada ou aprovação; as antigas e os moldes sem encolhimento não dizem. */
export function readClothState(raw: unknown): ClothState | undefined {
  return CLOTH_STATES.find((s) => s.id === raw)?.id;
}

/** "peça depois de lavar": para as linhas de configuração. */
export function clothStateText(state: ClothState): string {
  return CLOTH_STATES.find((s) => s.id === state)!.text;
}

/**
 * O molde como a Prova veste. A peça lavada usa o encolhimento gravado no molde
 * e a mesma conta da tabela da peça pronta (`washedPattern`, que encolhe também
 * as pences). Sem encolhimento aplicado, é o próprio molde.
 */
export function wornDocument(doc: PatternDocument, state: ClothState): PatternDocument {
  if (state !== "lavada" || !doc.shrinkage) return doc;
  const washed = washedPattern(doc, doc.shrinkage.warpPct, doc.shrinkage.weftPct);
  // Pence no menor tamanho que o molde aceita: encolhida, o Worker recusaria o molde inteiro por ela.
  const pieces = washed.pieces.map((p) =>
    p.darts?.length ? { ...p, darts: p.darts.map((d) => ({ ...d, width: Math.max(2, d.width), depth: Math.max(5, d.depth) })) } : p,
  );
  return { ...washed, pieces };
}

/** O que a tela diz sobre o estado escolhido. */
export function clothStateNote(doc: PatternDocument, state: ClothState): string {
  const s = doc.shrinkage;
  if (!s) return "";
  const pct = `urdume ${formatPct(s.warpPct)}%, trama ${formatPct(s.weftPct)}%`;
  return state === "lavada"
    ? `O molde está ampliado para o encolhimento (${pct}). A Prova mostra a peça já lavada, na medida final.`
    : `A Prova mostra a peça como sai da costura, ainda ampliada (${pct}). Ela encolhe na lavagem: não ajuste a folga por aqui.`;
}

/**
 * Avisos quando o encolhimento do molde e o do tecido do produto não batem: a
 * tabela da peça pronta usa o do tecido, então as duas telas dariam números
 * diferentes. `fabric` ausente = a tela não sabe do produto (demonstração).
 */
export function clothStateWarnings(doc: PatternDocument, fabric: EditorFabric | null | undefined): string[] {
  if (fabric === undefined) return [];
  if (doc.shrinkage) return shrinkageWarnings(doc.shrinkage, fabric);
  if (fabricHasShrinkage(fabric) && (fabric.warpPct > 0 || fabric.weftPct > 0)) {
    return [
      `O tecido ${fabric.name} encolhe (urdume ${formatPct(fabric.warpPct)}%, trama ${formatPct(fabric.weftPct)}%) e o molde não tem o encolhimento aplicado: a Prova mostra a peça antes de lavar, e ela fica menor depois.`,
    ];
  }
  return [];
}
