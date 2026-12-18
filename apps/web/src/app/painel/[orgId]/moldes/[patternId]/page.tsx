import { emptyDocument, migratePattern, sizeRange, validatePattern, type PatternDocument } from "@alinhavo/geometry";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Loading, NotConfigured, Trail } from "@/components/page-shell";
import { ui } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { isUuid } from "@/lib/ids";
import { canEditPatterns, getMyRole, getOrgPlan, patternLockedByPlan } from "@/lib/org-access";
import { PLAN_LOCK_TEXT, planAllows } from "@/lib/plans";
import { PlanLock } from "@/components/plan-lock";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { SubmitButton } from "@/components/submit-button";
import { linkSizeChart } from "../actions";
import { ApprovalsList } from "./approvals-list";
import { BaseToggle } from "./base-toggle";
import { EditorClient } from "./editor-client";
import { otherBlockDocument } from "@/lib/pattern-blocks";
import type { EditorRailItem } from "@/components/editor/pattern-editor";
import type { EditorFabric } from "@/lib/editor/shrinkage";

type Params = PageProps<"/painel/[orgId]/moldes/[patternId]">["params"];

export default function MoldePage({ params }: PageProps<"/painel/[orgId]/moldes/[patternId]">) {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading label="Abrindo molde…" />}>
      <Molde params={params} />
    </Suspense>
  );
}

