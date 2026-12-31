import { migratePattern, validatePattern } from "@alinhavo/geometry";
import Link from "next/link";
import { LogEvent } from "@/components/log-event";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Loading, NotConfigured, Trail } from "@/components/page-shell";
import { ui } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { isUuid } from "@/lib/ids";
import { canEditPatterns, canEditProducts, canRequestApproval, getMember, getOrgPlan, patternLockedByPlan } from "@/lib/org-access";
import { PLAN_LOCK_TEXT, planAllows } from "@/lib/plans";
import { currentVersionsFilter, LOOK_COLLECTION_MAX, LOOK_OPTIONS_MAX, lookFabrics, lookOptionsFrom, lookPatterns } from "@/lib/prova/look-options";
import { editorFabric } from "@/lib/editor/shrinkage";
import { measurementsBySize } from "@/lib/prova/measurements";
import { fabricOptionsFrom } from "@/lib/prova/fabric-options";
import { readSavedBodies } from "@/lib/prova/saved-bodies";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { ProvaPainel } from "./prova-painel";
import { loadOpenAdjustments, loadRequestProduct } from "@/lib/fitting-adjustments-read";
import { noAccessText } from "@/lib/member-access";

type Params = PageProps<"/painel/[orgId]/moldes/[patternId]/prova">["params"];

// A foto de catálogo por IA (Server Action desta página) leva até ~2 min.
export const maxDuration = 300;

export default function ProvaPage({ params }: PageProps<"/painel/[orgId]/moldes/[patternId]/prova">) {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading label="Abrindo a Prova…" />}>
      <Prova params={params} />
    </Suspense>
  );
}

