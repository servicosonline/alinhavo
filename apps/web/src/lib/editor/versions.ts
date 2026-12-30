import { GARMENT_MEASURE_NAME, pieceAtSize, pieceShift, type PatternDiff, type PatternDocument, type Piece, type Point } from "@alinhavo/geometry";
import { formatCm } from "../units";

/** Uma versão salva do molde, na lista (Fase 20). */
export type VersionItem = { number: number; message: string | null; origin: string; createdAt: string; author: string | null };

const ORIGIN: Record<string, string> = { prova: "ajuste na Prova", scan: "Scan", importacao: "importado" };

/** "editor" é o normal e não aparece. */
export const originText = (origin: string): string | null => ORIGIN[origin] ?? null;

/** A descrição gravada na versão nova que repete uma antiga. */
export const restoredMessage = (number: number) => `Voltou para a v${number}`;

const when = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const versionDate = (iso: string) => (Number.isNaN(Date.parse(iso)) ? "" : when.format(new Date(iso)).replace(",", ""));

/** O que mudou da versão antiga para o que está na tela, em frases. */
export function diffText(diff: PatternDiff): string[] {
  const lines = diff.pieces.map((p) => {
    if (p.kind === "nova") return `${p.name}: parte nova`;
    if (p.kind === "saiu") return `${p.name}: não existe mais`;
    if (p.kind === "detalhe") return `${p.name}: mesmo contorno, mudou margem, pique, gradação ou outro detalhe`;
    return `${p.name}: contorno mudou até ${formatCm(p.maxMm ?? 0)} cm`;
  });
  for (const m of diff.measures) lines.push(`${GARMENT_MEASURE_NAME[m.key]}: ${formatCm(m.from)} → ${formatCm(m.to)} cm`);
  if (diff.seamsChanged) lines.push("As costuras mudaram (ligação, embebimento ou tolerância)");
  if (diff.shrinkageChanged) lines.push("A compensação de encolhimento mudou");
  if (diff.sizesChanged) lines.push("A grade de tamanhos mudou");
  return lines;
}

const shift = (p: Piece, d: Point): Piece => {
  const mv = (q: Point) => ({ x: q.x + d.x, y: q.y + d.y });
  return {
    ...p,
    points: Object.fromEntries(Object.entries(p.points).map(([id, q]) => [id, mv(q)])),
    outline: p.outline.map((s) => (s.kind === "cubic" ? { ...s, c1: mv(s.c1), c2: mv(s.c2) } : s)),
  };
};

/**
 * As partes da outra versão no tamanho da tela, cada uma em cima da mesma parte
 * de agora (ela pode ter sido arrastada). Null: a versão não tem esse tamanho.
 */
export function comparePieces(old: PatternDocument, now: PatternDocument, size: string): Piece[] | null {
  if (!old.sizes.includes(size)) return null;
  return old.pieces.map((p) => {
    const current = now.pieces.find((q) => q.id === p.id);
    const sized = pieceAtSize(p, size);
    return current ? shift(sized, pieceShift(sized, pieceAtSize(current, size))) : sized;
  });
}

/**
 * Num molde separado em dois blocos, uma versão de antes da separação traz de
 * volta os tamanhos do outro bloco, e a ficha e o encaixe contariam os dois.
 */
export function restoreBlocked(doc: PatternDocument, otherBlockSizes: readonly string[]): string | null {
  const twice = doc.sizes.filter((s) => otherBlockSizes.includes(s));
  return twice.length > 0 ? `Esta versão é de antes de separar em dois blocos: ${twice.join(", ")} já ${twice.length === 1 ? "está" : "estão"} no outro bloco. Dá para comparar, mas não para voltar.` : null;
}
