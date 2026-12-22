import { describe, expect, it } from "vitest";
import {
  approvalErrorMessage,
  approvalLink,
  approvalLinkState,
  closeApprovalConfirm,
  deleteApprovalConfirm,
  formatDate,
  readSettings,
  settingsLabel,
} from "./approval";

describe("aprovação", () => {
  it("lê as configurações guardadas sem confiar no formato", () => {
    expect(readSettings({ size: "M", fabric: "planoLeve", pose: "em-pe", extra: 1 })).toEqual({
      size: "M",
      fabric: "planoLeve",
      pose: "em-pe",
    });
    expect(readSettings(null)).toEqual({});
    expect(readSettings([1, 2])).toEqual({});
    expect(readSettings({ size: 42, fabric: "x".repeat(41) })).toEqual({ size: undefined, fabric: undefined, pose: undefined });
  });

  it("escreve as configurações em português", () => {
    expect(settingsLabel({ size: "M", fabric: "planoLeve", pose: "em-pe" })).toBe("Tamanho M · Plano leve · Em pé");
    expect(settingsLabel({ fabric: "jeans" })).toBe("Jeans");
    expect(settingsLabel({})).toBe("");
  });

  it("diz se as imagens mostram a peça antes ou depois de lavar (13.7)", () => {
    expect(settingsLabel(readSettings({ size: "40", cloth: "lavada" }))).toBe("Tamanho 40 · peça depois de lavar");
    expect(settingsLabel(readSettings({ size: "40", cloth: "costurada" }))).toBe("Tamanho 40 · peça antes de lavar");
    expect(readSettings({ cloth: "outra" }).cloth).toBeUndefined();
  });

  it("diz a lavagem do jeans que as imagens mostram (14.2)", () => {
    expect(settingsLabel(readSettings({ size: "40", fabric: "Jeans", wash: "escura" }))).toBe("Tamanho 40 · Jeans · lavagem escura");
    expect(readSettings({ wash: "rasgada" }).wash).toBeUndefined();
    expect(readSettings({ wash: "crua" }).wash).toBe("crua");
  });

  it("monta o link sem barra dobrada", () => {
    expect(approvalLink("https://app.com/", "abc")).toBe("https://app.com/aprovar/abc");
  });

  it("mostra só as mensagens que são nossas", () => {
    expect(approvalErrorMessage({ code: "42501" })).toMatch(/não tem o acesso "Aprovação da cliente"/);
    expect(approvalErrorMessage({ code: "P0002" })).toMatch(/não vale mais/);
    expect(approvalErrorMessage({ code: "23505" })).toMatch(/já foi respondida/);
    expect(approvalErrorMessage({ code: "22023", message: "Conte o que precisa ser ajustado." })).toBe(
      "Conte o que precisa ser ajustado.",
    );
    expect(approvalErrorMessage({ code: "XX000", message: "relation public.x does not exist" })).toMatch(/Não foi possível/);
  });

  it("formata a data no fuso de São Paulo", () => {
    expect(formatDate("2026-11-15T02:00:00Z")).toBe("14/11/2026");
    expect(formatDate("lixo")).toBe("");
  });

  it("link encerrado: a mensagem do banco chega à cliente", () => {
    expect(approvalErrorMessage({ code: "22023", message: "Este link foi encerrado pela confecção." })).toBe(
      "Este link foi encerrado pela confecção.",
    );
  });

  it("situação do link: encerrado vence o prazo", () => {
    const now = "2026-12-20T12:00:00Z";
    expect(approvalLinkState({ expires_at: "2026-12-30T00:00:00Z", closed_at: null }, now)).toBe("aberto");
    expect(approvalLinkState({ expires_at: "2026-12-01T00:00:00Z", closed_at: null }, now)).toBe("vencido");
    expect(approvalLinkState({ expires_at: "2026-12-01T00:00:00Z", closed_at: "2026-11-30T00:00:00Z" }, now)).toBe("encerrado");
  });

  it("confirmação de encerrar diz o que a cliente perde e que não reabre", () => {
    const pend = closeApprovalConfirm({ status: "pendente", video_path: null });
    expect(pend).toContain("deixa de ver as imagens e não consegue mais responder");
    expect(pend).toContain("não reabre");
    expect(pend).not.toMatch(/vídeo|resposta/);
    const aprov = closeApprovalConfirm({ status: "aprovado", video_path: "o/a/video.mp4" });
    expect(aprov).toContain("as imagens e o vídeo 360°");
    expect(aprov).toContain("A resposta dela fica guardada");
    expect(aprov).toContain("não reabre");
  });

  it("confirmação de apagar diz o que some", () => {
    const pend = deleteApprovalConfirm({ status: "pendente", video_path: null });
    expect(pend).toContain("Somem as imagens,");
    expect(pend).not.toMatch(/vídeo|Resultados|resposta/);
    const aprov = deleteApprovalConfirm({ status: "aprovado", video_path: "o/a/video.mp4" });
    expect(aprov).toContain("as imagens, o vídeo 360° e a resposta da cliente");
    expect(aprov).toContain("Resultados");
    expect(deleteApprovalConfirm({ status: "ajustes", video_path: null })).not.toContain("Resultados");
  });
});
