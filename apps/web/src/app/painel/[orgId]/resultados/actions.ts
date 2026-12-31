"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { dbErrorMessage } from "@/lib/db-error";
import { isUuid } from "@/lib/ids";
import { canSeeValues, noAccessText } from "@/lib/member-access";
import { getMember } from "@/lib/org-access";
import { parseBrNumber } from "@/lib/landing/savings";
import { pilotsOutlier, pilotsOutlierText } from "@/lib/roi";
import { createClient } from "@/lib/supabase/server";

// Permissão de verdade: RLS (dono e admin escrevem). Aqui: login, leitura dos números e mensagens.

const TEXTS = { noPermission: "Só dono e admin mudam os resultados.", fallback: "Não foi possível salvar agora. Tente de novo em instantes." };

/** Número do formulário ("1,8", "2.000"); vazio = 0. */
const num = (f: FormData, k: string) => parseBrNumber(String(f.get(k) ?? ""));
const int = (v: number) => Math.round(v);

/** Como era a operação antes da Sartelia, e a meta de economia por mês. */
export async function saveRoiSettings(orgId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Entre de novo para continuar." };
  if (!isUuid(orgId)) return { error: "Organização inválida." };
  const efficiency = num(formData, "efficiency_pct");
  if (efficiency && (efficiency <= 0 || efficiency >= 100)) return { error: "O aproveitamento vai de 1 a 99%." };
  const goal = num(formData, "goal");
  const row = {
    pilots_per_month: int(num(formData, "pilots_per_month")),
    fabric_per_pilot_mm: int(num(formData, "fabric_per_pilot_m") * 1000),
    price_per_meter_cents: int(num(formData, "price_per_meter") * 100),
    hours_per_pilot: Math.round(num(formData, "hours_per_pilot") * 100) / 100,
    hour_rate_cents: int(num(formData, "hour_rate") * 100),
    monthly_fabric_mm: int(num(formData, "monthly_fabric_m") * 1000),
    efficiency_pct: efficiency || null,
    goal_monthly_cents: goal ? int(goal * 100) : null,
  };
  if (row.pilots_per_month > 2000) return { error: "Até 2.000 pilotos por mês." };

  const supabase = await createClient();
  // A função grava tudo de uma vez: sem os três campos de valor, o que está salvo seria apagado (Fase 18.5).
  const sent = ["price_per_meter", "hour_rate", "goal"].every((k) => formData.has(k));
  if (!sent || !canSeeValues(await getMember(supabase, orgId, user.id))) return { error: noAccessText("valores") };
  const { error } = await supabase.rpc("save_roi_settings", {
    p_org_id: orgId,
    p_pilots_per_month: row.pilots_per_month,
    p_fabric_per_pilot_mm: row.fabric_per_pilot_mm,
    p_price_per_meter_cents: row.price_per_meter_cents,
    p_hours_per_pilot: row.hours_per_pilot,
    p_hour_rate_cents: row.hour_rate_cents,
    p_monthly_fabric_mm: row.monthly_fabric_mm,
    p_efficiency_pct: row.efficiency_pct,
    p_goal_monthly_cents: row.goal_monthly_cents,
  });
  if (error) return { error: error.code === "23514" ? "Algum número está fora do limite. Confira os campos." : dbErrorMessage(error, TEXTS) };
  revalidatePath(`/painel/${orgId}/resultados`);
  return { ok: "Números salvos." };
}

/** O estado do formulário dos pilotos: `confirm` pergunta antes de salvar um número fora do normal. */
export type PilotsCutState = (FormState & { confirm?: { text: string; value: string } }) | undefined;

/**
 * Pilotos cortados num mês (AAAA-MM-01). Mais de 3 vezes os de antes pede confirmação (Fase 14.5): a primeira vez
 * volta com a pergunta, sem gravar; o botão de confirmar manda o mesmo número em `confirmar`. Nunca bloqueia.
 */
export async function savePilotsCut(orgId: string, _prev: PilotsCutState, formData: FormData): Promise<PilotsCutState> {
  if (!(await getCurrentUser())) return { error: "Entre de novo para continuar." };
  const month = String(formData.get("month") ?? "");
  const raw = String(formData.get("pilots_cut") ?? "").trim();
  if (!isUuid(orgId) || !/^\d{4}-\d{2}-01$/.test(month)) return { error: "Pedido inválido." };
  if (!/^\d{1,4}$/.test(raw) || Number(raw) > 2000) return { error: "Digite quantos pilotos foram cortados (0 a 2.000)." };

  const supabase = await createClient();
  if (String(formData.get("confirmar") ?? "") !== raw) {
    const { data: before } = await supabase.from("roi_settings").select("pilots_per_month").eq("org_id", orgId).maybeSingle();
    if (before && pilotsOutlier(Number(raw), before.pilots_per_month))
      return { confirm: { text: pilotsOutlierText(Number(raw), before.pilots_per_month, month), value: raw } };
  }
  const { error } = await supabase.from("roi_months").upsert({ org_id: orgId, month, pilots_cut: Number(raw) }, { onConflict: "org_id,month" });
  if (error) return { error: dbErrorMessage(error, TEXTS) };
  revalidatePath(`/painel/${orgId}/resultados`);
  return { ok: "Mês atualizado." };
}
