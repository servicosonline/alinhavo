"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { dbErrorMessage } from "@/lib/db-error";
import { parseRollMeters, readRollForm } from "@/lib/fabric-rolls";
import { isUuid } from "@/lib/ids";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { noAccessText } from "@/lib/member-access";

const EXPIRED = "Sua sessão expirou ou o pedido é inválido.";
const NO_PERMISSION = `${noAccessText("producao")} É do plano Confecção.`;

async function ctx(orgId: unknown) {
  if (!getSupabaseConfig() || !isUuid(orgId)) return null;
  if (!(await getCurrentUser())) return null;
  return { supabase: await createClient(), orgId };
}

const revalidate = (orgId: string, fabricId: string) => revalidatePath(`/painel/${orgId}/tecidos/${fabricId}`);

/** Rolo novo: partida, largura útil medida no rolo, metros e cor. */
export async function createRoll(orgId: string, fabricId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId);
  if (!c || !isUuid(fabricId)) return { error: EXPIRED };
  const form = readRollForm(formData);
  if ("error" in form) return { error: form.error };
  const { error } = await c.supabase.from("fabric_rolls").insert({ org_id: orgId, fabric_id: fabricId, ...form });
  if (error) return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível cadastrar o rolo." }) };
  revalidate(orgId, fabricId);
  return { ok: `Rolo da partida ${form.lot_code} cadastrado.` };
}

/** Correção dos metros pela contagem do estoque (só com o rolo livre; o banco confere). */
export async function correctRollMeters(orgId: string, fabricId: string, rollId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const c = await ctx(orgId);
  if (!c || !isUuid(fabricId) || !isUuid(rollId)) return { error: EXPIRED };
  const raw = String(formData.get("meters") ?? "").trim();
  const meters = raw === "0" || raw === "0,0" || raw === "0,00" ? 0 : parseRollMeters(raw);
  if (meters == null) return { error: "Informe os metros que restam no rolo (até 2 casas)." };
  const { data, error } = await c.supabase.from("fabric_rolls").update({ meters }).eq("id", rollId).eq("org_id", orgId).select("id");
  if (error || !data?.length) {
    return { error: error ? dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível corrigir o rolo." }) : NO_PERMISSION };
  }
  revalidate(orgId, fabricId);
  return { ok: "Metros corrigidos." };
}

/** Apagar o rolo (o banco recusa o que já teve metros usados numa OP). */
export async function deleteRoll(orgId: string, fabricId: string, rollId: string): Promise<FormState> {
  const c = await ctx(orgId);
  if (!c || !isUuid(fabricId) || !isUuid(rollId)) return { error: EXPIRED };
  const { data, error } = await c.supabase.from("fabric_rolls").delete().eq("id", rollId).eq("org_id", orgId).select("id");
  if (error || !data?.length) {
    return { error: error ? dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível apagar o rolo." }) : NO_PERMISSION };
  }
  revalidate(orgId, fabricId);
  return { ok: "Rolo apagado." };
}
