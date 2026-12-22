import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aiCallFailure, aiFailureKind } from "./failure";

const claudeError = (status: number, type: string, message = "x") =>
  Anthropic.APIError.generate(status, { type: "error", error: { type, message } }, message, new Headers({ "request-id": "req_1" }));
const openaiError = (status: number, code: string | null, message = "x") =>
  OpenAI.APIError.generate(status, { error: { code, message, type: code } }, message, new Headers());

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  log = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => log.mockRestore());

describe("motivo da falha da IA", () => {
  it("separa chave, crédito, cota, modelo, pedido, tempo e conexão nos dois provedores", () => {
    expect(aiFailureKind("claude", claudeError(401, "authentication_error"))).toBe("chave");
    expect(aiFailureKind("claude", claudeError(403, "permission_error"))).toBe("permissao");
    expect(aiFailureKind("claude", claudeError(404, "not_found_error"))).toBe("modelo");
    expect(aiFailureKind("claude", claudeError(429, "rate_limit_error"))).toBe("muitos_pedidos");
    expect(aiFailureKind("claude", claudeError(400, "invalid_request_error", "max_tokens: inválido"))).toBe("pedido_invalido");
    expect(aiFailureKind("claude", claudeError(400, "invalid_request_error", "Your credit balance is too low"))).toBe("credito");
    expect(aiFailureKind("claude", claudeError(529, "overloaded_error"))).toBe("provedor");
    expect(aiFailureKind("claude", new Anthropic.APIConnectionTimeoutError())).toBe("tempo");
    expect(aiFailureKind("claude", new Anthropic.APIConnectionError({ message: "x" }))).toBe("conexao");
    expect(aiFailureKind("openai", openaiError(429, "insufficient_quota"))).toBe("credito");
    expect(aiFailureKind("openai", openaiError(400, "billing_hard_limit_reached"))).toBe("credito");
    expect(aiFailureKind("openai", openaiError(429, "rate_limit_exceeded"))).toBe("muitos_pedidos");
    expect(aiFailureKind("openai", new OpenAI.APIConnectionTimeoutError())).toBe("tempo");
    expect(aiFailureKind("claude", new Error("x"))).toBe("desconhecido");
    expect(aiFailureKind("claude", null)).toBe("desconhecido");
  });

  it("o registro leva provedor, motivo e status; o log leva o id do pedido, sem a chave", () => {
    const r = aiCallFailure("claude", claudeError(401, "authentication_error", "invalid key sk-ant-abc123"));
    expect(r).toEqual({ kind: "chave", reason: "claude:chave:401" });
    expect(log).toHaveBeenCalledOnce();
    const logged = JSON.stringify(log.mock.calls[0]);
    expect(logged).toContain("req_1");
    expect(logged).not.toContain("abc123");
  });
});
