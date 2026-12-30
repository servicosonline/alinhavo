"use server";

import { gradingSource, migratePattern, pruneImages, sizeRange, splitBlocks, validatePattern, type GradingSource, type PatternDocument } from "@alinhavo/geometry";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { VersionItem } from "@/lib/editor/versions";
import type { SaveResult } from "@/components/editor/pattern-editor";
import type { FormState } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { weightWarning } from "@/lib/editor/document-weight";
import { dbErrorMessage } from "@/lib/db-error";
import { EXAMPLES, exampleDocument, isExampleId } from "@/lib/examples";
import { itemsChangedError, readResolvedIds, resolvedArgs } from "@/lib/fitting-adjustments";
import { isUuid } from "@/lib/ids";
import { baseStartId, baseStartMessage } from "@/lib/pattern-bases";
import { MAX_IMPORTED_PIECES } from "@/lib/import-dxf";
import { MAX_SCANNED_PIECES } from "@/lib/scan/document";
import { getSupabaseConfig } from "@/lib/supabase/config";
import type { Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import { getOrgPlan } from "@/lib/org-access";
import { PLAN_LOCK_TEXT, planAllows } from "@/lib/plans";
import { noAccessText } from "@/lib/member-access";

/** Recusa do plano (54000, mensagem do banco em português). */
const planError = (error: { code?: string; message?: string } | null) => (error?.code === "54000" && error.message ? error.message : null);

export async function createPattern(orgId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!getSupabaseConfig()) return { error: "O Supabase ainda não foi configurado neste ambiente." };
  if (!isUuid(orgId)) return { error: "Organização inválida." };
  const user = await getCurrentUser();
  if (!user) redirect(`/entrar?next=/painel/${orgId}/moldes`);

  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 1 || name.length > 120) return { error: "Dê um nome ao molde (até 120 caracteres)." };
  const start = formData.get("start");
  const baseId = baseStartId(start);
  if (start !== null && start !== "" && start !== "vazio" && !isExampleId(start) && !baseId) return { error: "Escolha como começar o molde." };

  const supabase = await createClient();
  if (baseId) return createPatternFromBase(supabase, orgId, name, baseId);
  const { data, error } = await supabase.from("patterns").insert({ org_id: orgId, name }).select("id").single();
  if (error || !data) {
    if (error?.code === "42501") return { error: noAccessText("moldes") };
    return { error: planError(error) ?? "Não foi possível criar o molde." };
  }
  // Começar de um exemplo: o exemplo vira a versão 1 (o molde vazio não tem versão).
  if (isExampleId(start)) {
    const example = EXAMPLES.find((e) => e.id === start)!;
    const { error: saveError } = await supabase.rpc("save_pattern_version", {
      p_pattern_id: data.id,
      p_document: exampleDocument(start) as unknown as Json,
      p_origin: "editor",
      p_expected_version: 0,
      p_message: `Começou do exemplo: ${example.name}`,
    });
    // O molde já existe: se o exemplo não entrou, ele abre vazio e o editor avisa como de costume.
    if (saveError) console.error(`[moldes] Exemplo não gravado: code=${saveError.code ?? "?"}`);
  }
  redirect(`/painel/${orgId}/moldes/${data.id}`);
}

/**
 * Começar de uma base da organização (Fase 12.13): a versão atual da base vira
 * a versão 1 do molde novo. O documento sai do banco, não da tela, e vai
 * inteiro (o encolhimento já aplicado também, para não ser aplicado de novo);
 * a tabela de medidas ligada à base vem junto.
 */
