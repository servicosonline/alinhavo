import { computeSpreadPlan, type CutOrderInput } from "@alinhavo/export/cut-order-pdf";
import { readOperationalSequence, summarizeOperationalCost } from "@alinhavo/export/tech-pack";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Loading, NotConfigured, PageHeader } from "@/components/page-shell";
import { PlanLock } from "@/components/plan-lock";
import { ScrollOnHash } from "@/components/scroll-on-hash";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { formatDay, todayInBrazil } from "@/lib/collection";
import { CONTRACTOR_LOT_COLUMNS, contractorMoney, lotFromRow, type ContractorMoney } from "@/lib/contractors";
import { isMainFabricMarker, MARKER_ROLE_COLUMN, markerRoleLabel } from "@/lib/encaixe/marker-role";
import { isUuid } from "@/lib/ids";
import { readContractorDetails, readLotContacts, readRates, withRates } from "@/lib/lot-values";
import { getOrigin } from "@/lib/origin";
import { canManageContractors, canManageLots, canManageProduction, canNest, canPayContractors, canSeeContractorMoney, canSeeValues, getMember, getOrgPlan } from "@/lib/org-access";
import { planAllows } from "@/lib/plans";
import { readAll } from "@/lib/read-all";
import {
  daysAtStage,
  daysInStage,
  gradeText,
  isOpenStage,
  isPilotMissing,
  laundryDaysLate,
  nextStageOf,
  orderDaysLate,
  orderGrade,
  orderHasLaundry,
  orderSizes,
  PRODUCTION_STAGE_LABEL,
  readSizeCounts,
  remainingToSend,
  rollUsagePending,
  daysText,
  reopenStage,
  stagesFor,
  sumCounts,
} from "@/lib/production";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { DownloadCutOrderButton, SpreadPlanBox } from "../../produtos/[productId]/colorways-view";
import { NewSubcontractLotForm } from "../../produtos/[productId]/subcontract-view";
import { deleteOrder, releaseRoll } from "../actions";
import { ConfirmRollUsageForm, ReserveRollForm } from "../order-rolls";
import { formatRollMeters, freeRolls, renestWidths, requiredWidthMm, rollFits, rollLabel, ROLL_COLUMNS } from "@/lib/fabric-rolls";
import { formatCm } from "@/lib/units";
import { OrderEditForm, OrderLaundryForm, OrderMarkerForm } from "../order-forms";
import { NarrowRollOverrides, PilotOverrides } from "../pilot-overrides";
import { StageButtons } from "../stage-controls";
import { ORDER_LOT_COLUMNS, OrderLotList } from "../order-lot-list";
import { productFileBase } from "@/lib/subcontract-item";
import { formatDate } from "@/lib/prova/approval";

export default function OrdemPage({ params }: PageProps<"/painel/[orgId]/producao/[orderId]">) {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading label="Carregando a OP…" />}>
      <Ordem params={params} />
    </Suspense>
  );
}

