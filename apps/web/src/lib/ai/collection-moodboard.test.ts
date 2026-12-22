import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { describe, expect, it, vi } from "vitest";
import {
  collectionMoodboardUserMessage,
  generateCollectionMoodboard,
  MOODBOARD_OPENAI_MODEL,
  readCollectionMoodboardSuggestion,
} from "./collection-moodboard";
import { AI_OUT_OF_CREDIT } from "./failure";

describe("IA no Gate 2 · Moodboard e Cartela de Cores", () => {
  it("lê e normaliza a resposta JSON de moodboard e cartela Pantone/HEX", () => {
    const raw = JSON.stringify({
      moodboard: "Coleção inspirada na alfaiataria descomplicada de verão em linho e viscose.",
      cartela: [
        { name: "Areia Duna", hex: "#e6dccf", pantone: "12-0709 TCX (aprox.)" },
        { name: "Terracota Sol", hex: "#C85A32", pantone: "16-1529 TCX (aprox.)" },
      ],
    });
    const res = readCollectionMoodboardSuggestion(raw);
    expect(res).toEqual({
      moodboardNotes: "Coleção inspirada na alfaiataria descomplicada de verão em linho e viscose.",
      colors: [
        { name: "Areia Duna", hex: "#E6DCCF", pantone: "12-0709 TCX (aprox.)" },
        { name: "Terracota Sol", hex: "#C85A32", pantone: "16-1529 TCX (aprox.)" },
      ],
    });
    expect(readCollectionMoodboardSuggestion("invalido")).toBeNull();
    expect(readCollectionMoodboardSuggestion(JSON.stringify({ moodboard: "", cartela: [] }))).toBeNull();
  });

  it("HEX que não dá para ler fica vazio, com o formato no log", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = readCollectionMoodboardSuggestion(JSON.stringify({ moodboard: "Inverno", cartela: [{ name: "Índigo", hex: "1b2a4b", pantone: "" }, { name: "Musgo", hex: "verde", pantone: "" }] }));
    expect(res?.colors.map((c) => c.hex)).toEqual(["#1B2A4B", ""]);
    expect(warn).toHaveBeenCalledWith("[ia] moodboard: HEX não reconhecido", ["1b2a4b", "verde"]);
    warn.mockRestore();
  });

  it("a mensagem leva os fatos da coleção", () => {
    expect(collectionMoodboardUserMessage({ colecao: { nome: "Verão Solar", temporada: null, rascunhoAtual: null }, tecidos: [] })).toContain("Verão Solar");
  });

  const FACTS = { colecao: { nome: "Verão", temporada: null, rascunhoAtual: null }, tecidos: [] };
  const claude = (result: object | Error) => {
    const create = vi.fn(async () => {
      if (result instanceof Error) throw result;
      return { model: "claude-opus-5-5", stop_reason: "end_turn", content: [], usage: { input_tokens: 10, output_tokens: 20 }, ...result };
    });
    return { create, client: { beta: { messages: { create } } } as never };
  };
  const openai = (response: object | Error, model = "gpt-teste") => {
    const create = vi.fn(async () => {
      if (response instanceof Error) throw response;
      return { model, status: "completed", output: [], output_text: "", usage: { input_tokens: 1, output_tokens: 2 }, ...response };
    });
    return { create, provider: { client: { responses: { create } } as never, model } };
  };
  const SUGGESTION = JSON.stringify({
    moodboard: "Silhuetas fluidas em linho com tingimento natural.",
    cartela: [{ name: "Brisa Cru", hex: "#F4EFE6", pantone: "11-0105 TCX (aprox.)" }],
  });
  const semCredito = () =>
    OpenAI.APIError.generate(429, { error: { code: "insufficient_quota", type: "insufficient_quota", message: "x" } }, "x", new Headers());

  it("a OpenAI responde primeiro, e o Claude nem é chamado", async () => {
    const c = claude({});
    const o = openai({ output_text: SUGGESTION }, MOODBOARD_OPENAI_MODEL);
    const r = await generateCollectionMoodboard({ claude: c.client, openai: o.provider }, FACTS);
    expect(r).toMatchObject({ ok: true, usedFallback: false, failures: null, model: MOODBOARD_OPENAI_MODEL, suggestion: { colors: [{ name: "Brisa Cru" }] } });
    expect(c.create).not.toHaveBeenCalled();
    const [params] = o.create.mock.calls[0] as unknown as [{ max_output_tokens: number; reasoning?: object }];
    expect(params).toMatchObject({ model: MOODBOARD_OPENAI_MODEL, reasoning: { effort: "low" } });
    expect(params.max_output_tokens).toBeGreaterThanOrEqual(16_000);
  });

  it("outro modelo em OPENAI_TEXT_MODEL vai sem o esforço, que ele pode não aceitar", async () => {
    const o = openai({ output_text: SUGGESTION });
    await generateCollectionMoodboard({ claude: null, openai: o.provider }, FACTS);
    expect((o.create.mock.calls[0] as unknown as [object])[0]).not.toHaveProperty("reasoning");
  });

  it("a OpenAI falha: o Claude responde, o motivo fica no registro e os tokens somam", async () => {
    const c = claude({ content: [{ type: "text", text: SUGGESTION }] });
    const r = await generateCollectionMoodboard({ claude: c.client, openai: openai({ status: "incomplete" }).provider }, FACTS);
    expect(r).toMatchObject({ ok: true, usedFallback: true, failures: "openai:cortado", model: "claude-opus-5-5", outputTokens: 22 });
  });

  it("sem a chave da OpenAI, o Claude responde sozinho; resposta cortada é 'cortado', com folga para o raciocínio", async () => {
    const c = claude({ stop_reason: "max_tokens", content: [{ type: "text", text: '{"moodboard":"Lin' }] });
    const r = await generateCollectionMoodboard({ claude: c.client, openai: null }, FACTS);
    expect(r).toMatchObject({ ok: false, usedFallback: false, failures: "claude:cortado", outputTokens: 20 });
    const [params] = c.create.mock.calls[0] as unknown as [{ max_tokens: number }];
    expect(params.max_tokens).toBeGreaterThanOrEqual(16_000);
  });

  it("crédito esgotado nos dois: mensagem própria na tela, sem falar de crédito, e os dois motivos no registro", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const err = Anthropic.APIError.generate(400, { error: { type: "invalid_request_error", message: "Your credit balance is too low" } }, "Your credit balance is too low", new Headers());
    const r = await generateCollectionMoodboard({ claude: claude(err).client, openai: openai(semCredito()).provider }, FACTS);
    log.mockRestore();
    expect(r).toMatchObject({ ok: false, error: AI_OUT_OF_CREDIT, usedFallback: true, failures: "openai:credito:429 claude:credito:400" });
    expect(AI_OUT_OF_CREDIT).not.toMatch(/crédito|cota|configura/i);
  });

  it("recusa da OpenAI não vai para o Claude", async () => {
    const c = claude({});
    const o = openai({ output: [{ type: "message", content: [{ type: "refusal", refusal: "x" }] }] });
    const r = await generateCollectionMoodboard({ claude: c.client, openai: o.provider }, FACTS);
    expect(r).toMatchObject({ ok: false, usedFallback: false, failures: "openai:recusa" });
    expect(c.create).not.toHaveBeenCalled();
  });
});
