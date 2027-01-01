"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/ui";
import { getAiClient } from "@/lib/ai/client";
import { generateCollectionMoodboard, type CollectionMoodboardSuggestion } from "@/lib/ai/collection-moodboard";
import { getOpenAiMoodboardProvider } from "@/lib/ai/openai-client";
import { getCurrentUser } from "@/lib/auth";
import { dbErrorMessage } from "@/lib/db-error";
import { isProductMixTier, isProductStatus, isSketchBoardDecision, isSourcingMode, normalizeColorPalette, parseMixTarget, readDay, type ProductStatus } from "@/lib/collection";
import { isUuid } from "@/lib/ids";
import { getMember } from "@/lib/org-access";
import { moneyFields } from "@/lib/product-writes";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { canSeeValues, noAccessText } from "@/lib/member-access";

// Permissão de verdade: RLS (owner, admin, modelista e estilista editam). Aqui, validação e mensagens.

const NO_CONFIG = "O Supabase ainda não foi configurado neste ambiente.";
const NO_PERMISSION = noAccessText("colecao");

async function ready(path: string) {
  if (!getSupabaseConfig()) return null;
  const user = await getCurrentUser();
  if (!user) redirect(`/entrar?next=${encodeURIComponent(path)}`);
  return createClient();
}

/** O teto e o preço-alvo do formulário: a coluna só vai se o campo veio de quem tem "Ver valores" (Fase 18.5). */
async function money<K extends string>(supabase: NonNullable<Awaited<ReturnType<typeof ready>>>, orgId: string, form: FormData, field: { field: string; column: K; invalid: string }) {
  const user = await getCurrentUser();
  return moneyFields(form, canSeeValues(await getMember(supabase, orgId, user!.id)), [field]);
}

const CEILING = { field: "cost_ceiling", column: "cost_ceiling_cents", invalid: "Teto de custo inválido (ex.: 45,00)." } as const;

const text = (v: FormDataEntryValue | null, max: number) => {
  const s = String(v ?? "").trim();
  return s.length > max ? null : s;
};

export async function createCollection(orgId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!isUuid(orgId)) return { error: "Organização inválida." };
  const supabase = await ready(`/painel/${orgId}/colecoes`);
  if (!supabase) return { error: NO_CONFIG };

  const name = text(formData.get("name"), 120);
  const season = text(formData.get("season"), 60);
  const startsOn = readDay(formData.get("starts_on"));
  const launchOn = readDay(formData.get("launch_on"));
  const mix = parseMixTarget(formData.get("mix_basic_pct"), formData.get("mix_elaborate_pct"), formData.get("mix_fashion_pct"));
  if (!name) return { error: "Dê um nome à coleção (até 120 caracteres)." };
  if (season === null) return { error: "Temporada com até 60 caracteres." };
  if (startsOn === undefined || launchOn === undefined) return { error: "Data inválida." };
  if (startsOn && launchOn && launchOn < startsOn) return { error: "O lançamento não pode vir antes do início." };
  if (!mix) return { error: "A pirâmide de mix (básico, elaborado e fashion) precisa ter os 3 percentuais somando 100%." };
  const ceiling = await money(supabase, orgId, formData, CEILING);
  if ("error" in ceiling) return ceiling;

  const { data, error } = await supabase
    .from("collections")
    .insert({
      org_id: orgId,
      name,
      season: season || null,
      starts_on: startsOn,
      launch_on: launchOn,
      mix_basic_pct: mix.basicPct,
      mix_elaborate_pct: mix.elaboratePct,
      mix_fashion_pct: mix.fashionPct,
      ...ceiling.values,
    })
    .select("id")
    .single();
  if (error || !data) return { error: error?.code === "42501" ? NO_PERMISSION : "Não foi possível criar a coleção." };
  redirect(`/painel/${orgId}/colecoes/${data.id}`);
}