async function Prova({ params }: { params: Params }) {
  const { orgId, patternId } = await params;
  if (!isUuid(orgId) || !isUuid(patternId)) notFound();
  const user = await requireUser(`/painel/${orgId}/moldes/${patternId}/prova`);
  // Cliente com a sessão do usuário: tudo abaixo passa pela RLS.
  const supabase = await createClient();

  const { data: pattern } = await supabase
    .from("patterns")
    .select("id, name, current_version, size_chart_id")
    .eq("id", patternId)
    .eq("org_id", orgId)
    .maybeSingle();
  if (!pattern) notFound();
  const back = `/painel/${orgId}/moldes/${pattern.id}`;

  if (pattern.current_version === 0) {
    return (
      <div className="space-y-3">
        <Link href={back} className="text-sm text-tinta-suave hover:text-tinta">
          ← Voltar ao molde
        </Link>
        <p className={ui.error} role="alert">
          Este molde ainda não tem versão salva. Abra o editor e use o botão Provar, ou salve uma versão.
        </p>
      </div>
    );
  }

  const [versionRes, chartRes, member, plan, othersRes, productRes, photosRes, photoLimitRes, fabricsRes, bodiesRes] = await Promise.all([
    supabase.from("pattern_versions").select("document, message").eq("pattern_id", pattern.id).eq("number", pattern.current_version).maybeSingle(),
    pattern.size_chart_id
      ? supabase.from("size_charts").select("id, name").eq("id", pattern.size_chart_id).eq("org_id", orgId).maybeSingle()
      : Promise.resolve({ data: null }),
    getMember(supabase, orgId, user.id),
    getOrgPlan(supabase, orgId),
    // Look: os outros moldes da organização com versão salva, os mais recentes primeiro.
    supabase
      .from("patterns")
      .select("id, name, current_version")
      .eq("org_id", orgId)
      .neq("id", pattern.id)
      .is("archived_at", null)
      .gt("current_version", 0)
      .order("updated_at", { ascending: false })
      .limit(LOOK_OPTIONS_MAX),
    // Fotos de catálogo: o produto ligado a este molde (um por molde) e o uso do mês.
    supabase.from("products").select("id, name, fabric_id, collection_id").eq("org_id", orgId).eq("pattern_id", pattern.id).maybeSingle(),
    supabase.rpc("ai_generations_this_month", { p_org_id: orgId, p_kind: "foto_catalogo" }),
    supabase.rpc("ai_limit_for", { p_org_id: orgId, p_kind: "foto_catalogo" }),
    // Tecidos cadastrados para a Prova, sem as fotos (pesadas: a tela busca a do tecido escolhido).
    supabase
      .from("fabrics")
      .select("id, name, preset, weight_gsm, stretch_pct, drape, thickness_mm, bending_length_mm, texture_cm, shrinkage_warp_pct, shrinkage_weft_pct")
      .eq("org_id", orgId)
      .order("name"),
    // Manequins salvos (corpo com nome), da organização.
    supabase.from("body_presets").select("id, name, measurements, conditions, estimated, updated_at").eq("org_id", orgId),
  ]);
  const doc = migratePattern(versionRes.data?.document);
  if (!doc || validatePattern(doc).length > 0) {
    return (
      <p className={ui.error} role="alert">
        A versão {pattern.current_version} deste molde não pôde ser lida. Nada foi alterado.
      </p>
    );
  }

  const chart = chartRes.data;
  const { data: chartSizes } = chart
    ? await supabase.from("sizes").select("id, label").eq("size_chart_id", chart.id).eq("org_id", orgId)
    : { data: [] as { id: string; label: string }[] };
  const sizeIds = (chartSizes ?? []).map((s) => s.id);
  const { data: rows } = sizeIds.length
    ? await supabase.from("measurements").select("size_id, name, value_mm, estimated").in("size_id", sizeIds).eq("org_id", orgId)
    : { data: [] as { size_id: string; name: string; value_mm: number; estimated: boolean }[] };
  const measurements = measurementsBySize(doc.sizes, chartSizes ?? [], rows ?? []);
  // Pedir à modelista (Fase 21.5): quem tem Coleções; o produto é o do molde ou o do outro bloco.
  const canRequest = canEditProducts(member, plan);
  const [openAdjustments, requestProduct] = await Promise.all([
    loadOpenAdjustments(supabase, orgId, pattern.id),
    canRequest ? loadRequestProduct(supabase, orgId, pattern.id) : null,
  ]);

  // Look da coleção (Fase 10.4): os moldes dos outros produtos da mesma coleção vêm primeiro, mesmo
  // que não estejam entre os mais recentes da organização.
  const collectionId = productRes.data?.collection_id ?? null;
  const [collectionRes, siblingsRes] = collectionId
    ? await Promise.all([
        supabase.from("collections").select("name").eq("id", collectionId).eq("org_id", orgId).maybeSingle(),
        supabase
          .from("products")
          .select("pattern_id")
          .eq("org_id", orgId)
          .eq("collection_id", collectionId)
          .not("pattern_id", "is", null)
          .neq("pattern_id", pattern.id)
          .limit(LOOK_COLLECTION_MAX),
      ])
    : [{ data: null }, { data: [] as { pattern_id: string | null }[] }];
  const siblingIds = (siblingsRes.data ?? []).flatMap((s) => (s.pattern_id ? [s.pattern_id] : []));
  const { data: siblingPatterns } = siblingIds.length
    ? await supabase
        .from("patterns")
        .select("id, name, current_version")
        .eq("org_id", orgId)
        .in("id", siblingIds)
        .is("archived_at", null)
        .gt("current_version", 0)
        .order("updated_at", { ascending: false })
    : { data: [] as { id: string; name: string; current_version: number }[] };
  const collectionName = collectionRes.data?.name ?? null;
  // Só a versão atual de cada um, numa consulta (pela RLS, como o resto).
  const others = lookPatterns(collectionName ? { name: collectionName, patterns: siblingPatterns ?? [] } : null, othersRes.data ?? []);
  const [{ data: otherVersions }, { data: otherProducts }] = others.length
    ? await Promise.all([
        supabase.from("pattern_versions").select("pattern_id, number, document").eq("org_id", orgId).or(currentVersionsFilter(others)),
        // Cada roupa do look entra com o tecido do próprio produto.
        supabase.from("products").select("pattern_id, fabric_id").eq("org_id", orgId).in("pattern_id", others.map((o) => o.id)),
      ])
    : [{ data: [] as { pattern_id: string; number: number; document: unknown }[] }, { data: [] as { pattern_id: string | null; fabric_id: string | null }[] }];
  // No Grátis, só o primeiro molde da organização ganha versão nova (o ajuste da Prova também).
  const canEdit = canEditPatterns(member) && !(await patternLockedByPlan(supabase, orgId, pattern.id, plan));
  const fabricOptions = fabricOptionsFrom(fabricsRes.data ?? []);
  const fabricOf = lookFabrics(otherProducts ?? [], fabricOptions);
  const lookOptions = lookOptionsFrom(
    others.map((o) => ({ ...o, fabric: fabricOf.get(o.id) })),
    otherVersions ?? [],
  );

  // Só a informação de que há chave (nunca a chave) vai para a tela.
  const product = productRes.data;
  const catalog = product
    ? {
        productId: product.id,
        productName: product.name,
        usedThisMonth: photosRes.data ?? 0,
        monthlyLimit: photoLimitRes.data ?? undefined,
        blocked: !planAllows(plan, "colecao")
          ? PLAN_LOCK_TEXT.colecao
          : !canEditProducts(member, plan)
          ? noAccessText("colecao")
          : !process.env.OPENAI_API_KEY?.trim()
            ? "As fotos por IA ainda não foram configuradas neste ambiente."
            : null,
      }
    : null;

  // Prova virtual no diário do produto ligado ao molde (Fase 10.3): quem edita produtos, no plano com coleção.
  const fittingDiary = product
    ? {
        productName: product.name,
        blocked: !planAllows(plan, "colecao")
          ? PLAN_LOCK_TEXT.colecao
          : !canEditProducts(member, plan)
            ? noAccessText("colecao")
            : null,
      }
    : null;

  return (
    // Como o editor, a Prova usa a largura da tela (data-largura, ver Container).
    <div className="space-y-3" data-largura="tela">
      <LogEvent orgId={orgId} action="prova_aberta" entityId={pattern.id} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <Trail
            items={[
              { label: "Moldes", href: `/painel/${orgId}/moldes` },
              { label: pattern.name, href: back },
              { label: "Prova 3D" },
            ]}
          />
          <h1 className="font-display text-2xl font-semibold tracking-tight">Prova: {pattern.name}</h1>
        </div>
        <p className="text-xs text-tinta-suave">
          {chart ? (
            <>
              Medidas da tabela <strong>{chart.name}</strong>
              {measurements.missing.length > 0 && ` (sem medidas para ${measurements.missing.join(", ")}: o corpo estima)`}
            </>
          ) : (
            <>
              Sem tabela de medidas: o corpo usa medidas estimadas.{" "}
              <Link href={back} className={ui.link}>
                Ligar uma tabela
              </Link>
            </>
          )}
        </p>
      </div>
      <ProvaPainel
        orgId={orgId}
        userId={user.id}
        canEdit={canEdit}
        canApprove={canRequestApproval(member)}
        approvalLocked={planAllows(plan, "aprovacao") ? null : PLAN_LOCK_TEXT.aprovacao}
        patternId={pattern.id}
        version={pattern.current_version}
        versionNote={versionRes.data?.message ?? null}
        savedDoc={doc}
        measurementsBySize={measurements.bySize}
        estimatedBySize={measurements.estimated}
        lookOptions={lookOptions}
        catalog={catalog}
        fittingDiary={fittingDiary}
        fabricOptions={fabricOptions}
        productFabric={product ? editorFabric((fabricsRes.data ?? []).find((f) => f.id === product.fabric_id) ?? null) : undefined}
        defaultFabricId={productRes.data?.fabric_id ?? null}
        savedBodies={readSavedBodies(bodiesRes.data ?? [])}
        openAdjustments={openAdjustments}
        requestTo={canRequest ? { product: requestProduct } : null}
      />
    </div>
  );
}