async function createPatternFromBase(supabase: Awaited<ReturnType<typeof createClient>>, orgId: string, name: string, baseId: string): Promise<FormState> {
  const { data: base } = await supabase
    .from("patterns")
    .select("name, current_version, size_chart_id")
    .eq("id", baseId)
    .eq("org_id", orgId)
    .eq("is_base", true)
    .is("archived_at", null)
    .maybeSingle();
  if (!base) return { error: "Essa base não está mais na biblioteca. Recarregue a página e escolha outra." };
  const doc = await currentDocument(supabase, baseId, base.current_version);
  if (!doc) return { error: "A versão atual dessa base não pôde ser lida." };

  const { data, error } = await supabase.from("patterns").insert({ org_id: orgId, name, size_chart_id: base.size_chart_id }).select("id").single();
  if (error || !data) return { error: error?.code === "42501" ? noAccessText("moldes") : (planError(error) ?? "Não foi possível criar o molde.") };
  const { error: saveError } = await supabase.rpc("save_pattern_version", {
    p_pattern_id: data.id,
    p_document: pruneImages(doc) as unknown as Json,
    p_origin: "editor",
    p_expected_version: 0,
    p_message: baseStartMessage(base.name, base.current_version),
  });
  revalidatePath(`/painel/${orgId}/moldes`);
  if (saveError) {
    console.error(`[moldes] Base não gravada: code=${saveError.code ?? "?"}`);
    return { error: "O molde foi criado, mas a base não foi copiada: ele está vazio em Moldes." };
  }
  redirect(`/painel/${orgId}/moldes/${data.id}`);
}

/** O documento de uma versão salva, convertido e conferido (null = sem versão ou ilegível). */
async function currentDocument(supabase: Awaited<ReturnType<typeof createClient>>, patternId: string, version: number): Promise<PatternDocument | null> {
  if (version < 1) return null;
  const { data } = await supabase.from("pattern_versions").select("document").eq("pattern_id", patternId).eq("number", version).maybeSingle();
  const doc = migratePattern(data?.document);
  return doc && validatePattern(doc).length === 0 ? doc : null;
}

/** Quantas versões a lista do editor mostra. */
const VERSIONS_SHOWN = 100;

/** As versões salvas do molde, da mais nova para a mais antiga, sem os documentos (Fase 20). Todo membro lê. */
export async function listPatternVersions(orgId: string, patternId: string): Promise<{ ok: true; items: VersionItem[]; more: boolean } | { ok: false; error: string }> {
  if (!getSupabaseConfig()) return { ok: false, error: "O Supabase ainda não foi configurado neste ambiente." };
  if (!isUuid(orgId) || !isUuid(patternId)) return { ok: false, error: "Pedido inválido." };
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sua sessão expirou. Entre de novo." };
  const supabase = await createClient();
  const [rows, team] = await Promise.all([
    supabase
      .from("pattern_versions")
      .select("number, message, origin, created_at, created_by")
      .eq("pattern_id", patternId)
      .eq("org_id", orgId)
      .order("number", { ascending: false })
      .limit(VERSIONS_SHOWN + 1),
    supabase.rpc("org_team", { p_org_id: orgId }),
  ]);
  if (rows.error) return { ok: false, error: "Não foi possível ler as versões. Tente de novo." };
  const nameOf = (id: string | null) => {
    const m = id ? team.data?.find((t) => t.user_id === id) : undefined;
    return m ? [m.first_name, m.last_name].filter(Boolean).join(" ") || m.email : null;
  };
  return {
    ok: true,
    more: rows.data.length > VERSIONS_SHOWN,
    items: rows.data.slice(0, VERSIONS_SHOWN).map((v) => ({ number: v.number, message: v.message, origin: v.origin, createdAt: v.created_at, author: nameOf(v.created_by) })),
  };
}

