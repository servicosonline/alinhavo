import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MoreMenu, menuItem } from "@/components/more-menu";
import { FilterChips, PageTabs } from "@/components/page-tabs";
import { EmptyState, Loading, NotConfigured, PageHeader } from "@/components/page-shell";
import { ProductThumb } from "@/components/product-thumb";
import { SubmitButton } from "@/components/submit-button";
import { TrackingShare } from "@/components/tracking-share";
import { ui } from "@/components/ui";
import type { TechPackData } from "@alinhavo/export/tech-pack";
import { requireUser } from "@/lib/auth";
import {
  activeProducts,
  costCeilingExcessCents,
  daysLate,
  formatDay,
  isDiscarded,
  matchesProductFilter,
  milestoneState,
  PRODUCT_MIX_LABEL,
  PRODUCT_STATUS_LABEL,
  PRODUCT_STATUSES,
  productDueState,
  readProductFilter,
  SKETCH_BOARD_DECISION_LABEL,
  suggestedStatus,
  todayInBrazil,
  normalizeColorPalette,
  type MilestoneState,
  type ProductFilter,
} from "@/lib/collection";
import { isMainFabricMarker, MARKER_ROLE_COLUMN } from "@/lib/encaixe/marker-role";
import { isUuid } from "@/lib/ids";
import { canSeeValues } from "@/lib/member-access";
import { readCollectionValues } from "@/lib/product-values";
import { formatMoney } from "@/lib/money";
import { canEditProducts, getMember, getOrgPlan } from "@/lib/org-access";
import { packCost } from "@/lib/pack-cost";
import { isPilotMissing, statusGate } from "@/lib/production";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { activeTrackingLinks } from "../../tracking-links";
import { acceptSuggestedStatus, deleteMilestone, linkProductPattern, setCollectionArchived, setProductDue, toggleMilestone } from "../actions";
import { CreateMilestoneForm, CreateProductForm, EditCollectionForm } from "../forms";
import { ProductStatusForm, SketchBoardForm } from "../product-forms";
import { CollectionMixBar, CollectionProgress } from "../progress";
import { CollectionDossierView } from "./dossier-view";
import { MoodboardPaletteView } from "./moodboard-palette-view";
import { DueChip, ProductsView, type ProductCard } from "./products-view";
import { formatDate } from "@/lib/prova/approval";

/** A IA roda numa ação desta página: até 4 min no pior caso (AI_TEXT_REQUEST, com a reserva). */
export const maxDuration = 300;

type Props = PageProps<"/painel/[orgId]/colecoes/[collectionId]">;
type Tab = "produtos" | "cartela" | "cronograma" | "dossie";

export default function ColecaoPage({ params, searchParams }: Props) {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading label="Abrindo coleção…" />}>
      <Colecao params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const STATE_STYLE: Record<MilestoneState, string> = {
  concluida: "bg-papel-escuro text-tinta-suave",
  atrasada: "bg-linha/10 text-linha",
  proxima: "bg-amber-100 text-amber-900",
  futura: "bg-white text-tinta-suave border border-tinta/15",
};

const APPROVAL_TEXT = { aprovado: "Cliente aprovou", ajustes: "Cliente pediu ajustes", pendente: "Aguardando a cliente" } as const;

const summaryReset = "cursor-pointer list-none [&::-webkit-details-marker]:hidden";

/**
 * A coleção: título, datas e andamento no topo, com as ações (novo produto, acompanhamento, editar, ⋯);
 * abas Produtos (filtros por estágio e atraso, Lista ou Quadro; as edições de cada produto no menu ⋯
 * da linha) e Cronograma (etapas com caixa de concluir).
 */
