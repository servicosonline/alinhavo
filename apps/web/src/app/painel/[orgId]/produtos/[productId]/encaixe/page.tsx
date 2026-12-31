import { sortSizes } from "@alinhavo/export/sizes";
import { migratePattern, sizeRange, validatePattern } from "@alinhavo/geometry";
import { readMarkerLayout } from "@alinhavo/nesting";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EncaixeStudio } from "@/components/encaixe/encaixe-studio";
import { otherBlockDocument } from "@/lib/pattern-blocks";
import { freeRolls, widthParam } from "@/lib/fabric-rolls";
import { MarkerDownloads } from "@/components/encaixe/marker-downloads";
import { SavedMarker } from "@/components/encaixe/saved-marker";
import { fileSlug } from "@/lib/file-slug";
import { Loading, NotConfigured, PageHeader } from "@/components/page-shell";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { clothNotes, crossGrainText, DEFAULT_WIDTH_MM, formatDemand, formatEfficiency, formatMeters, formatPerGarment, markerReference } from "@/lib/encaixe/marker";
import { isUuid } from "@/lib/ids";
import { canSeeValues } from "@/lib/member-access";
import { readFabricPrices } from "@/lib/product-values";
import { PlanLock } from "@/components/plan-lock";
import { canNest, getMember, getOrgPlan } from "@/lib/org-access";
import { planAllows } from "@/lib/plans";
import { formatDate } from "@/lib/prova/approval";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { formatCm } from "@/lib/units";
import { deleteMarker } from "./actions";

type Props = PageProps<"/painel/[orgId]/produtos/[productId]/encaixe">;

export default function EncaixePage({ params, searchParams }: Props) {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading label="Abrindo o encaixe…" />}>
      <Encaixe params={params} searchParams={searchParams} />
    </Suspense>
  );
}