/** O documento de uma versão salva, para comparar no editor ou voltar para ela (Fase 20). */
export async function loadPatternVersion(orgId: string, patternId: string, number: number): Promise<{ ok: true; doc: PatternDocument } | { ok: false; error: string }> {
  if (!getSupabaseConfig()) return { ok: false, error: "O Supabase ainda não foi configurado neste ambiente." };
  if (!isUuid(orgId) || !isUuid(patternId) || !Number.isInteger(number) || number < 1) return { ok: false, error: "Pedido inválido." };
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sua sessão expirou. Entre de novo." };
  const supabase = await createClient();
  const { data: pattern } = await supabase.from("patterns").select("id").eq("id", patternId).eq("org_id", orgId).maybeSingle();
  if (!pattern) return { ok: false, error: "Molde não encontrado." };
  const doc = await currentDocument(supabase, patternId, number);
  return doc ? { ok: true, doc } : { ok: false, error: `A versão ${number} não pôde ser lida.` };
}

/** Marca ou desmarca o molde como base da biblioteca (Fase 12.13). Quem pode é a RLS que diz; o plano, o banco. */
export async function setPatternBase(orgId: string, patternId: string, isBase: boolean): Promise<FormState> {
  if (!getSupabaseConfig()) return { error: "O Supabase ainda não foi configurado neste ambiente." };
  if (!isUuid(orgId) || !isUuid(patternId) || typeof isBase !== "boolean") return { error: "Pedido inválido." };
  const user = await getCurrentUser();
  if (!user) return { error: "Sua sessão expirou. Entre de novo." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("patterns").update({ is_base: isBase }).eq("id", patternId).eq("org_id", orgId).select("id").maybeSingle();
  if (error) return { error: planError(error) ?? "Não foi possível mudar a biblioteca. Tente de novo." };
  // Sem permissão, a RLS não acha linha para mudar.
  if (!data) return { error: "Você não tem permissão para editar este molde." };
  revalidatePath(`/painel/${orgId}/moldes`);
  revalidatePath(`/painel/${orgId}/moldes/${patternId}`);
  return { ok: isBase ? "Este molde agora aparece em Começar de." : "Este molde saiu das bases." };
}

/** A gradação de outro molde da organização, para copiar no editor (só a grade, os pontos e os deslocamentos). */
export async function loadGradingSource(orgId: string, patternId: string): Promise<{ ok: true; source: GradingSource } | { ok: false; error: string }> {
  if (!getSupabaseConfig()) return { ok: false, error: "O Supabase ainda não foi configurado neste ambiente." };
  if (!isUuid(orgId) || !isUuid(patternId)) return { ok: false, error: "Pedido inválido." };
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sua sessão expirou. Entre de novo." };
  const supabase = await createClient();
  const { data: pattern } = await supabase.from("patterns").select("current_version").eq("id", patternId).eq("org_id", orgId).maybeSingle();
  if (!pattern) return { ok: false, error: "Molde não encontrado." };
  const doc = await currentDocument(supabase, patternId, pattern.current_version);
  return doc ? { ok: true, source: gradingSource(doc) } : { ok: false, error: "A versão atual desse molde não pôde ser lida." };
}

/**
 * Molde novo a partir das peças do Scan: o documento é conferido aqui de
 * novo (vem do navegador) e vira a versão 1 com origem "scan".
 */
export async function createPatternFromScan(orgId: string, name: unknown, document: unknown): Promise<FormState> {
  return createPatternFromDocument(orgId, name, document, {
    origin: "scan",
    feature: "scan",
    maxPieces: MAX_SCANNED_PIECES,
    piecesError: `De 1 a ${MAX_SCANNED_PIECES} peças por molde escaneado.`,
    message: (n) => `Escaneado: ${n} ${n === 1 ? "peça" : "peças"}`,
  });
}

/**
 * Molde novo a partir de um DXF-AAMA lido no navegador (`importDxfAama`): o
 * documento é conferido aqui de novo e vira a versão 1 com origem "importacao".
 */
export async function createPatternFromImport(orgId: string, name: unknown, document: unknown): Promise<FormState> {
  return createPatternFromDocument(orgId, name, document, {
    origin: "importacao",
    feature: "importar",
    maxPieces: MAX_IMPORTED_PIECES,
    piecesError: `De 1 a ${MAX_IMPORTED_PIECES} peças por molde importado.`,
    message: (n) => `Importado de DXF: ${n} ${n === 1 ? "peça" : "peças"}`,
  });
}

/** Cria o molde e grava o documento vindo do navegador como versão 1. */
async function createPatternFromDocument(
  orgId: string,
  name: unknown,
  document: unknown,
  opts: { origin: "scan" | "importacao"; feature: "scan" | "importar"; maxPieces: number; piecesError: string; message: (pieces: number) => string },
): Promise<FormState> {
  if (!getSupabaseConfig()) return { error: "O Supabase ainda não foi configurado neste ambiente." };
  if (!isUuid(orgId)) return { error: "Organização inválida." };
  const user = await getCurrentUser();
  if (!user) return { error: "Sua sessão expirou. Entre de novo para salvar." };
  const title = typeof name === "string" ? name.trim() : "";
  if (title.length < 1 || title.length > 120) return { error: "Dê um nome ao molde (até 120 caracteres)." };
  const doc = migratePattern(document);
  const erros = doc && isPatternShape(doc) ? validatePattern(doc) : ["Documento do molde inválido."];
  if (!doc || erros.length > 0) return { error: erros[0] ?? "Documento do molde inválido." };
  if (doc.pieces.length === 0 || doc.pieces.length > opts.maxPieces) return { error: opts.piecesError };

  const supabase = await createClient();
  // Confere o plano antes de criar: sem o recurso no plano, o molde ficaria vazio.
  if (!planAllows(await getOrgPlan(supabase, orgId), opts.feature)) return { error: PLAN_LOCK_TEXT[opts.feature] };
  const { data, error } = await supabase.from("patterns").insert({ org_id: orgId, name: title }).select("id").single();
  if (error || !data) return { error: error?.code === "42501" ? noAccessText("moldes") : (planError(error) ?? "Não foi possível criar o molde.") };
  const { error: saveError } = await supabase.rpc("save_pattern_version", {
    p_pattern_id: data.id,
    p_document: pruneImages(doc) as unknown as Json,
    p_origin: opts.origin,
    p_expected_version: 0,
    p_message: opts.message(doc.pieces.length),
  });
  // O molde já existe: se a versão não entrou, ele abre vazio e avisa como de costume.
  if (saveError) {
    console.error(`[moldes] ${opts.origin} não gravado: code=${saveError.code ?? "?"}`);
    return { error: "O molde foi criado, mas as peças não foram gravadas. Abra Moldes e tente de novo." };
  }
  revalidatePath(`/painel/${orgId}/moldes`);
  redirect(`/painel/${orgId}/moldes/${data.id}`);
}

/** De onde a versão foi salva pelo editor ou pela Prova (o Scan usa createPatternFromScan). */
export type SaveOrigin = "editor" | "prova";

/**
 * Salva uma nova versão. O documento é validado aqui de novo: o servidor não
 * confia no navegador. A permissão e a checagem de versão ficam no banco.
 * `origin` marca se o ajuste veio do editor ou da Prova.
 */
export async function savePatternVersion(
  orgId: string,
  patternId: string,
  expectedVersion: number,
  document: PatternDocument,
  message: string,
  origin: SaveOrigin = "editor",
  /** Ajustes da prova que esta versão resolve (Fase 21.2). Sem nenhum, a chamada ao banco é a de sempre. */
  resolvedItems: string[] = [],
): Promise<SaveResult> {
  if (!getSupabaseConfig()) return { ok: false, error: "O Supabase ainda não foi configurado neste ambiente." };
  const resolved = readResolvedIds(resolvedItems);
  if (
    !resolved ||
    !isUuid(orgId) ||
    !isUuid(patternId) ||
    !Number.isInteger(expectedVersion) ||
    expectedVersion < 0 ||
    typeof message !== "string" ||
    (origin !== "editor" && origin !== "prova")
  ) {
    return { ok: false, error: "Pedido inválido." };
  }
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sua sessão expirou. Entre de novo para salvar." };

  // Uma aba aberta antes da atualização ainda pode mandar o formato antigo: converte antes de validar.
  const doc = migratePattern(document);
  const erros = doc && isPatternShape(doc) ? validatePattern(doc) : ["Documento do molde inválido."];
  if (!doc || erros.length > 0) return { ok: false, error: erros[0] ?? "Documento do molde inválido." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_pattern_version", {
    p_pattern_id: patternId,
    p_document: pruneImages(doc) as unknown as Json,
    p_origin: origin,
    p_expected_version: expectedVersion,
    p_message: message.trim().slice(0, 500) || null,
    ...resolvedArgs(resolved),
  });

  if (error || !data) {
    // Um ajuste marcado já foi respondido por outra pessoa: nada foi salvo, e a tela recarrega a lista.
    const changed = itemsChangedError(resolved, error);
    if (changed) return { ok: false, error: changed, itemsChanged: true };
    if (error?.code === "40001") {
      return { ok: false, error: "Outra pessoa salvou este molde enquanto você editava. Recarregue a página para ver a versão nova." };
    }
    if (error?.code === "42501") return { ok: false, error: "Você não tem permissão para editar este molde." };
    // A trava do banco também recusa formato que ele ainda não conhece: só fala do tamanho quando ele pesa.
    if (error?.code === "23514" && weightWarning(doc)) return { ok: false, error: "O molde passou do limite de 2 MB. Tire uma das artes diferentes e salve de novo." };
    return { ok: false, error: planError(error) ?? "Não foi possível salvar. Tente de novo." };
  }

  revalidatePath(`/painel/${orgId}/moldes`);
  // O número de ajustes em aberto aparece na página do produto.
  if (resolved.length > 0) revalidatePath(`/painel/${orgId}/produtos/[productId]`, "page");
  return { ok: true, version: data.number };
}

