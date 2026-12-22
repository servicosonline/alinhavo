import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";

/**
 * Por que a IA falhou, num código curto que vai para ai_generations.error_reason ("claude:cortado",
 * "openai:credito:429") e para o log do servidor. A tela recebe só a mensagem em português; a mensagem do
 * provedor nunca vai para o banco. Motivo novo: entra aqui e em AI_FAILURE_LABEL (lib/admin.ts).
 */
export type AiFailureKind =
  | "chave"
  | "permissao"
  | "credito"
  | "muitos_pedidos"
  | "modelo"
  | "pedido_invalido"
  | "tempo"
  | "conexao"
  | "provedor"
  | "recusa"
  | "cortado"
  | "formato"
  | "desconhecido";
export type AiProvider = "claude" | "openai";

/**
 * Teto de saída e prazo das chamadas de texto. O raciocínio do modelo também gasta o teto: com 3.000 a resposta
 * podia acabar antes do texto. O prazo vale por tentativa: 2 no Claude e 2 na reserva = 4 min, dentro dos 5 min
 * (maxDuration) das páginas que chamam.
 */
export const AI_TEXT_MAX_TOKENS = 16_000;
export const AI_TEXT_REQUEST = { timeout: 60_000, maxRetries: 1 };

/**
 * Crédito ou cota esgotada é da conta do Alinhavo: a cliente não tem como resolver, então a mensagem não fala
 * dele. O motivo exato fica no Superadmin › IA.
 */
export const AI_OUT_OF_CREDIT = "A IA está fora do ar no momento. Já registramos a falha; tente mais tarde.";

export function aiFailureKind(provider: AiProvider, err: unknown): AiFailureKind {
  const sdk = provider === "claude" ? Anthropic : OpenAI;
  const { status, code, type } = (err ?? {}) as { status?: unknown; code?: unknown; type?: unknown };
  // Crédito acabado vem com status diferente em cada provedor: olha o código antes da classe.
  if (status === 402 || type === "billing_error" || code === "insufficient_quota" || type === "insufficient_quota" || code === "billing_hard_limit_reached") return "credito";
  // A Anthropic pode devolver a falta de crédito como pedido inválido, e só o texto diz.
  if (err instanceof sdk.BadRequestError) return /credit balance/i.test(err.message) ? "credito" : "pedido_invalido";
  if (err instanceof sdk.AuthenticationError) return "chave";
  if (err instanceof sdk.PermissionDeniedError) return "permissao";
  if (err instanceof sdk.NotFoundError) return "modelo";
  if (err instanceof sdk.RateLimitError) return "muitos_pedidos";
  if (err instanceof sdk.APIConnectionTimeoutError) return "tempo";
  if (err instanceof sdk.APIConnectionError) return "conexao";
  if (err instanceof sdk.APIError) return "provedor";
  return "desconhecido";
}

export const aiReason = (provider: AiProvider, kind: AiFailureKind, status?: unknown): string =>
  `${provider}:${kind}${typeof status === "number" && status >= 100 && status <= 999 ? `:${status}` : ""}`;

/** Classifica o erro da chamada e o deixa no log do servidor (sem a chave), com o id do pedido no provedor. */
export function aiCallFailure(provider: AiProvider, err: unknown): { kind: AiFailureKind; reason: string } {
  const kind = aiFailureKind(provider, err);
  const e = (err ?? {}) as { status?: unknown; requestID?: unknown; message?: unknown; cause?: { message?: unknown } };
  const reason = aiReason(provider, kind, e.status);
  // Erro de conexão: o SDK diz só "Connection error."; a causa (o endereço e o código) vem do networkFetch.
  const message = [e.message, e.cause?.message].filter(Boolean).join(" · ")
    .replace(/\bsk-[\w*.-]+/gi, "[chave]")
    .slice(0, 300);
  console.error("[ia] falha", { reason, requestId: e.requestID ?? null, message });
  return { kind, reason };
}

type Attempt = { ok: boolean; model: string | null; inputTokens: number; outputTokens: number; reason?: string; refused?: boolean };

/**
 * Primeiro um provedor, depois a reserva; null sem nenhum dos dois. Textos do produto: Claude e depois OpenAI;
 * moodboard: OpenAI e depois Claude. Recusa do primeiro (`refused`) não vai para a reserva: seria driblar o
 * filtro de segurança. Os tokens das duas tentativas somam; `failures` junta os
 * motivos, também quando a reserva salva.
 */
export async function withReserve<R extends Attempt>(
  primary: (() => Promise<R>) | null,
  reserve: { run: () => Promise<R>; model: string } | null,
): Promise<(R & { usedFallback: boolean; failures: string | null }) | null> {
  let first: R | null = null;
  if (primary) {
    first = await primary();
    if (first.ok || first.refused || !reserve) return { ...first, usedFallback: false, failures: first.reason ?? null };
  }
  if (!reserve) return null;
  const second = await reserve.run();
  return {
    ...second,
    // Sem resposta da reserva, fica o nome configurado: o registro sempre diz por onde passou.
    model: second.model ?? reserve.model,
    inputTokens: second.inputTokens + (first?.inputTokens ?? 0),
    outputTokens: second.outputTokens + (first?.outputTokens ?? 0),
    usedFallback: first !== null,
    failures: [first?.reason, second.reason].filter(Boolean).join(" ") || null,
  };
}
