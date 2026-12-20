import { loosePieces, type LoosePiece, type PatternDocument } from "@alinhavo/geometry";

/**
 * Aviso do editor para as partes que ficaram fora da roupa (Fase 13.14): a
 * parte nova nasce sem posição e sem costura, e a pessoa só descobria na
 * Prova, no desenho técnico ou na ficha.
 */
export type LooseAlert = { kind: LoosePiece["kind"]; text: string; pieces: { id: string; name: string }[] };

const TEXT: Record<LoosePiece["kind"], [one: string, many: string]> = {
  "sem-posicao": [
    "Esta parte não aparece na Prova, no desenho técnico nem na tabela de medidas, porque está sem o lado do corpo:",
    "Estas partes não aparecem na Prova, no desenho técnico nem na tabela de medidas, porque estão sem o lado do corpo:",
  ],
  "sem-costura": ["Esta parte não está costurada em nenhuma outra e cai solta na Prova:", "Estas partes não estão costuradas em nenhuma outra e caem soltas na Prova:"],
};

/** Um aviso por motivo, com as partes na ordem do molde. */
export function looseAlerts(doc: PatternDocument): LooseAlert[] {
  const loose = loosePieces(doc);
  return (["sem-posicao", "sem-costura"] as const).flatMap((kind) => {
    const pieces = loose.filter((l) => l.kind === kind).map((l) => ({ id: l.pieceId, name: l.name }));
    return pieces.length > 0 ? [{ kind, text: TEXT[kind][pieces.length > 1 ? 1 : 0], pieces }] : [];
  });
}
