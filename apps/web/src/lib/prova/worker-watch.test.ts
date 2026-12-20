import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchWorker, WORKER_CRASH_MESSAGE, workerFailure } from "./worker-watch";

describe("vigia do Worker da Prova", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("avisa uma vez depois do silêncio, e só com um pedido em aberto", () => {
    const silence = vi.fn();
    const watch = watchWorker(silence, 10);
    vi.advanceTimersByTime(60_000);
    expect(silence).not.toHaveBeenCalled();
    watch.expect();
    vi.advanceTimersByTime(9_000);
    expect(silence).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(silence).toHaveBeenCalledTimes(1);
  });

  it("cada mensagem recomeça a contagem, e o fim do pedido a desliga", () => {
    const silence = vi.fn();
    const watch = watchWorker(silence, 10);
    watch.expect();
    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(8_000);
      watch.alive();
    }
    expect(silence).not.toHaveBeenCalled();
    watch.settle();
    vi.advanceTimersByTime(60_000);
    expect(silence).not.toHaveBeenCalled();
  });

  it("uma mensagem atrasada, sem pedido em aberto, não liga a contagem", () => {
    const silence = vi.fn();
    const watch = watchWorker(silence, 10);
    watch.alive();
    vi.advanceTimersByTime(60_000);
    expect(silence).not.toHaveBeenCalled();
  });
});

describe("mensagem de erro do Worker", () => {
  it("as nossas passam como estão; as do navegador viram português, com nova tentativa", () => {
    expect(workerFailure(new Error('A parte "Frente" não pôde ser vestida.'))).toEqual({ message: 'A parte "Frente" não pôde ser vestida.', retry: false });
    for (const e of [new TypeError("Failed to fetch dynamically imported module"), new RangeError("Array buffer allocation failed"), "x", undefined]) {
      expect(workerFailure(e)).toEqual({ message: WORKER_CRASH_MESSAGE, retry: true });
    }
  });
});
