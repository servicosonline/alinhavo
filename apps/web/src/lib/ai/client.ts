import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { isHttpUrl, networkFetch } from "./network-fetch";

/**
 * Cliente da Anthropic, só no servidor; nunca variável NEXT_PUBLIC_*, nunca no navegador.
 *
 * - Direto: ANTHROPIC_API_KEY.
 * - Pelo gateway (uso comercial, decisão de 15/11/2026): ANTHROPIC_BASE_URL com o endereço do gateway e
 *   ANTHROPIC_AUTH_TOKEN (vai como `Authorization: Bearer`) ou ANTHROPIC_API_KEY, conforme o gateway pede.
 *
 * Null quando nada está configurado, ou quando ANTHROPIC_BASE_URL não é um endereço http(s) (aí a reserva da
 * OpenAI pode responder sozinha, e o Superadmin › IA mostra o problema).
 */
export function getAiClient(): Anthropic | null {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim() || null;
  const authToken = process.env.ANTHROPIC_AUTH_TOKEN?.trim() || null;
  const baseURL = process.env.ANTHROPIC_BASE_URL?.trim() || undefined;
  if (!apiKey && !authToken) return null;
  if (baseURL && !isHttpUrl(baseURL)) {
    console.error("[ia] ANTHROPIC_BASE_URL não é um endereço http(s): o Claude fica desligado");
    return null;
  }
  return new Anthropic({ apiKey, authToken, baseURL, fetch: networkFetch("claude") });
}

/** Para a tela e o diagnóstico: por onde a IA de texto sai neste ambiente (sem expor chave nem endereço). */
export function aiTextRoute(): { claude: "direto" | "gateway" | "endereco-invalido" | null; openai: boolean; moodboard: "openai" | "claude" | null } {
  const baseURL = process.env.ANTHROPIC_BASE_URL?.trim();
  const hasKey = Boolean(process.env.ANTHROPIC_API_KEY?.trim() || process.env.ANTHROPIC_AUTH_TOKEN?.trim());
  const claude = !hasKey ? null : !baseURL ? "direto" : isHttpUrl(baseURL) ? "gateway" : "endereco-invalido";
  const openaiKey = Boolean(process.env.OPENAI_API_KEY?.trim());
  const claudeOn = claude !== null && claude !== "endereco-invalido";
  return {
    claude,
    openai: openaiKey && Boolean(process.env.OPENAI_TEXT_MODEL?.trim()),
    moodboard: openaiKey ? "openai" : claudeOn ? "claude" : null,
  };
}