export async function createProduct(orgId: string, collectionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!isUuid(orgId) || !isUuid(collectionId)) return { error: "Pedido inválido." };
  const path = `/painel/${orgId}/colecoes/${collectionId}`;
  const supabase = await ready(path);
  if (!supabase) return { error: NO_CONFIG };

  const name = text(formData.get("name"), 120);
  const reference = text(formData.get("reference"), 40);
  if (!name) return { error: "Dê um nome ao produto (até 120 caracteres)." };
  if (reference === null) return { error: "Referência com até 40 caracteres." };
  const dueOn = readDay(formData.get("due_on"));
  if (dueOn === undefined) return { error: "Data de entrega inválida." };
  const mixTierRaw = String(formData.get("mix_tier") ?? "").trim();
  const mixTier = !mixTierRaw ? null : isProductMixTier(mixTierRaw) ? mixTierRaw : undefined;
  if (mixTier === undefined) return { error: "Categoria de mix inválida." };
  const target = await money(supabase, orgId, formData, { field: "target_price", column: "target_price_cents", invalid: "Preço-alvo inválido (ex.: 199,90)." });
  if ("error" in target) return target;

  const { error } = await supabase
    .from("products")
    .insert({
      org_id: orgId,
      collection_id: collectionId,
      name,
      reference: reference || null,
      due_on: dueOn,
      mix_tier: mixTier,
      ...target.values,
    });
  if (error) {
    if (error.code === "23505") return { error: "Já existe um produto com essa referência." };
    return { error: error.code === "42501" ? NO_PERMISSION : "Não foi possível criar o produto." };
  }
  revalidatePath(path);
  return { ok: `Produto "${name}" criado.` };
}

export async function createMilestone(orgId: string, collectionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!isUuid(orgId) || !isUuid(collectionId)) return { error: "Pedido inválido." };
  const path = `/painel/${orgId}/colecoes/${collectionId}`;
  const supabase = await ready(path);
  if (!supabase) return { error: NO_CONFIG };

  const title = text(formData.get("title"), 120);
  const dueOn = readDay(formData.get("due_on"));
  const assigneeRaw = formData.get("assignee");
  const assignee = assigneeRaw === "" || assigneeRaw === null ? null : isUuid(assigneeRaw) ? assigneeRaw : undefined;
  if (!title) return { error: "Dê um nome à etapa (até 120 caracteres)." };
  if (!dueOn) return { error: "Escolha o prazo da etapa." };
  if (assignee === undefined) return { error: "Responsável inválido." };

  const { error } = await supabase.from("milestones").insert({ org_id: orgId, collection_id: collectionId, title, due_on: dueOn, assignee });
  if (error) return { error: error.code === "42501" ? NO_PERMISSION : "Não foi possível criar a etapa." };
  revalidatePath(path);
  return { ok: `Etapa "${title}" criada.` };
}

/** Confere o pedido dos formulários de uma linha: estágio sugerido, prazo, concluir e apagar etapa, arquivar. */
async function simple(formData: FormData) {
  const orgId = formData.get("orgId");
  const back = String(formData.get("back") ?? "");
  if (!getSupabaseConfig() || !isUuid(orgId) || !back.startsWith(`/painel/${orgId}/`)) return null;
  const supabase = await ready(back);
  return supabase ? { supabase, orgId, back } : null;
}

/** O estágio sugerido depois da aprovação no 3D (prova ou aprovado). Para Produção, só `changeProductStatus` e `moveProduct`. */
export async function acceptSuggestedStatus(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await simple(formData);
  const productId = formData.get("productId");
  const status = formData.get("status");
  if (!ctx || !isUuid(productId) || (status !== "prova" && status !== "aprovado")) return { error: "Pedido inválido." };
  const { data, error } = await ctx.supabase.from("products").update({ status }).eq("id", productId).eq("org_id", ctx.orgId).select("id");
  if (error) return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível mudar o status. Tente de novo." }) };
  // Sem permissão, a RLS não acha a linha e não dá erro.
  if (data.length === 0) return { error: NO_PERMISSION };
  revalidatePath(ctx.back);
}

/**
 * Muda o status pelo banco. Entrar em produção sem a piloto lacrada exige o motivo (Fase 13.4): quem
 * confere e registra é `set_product_status` com o gatilho; a mensagem dele vai para a tela.
 */
