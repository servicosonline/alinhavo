import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import {
  collectionMoodboardUserMessage,
  generateCollectionMoodboard,
  readCollectionMoodboardSuggestion,
} from "./collection-moodboard";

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

  it("usa o Claude e faz fallback para OpenAI quando o primeiro falha", async () => {
    const facts = {
      colecao: { nome: "Verão Solar", temporada: "Verão 2027", rascunhoAtual: "Litoral brasileiro" },
      tecidos: [{ nome: "Linho Puro", composicao: "100% Linho", gramaturaGm2: 180 }],
    };
    expect(collectionMoodboardUserMessage(facts)).toContain("Verão Solar");

    const fakeClaudeFail = {
      beta: {
        messages: {
          create: async () => {
            throw new Error("network");
          },
        },
      },
    };
    const fakeOpenAiOk = {
      responses: {
        create: async () => ({
          model: "gpt-4.1-mini",
          usage: { input_tokens: 80, output_tokens: 140 },
          output_text: JSON.stringify({
            moodboard: "Silhuetas fluidas em linho com tingimento natural.",
            cartela: [{ name: "Brisa Cru", hex: "#F4EFE6", pantone: "11-0105 TCX (aprox.)" }],
          }),
        }),
      },
    };

    const res = await generateCollectionMoodboard(
      {
        claude: fakeClaudeFail as never,
        openai: { client: fakeOpenAiOk as never, model: "gpt-4.1-mini" },
      },
      facts,
    );
    expect(res.ok).toBe(true);
    expect(res.usedFallback).toBe(true);
    // Deu certo pela reserva, e o motivo de o Claude ter falhado fica no registro.
    expect(res.failures).toBe("claude:desconhecido");
    if (res.ok) {
      expect(res.suggestion.colors).toHaveLength(1);
      expect(res.suggestion.colors[0]!.name).toBe("Brisa Cru");
    }
  });

  const FACTS = { colecao: { nome: "Verão", temporada: null, rascunhoAtual: null }, tecidos: [] };
  const claude = (result: object | Error) => {
    const create = vi.fn(async () => {
      if (result instanceof Error) throw result;
      return { model: "claude-opus-5-5", stop_reason: "end_turn", content: [], usage: { input_tokens: 10, output_tokens: 20 }, ...result };
    });
    return { create, client: { beta: { messages: { create } } } as never };
  };
  const openai = (response: object) => {
    const create = vi.fn(async () => ({ model: "gpt-teste", status: "completed", output: [], output_text: "", usage: { input_tokens: 1, output_tokens: 2 }, ...response }));
    return { create, provider: { client: { responses: { create } } as never, model: "gpt-teste" } };
  };

  it("resposta cortada é 'cortado', não formato; o teto tem folga para o raciocínio", async () => {
    const c = claude({ stop_reason: "max_tokens", content: [{ type: "text", text: '{"moodboard":"Lin' }] });
    const r = await generateCollectionMoodboard({ claude: c.client, openai: null }, FACTS);
    expect(r).toMatchObject({ ok: false, failures: "claude:cortado", outputTokens: 20 });
    const [params] = c.create.mock.calls[0] as unknown as [{ max_tokens: number }];
    expect(params.max_tokens).toBeGreaterThanOrEqual(16_000);
  });

  it("os dois falham: os dois motivos ficam, e a tela recebe só a mensagem em português", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const err = Anthropic.APIError.generate(401, { error: { type: "authentication_error", message: "bad key" } }, "bad key", new Headers());
    const r = await generateCollectionMoodboard({ claude: claude(err).client, openai: openai({ status: "incomplete" }).provider }, FACTS);
    log.mockRestore();
    expect(r).toMatchObject({ ok: false, usedFallback: true, failures: "claude:chave:401 openai:cortado", model: "gpt-teste" });
    if (!r.ok) expect(r.error).toMatch(/incompleta/);
  });

  it("recusa do Claude não vai para a reserva", async () => {
    const o = openai({});
    const r = await generateCollectionMoodboard({ claude: claude({ stop_reason: "refusal" }).client, openai: o.provider }, FACTS);
    expect(r).toMatchObject({ ok: false, usedFallback: false, failures: "claude:recusa" });
    expect(o.create).not.toHaveBeenCalled();
  });
});
