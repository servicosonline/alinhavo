/**
 * Regras da aprovação por link que o app usa nos dois lados (painel e página
 * pública). Puras, para testar sem banco.
 */

import { FABRIC_PRESETS, FABRICS } from "@alinhavo/cloth";
import { clothStateText, readClothState, type ClothState } from "./cloth-state";
import { POSE_NAME as POSE_LABELS } from "./poses";
import { WASHES, type WashId } from "./wash";

export const APPROVAL_DAYS = [7, 14, 30] as const;
export type ApprovalDays = (typeof APPROVAL_DAYS)[number];

/**
 * `cloth`: peça antes ou depois de lavar (Fase 13.7); só com o encolhimento aplicado no molde.
 * `wash`: a lavagem do jeans nas imagens (Fase 14.2); só com jeans e sem a foto do tecido.
 */
export type ApprovalSettings = { size?: string; fabric?: string; pose?: string; cloth?: ClothState; wash?: WashId };

/** A lavagem guardada, só se for uma das conhecidas. */
export function readWash(raw: unknown): WashId | undefined {
  return WASHES.find((w) => w.id === raw)?.id;
}

const FABRIC_NAME: Record<string, string> = Object.fromEntries(FABRIC_PRESETS.map((id) => [id, FABRICS[id].name]));
const POSE_NAME: Record<string, string> = POSE_LABELS;

export const STATUS_LABEL = { pendente: "Aguardando resposta", aprovado: "Aprovado", ajustes: "Pediu ajustes" } as const;

/** Lê as configurações guardadas (jsonb), aceitando só textos curtos conhecidos. */
export function readSettings(raw: unknown): ApprovalSettings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const r = raw as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" && v.length > 0 && v.length <= 40 ? v : undefined);
  const wash = readWash(r.wash);
  return { size: text(r.size), fabric: text(r.fabric), pose: text(r.pose), cloth: readClothState(r.cloth), ...(wash ? { wash } : {}) };
}

/** "Tamanho M · Plano leve · Em pé" (o que faltar fica de fora). */
export function settingsLabel(settings: ApprovalSettings): string {
  return [
    settings.size && `Tamanho ${settings.size}`,
    settings.fabric && (FABRIC_NAME[settings.fabric] ?? settings.fabric),
    settings.pose && (POSE_NAME[settings.pose] ?? settings.pose),
    settings.cloth && clothStateText(settings.cloth),
    settings.wash && `lavagem ${(WASHES.find((w) => w.id === settings.wash)?.name ?? settings.wash).toLowerCase()}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function approvalLink(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, "")}/aprovar/${token}`;
}

/** Erro do Supabase (só o que importa aqui). */
export type DbError = { code?: string; message?: string };

/**
 * Mensagem para a tela. Os textos das funções do banco são nossos e em
 * português (códigos 22023, P0002 e 23505), então podem aparecer; o resto
 * vira mensagem genérica, para não vazar detalhe interno.
 */
export function approvalErrorMessage(error: DbError): string {
  switch (error.code) {
    case "42501":
      return "Você não tem o acesso \"Aprovação da cliente\". Peça ao dono ou a um admin da organização.";
    case "P0002":
      return "Este link de aprovação não vale mais (vencido ou inválido).";
    case "23505":
      return "Esta aprovação já foi respondida.";
    case "22023":
      return error.message && error.message.length <= 200 ? error.message : "Dados inválidos.";
    default:
      return "Não foi possível concluir agora. Tente de novo em instantes.";
  }
}

/** Data em português curta: "14/11/2026". */
export function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

/** Situação do link para quem tem conta: aberto, vencido ou encerrado pela confecção (Fase 14.3). */
export type ApprovalLinkState = "aberto" | "vencido" | "encerrado";

export function approvalLinkState(a: { expires_at: string; closed_at: string | null }, nowIso: string): ApprovalLinkState {
  if (a.closed_at) return "encerrado";
  return a.expires_at <= nowIso ? "vencido" : "aberto";
}

/** Confirmação de "Encerrar link": o que a cliente perde, o que fica guardado e que o link não reabre. */
export function closeApprovalConfirm(a: { status: keyof typeof STATUS_LABEL; video_path: string | null }): string {
  const media = a.video_path ? "as imagens e o vídeo 360°" : "as imagens";
  const pending = a.status === "pendente";
  const loses = pending ? `A cliente deixa de ver ${media} e não consegue mais responder.` : `A cliente deixa de ver ${media}.`;
  const kept = pending ? "Aqui no painel nada é apagado." : "A resposta dela fica guardada aqui no painel.";
  return `Encerrar este link? ${loses} ${kept} O link não reabre: para mostrar de novo, peça outra aprovação na Prova.`;
}

/**
 * Confirmação de "Apagar": diz o que some. O vídeo só se houver; Resultados só
 * no aprovado (é o que conta lá). Encerrar o link não apaga nada disso.
 */
export function deleteApprovalConfirm(a: { status: keyof typeof STATUS_LABEL; video_path: string | null }): string {
  const what = ["as imagens", a.video_path ? "o vídeo 360°" : null, a.status !== "pendente" ? "a resposta da cliente" : null].filter(Boolean);
  const list = what.length > 1 ? `${what.slice(0, -1).join(", ")} e ${what[what.length - 1]}` : what[0];
  const results = a.status === "aprovado" ? " A aprovação sai da conta de Resultados." : "";
  return `Apagar esta aprovação? Somem ${list}, e não dá para desfazer.${results} Para só fechar o link, use "Encerrar link".`;
}
