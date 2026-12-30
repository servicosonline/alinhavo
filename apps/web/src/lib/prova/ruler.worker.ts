/// <reference lib="webworker" />
import { FABRICS, fitRuler } from "@alinhavo/cloth";
import type { FromRulerWorker, RulerRequest } from "./ruler-runner";

/** Teste da régua: procura a tira simulada que cai o que foi medido. Alguns segundos, por isso fora da tela. */
const post = (msg: FromRulerWorker) => self.postMessage(msg);

self.onmessage = (e: MessageEvent<RulerRequest>) => {
  try {
    post({ type: "done", result: fitRuler(FABRICS[e.data.preset], e.data.measure, () => post({ type: "step" })) });
  } catch (err) {
    console.error(err);
    post({ type: "error" });
  }
};
