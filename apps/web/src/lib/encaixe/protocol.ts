import type { PatternDocument } from "@alinhavo/geometry";
import type { NestFabricFilter, NestResult, NestRotationMode, PatternNestPiece, SizeDemand } from "@alinhavo/nesting";

/** Mensagens entre a tela do Encaixe e o Worker. Só dados serializáveis. */

export type NestRequest = {
  /** "run": uma passada (`nest`); "search": a busca de um risco melhor (`nestSearch`), com teto de tempo. */
  type: "run" | "search";
  /** Número do pedido: respostas de um pedido antigo são ignoradas. */
  id: number;
  doc: PatternDocument;
  /** O outro bloco do modelo (Fase 12.10): os tamanhos dele saem deste documento. */
  blockDoc?: PatternDocument;
  demand: SizeDemand;
  widthMm: number;
  gapMm: number;
  oneWay: boolean;
  rotationMode?: NestRotationMode;
  fabricRole?: NestFabricFilter;
  /** Só na busca: teto de tempo (ms). */
  timeLimitMs?: number;
};

export type FromNestWorker =
  | { type: "progress"; id: number; done: number; total: number }
  /** Na busca: o melhor risco até agora mudou (a tela mostra e, se parar, fica com ele). */
  | { type: "improved"; id: number; pieces: PatternNestPiece[]; result: NestResult }
  | { type: "done"; id: number; pieces: PatternNestPiece[]; result: NestResult }
  | { type: "error"; id: number; message: string };
