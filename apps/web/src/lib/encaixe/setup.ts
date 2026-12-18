import type { PatternDocument } from "@alinhavo/geometry";
import { blocksNestPieces, hasRepeat, patternMatchLinks, patternNestPieces, tableWidthMm, type MatchLink, type NestOptions, type PatternNestPiece } from "@alinhavo/nesting";
import type { MarkerInput } from "./marker";

/**
 * O que os campos da tela viram no motor: as peças, os pontos que casam e as
 * opções. A mesma montagem no Worker (para encaixar) e no servidor (para
 * conferir o risco que chegou), senão as duas contas divergem.
 */
export function nestSetup(
  doc: PatternDocument,
  blockDoc: PatternDocument | null | undefined,
  input: MarkerInput,
): { pieces: PatternNestPiece[]; links: MatchLink[]; options: NestOptions } {
  const from = { ...(input.fabricRole ? { fabricRole: input.fabricRole } : {}), ...(input.lay ? { lay: input.lay } : {}) };
  const pieces = blockDoc ? blocksNestPieces([doc, blockDoc], input.demand, from) : patternNestPieces(doc, input.demand, from);
  const links = hasRepeat(input.repeat) ? patternMatchLinks(blockDoc ? [doc, blockDoc] : [doc], input.demand, from) : [];
  return {
    pieces,
    links,
    options: {
      widthMm: tableWidthMm(input.widthMm, input.lay),
      gapMm: input.gapMm,
      oneWay: input.oneWay,
      rotationMode: input.rotationMode,
      ...(hasRepeat(input.repeat) ? { match: { repeat: input.repeat, links } } : {}),
    },
  };
}
