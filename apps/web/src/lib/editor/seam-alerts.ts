import {
  notchPairIssues,
  seamAt,
  seamIssuesAcrossSizes,
  seamLengths,
  seamTolerance,
  type NotchPairIssue,
  type PatternDocument,
  type Seam,
} from "@alinhavo/geometry";
import { formatCm } from "../units";

/**
 * Textos dos avisos de costura do editor (Fase 12.8): a costura que não
 * fecha (descontado o embebimento combinado, contra a tolerância de cada
 * costura) e os piques que perderam o par do outro lado.
 */

export const seamNumber = (doc: PatternDocument, seam: Seam): number => doc.seams.findIndex((s) => s.id === seam.id) + 1;

const pieceName = (doc: PatternDocument, id: string) => doc.pieces.find((p) => p.id === id)?.name ?? id;

/** "0,5 mm" ou "1,2 cm": a tolerância costuma ficar abaixo de 1 cm. */
export function formatSmall(mm: number): string {
  const r = Math.round(mm * 10) / 10;
  return Math.abs(r) < 10 ? `${String(r).replace(".", ",")} mm` : `${formatCm(r)} cm`;
}

/**
 * "sobra" quando o lado que embebe ficou maior que o combinado (ou não há
 * embebimento), "falta" quando ficou menor.
 */
export const offWord = (ease: number, off: number): "sobra" | "falta" => (ease !== 0 && Math.sign(off) !== Math.sign(ease) ? "falta" : "sobra");

/** Avisos das costuras que passam da tolerância, no base e nos tamanhos da grade. */
export function openSeamAlerts(doc: PatternDocument): string[] {
  const out: string[] = [];
  for (const issue of seamIssuesAcrossSizes(doc)) {
    const seam = doc.seams.find((s) => s.id === issue.seamId);
    if (!seam) continue;
    const a = pieceName(doc, seam.a.piece);
    const b = pieceName(doc, seam.b.piece);
    const n = seamNumber(doc, seam);
    const eased = (seam.ease ?? 0) !== 0;
    const sizes = Object.keys(issue.bySize);
    const inBase = issue.bySize[doc.baseSize];
    const others = sizes.filter((s) => s !== doc.baseSize);
    const shown = inBase ?? issue.bySize[others[0]!]!;
    const lengths = `${a} ${formatCm(shown.a)} cm, ${b} ${formatCm(shown.b)} cm`;
    const rest = eased
      ? `; com ${formatCm(Math.abs(shown.ease))} cm de embebimento, ${offWord(shown.ease, shown.off)} ${formatSmall(Math.abs(shown.off))} (tolerância ${formatSmall(seamTolerance(seam))})`
      : "";
    if (inBase) {
      const grade = others.length > 0 ? ` (e em ${others.join(", ")})` : "";
      out.push(`A costura ${n} não fecha: ${lengths}${rest}${grade}.`);
    } else {
      out.push(`A costura ${n} abre na grade (${others.join(", ")}): em ${others[0]}, ${lengths}${rest}.`);
    }
  }
  return out;
}

function notchName(doc: PatternDocument, piece: string, notch: string): string {
  const label = doc.pieces.find((p) => p.id === piece)?.notches?.find((x) => x.id === notch)?.label;
  return label ? `O pique "${label}"` : "Um pique";
}

/** Texto de um par de piques que não bate. */
export function notchPairText(doc: PatternDocument, issue: NotchPairIssue): string {
  const who = `${notchName(doc, issue.piece, issue.notch)} de ${pieceName(doc, issue.piece)}`;
  if (issue.kind === "sumiu") return `${who} perdeu o par do outro lado da costura.`;
  const other = pieceName(doc, issue.pair.piece);
  if (issue.kind === "fora") return `${who} e o par em ${other} não estão mais na mesma costura.`;
  return `${who} e o par em ${other} estão desencontrados em ${formatSmall(issue.mm ?? 0)} (tolerância ${formatSmall(issue.toleranceMm ?? 0)}).`;
}

export function notchPairAlerts(doc: PatternDocument): string[] {
  return notchPairIssues(doc).map((i) => notchPairText(doc, i));
}

/** Situação do par de um pique, para a linha do pique no painel. */
export type NotchPairState =
  | { kind: "sem-costura" }
  | { kind: "gancho" }
  | { kind: "solto" }
  | { kind: "ligado"; partner: string }
  | { kind: "problema"; partner: string | null; text: string; canRealign: boolean };

export function notchPairState(doc: PatternDocument, pieceId: string, notchId: string, issues = notchPairIssues(doc)): NotchPairState {
  const notch = doc.pieces.find((p) => p.id === pieceId)?.notches?.find((n) => n.id === notchId);
  const seam = notch ? seamAt(doc, { piece: pieceId, segment: notch.segment }) : undefined;
  if (notch?.pairOf) {
    const pair = notch.pairOf;
    const issue = issues.find(
      (i) => (i.piece === pieceId && i.notch === notchId) || (i.pair.piece === pieceId && i.pair.notch === notchId),
    );
    const partnerExists = !!doc.pieces.find((p) => p.id === pair.piece)?.notches?.some((n) => n.id === pair.notch);
    const partner = partnerExists ? pieceName(doc, pair.piece) : null;
    if (!issue) return { kind: "ligado", partner: partner ?? pair.piece };
    // Quem perdeu o par só pode ser desligado; quem tem o par do outro lado, realinhar.
    const text =
      issue.kind === "sumiu"
        ? "O par do outro lado sumiu."
        : issue.kind === "fora"
          ? "O par não está mais nesta costura."
          : `Desencontrado do par em ${formatSmall(issue.mm ?? 0)}.`;
    return { kind: "problema", partner, text, canRealign: issue.kind === "desencontrado" || (issue.kind === "fora" && !!seam && partnerExists) };
  }
  if (!seam) return { kind: "sem-costura" };
  if (seam.a.piece === seam.b.piece && seam.a.segment === seam.b.segment) return { kind: "gancho" };
  return { kind: "solto" };
}

/** O lado deste segmento numa costura: comprimentos e embebimento vistos daqui (positivo = este lado maior). */
export function seamFromHere(doc: PatternDocument, seam: Seam, pieceId: string, segment: number) {
  const thisIsA = seam.a.piece === pieceId && seam.a.segment === segment;
  const len = seamLengths(doc).get(seam.id);
  const sign = thisIsA ? 1 : -1;
  return {
    thisIsA,
    diff: len ? sign * len.diff : 0,
    ease: sign * (seam.ease ?? 0),
    off: len ? sign * len.off : 0,
    tolerance: seamTolerance(seam),
    /** Embebimento gravado (com o sinal do documento) para "este lado embebe `mm`". */
    easeFor: (mm: number, thisSide: boolean) => (thisSide === thisIsA ? mm : -mm),
  };
}
