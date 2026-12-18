import type { PatternDocument } from "@alinhavo/geometry";
import type { MatchLink, NestResult, PatternNestPiece } from "@alinhavo/nesting";
import type { MarkerInput } from "./marker";

/** Mensagens entre a tela do Encaixe e o Worker. Só dados serializáveis. */

export type NestRequest = MarkerInput & {
  /** "run": uma passada (`nest`); "search": a busca de um risco melhor (`nestSearch`), com teto de tempo. */
  type: "run" | "search";
  /** Número do pedido: respostas de um pedido antigo são ignoradas. */
  id: number;
  doc: PatternDocument;
  /** O outro bloco do modelo (Fase 12.10): os tamanhos dele saem deste documento. */
  blockDoc?: PatternDocument;
  /** Só na busca: teto de tempo (ms). */
  timeLimitMs?: number;
};

export type FromNestWorker =
  | { type: "progress"; id: number; done: number; total: number }
  /** Na busca: o melhor risco até agora mudou (a tela mostra e, se parar, fica com ele). */
  | { type: "improved"; id: number; pieces: PatternNestPiece[]; links: MatchLink[]; result: NestResult }
  | { type: "done"; id: number; pieces: PatternNestPiece[]; links: MatchLink[]; result: NestResult }
  | { type: "error"; id: number; message: string };