async function Colecao({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { orgId, collectionId } = await params;
  if (!isUuid(orgId) || !isUuid(collectionId)) notFound();
  const sp = await searchParams;
  const tab: Tab =
    sp.aba === "cronograma"
      ? "cronograma"
      : sp.aba === "cartela"
        ? "cartela"
        : sp.aba === "dossie"
          ? "dossie"
          : "produtos";
  const filter = readProductFilter(sp.filtro);
  const editing = sp.editar === "1";
  const base = `/painel/${orgId}/colecoes/${collectionId}`;
  const user = await requireUser(base);
  const supabase = await createClient();

  const [colRes, member, plan, prodRes, msRes, patRes, teamRes, fabRes] = await Promise.all([
    supabase
      .from("collections")
      .select("id, name, season, starts_on, launch_on, archived_at, mix_basic_pct, mix_elaborate_pct, mix_fashion_pct, moodboard_notes, color_palette, fabric_palette_ids")
      .eq("id", collectionId)
      .eq("org_id", orgId)
      .maybeSingle(),
    getMember(supabase, orgId, user.id),
    getOrgPlan(supabase, orgId),
    supabase
      .from("products")
      .select("id, reference, name, status, pattern_id, due_on, photo_path, mix_tier, sourcing_mode, sketch_board_decision, sealed_at, reissued_from_product_id, updated_at")
      .eq("collection_id", collectionId)
      .eq("org_id", orgId)
      .order("created_at"),
    supabase.from("milestones").select("id, title, due_on, assignee, done_at").eq("collection_id", collectionId).eq("org_id", orgId).order("due_on"),
    supabase.from("patterns").select("id, name, current_version").eq("org_id", orgId).is("archived_at", null).order("name"),
    supabase.rpc("org_team", { p_org_id: orgId }),
    supabase.from("fabrics").select("id, name, composition, width_mm, weight_gsm").eq("org_id", orgId).order("name"),
  ]);
  const col = colRes.data;
  if (!col) notFound();
  const products = prodRes.data ?? [];
  // As contas da coleção são só dos ativos; o descartado na banca fica no filtro dele (Fase 13.10).
  const active = activeProducts(products);
  const discardedCount = products.length - active.length;
  const milestones = msRes.data ?? [];
  const patterns = patRes.data ?? [];
  const team = (teamRes.data ?? []).map((m) => ({
    user_id: m.user_id,
    label: [m.first_name, m.last_name].filter(Boolean).join(" ") || m.email,
  }));
  const allFabrics = (fabRes.data ?? []).map((f) => ({
    id: f.id,
    name: f.name,
    composition: f.composition,
    width_mm: f.width_mm,
    weight_gsm: f.weight_gsm != null ? Number(f.weight_gsm) : null,
  }));
  const colorPalette = normalizeColorPalette(col.color_palette);
  const fabricPaletteIds = col.fabric_palette_ids ?? [];
  const canEdit = canEditProducts(member, plan);
  const [tracking, { data: orgRow }] = await Promise.all([
    canEdit ? activeTrackingLinks(supabase, "colecao", collectionId) : Promise.resolve([]),
    supabase.from("orgs").select("name").eq("id", orgId).maybeSingle(),
  ]);
  const orgName = orgRow?.name ?? "";
  const today = todayInBrazil();

  // Moldes já usados por outro produto (um molde por produto).
  const { data: allLinks } = await supabase.from("products").select("id, pattern_id").eq("org_id", orgId).not("pattern_id", "is", null);
  const takenBy = new Map((allLinks ?? []).map((p) => [p.pattern_id!, p.id]));
  // Última aprovação de cada molde ligado e última ficha técnica de cada produto (para comparar com o teto de custo).
  const linked = products.map((p) => p.pattern_id).filter((id): id is string => !!id);
  const productIds = products.map((p) => p.id);
  const nothing = Promise.resolve({ data: [] });
  // Teto, preço-alvo e custo só para quem tem "Ver valores"; sem o acesso, nem são lidos.
  const seeValues = canSeeValues(member);
  const [{ data: approvals }, values, colorwayRes, markerRes, orderRes] = await Promise.all([
    linked.length
      ? supabase.from("approvals").select("pattern_id, status, created_at").in("pattern_id", linked).eq("org_id", orgId).order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as { pattern_id: string; status: "pendente" | "aprovado" | "ajustes"; created_at: string }[] }),
    seeValues ? readCollectionValues(supabase, orgId, collectionId, productIds) : Promise.resolve(null),
    // O que falta para produzir (Fase 13.4), para a confirmação de quem edita.
    canEdit && productIds.length ? supabase.from("product_colorways").select("product_id").eq("org_id", orgId).in("product_id", productIds) : nothing,
    canEdit && productIds.length ? supabase.from("markers").select(`product_id, ${MARKER_ROLE_COLUMN}`).eq("org_id", orgId).in("product_id", productIds) : nothing,
    canEdit && productIds.length ? supabase.from("production_orders").select("product_id").eq("org_id", orgId).in("product_id", productIds) : nothing,
  ]);
  if (values === "falhou") throw new Error("Coleção: a leitura dos valores falhou.");
  const collectionCeilingCents = values?.ceilingCents ?? null;
  const NO_PRICES = { target_price_cents: null, cost_ceiling_cents: null };
  const pricesOf = (productId: string) => values?.products.get(productId) ?? NO_PRICES;
  const countOf = (rows: { product_id: string }[] | null, productId: string) => (rows ?? []).filter((r) => r.product_id === productId).length;
  const mainMarkers = (markerRes.data ?? []).filter(isMainFabricMarker);
  const gateOf = (p: (typeof products)[number]) =>
    statusGate({ ...p, colorways: countOf(colorwayRes.data, p.id), markers: countOf(mainMarkers, p.id), orders: countOf(orderRes.data, p.id) });
  const latestApproval = (patternId: string | null) => (patternId ? ((approvals ?? []).find((a) => a.pattern_id === patternId)?.status ?? null) : null);
  // O custo sai da última ficha de cada produto.
  const costOf = (productId: string) => packCost(values?.packs.get(productId) as TechPackData | undefined);
  const excessOf = (p: (typeof products)[number]) =>
    isDiscarded(p) ? null : costCeilingExcessCents(costOf(p.id).cents, pricesOf(p.id).cost_ceiling_cents, collectionCeilingCents);
  const overCeilingCount = active.filter((p) => excessOf(p) !== null).length;

  const lateMilestones = milestones.filter((m) => milestoneState(m.due_on, m.done_at, today) === "atrasada").length;
  const doneMilestones = milestones.filter((m) => m.done_at).length;
  const labelOf = (id: string | null) => team.find((m) => m.user_id === id)?.label ?? null;
  const dueOf = (p: (typeof products)[number]) => {
    const state = isDiscarded(p) ? null : productDueState(p.due_on, p.status, today);
    return state && p.due_on ? { label: formatDay(p.due_on).slice(0, 5), state } : null;
  };
  const lateProducts = active.filter((p) => dueOf(p)?.state === "atrasada").length;
  const shown = products.filter((p) => matchesProductFilter(p, filter, today));

  const tabHref = (t: Tab) => (t === "produtos" ? base : `${base}?aba=${t}`);
  const filterHref = (f: ProductFilter) => (f === "todos" ? base : `${base}?filtro=${f}`);
  const hidden = (extra: Record<string, string>) => (
    <>
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="back" value={base} />
      {Object.entries(extra).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
    </>
  );

  // Troca o endereço da miniatura quando a foto ou o produto mudam (o navegador guarda a imagem por 5 min).
  const thumbVersion = (p: (typeof products)[number]) => `${p.photo_path ?? ""}|${p.updated_at}`;
  const targetOf = (productId: string) => {
    const cents = pricesOf(productId).target_price_cents;
    return cents != null ? formatMoney(cents) : null;
  };
  const cards: ProductCard[] = shown.map((p) => {
    const ex = excessOf(p);
    return {
      id: p.id,
      thumbVersion: thumbVersion(p),
      column: p.status,
      name: p.name,
      reference: p.reference,
      href: `/painel/${orgId}/produtos/${p.id}`,
      patternName: patterns.find((m) => m.id === p.pattern_id)?.name ?? null,
      due: dueOf(p),
      mixLabel: p.mix_tier ? PRODUCT_MIX_LABEL[p.mix_tier] : null,
      targetPriceLabel: targetOf(p.id),
      overCeilingLabel: ex ? `${costOf(p.id).complete ? "custo" : "custo parcial"} +${formatMoney(ex.excessCents)} acima do teto` : null,
      gate: gateOf(p),
    };
  });

  const list = (
    <ul className={ui.listOpen} data-products>
      {shown.map((p) => {
        const pattern = patterns.find((m) => m.id === p.pattern_id);
        const approval = latestApproval(p.pattern_id);
        const suggested = canEdit && !isDiscarded(p) ? suggestedStatus(p.status, approval, isPilotMissing(p)) : null;
        const href = `/painel/${orgId}/produtos/${p.id}`;
        return (
          <li key={p.id} className="space-y-3 px-4 py-3 sm:px-5" data-product={p.status}>
            <div className="flex items-center gap-4">
              <Link href={href} aria-hidden tabIndex={-1} className="shrink-0">
                <ProductThumb orgId={orgId} productId={p.id} version={thumbVersion(p)} size={56} />
              </Link>
              <div className="min-w-0 flex-1">
                <Link href={href} className="font-medium hover:underline">
                  {p.reference && <span className="font-mono text-sm text-tinta-suave">{p.reference} · </span>}
                  {p.name}
                </Link>
                <p className="mt-0.5 truncate text-sm text-tinta-suave">
                  {pattern ? `Molde: ${pattern.name} · v${pattern.current_version}` : "Sem molde ligado"}
                  {p.mix_tier && ` · ${PRODUCT_MIX_LABEL[p.mix_tier]}`}
                  {targetOf(p.id) && ` · alvo ${targetOf(p.id)}`}
                  {` · ${SKETCH_BOARD_DECISION_LABEL[p.sketch_board_decision]}`}
                  {p.sourcing_mode === "private_label" && " · Private label"}
                  {approval && ` · ${APPROVAL_TEXT[approval]}`}
                </p>
                {(() => {
                  const ex = excessOf(p);
                  return ex ? (
                    <p className="mt-1 inline-flex rounded bg-linha/10 px-2 py-0.5 font-mono text-xs text-linha" data-product-over-ceiling>
                      {costOf(p.id).complete ? "Custo industrial" : "Custo ainda parcial, já"} +{formatMoney(ex.excessCents)} acima do teto ({formatMoney(ex.ceilingCents)})
                    </p>
                  ) : null;
                })()}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="hidden sm:inline-flex">
                  <DueChip due={dueOf(p)} />
                </span>
                <span className={ui.tag}>{PRODUCT_STATUS_LABEL[p.status]}</span>
                {canEdit && (
                  <MoreMenu label={`Ações de ${p.name}`} wide>
                    <Link href={href} className={menuItem}>
                      Abrir produto
                    </Link>
                    <div className="space-y-3 border-t border-tinta/10 px-3 pt-3 pb-2">
                      {/* A chave recria o formulário quando o valor salvo muda (o select guarda o valor antigo). */}
                      <ProductStatusForm
                        key={`status-${p.status}`}
                        orgId={orgId}
                        productId={p.id}
                        back={base}
                        status={p.status}
                        gate={gateOf(p)}
                        label="Estágio"
                        compact
                      />
                      <form key={`molde-${p.pattern_id ?? ""}`} action={linkProductPattern} className="flex items-end gap-2">
                        {hidden({ productId: p.id })}
                        <label className="block min-w-0 flex-1">
                          <span className={ui.label}>Molde</span>
                          <select name="patternId" defaultValue={p.pattern_id ?? ""} className={`${ui.select} w-full`}>
                            <option value="">Sem molde</option>
                            {patterns
                              .filter((m) => !takenBy.has(m.id) || takenBy.get(m.id) === p.id)
                              .map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name}
                                </option>
                              ))}
                          </select>
                        </label>
                        <SubmitButton variant="ghost" pendingText="…">
                          Ligar
                        </SubmitButton>
                      </form>
                      <form key={`entrega-${p.due_on ?? ""}`} action={setProductDue} className="flex items-end gap-2">
                        {hidden({ productId: p.id })}
                        <label className="block min-w-0 flex-1">
                          <span className={ui.label}>Entrega</span>
                          <input name="due_on" type="date" defaultValue={p.due_on ?? ""} className={`${ui.select} w-full`} />
                        </label>
                        <SubmitButton variant="ghost" pendingText="…">
                          Salvar
                        </SubmitButton>
                      </form>
                      <SketchBoardForm
                        key={`banca-${p.sketch_board_decision}-${p.sourcing_mode}`}
                        orgId={orgId}
                        productId={p.id}
                        back={base}
                        decision={p.sketch_board_decision}
                        sourcing={p.sourcing_mode}
                      />
                    </div>
                  </MoreMenu>
                )}
              </div>
            </div>
            {suggested && (
              <form action={acceptSuggestedStatus} className={`${ui.success} flex flex-wrap items-center justify-between gap-2 text-sm`} data-suggest={suggested}>
                {hidden({ productId: p.id, status: suggested })}
                <span>
                  {suggested === "prova"
                    ? "A cliente aprovou o molde no 3D. Falta provar e lacrar a piloto."
                    : "A cliente aprovou o molde. Marcar o produto como aprovado?"}
                </span>
                <SubmitButton variant="ghost" pendingText={suggested === "prova" ? "Mandando…" : "Marcando…"}>
                  {suggested === "prova" ? "Mandar para a prova" : "Marcar como aprovado"}
                </SubmitButton>
              </form>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeader
          trail={[{ label: "Coleções", href: `/painel/${orgId}/colecoes` }, { label: col.name }]}
          eyebrow={
            [col.season, col.starts_on && `início ${formatDay(col.starts_on)}`, col.launch_on && `lançamento ${formatDay(col.launch_on)}`]
              .filter(Boolean)
              .join(" · ") || undefined
          }
          title={col.name}
        />
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2 max-md:w-full md:ml-auto">
            <TrackingShare orgId={orgId} kind="colecao" targetId={collectionId} title={col.name} orgName={orgName} back={base} links={tracking} />
            <details className={ui.popoverRoot} open={editing} id="editar-colecao">
              <summary className={`${ui.buttonSecondary} ${summaryReset}`}>Editar</summary>
              <div className={`${ui.popover} md:w-[28rem]`}>
                <EditCollectionForm orgId={orgId} collection={{ ...col, cost_ceiling_cents: collectionCeilingCents }} canSeeValues={seeValues} />
              </div>
            </details>
            <details className={ui.popoverRoot}>
              <summary className={`${ui.buttonPrimary} ${summaryReset}`}>+ Novo produto</summary>
              <div className={`${ui.popover} md:w-[30rem]`}>
                <CreateProductForm orgId={orgId} collectionId={collectionId} canSeeValues={seeValues} />
              </div>
            </details>
            <div className="ml-auto">
              <MoreMenu label={`Mais ações de ${col.name}`}>
                <form action={setCollectionArchived}>
                  {hidden({ collectionId, archive: col.archived_at ? "0" : "1" })}
                  <button type="submit" className={menuItem}>
                    {col.archived_at ? "Restaurar coleção" : "Arquivar coleção"}
                  </button>
                </form>
              </MoreMenu>
            </div>
          </div>
        )}
      </div>

      {col.archived_at && (
        <p className={`${ui.card} text-sm text-tinta-suave`} data-archived>
          Coleção arquivada em {formatDate(col.archived_at)}. Ela não aparece em &ldquo;Em andamento&rdquo; nem em &ldquo;Entregues&rdquo;; nada foi apagado.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-8 gap-y-3" data-resumo>
        <CollectionProgress statuses={active.map((p) => p.status)} className="min-w-64 flex-1" />
        <p className="text-sm text-tinta-suave">
          <b className="font-display text-2xl font-semibold text-tinta">{active.length}</b> {active.length === 1 ? "produto" : "produtos"}
          {discardedCount > 0 && (
            <Link href={filterHref("descartados")} className="ml-1 underline" data-discarded={discardedCount}>
              + {discardedCount} {discardedCount === 1 ? "descartado" : "descartados"}
            </Link>
          )}
          {lateProducts + lateMilestones > 0 && (
            <span className={`ml-3 ${ui.tagAlert}`} title={`${lateProducts} produtos e ${lateMilestones} etapas`}>
              {lateProducts + lateMilestones} {lateProducts + lateMilestones === 1 ? "atraso" : "atrasos"}
            </span>
          )}
        </p>
      </div>

      <CollectionMixBar
        tiers={active.map((p) => p.mix_tier)}
        target={{
          basicPct: col.mix_basic_pct,
          elaboratePct: col.mix_elaborate_pct,
          fashionPct: col.mix_fashion_pct,
        }}
        costCeilingCents={collectionCeilingCents}
        overCeilingCount={overCeilingCount}
        valuesHidden={!seeValues}
      />

      <PageTabs
        label="Seções da coleção"
        current={tab}
        tabs={[
          { id: "produtos", label: "Produtos", href: tabHref("produtos"), count: active.length },
          {
            id: "cartela",
            label: "Cartela e Moodboard",
            href: tabHref("cartela"),
            count: colorPalette.length + fabricPaletteIds.length || null,
          },
          {
            id: "cronograma",
            label: "Cronograma",
            href: tabHref("cronograma"),
            count: lateMilestones > 0 ? lateMilestones : milestones.length ? milestones.length - doneMilestones : null,
            alert: lateMilestones > 0,
          },
          {
            id: "dossie",
            label: "Dossiê da Coleção",
            href: tabHref("dossie"),
            count: active.filter((p) => p.sealed_at !== null).length || null,
          },
        ]}
      />

      {tab === "dossie" ? (
        <CollectionDossierView
          orgId={orgId}
          collectionName={col.name}
          season={col.season}
          products={products.map((p) => ({
            id: p.id,
            reference: p.reference,
            name: p.name,
            status: p.status,
            mix_tier: p.mix_tier,
            sourcing_mode: p.sourcing_mode,
            sketch_board_decision: p.sketch_board_decision,
            ...pricesOf(p.id),
            cost: costOf(p.id),
            sealed_at: p.sealed_at,
            reissued_from_product_id: p.reissued_from_product_id,
          }))}
          mixTarget={{
            basicPct: col.mix_basic_pct,
            elaboratePct: col.mix_elaborate_pct,
            fashionPct: col.mix_fashion_pct,
          }}
          costCeilingCents={collectionCeilingCents}
          valuesHidden={!seeValues}
        />
      ) : tab === "cartela" ? (
        <MoodboardPaletteView
          orgId={orgId}
          collectionId={collectionId}
          canEdit={canEdit}
          moodboardNotes={col.moodboard_notes}
          colorPalette={colorPalette}
          fabricPaletteIds={fabricPaletteIds}
          allFabrics={allFabrics}
        />
      ) : tab === "produtos" ? (
        <section aria-label="Produtos" className="space-y-4">
          {products.length === 0 ? (
            <EmptyState icon="colecoes" title="Nenhum produto nesta coleção ainda">
              Cadastre o primeiro produto em &ldquo;Novo produto&rdquo; e ligue ao molde: o estágio acompanha da ideia até a produção.
            </EmptyState>
          ) : (
            <>
              <FilterChips
                label="Filtrar produtos"
                current={filter}
                items={[
                  { id: "todos", label: "Todos", href: filterHref("todos"), count: active.length },
                  ...PRODUCT_STATUSES.map((s) => ({ id: s, label: PRODUCT_STATUS_LABEL[s], href: filterHref(s), count: active.filter((p) => p.status === s).length })).filter(
                    (f) => f.count > 0,
                  ),
                  ...(lateProducts > 0 ? [{ id: "atrasados", label: "Atrasados", href: filterHref("atrasados"), count: lateProducts, alert: true }] : []),
                  ...(discardedCount > 0 ? [{ id: "descartados", label: "Descartados", href: filterHref("descartados"), count: discardedCount }] : []),
                ]}
              />
              {shown.length === 0 && active.length === 0 && filter !== "descartados" ? (
                <p className={ui.muted}>
                  Todos os produtos desta coleção foram descartados na banca.{" "}
                  <Link href={filterHref("descartados")} className="underline">
                    Ver descartados
                  </Link>
                </p>
              ) : shown.length === 0 ? (
                <p className={ui.muted}>
                  Nenhum produto neste filtro.{" "}
                  <Link href={base} className="underline">
                    Ver todos
                  </Link>
                </p>
              ) : (
                <ProductsView orgId={orgId} collectionId={collectionId} list={list} cards={cards} canEdit={canEdit} />
              )}
            </>
          )}
        </section>
      ) : (
        <section aria-label="Cronograma" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className={ui.muted}>
              {milestones.length === 0
                ? "Nenhuma etapa no cronograma ainda."
                : `${doneMilestones} de ${milestones.length} etapas concluídas${lateMilestones ? ` · ${lateMilestones} ${lateMilestones === 1 ? "atrasada" : "atrasadas"}` : ""}`}
            </p>
            {canEdit && (
              <details className={ui.popoverRoot}>
                <summary className={`${ui.buttonPrimary} ${summaryReset}`}>+ Nova etapa</summary>
                <div className={`${ui.popover} md:w-[34rem]`}>
                  <CreateMilestoneForm orgId={orgId} collectionId={collectionId} team={team} />
                </div>
              </details>
            )}
          </div>
          {milestones.length > 0 && (
            <ol className={ui.list} data-milestones>
              {milestones.map((m) => {
                const state = milestoneState(m.due_on, m.done_at, today);
                const late = daysLate(m.due_on, m.done_at, today);
                const who = labelOf(m.assignee);
                return (
                  <li key={m.id} className="flex items-center gap-3 px-4 py-3" data-milestone={state}>
                    {canEdit ? (
                      <form action={toggleMilestone} className="shrink-0">
                        {hidden({ milestoneId: m.id, done: m.done_at ? "0" : "1" })}
                        <button
                          type="submit"
                          aria-label={m.done_at ? `Reabrir ${m.title}` : `Concluir ${m.title}`}
                          title={m.done_at ? "Reabrir" : "Concluir"}
                          className={`flex size-6 items-center justify-center rounded-md border transition ${m.done_at ? "border-tinta bg-tinta text-papel" : "border-tinta/30 bg-white hover:border-tinta"}`}
                        >
                          {m.done_at && (
                            <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                              <path d="m5 12 5 5 9-10" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          )}
                        </button>
                      </form>
                    ) : (
                      <span className={`size-6 shrink-0 rounded-md border ${m.done_at ? "border-tinta bg-tinta" : "border-tinta/30"}`} aria-hidden="true" />
                    )}
                    <span className={`min-w-0 flex-1 ${state === "concluida" ? "text-tinta-suave line-through" : ""}`}>
                      <span className="font-medium">{m.title}</span>
                      <span className="block text-xs text-tinta-suave">
                        prazo {formatDay(m.due_on)}
                        {who && ` · ${who}`}
                      </span>
                    </span>
                    <span className={`shrink-0 rounded px-2 py-0.5 text-xs font-medium ${STATE_STYLE[state]}`}>
                      {state === "atrasada"
                        ? `Atrasada ${late} ${late === 1 ? "dia" : "dias"}`
                        : state === "proxima"
                          ? "Vence em breve"
                          : state === "concluida"
                            ? "Concluída"
                            : "No prazo"}
                    </span>
                    {canEdit && (
                      <MoreMenu label={`Ações de ${m.title}`}>
                        <form action={deleteMilestone}>
                          {hidden({ milestoneId: m.id })}
                          <button type="submit" className={`${menuItem} text-linha`}>
                            Apagar etapa
                          </button>
                        </form>
                      </MoreMenu>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}
