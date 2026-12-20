/**
 * O que a tela faz quando o Worker da Prova não responde ou quebra. Sem React:
 * a Prova de um tamanho, o Acabamento e a grade usam daqui.
 */

/**
 * Silêncio (s) depois do qual o Worker é dado por perdido. Montar a Prova leva
 * poucos segundos, mesmo com o corpo realista, e o Acabamento manda o
 * andamento a cada quadro: um minuto calado é travamento, não lentidão.
 */
export const WORKER_SILENCE_S = 60;

export const WORKER_SILENT_MESSAGE = "A Prova parou de responder e foi encerrada. Tente de novo; se repetir, mude o tamanho ou confira o molde no editor.";
export const WORKER_CRASH_MESSAGE = "A Prova parou no meio (o navegador pode ter ficado sem memória ou sem internet). Tente de novo.";

export type WorkerWatch = {
  /** Um pedido foi feito: a partir de agora, silêncio conta. */
  expect: () => void;
  /** Chegou uma mensagem: a contagem recomeça (se havia um pedido). */
  alive: () => void;
  /** O pedido terminou (ou foi cancelado): silêncio volta a ser normal. */
  settle: () => void;
};

/**
 * Vigia de um Worker: chama `onSilence` uma vez se, com um pedido em aberto,
 * ele passar `seconds` sem mandar nada. Conta batidas de 1 s em vez de olhar o
 * relógio: um computador que dormiu no meio acorda com uma batida só, e não
 * com o prazo vencido.
 */
export function watchWorker(onSilence: () => void, seconds = WORKER_SILENCE_S): WorkerWatch {
  let timer: ReturnType<typeof setInterval> | null = null;
  let silent = 0;
  const settle = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };
  return {
    expect: () => {
      settle();
      silent = 0;
      timer = setInterval(() => {
        if (++silent < seconds) return;
        settle();
        onSilence();
      }, 1000);
    },
    alive: () => {
      silent = 0;
    },
    settle,
  };
}

/**
 * Mensagem de um erro de dentro do Worker. As nossas são `Error` simples, já
 * em português; as do navegador (TypeError, falta de memória, arquivo que não
 * carregou) vêm em inglês e viram um texto que a pessoa entende, com a chance
 * de tentar de novo.
 */
export function workerFailure(err: unknown): { message: string; retry: boolean } {
  if (err instanceof Error && err.constructor === Error && err.name === "Error") return { message: err.message, retry: false };
  return { message: WORKER_CRASH_MESSAGE, retry: true };
}
