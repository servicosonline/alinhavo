import type { FabricPreset, fitRuler, RulerMeasure } from "@alinhavo/cloth";
import { watchWorker } from "./worker-watch";

export type RulerRequest = { preset: FabricPreset; measure: RulerMeasure };
export type RulerResult = ReturnType<typeof fitRuler>;
export type FromRulerWorker = { type: "step" } | { type: "done"; result: RulerResult } | { type: "error" };

const FAILED = "O cálculo parou no meio. Tente de novo.";

/**
 * Roda o teste da régua num Worker (só no navegador), um por cálculo.
 * Devolve `cancel`: encerra na hora e não chama mais nada.
 */
export function runRuler(req: RulerRequest, onDone: (r: RulerResult) => void, onError: (message: string) => void): () => void {
  const worker = new Worker(new URL("./ruler.worker.ts", import.meta.url), { type: "module" });
  const stop = () => {
    watch.settle();
    worker.terminate();
  };
  const watch = watchWorker(() => {
    stop();
    onError(FAILED);
  });
  worker.onmessage = (e: MessageEvent<FromRulerWorker>) => {
    const msg = e.data;
    if (msg.type === "step") return watch.alive();
    stop();
    if (msg.type === "done") onDone(msg.result);
    else onError(FAILED);
  };
  worker.onerror = () => {
    stop();
    onError(FAILED);
  };
  watch.expect();
  worker.postMessage(req);
  return stop;
}
