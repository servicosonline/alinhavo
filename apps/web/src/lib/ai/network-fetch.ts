import type { AiProvider } from "./failure";

/**
 * Erros de rede em que o pedido nem chegou ao provedor (endereço errado, servidor fora, porta fechada).
 * O Node (undici) dá 10 s para conectar e, quando estoura, a mensagem diz "Connect Timeout": os SDKs leem
 * qualquer "timed out"/"timeout" como tempo esgotado de resposta e jogam fora a causa. Em 20/12/2026 o
 * gateway do Claude não conectava, e o registro dizia "tempo esgotado" aos ~22 s (2 tentativas de 10 s).
 */
const CONNECT_CODES = new Set([
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_SOCKET",
  "ECONNREFUSED",
  "ECONNRESET",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "CERT_HAS_EXPIRED",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "ERR_TLS_CERT_ALTNAME_INVALID",
]);

/**
 * O endereço do gateway precisa ser http(s). Em 15/11/2026 uma chave (`sk-ant-…`) foi colada em
 * ANTHROPIC_BASE_URL na Vercel, e por um mês o Claude "não conectava" sem ninguém ver o porquê.
 */
export function isHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

type Cause = { code?: unknown; name?: unknown; message?: unknown; cause?: unknown };

/** O código de rede mais fundo na corrente de causas (o `fetch failed` do undici traz a causa dentro). */
export function networkCode(err: unknown): string | null {
  let e = err as Cause | undefined;
  for (let i = 0; e && i < 5; i++, e = e.cause as Cause | undefined) {
    if (typeof e.code === "string" && CONNECT_CODES.has(e.code)) return e.code;
    if (e.name === "ConnectTimeoutError") return "UND_ERR_CONNECT_TIMEOUT";
  }
  return null;
}

function hostOf(input: unknown): string {
  try {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : (input as { url?: string })?.url;
    return raw ? new URL(raw).host : "?";
  } catch {
    return "?";
  }
}

/**
 * `fetch` para os clientes de IA: o erro de conexão vai para o log com o endereço e o código, e volta como erro
 * de conexão (sem "timeout" no texto), então o SDK o registra como "conexao", não "tempo". O tempo-limite de
 * resposta do próprio SDK (abort) passa como está e continua "tempo". Nada da chave nem do corpo vai ao log.
 */
export function networkFetch(provider: AiProvider, base: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    try {
      return await base(input, init);
    } catch (err) {
      const code = networkCode(err);
      if (!code) throw err;
      const host = hostOf(input);
      console.error("[ia] sem conexão", { provider, host, code });
      // Sem o código no texto: "UND_ERR_CONNECT_TIMEOUT" casa com o /timed? ?out/ dos SDKs e voltaria a ser "tempo".
      throw new TypeError(`Sem conexão com ${host}`);
    }
  };
}
