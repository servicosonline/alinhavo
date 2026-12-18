/// <reference lib="webworker" />
import { blocksNestPieces, nest, nestSearch, patternNestPieces } from "@alinhavo/nesting";
import type { FromNestWorker, NestRequest } from "./protocol";

/**
 * Worker do Encaixe: monta as peças da demanda e roda o motor fora da tela,
 * avisando o progresso a cada peça. O cálculo fica no navegador do usuário,
 * nunca no servidor.
 */

const scope = self as unknown as DedicatedWorkerGlobalScope;
/** Na busca, o teto de tentativas é alto: quem para é o tempo (ou o usuário). */
const SEARCH_ITERATIONS = 5000;
const SEARCH_DEFAULT_MS = 20_000;
const post = (msg: FromNestWorker) => scope.postMessage(msg);

scope.onmessage = (e: MessageEvent<NestRequest>) => {
  const req = e.data;
  if (req.type !== "run" && req.type !== "search") return;
  try {
    const opts = req.fabricRole ? { fabricRole: req.fabricRole } : undefined;
    const pieces = req.blockDoc ? blocksNestPieces([req.doc, req.blockDoc], req.demand, opts) : patternNestPieces(req.doc, req.demand, opts);
    if (req.type === "search") {
      let lastLength = Infinity;
      const result = nestSearch(pieces, {
        widthMm: req.widthMm,
        gapMm: req.gapMm,
        oneWay: req.oneWay,
        rotationMode: req.rotationMode,
        iterations: SEARCH_ITERATIONS,
        timeLimitMs: req.timeLimitMs ?? SEARCH_DEFAULT_MS,
        onProgress: (done, total, best) => {
          post({ type: "progress", id: req.id, done, total });
          if (best.unplaced.length === 0 && best.lengthMm < lastLength) {
            lastLength = best.lengthMm;
            post({ type: "improved", id: req.id, pieces, result: best });
          }
        },
      });
      post({ type: "done", id: req.id, pieces, result });
      return;
    }
    const result = nest(pieces, {
      widthMm: req.widthMm,
      gapMm: req.gapMm,
      oneWay: req.oneWay,
      rotationMode: req.rotationMode,
      onProgress: (done, total) => post({ type: "progress", id: req.id, done, total }),
    });
    post({ type: "done", id: req.id, pieces, result });
  } catch (err) {
    post({ type: "error", id: req.id, message: err instanceof Error ? err.message : "Erro no encaixe." });
  }
};
