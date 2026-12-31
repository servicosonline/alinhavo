import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EmptyState, Loading, NotConfigured, PageHeader } from "@/components/page-shell";
import { PlanLock } from "@/components/plan-lock";
import { ui } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { todayInBrazil } from "@/lib/collection";
import { returnToCheck } from "@/lib/contractor-link";
import { balanceText, CONTRACTOR_LOT_COLUMNS, contractorSummaries, contractorTotals, formatPercent, lotFromRow, lotState, type ContractorSummary } from "@/lib/contractors";
import { isUuid } from "@/lib/ids";
import { readContractorDetails, readRates, withRates } from "@/lib/lot-values";
import { HIDDEN_VALUE } from "@/lib/member-access";
import { formatMoney } from "@/lib/money";
import { canManageContractors, canPayContractors, canSeeContractorMoney, canSeeValues, getMember, getOrgPlan } from "@/lib/org-access";
import { planAllows } from "@/lib/plans";
import { readAll } from "@/lib/read-all";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { ContractorForm, PaymentForm } from "./contractor-forms";

export default function FaccoesPage({ params }: PageProps<"/painel/[orgId]/faccoes">) {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading label="Carregando facções…" />}>
      <Faccoes params={params} />
    </Suspense>
  );
}

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "alerta" }) {
  return (
    <div className="rounded-2xl border border-tinta/10 bg-white px-5 py-4">
      <dt className={ui.eyebrow}>{label}</dt>
      <dd className={`mt-1 font-display text-2xl font-semibold ${tone === "alerta" ? "text-linha" : ""}`}>{value}</dd>
    </div>
  );
}

