import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aiFailureKind } from "./failure";
import { isHttpUrl, networkCode, networkFetch } from "./network-fetch";

/** O que o undici joga quando não conecta em 10 s: "fetch failed" com a causa dentro. */
function connectTimeout(host: string) {
  const cause = Object.assign(new Error(`Connect Timeout Error (attempted address: ${host}:443, timeout: 10000ms)`), {
    name: "ConnectTimeoutError",
    code: "UND_ERR_CONNECT_TIMEOUT",
  });
  return new TypeError("fetch failed", { cause });
}

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  log = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => log.mockRestore());

describe("fetch da IA: sem conexão não é tempo esgotado", () => {
  it("acha o código de rede dentro da causa", () => {
    expect(networkCode(connectTimeout("gw.exemplo"))).toBe("UND_ERR_CONNECT_TIMEOUT");
    expect(networkCode(new TypeError("fetch failed", { cause: Object.assign(new Error("x"), { code: "ENOTFOUND" }) }))).toBe("ENOTFOUND");
    expect(networkCode(new DOMException("aborted", "AbortError"))).toBeNull();
    expect(networkCode(null)).toBeNull();
  });

  it("no Claude, o gateway que não conecta vira 'conexao', com o endereço no log", async () => {
    const base = vi.fn(async () => {
      throw connectTimeout("gw.exemplo");
    }) as unknown as typeof fetch;
    const client = new Anthropic({ apiKey: "sk-ant-teste", baseURL: "https://gw.exemplo", fetch: networkFetch("claude", base), maxRetries: 0 });
    const err = await client.messages
      .create({ model: "claude-opus-5-5", max_tokens: 10, messages: [{ role: "user", content: "oi" }] })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Anthropic.APIConnectionError);
    expect(aiFailureKind("claude", err)).toBe("conexao");
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).toContain("gw.exemplo");
    expect(logged).toContain("UND_ERR_CONNECT_TIMEOUT");
    expect(logged).not.toContain("sk-ant-teste");
  });

  it("na OpenAI também", async () => {
    const base = vi.fn(async () => {
      throw connectTimeout("api.openai.com");
    }) as unknown as typeof fetch;
    const client = new OpenAI({ apiKey: "sk-teste", fetch: networkFetch("openai", base), maxRetries: 0 });
    const err = await client.responses.create({ model: "m", input: "oi" }).catch((e: unknown) => e);
    expect(aiFailureKind("openai", err)).toBe("conexao");
  });

  it("o tempo-limite de resposta do próprio SDK continua 'tempo'", async () => {
    const base = ((_: unknown, init?: RequestInit) =>
      new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))))) as typeof fetch;
    const client = new Anthropic({ apiKey: "sk-ant-teste", fetch: networkFetch("claude", base), maxRetries: 0, timeout: 20 });
    const err = await client.messages
      .create({ model: "claude-opus-5-5", max_tokens: 10, messages: [{ role: "user", content: "oi" }] })
      .catch((e: unknown) => e);
    expect(aiFailureKind("claude", err)).toBe("tempo");
  });

  it("resposta do provedor passa sem mexer", async () => {
    const base = vi.fn(async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
    const res = await networkFetch("claude", base)("https://api.exemplo/v1");
    expect(res.status).toBe(200);
    expect(log).not.toHaveBeenCalled();
  });
});

describe("endereço do gateway", () => {
  it("só aceita http(s): uma chave colada no lugar do endereço é recusada", () => {
    expect(isHttpUrl("https://gateway.exemplo/anthropic")).toBe(true);
    expect(isHttpUrl("http://localhost:8080")).toBe(true);
    expect(isHttpUrl("sk-ant-api03-abc")).toBe(false);
    expect(isHttpUrl("gateway.exemplo")).toBe(false);
    expect(isHttpUrl("")).toBe(false);
  });
});
