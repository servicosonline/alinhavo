import { callProductTexts, type AiClient, type AiTextResult } from "./call";
import { withReserve } from "./failure";
import { callProductTextsOpenAi, type OpenAiTextClient } from "./openai-text-call";
import type { ProductFacts } from "./product-text";

/**
 * Textos do produto com reserva: primeiro o Claude (direto ou pelo gateway); se ele falhar por erro de
 * chamada, cota, formato ou texto cortado, a OpenAI. Recusa do Claude não vai para a reserva (seria driblar
 * o filtro de segurança). Os tokens das duas tentativas somam no registro; o modelo é o da última.
 */
export type TextProviders = {
  claude: AiClient | null;
  openai: { client: OpenAiTextClient; model: string } | null;
};

export type GeneratedTexts = AiTextResult & { usedFallback: boolean; failures: string | null };

export async function generateProductTexts({ claude, openai }: TextProviders, facts: ProductFacts): Promise<GeneratedTexts> {
  const result = await withReserve<AiTextResult>(
    claude && (() => callProductTexts(claude, facts)),
    openai && { run: () => callProductTextsOpenAi(openai.client, openai.model, facts), model: openai.model },
  );
  return (
    result ?? { ok: false, error: "A IA ainda não foi configurada neste ambiente.", model: null, inputTokens: 0, outputTokens: 0, usedFallback: false, failures: null }
  );
}
