import { describe, expect, it } from "vitest";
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
    if (res.ok) {
      expect(res.suggestion.colors).toHaveLength(1);
      expect(res.suggestion.colors[0]!.name).toBe("Brisa Cru");
    }
  });
});
