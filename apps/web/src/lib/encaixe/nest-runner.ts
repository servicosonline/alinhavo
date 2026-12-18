import type { MatchLink, NestResult, PatternNestPiece } from "@alinhavo/nesting";
import type { FromNestWorker, NestRequest } from "./protocol";

/**
 * Roda encaixes no Worker (só no navegador), um por vez, um Worker por
 * encaixe. `cancel` mata o Worker na hora (o motor não tem pausa) e recusa
 * a promessa com `NestCancelled`; um `run` novo cancela o anterior.
 */
type NestRun = { pieces: PatternNestPiece[]; links: MatchLink[]; result: NestResult };

export type NestRunner = {
  run(req: Omit<NestRequest, "type" | "id">, onProgress?: (done: number, total: number) => void): Promise<NestRun>;
  /**
   * Busca de um risco melhor por até `timeLimitMs`. `onImprove` recebe cada melhora; `stop` encerra e
   * resolve com a melhor até ali (sem melhora nenhuma, recusa com `NestCancelled`).
   */
  search(
    req: Omit<NestRequest, "type" | "id" | "timeLimitMs">,
    timeLimitMs: number,
    onProgress?: (done: number, total: number) => void,
    onImprove?: (run: NestRun) => void,
  ): Promise<NestRun>;
  /** Para a busca e fica com o melhor risco até ali. */
  stop(): void;
  cancel(): void;
  dispose(): void;
};

export class NestCancelled extends Error {
  constructor() {
    super("Encaixe cancelado.");
  }
}

export function createNestRunner(): NestRunner {
  let worker: Worker | null = null;
  let seq = 0;
  let pending: { id: number; reject: (e: Error) => void; resolve?: (r: NestRun) => void; best?: NestRun } | null = null;

  const kill = () => {
    worker?.terminate();
    worker = null;
    pending?.reject(new NestCancelled());
    pending = null;
  };

  const start = (
    type: NestRequest["type"],
    req: Omit<NestRequest, "type" | "id">,
    onProgress?: (done: number, total: number) => void,
    onImprove?: (run: NestRun) => void,
  ): Promise<NestRun> => {
    kill();
    const w = new Worker(new URL("./nesting.worker.ts", import.meta.url), { type: "module" });
    worker = w;
    const id = ++seq;
    return new Promise((resolve, reject) => {
      pending = { id, reject, resolve };
      // Um Worker por encaixe: terminou, solta a memória.
      const settle = () => {
        if (pending?.id === id) pending = null;
        if (worker === w) worker = null;
        w.terminate();
      };
      w.onmessage = (e: MessageEvent<FromNestWorker>) => {
        const msg = e.data;
        if (msg.id !== id) return;
        if (msg.type === "progress") onProgress?.(msg.done, msg.total);
        else if (msg.type === "improved") {
          if (pending?.id === id) pending.best = { pieces: msg.pieces, links: msg.links, result: msg.result };
          onImprove?.({ pieces: msg.pieces, links: msg.links, result: msg.result });
        } else if (msg.type === "error") {
          settle();
          reject(new Error(msg.message));
        } else {
          settle();
          resolve({ pieces: msg.pieces, links: msg.links, result: msg.result });
        }
      };
      w.onerror = () => {
        settle();
        reject(new Error("O encaixe parou com um erro. Tente de novo."));
      };
      w.postMessage({ ...req, type, id } satisfies NestRequest);
    });
  };

  return {
    run: (req, onProgress) => start("run", req, onProgress),
    search: (req, timeLimitMs, onProgress, onImprove) => start("search", { ...req, timeLimitMs }, onProgress, onImprove),
    stop() {
      const p = pending;
      if (!p?.best || !p.resolve) return kill();
      worker?.terminate();
      worker = null;
      pending = null;
      p.resolve(p.best);
    },
    cancel: kill,
    dispose: kill,
  };
}