async function applyStatus(
  supabase: Awaited<ReturnType<typeof createClient>>,
  productId: string,
  status: ProductStatus,
  reason: string,
): Promise<{ error?: string }> {
  const { error } = await supabase.rpc("set_product_status", { p_product_id: productId, p_status: status, p_reason: reason || null });
  return error ? { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível mudar o status." }) } : {};
}

/** Status na página do produto e no menu ⋯ da coleção, com o motivo quando a tela o pede. */
export async function changeProductStatus(orgId: string, productId: string, back: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const status = formData.get("status");
  if (!isUuid(orgId) || !isUuid(productId) || !back.startsWith(`/painel/${orgId}/`) || !isProductStatus(status)) return { error: "Pedido inválido." };
  const supabase = await ready(back);
  if (!supabase) return { error: NO_CONFIG };
  const r = await applyStatus(supabase, productId, status, String(formData.get("reason") ?? "").trim());
  if (r.error) return { error: r.error };
  revalidatePath(back);
  return { ok: "Status salvo." };
}

/** Arrastar no quadro (ou "Mover para…"): muda o status e devolve o erro em texto, se houver. */
export async function moveProduct(orgId: string, collectionId: string, productId: string, status: string, reason = ""): Promise<{ error?: string }> {
  if (!isUuid(orgId) || !isUuid(collectionId) || !isUuid(productId) || !isProductStatus(status)) return { error: "Pedido inválido." };
  const path = `/painel/${orgId}/colecoes/${collectionId}`;
  const supabase = await ready(path);
  if (!supabase) return { error: NO_CONFIG };
  const r = await applyStatus(supabase, productId, status, String(reason).trim());
  if (!r.error) revalidatePath(path);
  return r;
}

/** Data de entrega do produto (vazio tira o prazo). */
export async function setProductDue(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await simple(formData);
  const productId = formData.get("productId");
  const dueOn = readDay(formData.get("due_on"));
  if (!ctx || !isUuid(productId)) return { error: "Pedido inválido." };
  if (dueOn === undefined) return { error: "Data inválida." };
  const { data, error } = await ctx.supabase.from("products").update({ due_on: dueOn }).eq("id", productId).eq("org_id", ctx.orgId).select("id");
  if (error) return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível salvar o prazo. Tente de novo." }) };
  if (data.length === 0) return { error: NO_PERMISSION };
  revalidatePath(ctx.back);
}

export async function linkProductPattern(orgId: string, productId: string, back: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const raw = formData.get("patternId");
  const patternId = raw === "" ? null : isUuid(raw) ? raw : undefined;
  if (!isUuid(orgId) || !isUuid(productId) || patternId === undefined || !back.startsWith(`/painel/${orgId}/`)) return { error: "Pedido inválido." };
  const supabase = await ready(back);
  if (!supabase) return { error: NO_CONFIG };
  // FK composta impede molde de outra organização; índice único, molde em dois produtos.
  const { data, error } = await supabase.from("products").update({ pattern_id: patternId }).eq("id", productId).eq("org_id", orgId).select("id");
  if (error?.code === "23505") return { error: "Este molde já está ligado a outro produto. Recarregue a página para ver os moldes livres." };
  if (error) return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível ligar o molde. Tente de novo." }) };
  // Sem permissão, a RLS não acha a linha e não dá erro.
  if (data.length === 0) return { error: NO_PERMISSION };
  revalidatePath(back);
  return { ok: patternId ? "Molde ligado." : "Produto sem molde." };
}

export async function toggleMilestone(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await simple(formData);
  const id = formData.get("milestoneId");
  const done = formData.get("done") === "1";
  if (!ctx || !isUuid(id)) return { error: "Pedido inválido." };
  const { data, error } = await ctx.supabase
    .from("milestones")
    .update({ done_at: done ? new Date().toISOString() : null })
    .eq("id", id)
    .eq("org_id", ctx.orgId)
    .select("id");
  if (error) return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível mudar a etapa. Tente de novo." }) };
  if (data.length === 0) return { error: NO_PERMISSION };
  revalidatePath(ctx.back);
}

export async function deleteMilestone(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await simple(formData);
  const id = formData.get("milestoneId");
  if (!ctx || !isUuid(id)) return { error: "Pedido inválido." };
  const { data, error } = await ctx.supabase.from("milestones").delete().eq("id", id).eq("org_id", ctx.orgId).select("id");
  if (error) return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível apagar a etapa. Tente de novo." }) };
  if (data.length === 0) return { error: NO_PERMISSION };
  revalidatePath(ctx.back);
}

/** Editar nome, temporada e datas da coleção. */
export async function updateCollection(orgId: string, collectionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!isUuid(orgId) || !isUuid(collectionId)) return { error: "Coleção inválida." };
  const path = `/painel/${orgId}/colecoes/${collectionId}`;
  const supabase = await ready(path);
  if (!supabase) return { error: NO_CONFIG };

  const name = text(formData.get("name"), 120);
  const season = text(formData.get("season"), 60);
  const startsOn = readDay(formData.get("starts_on"));
  const launchOn = readDay(formData.get("launch_on"));
  const mix = parseMixTarget(formData.get("mix_basic_pct"), formData.get("mix_elaborate_pct"), formData.get("mix_fashion_pct"));
  if (!name) return { error: "Dê um nome à coleção (até 120 caracteres)." };
  if (season === null) return { error: "Temporada com até 60 caracteres." };
  if (startsOn === undefined || launchOn === undefined) return { error: "Data inválida." };
  if (startsOn && launchOn && launchOn < startsOn) return { error: "O lançamento não pode vir antes do início." };
  if (!mix) return { error: "A pirâmide de mix (básico, elaborado e fashion) precisa ter os 3 percentuais somando 100%." };
  const ceiling = await money(supabase, orgId, formData, CEILING);
  if ("error" in ceiling) return ceiling;

  const { data, error } = await supabase
    .from("collections")
    .update({
      name,
      season: season || null,
      starts_on: startsOn,
      launch_on: launchOn,
      mix_basic_pct: mix.basicPct,
      mix_elaborate_pct: mix.elaboratePct,
      mix_fashion_pct: mix.fashionPct,
      ...ceiling.values,
    })
    .eq("id", collectionId)
    .eq("org_id", orgId)
    .select("id");
  if (error || !data?.length) return { error: error?.code === "42501" || !data?.length ? NO_PERMISSION : "Não foi possível salvar a coleção." };
  revalidatePath(path);
  revalidatePath(`/painel/${orgId}/colecoes`);
  return { ok: "Coleção salva." };
}

