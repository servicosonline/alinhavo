import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/origin", () => ({ getOrigin: async () => "https://app.x" }));
vi.mock("./settings-forms", () => ({ AiConnectorForm: () => null }));
const { AiConnectorCard } = await import("./ai-connector-card");

const CODIGO = "22222222-2222-4222-8222-222222222222";
const cartao = async (p: Partial<Parameters<typeof AiConnectorCard>[0]> = {}) => renderToStaticMarkup(await AiConnectorCard({ orgId: "o", enabled: true, isOwner: true, inPlan: true, ...p }));

describe("cartão do conector", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("ligado mostra o endereço e o código para copiar", async () => {
    vi.stubEnv("AI_CONNECTOR_CLAUDE_CLIENT_ID", CODIGO);
    const html = await cartao();
    expect(html).toContain("https://app.x/api/mcp");
    expect(html).toContain(CODIGO);
    expect(await cartao({ enabled: false })).not.toContain(CODIGO);
  });
  it("sem o código, ou com uma senha no lugar dele, diz que falta e não mostra o valor", async () => {
    for (const valor of ["", "sb_secret_abc"]) {
      vi.stubEnv("AI_CONNECTOR_CLAUDE_CLIENT_ID", valor);
      const html = await cartao();
      expect(html).toContain("falta o código");
      expect(html).not.toMatch(/sb_secret/);
    }
  });
});