async function Molde({ params }: { params: Params }) {
  const { orgId, patternId } = await params;
  if (!isUuid(orgId) || !isUuid(patternId)) notFound();
  const user = await requireUser(`/painel/${orgId}/moldes/${patternId}`);
  const supabase = await createClient();

  const [patternRes, role, plan, chartsRes, productRes] = await Promise.all([
    supabase
      .from("patterns")
      .select("id, name, current_version, size_chart_id, block_label, is_base")
      .eq("id", patternId)
      .eq("org_id", orgId)
      .maybeSingle(),
    getMyRole(supabase, orgId, user.id),
    getOrgPlan(supabase, orgId),
    supabase.from("size_charts").select("id, name, sizes(id, label, position, is_base)").eq("org_id", orgId).order("name"),
    // O produto ligado a este molde (um por molde), para a trilha "Coleção › Produto › Molde"
    // e a composição do tecido dele (etiqueta de composição pronta nos acabamentos).
    supabase.from("products").select("id, name, reference, collection_id, collections(name), fabrics(id, name, composition, shrinkage_warp_pct, shrinkage_weft_pct)").eq("org_id", orgId).eq("pattern_id", patternId).maybeSingle(),
  ]);
  const pattern = patternRes.data;
  if (!pattern) notFound();
  const product = productRes.data;
  const base = `/painel/${orgId}`;
  const trail = (
    <Trail
      items={[
        ...(product
          ? [
              ...(product.collection_id ? [{ label: product.collections?.name ?? "Coleção", href: `${base}/colecoes/${product.collection_id}` }] : []),
              { label: product.name, href: `${base}/produtos/${product.id}` },
            ]
          : [{ label: "Moldes", href: `${base}/moldes` }]),
        { label: "Molde" },
      ]}
    />
  );
  const rail: EditorRailItem[] = [
    { icon: "moldes", label: "Molde", active: true },
    ...(pattern.current_version > 0 ? [{ icon: "prova" as const, label: "Prova 3D", href: `${base}/moldes/${patternId}/prova` }] : []),
    { icon: "encaixes", label: "Encaixe", href: product ? `${base}/produtos/${product.id}/encaixe` : `${base}/encaixes` },
    { icon: "colecoes", label: "Coleção", href: product?.collection_id ? `${base}/colecoes/${product.collection_id}` : `${base}/colecoes` },
  ];
  const charts = chartsRes.data ?? [];
  const linked = charts.find((c) => c.id === pattern.size_chart_id);
  const linkedSizes = linked ? [...linked.sizes].sort((a, b) => a.position - b.position) : [];
  const chartGrade =
    linked && linkedSizes.length
      ? {
          name: linked.name,
          sizes: linkedSizes.map((s) => s.label),
          baseSize: linkedSizes.find((s) => s.is_base)?.label ?? null,
        }
      : null;
  // No Grátis, só o primeiro molde da organização ganha versão nova; os outros ficam para ler.
  const lockedByPlan = canEditPatterns(role) && (await patternLockedByPlan(supabase, orgId, pattern.id, plan));
  const canEdit = canEditPatterns(role) && !lockedByPlan;
  const canApprove = canEdit && planAllows(plan, "aprovacao");
  // Medidas da tabela ligada, para a Prova ao lado do editor (os tamanhos do molde mudam na tela: casar fica lá).
  const { data: measurementRows } = linkedSizes.length
    ? await supabase
        .from("measurements")
        .select("size_id, name, value_mm, estimated")
        .in(
          "size_id",
          linkedSizes.map((s) => s.id),
        )
        .eq("org_id", orgId)
    : { data: [] as { size_id: string; name: string; value_mm: number; estimated: boolean }[] };
  const chartMeasurements = { sizes: linkedSizes.map((s) => ({ id: s.id, label: s.label })), rows: measurementRows ?? [] };
  // Fase 12.13: de onde dá para copiar a gradação (os outros moldes com versão salva).
  const { data: gradingPatterns } = canEdit
    ? await supabase
        .from("patterns")
        .select("id, name, is_base")
        .eq("org_id", orgId)
        .neq("id", pattern.id)
        .is("archived_at", null)
        .gt("current_version", 0)
        .order("name")
    : { data: null };

  let document: PatternDocument = emptyDocument();
  let versionNote: string | null = null;
  if (pattern.current_version > 0) {
    const { data: version } = await supabase
      .from("pattern_versions")
      .select("document, message")
      .eq("pattern_id", pattern.id)
      .eq("number", pattern.current_version)
      .maybeSingle();
    // Versões antigas (formato 1) são convertidas só na leitura; a gravada não muda.
    const doc = migratePattern(version?.document);
    // Documento corrompido não abre no editor: melhor avisar do que salvar por cima.
    if (!doc || validatePattern(doc).length > 0) {
      return (
        <p className={ui.error} role="alert">
          A versão {pattern.current_version} deste molde não pôde ser lida. Nada foi alterado.
        </p>
      );
    }
    document = doc;
    versionNote = version?.message ?? null;
  }
  // Fase 12.10: o outro bloco (regular ou plus), com a faixa de tamanhos da versão atual dele.
  const block = pattern.block_label ? await otherBlockDocument(supabase, orgId, pattern.id) : null;

  return (
    // O editor usa a largura da tela (data-largura, ver Container).
    <div className="space-y-3" data-largura="tela">
      {lockedByPlan && <PlanLock feature="moldes" />}
      {pattern.block_label && (
        <p className="rounded-md border border-linha/30 bg-linha/5 px-3 py-2 text-sm" data-blocos>
          <strong>
            Bloco {pattern.block_label} {sizeRange(document.sizes)}
          </strong>
          {block ? (
            <>
              {" · "}
              <Link className={ui.link} href={`${base}/moldes/${block.id}`} data-outro-bloco>
                Bloco {block.block_label} {sizeRange(block.doc.sizes)} ({block.name})
              </Link>
              . A ficha técnica e o encaixe do produto juntam os dois.
            </>
          ) : (
            " · o outro bloco foi arquivado ou não pôde ser lido."
          )}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-tinta-suave">Molde da organização · as versões ficam salvas, nada é sobrescrito.</p>
          {canEdit && pattern.current_version > 0 && (pattern.is_base || planAllows(plan, "moldes")) && (
            <BaseToggle orgId={orgId} patternId={pattern.id} isBase={pattern.is_base} />
          )}
        </div>
        {canEdit ? (
          <form action={linkSizeChart} className="flex items-center gap-2 text-sm">
            <input type="hidden" name="orgId" value={orgId} />
            <input type="hidden" name="patternId" value={pattern.id} />
            <label htmlFor="chart" className="text-tinta-suave">
              Tabela de medidas
            </label>
            <select
              id="chart"
              name="chartId"
              defaultValue={pattern.size_chart_id ?? ""}
              className="rounded-md border border-tinta/20 bg-white px-2 py-1.5"
            >
              <option value="">Nenhuma</option>
              {charts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <SubmitButton variant="ghost" pendingText="Ligando…">
              Ligar
            </SubmitButton>
          </form>
        ) : (
          linked && <span className="text-sm text-tinta-suave">Tabela: {linked.name}</span>
        )}
      </div>
      <EditorClient
        orgId={orgId}
        patternId={pattern.id}
        name={pattern.name}
        initialVersion={pattern.current_version}
        initialNote={versionNote}
        initialDocument={document}
        readOnly={!canEdit}
        trail={trail}
        rail={rail}
        approvalHref={canApprove ? `${base}/moldes/${patternId}/prova` : undefined}
        chartGrade={chartGrade}
        chartMeasurements={chartMeasurements}
        fabricComposition={product?.fabrics?.composition ?? null}
        fabric={editorFabric(product?.fabrics ?? null)}
        labelInfo={product ? { reference: product.reference, fabricName: product.fabrics?.name ?? null } : undefined}
        exportLocked={planAllows(plan, "exportar") ? null : PLAN_LOCK_TEXT.exportar}
        canSplitBlocks={canEdit && !pattern.block_label}
        splitLocked={planAllows(plan, "moldes") ? null : PLAN_LOCK_TEXT.moldes}
        gradingPatterns={(gradingPatterns ?? []).map((p) => ({ id: p.id, name: p.name, isBase: p.is_base }))}
      />
      <ApprovalsList supabase={supabase} orgId={orgId} patternId={pattern.id} canEdit={canApprove} />
    </div>
  );
}

/** O tecido do produto como o editor recebe (as colunas numeric chegam como texto). */
function editorFabric(
  f: { id: string; name: string; shrinkage_warp_pct: number | string | null; shrinkage_weft_pct: number | string | null } | null,
): EditorFabric | null {
  if (!f) return null;
  const pct = (v: number | string | null) => (v === null || v === "" ? null : Number(v));
  return { id: f.id, name: f.name, warpPct: pct(f.shrinkage_warp_pct), weftPct: pct(f.shrinkage_weft_pct) };
}