async function Faccoes({ params }: { params: PageProps<"/painel/[orgId]/faccoes">["params"] }) {
  const { orgId } = await params;
  if (!isUuid(orgId)) notFound();
  const user = await requireUser(`/painel/${orgId}/faccoes`);
  const supabase = await createClient();
  const [orgRes, member, plan, conRes, lotRes, payRes, details] = await Promise.all([
    supabase.from("orgs").select("name").eq("id", orgId).maybeSingle(),
    getMember(supabase, orgId, user.id),
    getOrgPlan(supabase, orgId),
    readAll(() => supabase.from("contractors").select("id, name, second_quality_pct, active", { count: "exact" }).eq("org_id", orgId)),
    // Todas, sem o limite de 1000 linhas do Supabase: o saldo é a soma delas (Fase 20.1).
    readAll(() =>
      supabase
        .from("product_subcontract_lots")
        .select(`${CONTRACTOR_LOT_COLUMNS}, number, product_id, declared_at, return_checked_at`, { count: "exact" })
        .eq("org_id", orgId),
    ),
    // Só dono e admin leem (RLS); para os outros vem vazio.
    readAll(() => supabase.from("contractor_payments").select("id, contractor_id, amount_cents", { count: "exact" }).eq("org_id", orgId)),
    // Vazio para quem não tem "Produção e facções".
    readContractorDetails(supabase, orgId),
  ]);
  if (!orgRes.data) notFound();
  const today = todayInBrazil();
  const showMoney = canSeeContractorMoney(member);
  // Leitura que falhou não vira "nenhuma facção" nem saldo maior do que é: a tela de erro oferece tentar de novo.
  // Quem mostra o saldo tem "Ver valores" (os pagamentos pedem os dois): só então os valores são lidos.
  const priced = showMoney && !lotRes.error ? withRates(lotRes.data, await readRates(supabase, orgId)) : null;
  if (conRes.error || lotRes.error || priced === "falhou" || details === "falhou" || (showMoney && payRes.error)) {
    throw new Error("Facções: a leitura do banco falhou.");
  }
  const lots = priced ?? lotRes.data.map((l) => ({ ...l, rate_cents: null }));
  const contractors = conRes.data.toSorted((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const summaries = contractorSummaries(
    contractors.map((c) => c.id),
    lots.map(lotFromRow),
    (payRes.data ?? []).map((p) => ({ contractorId: p.contractor_id, amountCents: p.amount_cents })),
    today,
  );
  const totals = contractorTotals(summaries.values());
  // As remessas atrasadas, as mais atrasadas primeiro, com o nome do produto.
  const contractorName = new Map(contractors.map((c) => [c.id, c.name]));
  const late = lots
    .map((l) => ({ l, st: lotState(lotFromRow(l), today) }))
    .filter(({ l, st }) => st.late && l.contractor_id && contractorName.has(l.contractor_id))
    .sort((a, b) => b.st.daysLate - a.st.daysLate);
  const lateProductIds = [...new Set(late.map(({ l }) => l.product_id))];
  const { data: lateProducts } = lateProductIds.length
    ? await supabase.from("products").select("id, name, reference").eq("org_id", orgId).in("id", lateProductIds)
    : { data: [] as { id: string; name: string; reference: string | null }[] };
  const productName = new Map((lateProducts ?? []).map((p) => [p.id, p.reference ? `${p.reference} · ${p.name}` : p.name]));
  // Retornos que a facção informou pelo link e a confecção ainda não conferiu (Fase 11.9).
  const toCheck = new Map<string, number>();
  for (const l of lots) {
    if (l.contractor_id && returnToCheck({ declaredAt: l.declared_at, checkedAt: l.return_checked_at, status: l.status })) {
      toCheck.set(l.contractor_id, (toCheck.get(l.contractor_id) ?? 0) + 1);
    }
  }
  const active = contractors.filter((c) => c.active);
  const inactive = contractors.filter((c) => !c.active);
  const canManage = canManageContractors(member, plan);
  const canPay = canPayContractors(member, plan);

  const row = (c: (typeof contractors)[number], s: ContractorSummary) => (
    <li key={c.id} className="space-y-3 px-5 py-4" data-contractor={c.id}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <span>
          <Link href={`/painel/${orgId}/faccoes/${c.id}`} className="font-display text-lg font-semibold hover:underline">
            {c.name}
          </Link>
          {!c.active && <span className="ml-2 rounded bg-papel px-1.5 py-0.5 text-xs text-tinta-suave">desativada</span>}
          {(toCheck.get(c.id) ?? 0) > 0 && (
            <Link href={`/painel/${orgId}/faccoes/${c.id}#a-conferir`} className="ml-2 rounded bg-linha/10 px-1.5 py-0.5 text-xs font-semibold text-linha" data-to-check>
              {toCheck.get(c.id)} retorno{toCheck.get(c.id) === 1 ? "" : "s"} a conferir
            </Link>
          )}
          <span className="mt-0.5 block font-mono text-[11px] text-tinta-suave">
            {[details.get(c.id)?.contact, `2ª escolha ${formatPercent(Number(c.second_quality_pct) || 0)}`].filter(Boolean).join(" · ")}
          </span>
        </span>
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <div>
            <dt className="text-tinta-suave">Peças com ela</dt>
            <dd className="font-semibold" data-pieces-held>
              {s.piecesHeld}
              {s.openLots > 0 && <span className="font-normal text-tinta-suave"> em {s.openLots} remessa{s.openLots === 1 ? "" : "s"}</span>}
            </dd>
          </div>
          <div>
            <dt className="text-tinta-suave">Atrasadas</dt>
            <dd className={`font-semibold ${s.lateLots > 0 ? "text-linha" : ""}`} data-late-lots>
              {s.lateLots > 0 ? `${s.lateLots} remessa${s.lateLots === 1 ? "" : "s"}` : "nenhuma"}
            </dd>
          </div>
          {showMoney && (
            <div>
              <dt className="text-tinta-suave">Saldo a pagar</dt>
              <dd className="font-semibold" data-balance>
                {balanceText(s.balanceCents, s.unpricedLots)}
              </dd>
            </div>
          )}
        </dl>
      </div>
      {canPay && c.active && (
        <details className="rounded-xl border border-tinta/10 bg-papel/40 px-3 py-2">
          <summary className="cursor-pointer text-sm font-medium">Registrar pagamento</summary>
          <div className="pt-3">
            <PaymentForm orgId={orgId} contractorId={c.id} today={today} compact />
          </div>
        </details>
      )}
    </li>
  );

  return (
    <div className="space-y-8">
      <PageHeader
        title="Facções"
        description="Quem está com quantas peças, o que atrasou e quanto você deve a cada facção. As remessas saem da aba Produção de cada produto."
      />
      {!planAllows(plan, "producao") && <PlanLock feature="producao" />}

      {contractors.length > 0 && (
        <dl className={`grid gap-3 ${showMoney ? "sm:grid-cols-3" : "sm:grid-cols-2"}`} data-contractor-totals>
          <Stat label="Peças nas facções" value={totals.piecesHeld} />
          <Stat label="Remessas atrasadas" value={totals.lateLots} tone={totals.lateLots > 0 ? "alerta" : undefined} />
          {showMoney && (
            <Stat
              label="Saldo a pagar"
              value={
                <>
                  {totals.unpricedLots > 0 && totals.owedCents === 0 ? "a combinar" : formatMoney(totals.owedCents)}
                  {totals.unpricedLots > 0 && (
                    <span className="block font-sans text-xs font-normal text-tinta-suave" data-unpriced>
                      {totals.unpricedLots} remessa{totals.unpricedLots === 1 ? "" : "s"} com valor a combinar, fora desta soma
                    </span>
                  )}
                  {totals.advancedCents > 0 && (
                    <span className="block font-sans text-xs font-normal text-tinta-suave">+ {formatMoney(totals.advancedCents)} pago adiantado</span>
                  )}
                </>
              }
            />
          )}
        </dl>
      )}

      {late.length > 0 && (
        <section className="space-y-2" aria-labelledby="atrasadas" data-late-list>
          <h2 id="atrasadas" className={ui.eyebrow}>
            Remessas atrasadas
          </h2>
          <ul className={ui.list}>
            {late.map(({ l, st }) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <span>
                  <Link href={`/painel/${orgId}/produtos/${l.product_id}?aba=producao`} className={ui.link}>
                    {productName.get(l.product_id) ?? "Produto"}
                  </Link>
                  <span className="text-tinta-suave"> · romaneio nº {l.number} · </span>
                  <Link href={`/painel/${orgId}/faccoes/${l.contractor_id}`} className="font-medium hover:underline">
                    {contractorName.get(l.contractor_id!)}
                  </Link>
                </span>
                <span className="font-semibold text-linha">
                  {st.pendingQty} peças · {st.daysLate} dia{st.daysLate === 1 ? "" : "s"} de atraso
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {contractors.length === 0 ? (
        <EmptyState character="alfaiate" title="Nenhuma facção cadastrada ainda">
          Cadastre as facções aqui ou mande a primeira remessa pela aba Produção do produto: o nome que você escrever vira uma facção
          cadastrada.
        </EmptyState>
      ) : (
        <ul className={ui.list} data-contractors>
          {active.map((c) => row(c, summaries.get(c.id)!))}
        </ul>
      )}

      {showMoney && contractors.length > 0 && (
        <p className={ui.muted}>
          Saldo = 1ª escolha conferida × valor por peça + 2ª escolha × valor × a % combinada na remessa − os pagamentos registrados. É
          um controle: a Sartelia não faz o pagamento.
        </p>
      )}

      {!canSeeValues(member) && contractors.length > 0 && (
        <p className={ui.muted} data-values-hidden>
          Saldo e valores: {HIDDEN_VALUE.toLowerCase()}.
        </p>
      )}

      {canManage && (
        <section className={ui.card} aria-label="Nova facção">
          <h2 className={`${ui.eyebrow} mb-4`}>Nova facção</h2>
          <ContractorForm orgId={orgId} />
        </section>
      )}

      {inactive.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">Desativadas ({inactive.length})</summary>
          <ul className={`${ui.list} mt-3`}>{inactive.map((c) => row(c, summaries.get(c.id)!))}</ul>
        </details>
      )}
    </div>
  );
}