export type SplitBlocksResult = { ok: true; plusId: string } | { ok: false; error: string };

/**
 * "Separar em dois blocos" (Fase 12.10, decisão 1a). O servidor refaz a divisão
 * pela versão salva (não confia no documento da tela): este molde fica com o
 * bloco regular numa versão nova e o plus vira um molde novo, ligado a ele.
 */
export async function splitPatternBlocks(orgId: string, patternId: string, expectedVersion: number): Promise<SplitBlocksResult> {
  if (!getSupabaseConfig()) return { ok: false, error: "O Supabase ainda não foi configurado neste ambiente." };
  if (!isUuid(orgId) || !isUuid(patternId) || !Number.isInteger(expectedVersion) || expectedVersion < 1) {
    return { ok: false, error: "Pedido inválido." };
  }
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sua sessão expirou. Entre de novo para separar." };

  const supabase = await createClient();
  const { data: pattern } = await supabase.from("patterns").select("name, current_version").eq("id", patternId).eq("org_id", orgId).maybeSingle();
  if (!pattern) return { ok: false, error: "Molde não encontrado." };
  if (pattern.current_version !== expectedVersion) {
    return { ok: false, error: "Outra pessoa salvou este molde. Recarregue a página para ver a versão nova." };
  }
  const { data: row } = await supabase.from("pattern_versions").select("document").eq("pattern_id", patternId).eq("number", expectedVersion).maybeSingle();
  const doc = migratePattern(row?.document);
  if (!doc || validatePattern(doc).length > 0) return { ok: false, error: "A versão salva do molde não pôde ser lida." };
  const split = splitBlocks(doc);
  if ("error" in split) return { ok: false, error: split.error };
  const problem = validatePattern(split.regular)[0] ?? validatePattern(split.plus)[0];
  if (problem) return { ok: false, error: problem };

  const regular = sizeRange(split.regularSizes);
  const plus = sizeRange(split.plusSizes);
  const { data, error } = await supabase.rpc("split_pattern_blocks", {
    p_pattern_id: patternId,
    p_expected_version: expectedVersion,
    p_regular: pruneImages(split.regular) as unknown as Json,
    p_plus: pruneImages(split.plus) as unknown as Json,
    p_plus_name: `${pattern.name} (plus ${plus})`.slice(0, 200),
    p_regular_message: `Separado em dois blocos: este fica com o regular ${regular}; o plus ${plus} virou outro molde.`,
    p_plus_message: `Bloco plus ${plus}, separado de ${pattern.name} (versão ${expectedVersion}).`,
  });
  if (error || !data) {
    if (error?.code === "40001") return { ok: false, error: "Outra pessoa salvou este molde. Recarregue a página para ver a versão nova." };
    if (error?.code === "42501") return { ok: false, error: "Você não tem permissão para editar este molde." };
    return { ok: false, error: planError(error) ?? dbErrorMessage(error, { noPermission: "Você não tem permissão para editar este molde.", fallback: "Não foi possível separar. Tente de novo." }) };
  }
  revalidatePath(`/painel/${orgId}/moldes`);
  return { ok: true, plusId: data };
}