/** Arquivar (some de "Em andamento" e "Entregues") ou restaurar a coleção. Nada é apagado. */
export async function setCollectionArchived(formData: FormData) {
  const ctx = await simple(formData);
  const id = formData.get("collectionId");
  const archive = formData.get("archive") === "1";
  if (!ctx || !isUuid(id)) return;
  await ctx.supabase
    .from("collections")
    .update({ archived_at: archive ? new Date().toISOString() : null })
    .eq("id", id)
    .eq("org_id", ctx.orgId);
  revalidatePath(`/painel/${ctx.orgId}/colecoes`);
  revalidatePath(ctx.back);
}

/** Atualiza o moodboard, a cartela de cores e a cartela de tecidos da coleção (Gate 2). */
export async function updateCollectionMoodboardAndPalette(
  orgId: string,
  collectionId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!isUuid(orgId) || !isUuid(collectionId)) return { error: "Coleção inválida." };
  const path = `/painel/${orgId}/colecoes/${collectionId}`;
  const supabase = await ready(path);
  if (!supabase) return { error: NO_CONFIG };

  const moodboardNotes = text(formData.get("moodboard_notes"), 4000);
  if (moodboardNotes === null) return { error: "O texto do moodboard pode ter até 4000 caracteres." };

  const names = formData.getAll("color_name");
  const hexes = formData.getAll("color_hex");
  const pantones = formData.getAll("color_pantone");
  const rawColors = names.map((n, i) => ({
    name: String(n ?? ""),
    hex: String(hexes[i] ?? ""),
    pantone: String(pantones[i] ?? ""),
  }));
  const colorPalette = normalizeColorPalette(rawColors);
  const withoutHex = colorPalette.find((c) => !c.hex);
  if (withoutHex) return { error: `A cor "${withoutHex.name}" está sem um código válido. Escolha a cor ou escreva o HEX, como #C85A32.` };

  const fabricIds = formData
    .getAll("fabric_palette_id")
    .map((v) => String(v ?? "").trim())
    .filter((id): id is string => isUuid(id));

  const { data, error } = await supabase
    .from("collections")
    .update({
      moodboard_notes: moodboardNotes || null,
      color_palette: colorPalette,
      fabric_palette_ids: fabricIds,
    })
    .eq("id", collectionId)
    .eq("org_id", orgId)
    .select("id");
  if (error || !data?.length) {
    return { error: error?.code === "42501" || !data?.length ? NO_PERMISSION : "Não foi possível salvar a cartela e o moodboard." };
  }
  revalidatePath(path);
  return { ok: "Cartela e moodboard salvos." };
}