/** Encaixe do produto: novo risco (calculado no navegador) e os riscos salvos. */
async function Encaixe({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { orgId, productId } = await params;
  if (!isUuid(orgId) || !isUuid(productId)) notFound();
  const { risco, largura } = await searchParams;
  // Vindo da OP: "Rodar o encaixe em 147 cm" (Fase 13.5).
  const askedWidthMm = widthParam(largura);
  const selected = typeof risco === "string" && /^\d{1,6}$/.test(risco) ? Number(risco) : null;
  const productHref = `/painel/${orgId}/produtos/${productId}`;
  const user = await requireUser(`${productHref}/encaixe`);
  // Cliente com a sessão do usuário: tudo abaixo passa pela RLS.
  const supabase = await createClient();

  const [prodRes, member, plan] = await Promise.all([
    supabase.from("products").select("id, reference, name, pattern_id, fabric_id").eq("id", productId).eq("org_id", orgId).maybeSingle(),
    getMember(supabase, orgId, user.id),
    getOrgPlan(supabase, orgId),
  ]);
  const p = prodRes.data;
  if (!p) notFound();
  const canEdit = canNest(member, plan);

  const [patRes, fabRes, markersRes, roiRes, rollsRes] = await Promise.all([
    p.pattern_id
      ? supabase.from("patterns").select("id, name, current_version").eq("id", p.pattern_id).eq("org_id", orgId).maybeSingle()
      : Promise.resolve({ data: null }),
    p.fabric_id
      ? supabase.from("fabrics").select("name, preset, width_mm, weight_gsm, rapport_warp_mm, rapport_weft_mm, selvage_mm, tubular").eq("id", p.fabric_id).eq("org_id", orgId).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("markers")
      .select("id, number, pattern_version, block_version, width_mm, demand, length_mm, efficiency, cross_grain_pieces, created_at")
      .eq("product_id", p.id)
      .eq("org_id", orgId)
      .order("number", { ascending: false })
      .limit(20),
    // O aproveitamento de antes (Resultados): a referência da comparação; sem ele, 80%.
    supabase.from("roi_settings").select("efficiency_pct").eq("org_id", orgId).maybeSingle(),
    // Rolos do tecido (Fase 11.11): a largura pelo rolo e o alerta de largura.
    p.fabric_id
      ? supabase.from("fabric_rolls").select("id, lot_code, width_mm, meters, color").eq("org_id", orgId).eq("fabric_id", p.fabric_id).gt("meters", 0)
      : Promise.resolve({ data: [] }),
  ]);
  const stockRolls = rollsRes.data ?? [];
  const { data: openRes } = stockRolls.length
    ? await supabase.from("fabric_roll_reservations").select("roll_id").eq("org_id", orgId).is("confirmed_at", null).in("roll_id", stockRolls.map((r) => r.id))
    : { data: [] };
  const rolls = freeRolls(stockRolls, new Set((openRes ?? []).map((r) => r.roll_id)));
  const reference = markerReference(roiRes.data?.efficiency_pct == null ? null : Number(roiRes.data.efficiency_pct));
  const pattern = patRes.data;
  const fabric = fabRes.data;
  const markers = markersRes.data ?? [];

  let problem: string | null = null;
  let doc = null;
  if (!pattern) problem = "Ligue um molde ao produto para encaixar.";
  else if (pattern.current_version === 0) problem = "O molde ligado ainda não tem versão salva.";
  else {
    const { data: v } = await supabase.from("pattern_versions").select("document").eq("pattern_id", pattern.id).eq("number", pattern.current_version).maybeSingle();
    doc = migratePattern(v?.document);
    if (!doc || validatePattern(doc).length > 0) {
      doc = null;
      problem = `A versão ${pattern.current_version} do molde não pôde ser lida. Nada foi alterado.`;
    }
  }

  // Fase 12.10: o outro bloco do modelo entra na mesma demanda.
  const block = doc && pattern ? await otherBlockDocument(supabase, orgId, pattern.id) : null;

  const chosen = selected !== null ? markers.find((m) => m.number === selected) : undefined;
  const { data: chosenRow } = chosen ? await supabase.from("markers").select("layout, fabric_id").eq("id", chosen.id).maybeSingle() : { data: null };
  const chosenLayout = readMarkerLayout(chosenRow?.layout);
  // O preço do risco salvo é o do tecido dele, como em Resultados (Fase 14.5); sem tecido guardado, o do produto.
  // Preço do tecido só para quem tem "Ver valores"; sem o acesso, nem é lido.
  const seeValues = canSeeValues(member);
  const fabricIds = [...new Set([p.fabric_id, chosenRow?.fabric_id].filter((id): id is string => !!id))];
  const prices = seeValues ? await readFabricPrices(supabase, orgId, fabricIds) : new Map<string, { price_cents: number | null }>();
  if (prices === "falhou") throw new Error("Encaixe: a leitura dos preços falhou.");
  const productPriceCents = (p.fabric_id ? prices.get(p.fabric_id)?.price_cents : null) ?? null;
  const chosenPriceCents = chosenRow?.fabric_id ? (prices.get(chosenRow.fabric_id)?.price_cents ?? null) : productPriceCents;
  // Mexer à mão só vale na versão atual: o servidor confere as peças contra ela.
  const outdated =
    !!chosen &&
    (!doc ||
      chosen.pattern_version !== pattern?.current_version ||
      (chosen.block_version !== null && chosen.block_version !== block?.current_version));
  const lockedReason = outdated ? "O molde mudou desde este risco, então ele não pode mais ser mexido à mão. Encaixe de novo na versão atual." : null;
  // Ordem da grade atual; tamanhos de versões antigas que saíram da grade vão no fim.
  const gradeSizes = !doc ? [] : !block ? doc.sizes : block.block_label === "plus" ? [...doc.sizes, ...block.doc.sizes] : [...block.doc.sizes, ...doc.sizes];
  const sizesFor = (demand: Record<string, number>) => [...gradeSizes, ...sortSizes(Object.keys(demand).filter((s) => !gradeSizes.includes(s)))];

  return (
    <div className="space-y-6" data-largura="tela">
      <div className="space-y-2">
        <PageHeader
          trail={[
            { label: "Coleções", href: `/painel/${orgId}/colecoes` },
            { label: p.reference ? `${p.reference} · ${p.name}` : p.name, href: productHref },
            { label: "Encaixe" },
          ]}
          title="Encaixe"
          stitch={false}
        />
        <p className={ui.muted}>
          {pattern ? (
            <>
              Molde {pattern.name}, versão {pattern.current_version}.{" "}
              {block && (
                <span data-encaixe-bloco>
                  Junto com o bloco {block.block_label} {block.name}, versão {block.current_version} ({sizeRange(block.doc.sizes)}).{" "}
                </span>
              )}
            </>
          ) : null}
          {fabric ? (
            <>
              Tecido {fabric.name}
              {fabric.width_mm ? `, ${formatCm(fabric.width_mm)} cm de largura útil.` : " (sem largura útil cadastrada)."}
            </>
          ) : (
            "Sem tecido ligado: informe a largura abaixo."
          )}
        </p>
      </div>

      {!planAllows(plan, "encaixe") ? (
        <PlanLock feature="encaixe" />
      ) : problem || !doc || !pattern ? (
        <p className={ui.error} role="alert">
          {problem}
        </p>
      ) : (
        <EncaixeStudio
          orgId={orgId}
          productId={p.id}
          version={pattern.current_version}
          doc={doc}
          defaultWidthMm={askedWidthMm ?? fabric?.width_mm ?? DEFAULT_WIDTH_MM}
          fabricWidthMm={fabric?.width_mm ?? null}
          fabricCloth={
            fabric
              ? {
                  tubular: fabric.tubular,
                  preset: fabric.preset,
                  rapportWarpMm: fabric.rapport_warp_mm == null ? null : Number(fabric.rapport_warp_mm),
                  rapportWeftMm: fabric.rapport_weft_mm == null ? null : Number(fabric.rapport_weft_mm),
                  selvageMm: fabric.selvage_mm == null ? null : Number(fabric.selvage_mm),
                }
              : null
          }
          fabricPriceCents={productPriceCents}
          valuesHidden={!seeValues}
          fabricWeightGsm={fabric?.weight_gsm ?? null}
          rolls={rolls}
          reference={reference}
          canSave={canEdit}
          block={block ? { doc: block.doc, version: block.current_version, label: block.block_label } : null}
        />
      )}

      {chosen && chosenLayout && (
        <section className={`${ui.card} space-y-3`} aria-labelledby="risco-salvo" data-section="risco-salvo">
          <h2 id="risco-salvo" className={ui.h2}>
            Risco nº {chosen.number}
          </h2>
          <p className="text-sm">
            Molde versão {chosen.pattern_version} · {formatCm(chosen.width_mm)} cm de largura · {formatMeters(Number(chosen.length_mm))} ·{" "}
            {formatEfficiency(Number(chosen.efficiency))} de aproveitamento
            {chosenLayout.oneWay && " · tecido com sentido"}
            {clothNotes(chosenLayout).map((t) => ` · ${t}`)}
          </p>
          <SavedMarker
            key={chosen.id}
            orgId={orgId}
            productId={p.id}
            number={chosen.number}
            version={chosen.pattern_version}
            blockVersion={chosen.block_version}
            layout={chosenLayout}
            sizes={sizesFor(chosenLayout.demand)}
            canEdit={canEdit}
            lockedReason={lockedReason}
            priceCentsPerMeter={chosenPriceCents}
            valuesHidden={!seeValues}
            weightGsm={fabric?.weight_gsm ?? null}
            reference={reference}
          />
          <MarkerDownloads
            layout={chosenLayout}
            fileBase={`risco-${fileSlug(p.reference ?? p.name)}-${chosen.number}`}
            title={`${p.reference ? `${p.reference} - ` : ""}${p.name} - risco ${chosen.number}`}
          />
        </section>
      )}

      <section className={`${ui.card} space-y-3`} aria-labelledby="riscos" data-section="riscos">
        <h2 id="riscos" className={ui.h2}>
          Riscos salvos
        </h2>
        {markers.length === 0 ? (
          <p className={ui.muted}>Nenhum risco salvo ainda.</p>
        ) : (
          <ul className="divide-y divide-tinta/10 text-sm" data-markers>
            {markers.map((m) => {
              const demand = m.demand as Record<string, number>;
              return (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-marker-number={m.number}>
                  <span>
                    <Link href={`?risco=${m.number}`} className="font-semibold underline">
                      Nº {m.number}
                    </Link>{" "}
                    · {formatMeters(Number(m.length_mm))} · {formatEfficiency(Number(m.efficiency))} · {formatCm(m.width_mm)} cm
                    {crossGrainText(m.cross_grain_pieces) && (
                      <span className={`${ui.tagAlert} ml-2`} data-cross-grain>
                        {crossGrainText(m.cross_grain_pieces)}
                      </span>
                    )}
                    <span className="block text-xs text-tinta-suave">
                      {formatDemand(sizesFor(demand), demand)} · {formatPerGarment(Number(m.length_mm), demand)} por peça · molde versão{" "}
                      {m.pattern_version}
                      {pattern && m.pattern_version !== pattern.current_version && " (antiga)"} · {formatDate(m.created_at)}
                    </span>
                  </span>
                  {canEdit && (
                    <form action={deleteMarker}>
                      <input type="hidden" name="orgId" value={orgId} />
                      <input type="hidden" name="productId" value={p.id} />
                      <input type="hidden" name="markerId" value={m.id} />
                      <SubmitButton variant="ghost" pendingText="…">
                        Apagar
                      </SubmitButton>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
