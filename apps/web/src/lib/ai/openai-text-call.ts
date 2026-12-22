import type OpenAI from "openai";
import type { AiTextResult } from "./call";
import { AI_OUT_OF_CREDIT, AI_TEXT_MAX_TOKENS, AI_TEXT_REQUEST, aiCallFailure, aiReason } from "./failure";
import { PRODUCT_TEXT_SCHEMA, PRODUCT_TEXT_SYSTEM, productTextUserMessage, readProductTexts, type ProductFacts } from "./product-text";

/**
 * A reserva dos textos do produto: a OpenAI, quando o Claude (direto ou pelo gateway) falha. Mesmo pedido,
 * mesmo esquema e mesma leitura. O modelo vem de OPENAI_TEXT_MODEL (sem padrão: não se adivinha nome de
 * modelo). Recebe o cliente (o servidor cria; os testes passam um falso).
 */

/** Só o que a chamada usa do cliente. */
export type OpenAiTextClient = { responses: { create: OpenAI["responses"]["create"] } };

const FAIL = (error: string, extra: { model?: string | null; inputTokens?: number; outputTokens?: number; reason?: string } = {}): AiTextResult => ({
  ok: false,
  error,
  model: extra.model ?? null,
  inputTokens: extra.inputTokens ?? 0,
  outputTokens: extra.outputTokens ?? 0,
  reason: extra.reason,
});

export async function callProductTextsOpenAi(client: OpenAiTextClient, model: string, facts: ProductFacts): Promise<AiTextResult> {
  let response: OpenAI.Responses.Response;
  try {
    response = (await client.responses.create(
      {
        model,
        instructions: PRODUCT_TEXT_SYSTEM,
        input: productTextUserMessage(facts),
        max_output_tokens: AI_TEXT_MAX_TOKENS,
        text: { format: { type: "json_schema", name: "textos_produto", schema: { ...PRODUCT_TEXT_SCHEMA }, strict: true } },
      },
      AI_TEXT_REQUEST,
    )) as OpenAI.Responses.Response;
  } catch (err) {
    const { kind, reason } = aiCallFailure("openai", err);
    if (kind === "credito") return FAIL(AI_OUT_OF_CREDIT, { reason });
    if (kind === "chave" || kind === "permissao") return FAIL("A chave da IA de reserva não foi aceita. Confira OPENAI_API_KEY no servidor.", { reason });
    if (kind === "muitos_pedidos") return FAIL("A IA está com muitos pedidos agora. Tente de novo em um minuto.", { reason });
    if (kind === "desconhecido") return FAIL("Não foi possível falar com a IA agora.", { reason });
    return FAIL("A IA não respondeu agora. Tente de novo.", { reason });
  }

  const usage = { model: response.model, inputTokens: response.usage?.input_tokens ?? 0, outputTokens: response.usage?.output_tokens ?? 0 };
  const refused = response.output.some((o) => o.type === "message" && o.content.some((c) => c.type === "refusal"));
  if (refused) return FAIL("A IA não quis escrever sobre este produto. Revise os dados e tente de novo.", { ...usage, reason: aiReason("openai", "recusa") });
  if (response.status === "incomplete") return FAIL("O texto da IA saiu incompleto. Tente de novo.", { ...usage, reason: aiReason("openai", "cortado") });
  const texts = readProductTexts(response.output_text ?? "");
  if (!texts) return FAIL("A resposta da IA veio num formato inesperado. Tente de novo.", { ...usage, reason: aiReason("openai", "formato") });
  return { ok: true, texts, ...usage };
}