/** Atualiza a decisão da banca de croquis (Gate 3) e a origem (produção própria vs. private label) direto da coleção. */
export async function setProductSketchBoard(orgId: string, productId: string, back: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const decision = formData.get("sketch_board_decision");
  const sourcing = formData.get("sourcing_mode");
  if (!isUuid(orgId) || !isUuid(productId) || !back.startsWith(`/painel/${orgId}/`) || !isSketchBoardDecision(decision) || !isSourcingMode(sourcing)) {
    return { error: "Pedido inválido." };
  }
  const supabase = await ready(back);
  if (!supabase) return { error: NO_CONFIG };
  const { error } = await supabase
    .from("products")
    .update({ sketch_board_decision: decision, sourcing_mode: sourcing })
    .eq("id", productId)
    .eq("org_id", orgId);
  if (error) return { error: dbErrorMessage(error, { noPermission: NO_PERMISSION, fallback: "Não foi possível salvar a banca." }) };
  revalidatePath(back);
  return { ok: "Banca salva." };
}

export type SuggestMoodboardResult =
  | { ok: true; suggestion: CollectionMoodboardSuggestion }
  | { ok: false; error: string };

/**
 * Gate 2 · Sugere direção criativa (moodboard) e cartela de cores com Pantone/HEX
 * usando a reserva de IA da organização (reserve_collection_ai_generation).
 */
export async function suggestCollectionMoodboardAndPalette(
  orgId: string,
  collectionId: string,
  draftNotes?: string,
): Promise<SuggestMoodboardResult> {
  if (!isUuid(orgId) || !isUuid(collectionId)) return { ok: false, error: "Coleção inválida." };
  const path = `/painel/${orgId}/colecoes/${collectionId}`;
  const supabase = await ready(path);
  if (!supabase) return { ok: false, error: NO_CONFIG };

  const providers = { claude: getAiClient(), openai: getOpenAiMoodboardProvider() };
  if (!providers.claude && !providers.openai) {
    return { ok: false, error: "A IA ainda não foi configurada neste ambiente." };
  }

  const [colRes, fabRes] = await Promise.all([
    supabase
      .from("collections")
      .select("id, name, season, moodboard_notes, fabric_palette_ids")
      .eq("id", collectionId)
      .eq("org_id", orgId)
      .maybeSingle(),
    supabase.from("fabrics").select("id, name, composition, weight_gsm").eq("org_id", orgId),
  ]);
  const col = colRes.data;
  if (!col) return { ok: false, error: "Coleção não encontrada." };

  const { data: generationId, error: reserveError } = await supabase.rpc("reserve_collection_ai_generation", {
    p_collection_id: collectionId,
  });
  if (reserveError || !generationId) {
    return {
      ok: false,
      error: dbErrorMessage(reserveError, { noPermission: NO_PERMISSION, fallback: "Não foi possível reservar a geração de IA agora." }),
    };
  }

  const allFabrics = fabRes.data ?? [];
  const selectedIds = new Set(col.fabric_palette_ids ?? []);
  const fabricsForAi = (selectedIds.size > 0 ? allFabrics.filter((f) => selectedIds.has(f.id)) : allFabrics.slice(0, 8)).map((f) => ({
    nome: f.name,
    composicao: f.composition,
    gramaturaGm2: f.weight_gsm != null ? Number(f.weight_gsm) : null,
  }));

  const result = await generateCollectionMoodboard(providers, {
    colecao: {
      nome: col.name,
      temporada: col.season,
      rascunhoAtual: (draftNotes ?? col.moodboard_notes)?.trim() || null,
    },
    tecidos: fabricsForAi,
  });

  if (result.usedFallback) console.warn("[ia] moodboard pela reserva (Claude): a OpenAI falhou.");
  const { error: finishError } = await supabase.rpc("finish_ai_generation", {
    p_id: generationId,
    p_ok: result.ok,
    p_model: result.model,
    p_input_tokens: result.inputTokens,
    p_output_tokens: result.outputTokens,
    p_error_reason: result.failures,
  });
  if (finishError) console.error("[ia] não encerrou a geração", finishError.code);
  revalidatePath(path);
  return result.ok ? { ok: true, suggestion: result.suggestion } : { ok: false, error: result.error };
}