async function Ordem({ params }: { params: PageProps<"/painel/[orgId]/producao/[orderId]">["params"] }) {
  const { orgId, orderId } = await params;
  if (!isUuid(orgId) || !isUuid(orderId)) notFound();
  const user = await requireUser(`/painel/${orgId}/producao/${orderId}`);
  const supabase = await createClient();
  const [orderRes, member, plan] = await Promise.all([
    supabase.from("production_orders").select("*").eq("org_id", orgId).eq("id", orderId).maybeSingle(),
    getMember(supabase, orgId, user.id),
    getOrgPlan(supabase, orgId),
  ]);
  const o = orderRes.data;
  if (!o) notFound();
  const [productRes, colorwayRes, markersRes, eventRes, lotRes, contractorRes, overrideRes, orgRes] = await Promise.all([
    supabase
      .from("products")
      .select("id, reference, name, pattern_id, fabric_id, sealed_at, sourcing_mode, operational_sequence, collections(name)")
      .eq("org_id", orgId)
      .eq("id", o.product_id)
      .maybeSingle(),
    o.colorway_id
      ? supabase
          .from("product_colorways")
          .select("name, color_hex, main_fabric, lining, zipper, bias_tape, thread, care_warnings, lab_dip_status, strike_off_status, homologation_notes")
          .eq("org_id", orgId)
          .eq("id", o.colorway_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    // Os riscos do produto: o da OP e os que podem entrar no lugar dele (Fase 13.5).
    supabase
      .from("markers")
      .select(`id, number, pattern_version, width_mm, used_width_mm, length_mm, efficiency, demand, cross_grain_pieces, ${MARKER_ROLE_COLUMN}`)
      .eq("org_id", orgId)
      .eq("product_id", o.product_id)
      .order("number", { ascending: false }),
    supabase.from("production_order_events").select("stage, entered_at").eq("org_id", orgId).eq("order_id", o.id).order("entered_at"),
    supabase
      .from("product_subcontract_lots")
      .select(ORDER_LOT_COLUMNS)
      .eq("org_id", orgId)
      .eq("order_id", o.id)
      .order("number"),
    // Também as desativadas: a remessa antiga mostra o contato e se o link ainda abre.
    supabase.from("contractors").select("id, name, active").eq("org_id", orgId).order("name"),
    // As exceções da OP, com o motivo, quem e quando: sem a piloto lacrada (13.4) e rolo estreito (13.5).
    supabase
      .from("process_overrides")
      .select("id, kind, reason, details, created_by, created_at")
      .eq("org_id", orgId)
      .eq("order_id", o.id)
      .order("created_at"),
    supabase.from("orgs").select("name").eq("id", orgId).maybeSingle(),
  ]);
  const p = productRes.data;
  if (!p) notFound();
  const overrides = overrideRes.data ?? [];
  const { data: team } = overrides.length ? await supabase.rpc("org_team", { p_org_id: orgId }) : { data: [] };
  const names = Object.fromEntries((team ?? []).map((m) => [m.user_id, [m.first_name, m.last_name].filter(Boolean).join(" ") || m.email]));
  // Valores e contatos pelas funções do banco (Fase 18.5). Sem "Ver valores" nenhum valor é lido.
  const seeValues = canSeeValues(member);
  const [productValueRes, orgValueRes, laundryRes, lotRates, lotContacts, contractorDetails] = await Promise.all([
    seeValues ? supabase.rpc("product_values", { p_org_id: orgId, p_ids: [p.id] }) : null,
    seeValues ? supabase.rpc("org_values", { p_org_id: orgId }) : null,
    supabase.rpc("products_laundry", { p_org_id: orgId, p_ids: [p.id] }),
    seeValues ? readRates(supabase, orgId, p.id) : null,
    readLotContacts(supabase, orgId, p.id),
    readContractorDetails(supabase, orgId),
  ]);
  if (productValueRes?.error || orgValueRes?.error || laundryRes.error || lotContacts === "falhou" || contractorDetails === "falhou") {
    throw new Error("OP: a leitura do banco falhou.");
  }
  const sewingCents = productValueRes?.data?.[0]?.sewing_cents ?? null;
  // O custo da costura pelo minuto, para avisar já na remessa (Fase 13.8).
  const minuteCostCents = orgValueRes?.data?.[0]?.minute_cost_cents ?? null;
  const sewing = summarizeOperationalCost(readOperationalSequence(p.operational_sequence), minuteCostCents, sewingCents);
  const noPilot = isPilotMissing(p);
  const [patternRes, fabricRes, rollsRes, orderReservationsRes] = await Promise.all([
    p.pattern_id ? supabase.from("patterns").select("name, current_version").eq("org_id", orgId).eq("id", p.pattern_id).maybeSingle() : Promise.resolve({ data: null }),
    p.fabric_id
      ? supabase
          .from("fabrics")
          .select("name, composition, width_mm, weight_gsm, shrinkage_warp_pct, shrinkage_weft_pct, selvage_mm, tubular")
          .eq("org_id", orgId)
          .eq("id", p.fabric_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    // Rolos do tecido do produto (Fase 11.11) e as reservas desta OP.
    p.fabric_id
      ? supabase.from("fabric_rolls").select(ROLL_COLUMNS).eq("org_id", orgId).eq("fabric_id", p.fabric_id).order("width_mm")
      : Promise.resolve({ data: [] }),
    supabase
      .from("fabric_roll_reservations")
      .select("id, roll_id, used_m, confirmed_at")
      .eq("org_id", orgId)
      .eq("order_id", o.id)
      .order("created_at"),
  ]);
  const fabricRolls = rollsRes.data ?? [];
  const orderReservations = orderReservationsRes.data ?? [];
  // Rolos com reserva aberta em qualquer OP (não ficam livres).
  const { data: openElsewhere } = fabricRolls.length
    ? await supabase
        .from("fabric_roll_reservations")
        .select("roll_id")
        .eq("org_id", orgId)
        .is("confirmed_at", null)
        .in("roll_id", fabricRolls.map((r) => r.id))
    : { data: [] };
  const reservedRollIds = new Set((openElsewhere ?? []).map((r) => r.roll_id));
  // Com rolos reservados, a mesa é a do rolo mais estreito deles (o alerta de largura do enfesto usa ele).
  const reservedWidths = orderReservations
    .filter((r) => !r.confirmed_at)
    .flatMap((r) => fabricRolls.filter((x) => x.id === r.roll_id).map((x) => x.width_mm));
  const tableWidthMm = reservedWidths.length > 0 ? Math.min(...reservedWidths) : null;

  const today = todayInBrazil();
  const quantities = readSizeCounts(o.quantities);
  const markers = markersRes.data ?? [];
  const marker = markers.find((m) => m.id === o.marker_id) ?? null;
  const requiredMm = requiredWidthMm(marker);
  const markerDemand = marker ? readSizeCounts(marker.demand) : null;
  const sizes = orderSizes(Object.keys(quantities));
  const cw = colorwayRes.data;
  const pattern = patternRes.data;
  const fabric = fabricRes.data;
  const productLabel = p.reference ? `${p.reference} · ${p.name}` : p.name;
  const collection = (p.collections as { name: string } | null)?.name ?? null;
  const cutOrder: Omit<CutOrderInput, "generatedAt"> = {
    product: { reference: p.reference, name: p.name, collection, sealedAt: p.sealed_at, boughtReady: p.sourcing_mode === "private_label" },
    pattern: pattern ? { name: pattern.name, version: pattern.current_version, sizes } : null,
    fabric: fabric
      ? {
          name: fabric.name,
          composition: fabric.composition ?? null,
          widthMm: fabric.width_mm,
          weightGsm: fabric.weight_gsm ?? null,
          selvageMm: fabric.selvage_mm != null && !fabric.tubular ? Number(fabric.selvage_mm) : null,
          shrinkageWarpPct: fabric.shrinkage_warp_pct != null ? Number(fabric.shrinkage_warp_pct) : null,
          shrinkageWeftPct: fabric.shrinkage_weft_pct != null ? Number(fabric.shrinkage_weft_pct) : null,
        }
      : null,
    marker: marker ? { number: marker.number, widthMm: marker.width_mm, usedWidthMm: marker.used_width_mm, lengthMm: Number(marker.length_mm), efficiency: Number(marker.efficiency), crossGrainPieces: marker.cross_grain_pieces } : null,
    markerDemand,
    reservedRollWidthsMm: reservedWidths,
    orderNumber: o.number,
    colorways: [
      {
        name: cw?.name ?? o.colorway_name ?? "Sem cor definida",
        colorHex: cw?.color_hex ?? null,
        mainFabric: cw?.main_fabric ?? null,
        lining: cw?.lining ?? null,
        zipper: cw?.zipper ?? null,
        biasTape: cw?.bias_tape ?? null,
        thread: cw?.thread ?? null,
        careWarnings: cw?.care_warnings ?? null,
        quantities,
        ...(cw ? { labDipStatus: cw.lab_dip_status, strikeOffStatus: cw.strike_off_status, homologationNotes: cw.homologation_notes } : {}),
      },
    ],
  };
  const spread = computeSpreadPlan({ ...cutOrder, generatedAt: "" }, sumCounts(quantities));

  // Falha de leitura nunca vira "nenhuma remessa": o formulário ofereceria mandar a grade inteira de novo.
  if (lotRes.error) throw new Error("OP: a leitura das remessas falhou.");
  const lots = lotRes.data;
  const priced = lotRates === null ? null : withRates(lots, lotRates);
  if (priced === "falhou") throw new Error("OP: a leitura dos valores das remessas falhou.");
  const extras = new Map(
    lots.map((l, i) => [l.id, { contact: lotContacts.get(l.id) ?? null, rateCents: priced?.[i]!.rate_cents ?? null, rateHidden: priced === null }]),
  );
  const contractors = (contractorRes.data ?? []).map((c) => ({ ...c, contact: contractorDetails.get(c.id)?.contact ?? null }));
  const lotStates = lots.map((l) => ({ l, sent: readSizeCounts(l.sent_quantities) }));
  const remaining = remainingToSend(
    quantities,
    lotStates.map(({ l, sent }) => ({ status: l.status, sent })),
  );
  // Grade inteira já em remessas (as canceladas não contam): o formulário sai e fica o aviso.
  const allSent = sumCounts(quantities) > 0 && sumCounts(remaining) === 0;
  const events = eventRes.data ?? [];
  // Os links ativos das facções destas remessas, para o aviso no WhatsApp (só quem cuida delas os lê, pela RLS).
  const lotContractorIds = [...new Set(lots.flatMap((l) => (l.contractor_id ? [l.contractor_id] : [])))];
  const { data: linkRows } = lotContractorIds.length
    ? await supabase
        .from("contractor_links")
        .select("contractor_id, token, expires_at")
        .eq("org_id", orgId)
        .in("contractor_id", lotContractorIds)
        .is("revoked_at", null)
    : { data: [] };
  const origin = linkRows?.length ? await getOrigin() : "";
  const now = new Date().toISOString();
  const lotLinks = new Map(
    (linkRows ?? []).filter((k) => !k.expires_at || k.expires_at > now).map((k) => [k.contractor_id, `${origin}/faccao/${k.token}`]),
  );
  // Os valores, só para quem tem "Pagamentos às facções": sem o acesso, nada é lido. O saldo soma todas as
  // remessas e pagamentos da facção, de todas as OPs, como em Facções e no Início.
  let money: ContractorMoney | "falhou" | null = null;
  if (canSeeContractorMoney(member)) {
    const [allRates, allLots, payments] = await Promise.all([
      readRates(supabase, orgId),
      readAll(() =>
        supabase
          .from("product_subcontract_lots")
          .select(CONTRACTOR_LOT_COLUMNS, { count: "exact" })
          .eq("org_id", orgId)
          .in("contractor_id", lotContractorIds),
      ),
      readAll(() =>
        supabase
          .from("contractor_payments")
          .select("id, contractor_id, lot_id, amount_cents", { count: "exact" })
          .eq("org_id", orgId)
          .in("contractor_id", lotContractorIds),
      ),
    ]);
    const allPriced = allLots.error ? "falhou" : withRates(allLots.data, allRates);
    money =
      allPriced === "falhou" || payments.error
        ? "falhou"
        : contractorMoney(
            lotContractorIds,
            allPriced.map(lotFromRow),
            payments.data.map((x) => ({ contractorId: x.contractor_id, lotId: x.lot_id, amountCents: x.amount_cents })),
            today,
          );
  }
  const late = orderDaysLate({ stage: o.stage, dueOn: o.due_on }, today);
  const canEdit = canManageProduction(member, plan);
  const inStage = daysInStage(events.at(-1)?.entered_at ?? null);

  const reopenTo = reopenStage(events);
  // A lavanderia só aparece quando o produto passa por ela, ou a OP já passou (Fase 13.9).
  const hasLaundry = orderHasLaundry(laundryRes.data?.[0]?.has_laundry ?? false, o.stage, events);
  const stages = stagesFor(hasLaundry);
  const stageIndex = stages.indexOf(o.stage);
  const nextStage = nextStageOf(o.stage, hasLaundry);
  const laundryDays = daysAtStage(events.map((e) => ({ stage: e.stage, enteredAt: e.entered_at })), "lavanderia");
  const laundryLate = laundryDaysLate({ stage: o.stage, laundryDueOn: o.laundry_due_on }, today);

  // Rolos da OP: a reserva aberta espera os metros usados (a baixa nunca é sozinha).
  const rollById = new Map(fabricRolls.map((r) => [r.id, r]));
  const openReservations = orderReservations
    .filter((r) => !r.confirmed_at)
    .flatMap((r) => {
      const roll = rollById.get(r.roll_id);
      return roll ? [{ id: r.id, roll }] : [];
    });
  const confirmedReservations = orderReservations.filter((r) => r.confirmed_at);
  const confirmedRollsMissing = confirmedReservations.filter((r) => !rollById.has(r.roll_id)).length;
  const reservedMeters = Math.round(openReservations.reduce((s, r) => s + Number(r.roll.meters), 0) * 100) / 100;
  const usedMeters = Math.round(confirmedReservations.reduce((s, r) => s + Number(r.used_m ?? 0), 0) * 100) / 100;
  const leavingCutNeedsUsage = o.stage === "corte" && openReservations.length > 0;
  const usagePastCut = rollUsagePending(o.stage, openReservations.length);
  const available = freeRolls(fabricRolls, reservedRollIds);
  const narrowRolls = openReservations.filter((r) => !rollFits(r.roll, requiredMm));
  // Refazer o encaixe na largura do rolo que não comporta o risco (reservado ou livre).
  const renest = isOpenStage(o.stage) ? renestWidths([...openReservations.map((r) => r.roll), ...available], requiredMm).slice(0, 3) : [];
  const narrowestReserved = tableWidthMm != null ? { width_mm: tableWidthMm } : null;
  const markerOptions = [...markers]
    .sort((a, b) => Number(isMainFabricMarker(b)) - Number(isMainFabricMarker(a)) || b.number - a.number)
    .map((m) => {
      const fits = !narrowestReserved || rollFits(narrowestReserved, requiredWidthMm(m));
      const occupies = m.used_width_mm != null && m.used_width_mm < m.width_mm ? ` (ocupa ${formatCm(m.used_width_mm)} cm)` : "";
      return {
        id: m.id,
        label: [
          `Risco nº ${m.number}`,
          markerRoleLabel(m),
          `${formatCm(m.width_mm)} cm${occupies}`,
          pattern && m.pattern_version !== pattern.current_version && `molde versão ${m.pattern_version}, antiga`,
          !fits && "não cabe no rolo reservado",
        ]
          .filter(Boolean)
          .join(" · "),
        disabled: !fits && m.id !== o.marker_id,
      };
    });

  return (
    <div className="space-y-8">
      <PageHeader
        trail={[{ href: `/painel/${orgId}/producao`, label: "Produção" }]}
        title={`OP nº ${o.number} · ${productLabel}`}
        description={[o.colorway_name, `${sumCounts(quantities)} peças (${gradeText(quantities, sizes)})`, o.due_on && `entrega ${formatDay(o.due_on)}`]
          .filter(Boolean)
          .join(" · ")}
        actions={
          canEdit && (
            <Link href={`/painel/${orgId}/producao/nova?repetir=${o.id}`} className={ui.buttonGhost} data-repeat-order>
              Repetir OP
            </Link>
          )
        }
      />
      {!planAllows(plan, "producao") && <PlanLock feature="producao" />}
      {noPilot && isOpenStage(o.stage) && (
        <p className={`${ui.error} text-sm`} role="status" data-order-no-pilot>
          <strong>Sem piloto lacrada.</strong> Confira antes de cortar: o molde ainda pode mudar.{" "}
          <Link href={`/painel/${orgId}/produtos/${p.id}?aba=provas`} className={ui.link}>
            Ver as provas do produto
          </Link>
        </p>
      )}

      <section className="space-y-3" aria-labelledby="etapa" data-order-stage={o.stage}>
        <h2 id="etapa" className={ui.eyebrow}>
          Etapa
        </h2>
        <ol className="flex flex-wrap gap-1.5 text-sm">
          {stages.map((s, i) => (
            <li
              key={s}
              className={`rounded-full px-3 py-1 ${s === o.stage ? "bg-tinta text-white" : i < stageIndex ? "bg-papel-escuro text-tinta" : "border border-tinta/15 text-tinta-suave"}`}
              aria-current={s === o.stage ? "step" : undefined}
            >
              {PRODUCTION_STAGE_LABEL[s]}
            </li>
          ))}
          {o.stage === "cancelada" && <li className="rounded-full bg-linha/10 px-3 py-1 text-linha">Cancelada</li>}
        </ol>
        <p className="text-sm text-tinta-suave">
          {/* Na lavanderia, o tempo fica numa frase só, a da seção Lavanderia. */}
          {inStage != null && !(o.stage === "lavanderia" && hasLaundry && laundryDays != null) && `Nesta etapa há ${daysText(inStage)}.`}
          {late > 0 && <strong className="ml-2 text-linha">{late} dia{late === 1 ? "" : "s"} de atraso.</strong>}
        </p>
        {canEdit && (
          <StageButtons
            key={o.stage}
            orgId={orgId}
            orderId={o.id}
            buttons={
              isOpenStage(o.stage)
                ? [
                    ...(nextStage && !leavingCutNeedsUsage
                      ? [{ stage: nextStage, label: `Passar para ${PRODUCTION_STAGE_LABEL[nextStage]}`, primary: true }]
                      : []),
                    { stage: "cancelada" as const, label: "Cancelar OP", primary: false },
                  ]
                : [{ stage: reopenTo, label: "Reabrir a OP", primary: false }]
            }
          />
        )}
        {canEdit && !isOpenStage(o.stage) && (
          <p className="text-xs text-tinta-suave">Reaberta, ela volta para {PRODUCTION_STAGE_LABEL[reopenTo]}, a última etapa em que andou.</p>
        )}
      </section>

      <section className={`${ui.card} space-y-3`} aria-labelledby="ordem-corte">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="ordem-corte" className={ui.h2}>
              Ordem de Corte
            </h2>
            {noPilot && <span className={ui.tagAlert}>Sem piloto lacrada</span>}
          </div>
          <DownloadCutOrderButton orgId={orgId} input={cutOrder} fileName={`ordem-de-corte-op-${o.number}.pdf`} />
        </div>
        <p className="text-sm text-tinta-suave">
          {marker ? `Risco nº ${marker.number}` : "Sem risco escolhido na OP: o enfesto fica sem folhas e metros."}
          {fabric && ` · ${fabric.name}`}
        </p>
        {spread && <SpreadPlanBox plan={spread} />}
        {canEdit && isOpenStage(o.stage) && markers.length > 0 && (
          <OrderMarkerForm orgId={orgId} orderId={o.id} markerId={o.marker_id} options={markerOptions} />
        )}
      </section>

      <section className={`${ui.card} space-y-4`} aria-labelledby="rolos-op" data-section="rolos-op">
        <div className="space-y-1">
          <ScrollOnHash id="rolos-op" />
          <h2 id="rolos-op" className={`${ui.h2} scroll-mt-24`}>
            Rolos
          </h2>
          <p className="text-sm text-tinta-suave">
            Reserve os rolos que vão para a mesa. A baixa no estoque acontece quando você confirma os metros usados de cada um, ao sair do
            corte.
          </p>
        </div>
        {usagePastCut && (
          <p className={`${ui.error} text-sm`} role="status" data-roll-usage-pending>
            O corte desta OP já passou: confirme os metros usados dos rolos reservados para dar baixa no estoque.
          </p>
        )}
        {leavingCutNeedsUsage && nextStage && (
          <p className="text-sm text-tinta-suave">
            Para passar para {PRODUCTION_STAGE_LABEL[nextStage]}, confirme abaixo os metros usados de cada rolo.
          </p>
        )}
        {openReservations.length > 0 && (
          <div className="space-y-2" data-open-reservations>
            <p className="text-sm">
              Reservados: <strong>{formatRollMeters(reservedMeters)}</strong>
              {spread && <> para cerca de {formatRollMeters(spread.totalMeters)} do enfesto</>}.
            </p>
            {narrowRolls.map((r) => (
              <p key={r.id} className={`${ui.error} text-xs`} role="status">
                O rolo {r.roll.lot_code} tem {formatCm(r.roll.width_mm)} cm úteis, e o risco ocupa {formatCm(requiredMm!)} cm. Antes de cortar, solte o
                rolo ou troque o risco. Se já cortou, a baixa pede o motivo.
              </p>
            ))}
            {canEdit && (
              <ul className="space-y-1 text-sm">
                {openReservations.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>{rollLabel(r.roll)}</span>
                    <form action={releaseRoll}>
                      <input type="hidden" name="orgId" value={orgId} />
                      <input type="hidden" name="orderId" value={o.id} />
                      <input type="hidden" name="reservationId" value={r.id} />
                      <SubmitButton variant="ghost" pendingText="…">
                        Soltar
                      </SubmitButton>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            {canEdit && o.stage !== "cancelada" && (
              <div className="rounded-xl border border-tinta/10 bg-papel p-4">
                <h3 className="mb-2 text-sm font-medium">Metros usados no corte</h3>
                <ConfirmRollUsageForm
                  orgId={orgId}
                  orderId={o.id}
                  reservations={openReservations}
                  requiredMm={requiredMm}
                  nextStage={leavingCutNeedsUsage && nextStage ? { id: nextStage, label: PRODUCTION_STAGE_LABEL[nextStage] } : null}
                />
              </div>
            )}
          </div>
        )}
        {confirmedReservations.length > 0 && (
          <div className="text-sm" data-confirmed-reservations>
            <p>
              Baixa confirmada: <strong>{formatRollMeters(usedMeters)}</strong>
            </p>
            <ul className="text-xs text-tinta-suave">
              {confirmedReservations.map((r) => {
                const roll = rollById.get(r.roll_id);
                return (
                  <li key={r.id}>
                    {roll ? `${roll.lot_code} · ${formatCm(roll.width_mm)} cm` : "Rolo de outro tecido"}: {formatRollMeters(r.used_m ?? 0)} em{" "}
                    {formatDate(r.confirmed_at!)}
                  </li>
                );
              })}
            </ul>
            {confirmedRollsMissing > 0 && <p className="text-xs text-tinta-suave">Parte dos rolos é de outro tecido (o tecido do produto mudou).</p>}
          </div>
        )}
        {!p.fabric_id ? (
          <p className={ui.muted}>Ligue o tecido ao produto, na aba Materiais, para reservar rolos.</p>
        ) : canEdit && isOpenStage(o.stage) ? (
          available.length > 0 ? (
            <ReserveRollForm orgId={orgId} orderId={o.id} rolls={available} requiredMm={requiredMm} />
          ) : (
            <p className={ui.muted}>
              Nenhum rolo livre de {fabric?.name ?? "deste tecido"}.{" "}
              <Link href={`/painel/${orgId}/tecidos/${p.fabric_id}`} className={ui.link}>
                Cadastrar rolos
              </Link>
            </p>
          )
        ) : null}
        {canEdit && renest.length > 0 && (
          <div className="space-y-1 text-sm" data-renest>
            <p>
              O risco nº {marker!.number} ocupa {formatCm(requiredMm!)} cm e não cabe nos rolos mais estreitos. Para usá-los, encaixe de novo na
              largura do rolo e troque o risco desta OP, em Ordem de Corte.
            </p>
            {canNest(member, plan) ? (
              <p className="flex flex-wrap gap-3">
                {renest.map((w) => (
                  <Link key={w} href={`/painel/${orgId}/produtos/${p.id}/encaixe?largura=${w}`} className={ui.link}>
                    Rodar o encaixe em {formatCm(w)} cm
                  </Link>
                ))}
              </p>
            ) : (
              <p className="text-tinta-suave">Quem roda o encaixe é dono, admin ou modelista.</p>
            )}
          </div>
        )}
      </section>

      <section className="space-y-3" aria-labelledby="remessas-op">
        <h2 id="remessas-op" className={ui.h2}>
          Remessas para facção
        </h2>
        {lots.length === 0 ? (
          <p className={ui.muted}>Nenhuma remessa desta OP ainda.</p>
        ) : (
          <OrderLotList
            orgId={orgId}
            orgName={orgRes.data?.name ?? ""}
            lots={lots}
            today={today}
            sizes={orderGrade(sizes, ...lotStates.map(({ sent }) => sent))}
            product={{ id: p.id, label: productLabel, reference: p.reference, name: p.name, collection, fileBase: productFileBase(p) }}
            totalSewingMinutes={sewing.totalMinutes > 0 ? sewing.totalMinutes : null}
            minuteCostCents={minuteCostCents}
            extras={extras}
            sewingCents={sewingCents}
            contractors={new Map(contractors.map((c) => [c.id, c]))}
            links={lotLinks}
            canManage={canEdit}
            canCheck={canManageLots(member, plan)}
            canSend={canManageContractors(member, plan) && seeValues}
            money={money}
            canPay={canPayContractors(member, plan)}
          />
        )}
        {canEdit && isOpenStage(o.stage) && allSent && (
          <p className="text-sm text-tinta-suave" data-all-sent>
            Tudo já foi enviado para a facção.
          </p>
        )}
        {canEdit && isOpenStage(o.stage) && !allSent && (
          <NewSubcontractLotForm
            orgId={orgId}
            productId={p.id}
            sizes={sizes}
            colorwayNames={o.colorway_name ? [o.colorway_name] : []}
            canSeeValues={seeValues}
            defaultRateCents={sewingCents}
            totalSewingMinutes={sewing.totalMinutes > 0 ? sewing.totalMinutes : null}
            minuteCostCents={minuteCostCents}
            contractors={contractors.filter((c) => c.active).map(({ id, name }) => ({ id, name }))}
            order={{ id: o.id, number: o.number, colorwayName: o.colorway_name, remaining }}
          />
        )}
      </section>

      {hasLaundry && (
        <section className={`${ui.card} space-y-3`} aria-labelledby="lavanderia-op" data-section="lavanderia-op">
          <h2 id="lavanderia-op" className={ui.h2}>
            Lavanderia
          </h2>
          {laundryDays != null && (
            <p className="text-sm" data-laundry-days={laundryDays}>
              {o.stage === "lavanderia" ? "Na lavanderia há" : "Ficou na lavanderia"}{" "}
              <strong>{daysText(laundryDays)}</strong>.
            </p>
          )}
          {laundryLate > 0 && (
            <p className={`${ui.error} text-sm`} role="status" data-laundry-late={laundryLate}>
              O retorno era para {formatDay(o.laundry_due_on!)}: {laundryLate} dia{laundryLate === 1 ? "" : "s"} de atraso.
            </p>
          )}
          {canEdit && isOpenStage(o.stage) ? (
            <>
              <OrderLaundryForm orgId={orgId} orderId={o.id} name={o.laundry_name} sentOn={o.laundry_sent_on} dueOn={o.laundry_due_on} />
              {!o.laundry_sent_on && o.stage !== "lavanderia" && laundryDays == null && (
                <p className="text-xs text-tinta-suave">Sem a data, a saída fica com o dia em que a OP passar para Lavanderia.</p>
              )}
            </>
          ) : (
            <p className="text-sm text-tinta-suave">
              {[
                o.laundry_name,
                o.laundry_sent_on && `saída ${formatDay(o.laundry_sent_on)}`,
                o.laundry_due_on && `retorno previsto ${formatDay(o.laundry_due_on)}`,
              ]
                .filter(Boolean)
                .join(" · ") || "Nada informado."}
            </p>
          )}
        </section>
      )}

      <PilotOverrides overrides={overrides} names={names} />
      <NarrowRollOverrides overrides={overrides} names={names} />

      {events.length > 0 && (
        <section className="space-y-2" aria-labelledby="historico-op">
          <h2 id="historico-op" className={ui.eyebrow}>
            Histórico das etapas
          </h2>
          <ul className="space-y-1 text-sm">
            {events.map((e, i) => (
              <li key={`${e.entered_at}-${i}`}>
                {PRODUCTION_STAGE_LABEL[e.stage]} <span className="text-tinta-suave">· {formatDate(e.entered_at)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {canEdit && (
        <section className={`${ui.card} space-y-4`} aria-label="Dados da OP">
          <h2 className={ui.eyebrow}>Dados da OP</h2>
          <OrderEditForm orgId={orgId} orderId={o.id} dueOn={o.due_on} notes={o.notes} />
          <form action={deleteOrder} className="flex items-center justify-between gap-3 border-t border-tinta/10 pt-3">
            <input type="hidden" name="orgId" value={orgId} />
            <input type="hidden" name="orderId" value={o.id} />
            <span className="text-xs text-tinta-suave">Apagar a OP não apaga as remessas: elas ficam no produto, sem a OP.</span>
            <SubmitButton variant="ghost" pendingText="Apagando…">
              Apagar OP
            </SubmitButton>
          </form>
        </section>
      )}
    </div>
  );
}