/** Confere a forma mínima antes de validar (o que chega numa Server Action pode ser qualquer coisa). */
function isPatternShape(v: unknown): v is PatternDocument {
  if (!v || typeof v !== "object") return false;
  const d = v as Record<string, unknown>;
  return (
    Array.isArray(d.sizes) &&
    Array.isArray(d.pieces) &&
    typeof d.baseSize === "string" &&
    (d.images === undefined || Array.isArray(d.images)) &&
    Array.isArray(d.seams) &&
    d.seams.every((s) => {
      if (!s || typeof s !== "object") return false;
      const q = s as Record<string, unknown>;
      const edge = (e: unknown) => !!e && typeof e === "object" && typeof (e as Record<string, unknown>).piece === "string";
      return typeof q.id === "string" && edge(q.a) && edge(q.b);
    }) &&
    d.pieces.every((p) => {
      if (!p || typeof p !== "object") return false;
      const q = p as Record<string, unknown>;
      return (
        typeof q.id === "string" &&
        typeof q.start === "string" &&
        typeof q.seamAllowance === "number" &&
        !!q.points &&
        typeof q.points === "object" &&
        Array.isArray(q.outline)
      );
    })
  );
}

/** Liga (ou desliga, com chartId vazio) o molde a uma tabela de medidas. */
export async function linkSizeChart(_prev: FormState, formData: FormData): Promise<FormState> {
  const orgId = formData.get("orgId");
  const patternId = formData.get("patternId");
  const chartRaw = formData.get("chartId");
  const chartId = chartRaw === "" || chartRaw === null ? null : isUuid(chartRaw) ? chartRaw : undefined;
  if (!getSupabaseConfig() || !isUuid(orgId) || !isUuid(patternId) || chartId === undefined) return { error: "Pedido inválido." };
  const user = await getCurrentUser();
  if (!user) redirect(`/entrar?next=/painel/${orgId}/moldes/${patternId}`);
  const supabase = await createClient();
  // A FK composta (size_chart_id, org_id) impede ligar a tabela de outra organização.
  const { data, error } = await supabase
    .from("patterns")
    .update({ size_chart_id: chartId })
    .eq("id", patternId)
    .eq("org_id", orgId)
    .select("id")
    .maybeSingle();
  const noPermission = "Só quem edita moldes liga a tabela.";
  if (error) return { error: dbErrorMessage(error, { noPermission, fallback: "Não foi possível ligar a tabela." }) };
  // A RLS não acha a linha para quem não pode editar: nada mudou.
  if (!data) return { error: noPermission };
  revalidatePath(`/painel/${orgId}/moldes/${patternId}`);
  return { ok: chartId ? "Tabela ligada." : "Tabela desligada." };
}
