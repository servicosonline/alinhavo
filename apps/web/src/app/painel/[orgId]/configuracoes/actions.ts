"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { dbErrorMessage } from "@/lib/db-error";
import { isUuid } from "@/lib/ids";
import { canSeeValues, noAccessText, parseAccessField } from "@/lib/member-access";
import { parseMoneyToCents } from "@/lib/money";
import { getMember } from "@/lib/org-access";
import { createClient } from "@/lib/supabase/server";

// A permissão de verdade é a RLS (só dono e admin mexem na organização e na equipe; a organização nunca
// fica sem dono, pelo gatilho do banco). Aqui só conferimos o login, validamos e traduzimos o erro.

const TEXTS = {
  noPermission: "Só dono e admin mudam as configurações da organização.",
  fallback: "Não conseguimos salvar agora. Tente de novo em instantes.",
};
const ROLES = ["owner", "admin", "modelista", "estilista", "leitura"] as const;
const COVER_PATH = /^[0-9a-f-]{36}\/[A-Za-z0-9_-]{1,64}\.(webp|jpg|png)$/;

export async function renameOrg(orgId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getCurrentUser())) return { error: "Entre de novo para continuar." };
  if (!isUuid(orgId)) return { error: "Organização inválida." };
  const name = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 80) return { error: "O nome precisa ter de 1 a 80 letras." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("orgs").update({ name }).eq("id", orgId).select("id");
  if (error) return { error: dbErrorMessage(error, TEXTS) };
  if (!data?.length) return { error: TEXTS.noPermission };
  revalidatePath(`/painel/${orgId}`, "layout");
  revalidatePath("/painel");
  return { ok: "Nome salvo." };
}

/** Liga ou desliga o conector de IA. Só o dono: quem confere é a função do banco. */
export async function setAiConnector(orgId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getCurrentUser())) return { error: "Entre de novo para continuar." };
  if (!isUuid(orgId)) return { error: "Organização inválida." };
  const enabled = formData.get("ligado") === "sim";
  const { error } = await (await createClient()).rpc("set_ai_connector", { p_org_id: orgId, p_enabled: enabled });
  if (error) return { error: dbErrorMessage(error, { ...TEXTS, noPermission: "Só o dono da organização liga ou desliga o conector." }) };
  revalidatePath(`/painel/${orgId}/configuracoes`);
  return { ok: enabled ? "Conector ligado." : "Conector desligado." };
}

export async function updateOrgMinuteCost(orgId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Entre de novo para continuar." };
  if (!isUuid(orgId)) return { error: "Organização inválida." };
  const minuteCostCents = parseMoneyToCents(formData.get("minuteCost"));
  if (minuteCostCents === undefined || (minuteCostCents !== null && (minuteCostCents < 0 || minuteCostCents > 100000))) {
    return { error: "Custo-minuto inválido. Use, por exemplo, 0,85 (para R$ 0,85/min)." };
  }
  const supabase = await createClient();
  // Sem o campo, nada é gravado: um formulário que não o mostrou não pode apagar o valor salvo (Fase 18.5).
  if (!formData.has("minuteCost") || !canSeeValues(await getMember(supabase, orgId, user.id))) return { error: noAccessText("valores") };
  const { data, error } = await supabase
    .from("orgs")
    .update({ minute_cost_cents: minuteCostCents })
    .eq("id", orgId)
    .select("id");
  if (error) return { error: dbErrorMessage(error, TEXTS) };
  if (!data?.length) return { error: TEXTS.noPermission };
  revalidatePath(`/painel/${orgId}`, "layout");
  revalidatePath("/painel");
  return { ok: "Custo-minuto da fábrica salvo." };
}

/** Liga a capa já enviada pelo navegador (bucket `org-capas`, pasta da organização) e apaga a anterior. */
export async function setOrgCover(orgId: string, path: string | null): Promise<{ error?: string }> {
  if (!(await getCurrentUser())) return { error: "Entre de novo para continuar." };
  if (!isUuid(orgId)) return { error: "Organização inválida." };
  if (path !== null && (!COVER_PATH.test(path) || !path.startsWith(`${orgId}/`))) return { error: "Caminho da capa inválido." };
  const supabase = await createClient();
  const { data: before } = await supabase.from("orgs").select("thumbnail_path").eq("id", orgId).maybeSingle();
  const { data, error } = await supabase.from("orgs").update({ thumbnail_path: path }).eq("id", orgId).select("id");
  if (error) return { error: dbErrorMessage(error, TEXTS) };
  if (!data?.length) return { error: TEXTS.noPermission };
  const old = before?.thumbnail_path;
  if (old && old !== path) {
    const { error: rmError } = await supabase.storage.from("org-capas").remove([old]);
    if (rmError) console.error("[organização] capa antiga não apagada");
  }
  revalidatePath(`/painel/${orgId}`, "layout");
  revalidatePath("/painel");
  return {};
}

/** Papel, acessos e "pode criar organizações" de uma pessoa, na mesma gravação. Quem confere é o banco. */
export async function saveMemberAccess(orgId: string, userId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getCurrentUser())) return { error: "Entre de novo para continuar." };
  const role = String(formData.get("role") ?? "") as (typeof ROLES)[number];
  if (!isUuid(orgId) || !isUuid(userId) || !ROLES.includes(role)) return { error: "Escolha o papel da pessoa." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_member_access", {
    p_org_id: orgId,
    p_user_id: userId,
    p_role: role,
    p_access: parseAccessField(role, formData.get("access")),
    // O dono sempre pode criar organizações: não muda nada.
    ...(role === "owner" ? {} : { p_can_create_orgs: formData.get("can_create_orgs") === "on" }),
  });
  if (error) {
    // Do gatilho que protege o último dono.
    if (error.code === "23514") return { error: "A organização precisa de pelo menos um dono." };
    return { error: dbErrorMessage(error, { noPermission: "Só o dono e os admins mudam os acessos da equipe.", fallback: TEXTS.fallback }) };
  }
  revalidatePath(`/painel/${orgId}`, "layout");
  return { ok: "Acessos salvos. Valem assim que a pessoa atualizar a página." };
}

export async function removeMember(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) return;
  const orgId = String(formData.get("orgId") ?? "");
  const userId = String(formData.get("userId") ?? "");
  if (!isUuid(orgId) || !isUuid(userId)) return;
  const supabase = await createClient();
  const { error } = await supabase.from("org_members").delete().eq("org_id", orgId).eq("user_id", userId);
  if (error) console.error("[equipe] membro não saiu:", error.code);
  revalidatePath(`/painel/${orgId}/configuracoes`);
}
