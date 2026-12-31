import { SUBCONTRACT_STATUS_PT } from "@alinhavo/export/subcontract-pdf";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EmptyState, Loading, NotConfigured, PageHeader } from "@/components/page-shell";
import { PlanLock } from "@/components/plan-lock";
import { ScrollOnHash } from "@/components/scroll-on-hash";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { formatDay, todayInBrazil } from "@/lib/collection";
import { balanceText, CONTRACTOR_LOT_COLUMNS, contractorSummaries, formatPercent, lotFromRow, lotState, rateText } from "@/lib/contractors";
import { contractorWhatsappUrl, receiptDiff, returnToCheck } from "@/lib/contractor-link";
import { formatDocument } from "@/lib/document";
import { isUuid } from "@/lib/ids";
import { readContractorDetails, readRates, withRates } from "@/lib/lot-values";
import { readReturnBySize, returnBySizeText, returnLimits, sizesText } from "@/lib/lot-return";
import { HIDDEN_VALUE, noAccessText } from "@/lib/member-access";
import { formatMoney } from "@/lib/money";
import { canManageContractors, canPayContractors, canSeeContractorMoney, canSeeValues, getMember, getOrgPlan } from "@/lib/org-access";
import { planAllows } from "@/lib/plans";
import { getOrigin } from "@/lib/origin";
import { readAll } from "@/lib/read-all";
import { readReceivedCounts, readSizeCounts } from "@/lib/production";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { CopyLink } from "../../copy-link";
import { deletePayment, revokeContractorLink, setContractorActive } from "../actions";
import { ContractorForm, PaymentForm } from "../contractor-forms";
import { CheckReturnForm, CreateLinkForm } from "../link-forms";
import { formatDate } from "@/lib/prova/approval";

export default function FaccaoPage({ params }: PageProps<"/painel/[orgId]/faccoes/[contractorId]">) {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading label="Carregando a facção…" />}>
      <Faccao params={params} />
    </Suspense>
  );
}

async function Faccao({ params }: { params: PageProps<"/painel/[orgId]/faccoes/[contractorId]">["params"] }) {
  const { orgId, contractorId } = await params;
  if (!isUuid(orgId) || !isUuid(contractorId)) notFound();
  const user = await requireUser(`/painel/${orgId}/faccoes/${contractorId}`);
  const supabase = await createClient();
  const [conRes, member, plan, lotRes, payRes, linkRes, orgRes, details] = await Promise.all([
    supabase.from("contractors").select("id, name, second_quality_pct, active").eq("org_id", orgId).eq("id", contractorId).maybeSingle(),
    getMember(supabase, orgId, user.id),
    getOrgPlan(supabase, orgId),
    // Remessas e pagamentos inteiros, sem o limite de 1000 linhas do Supabase: o saldo é a soma deles (Fase 20.1).
    readAll(() =>
      supabase
        .from("product_subcontract_lots")
        .select(
          `${CONTRACTOR_LOT_COLUMNS}, number, product_id, colorway_name, sent_on, returned_on, received_at, received_notes, declared_first_qty, declared_second_qty, declared_lost_qty, declared_by_size, declared_notes, declared_at, return_checked_at`,
          { count: "exact" },
        )
        .eq("org_id", orgId)
        .eq("contractor_id", contractorId),
    ),
    readAll(() =>
      supabase
        .from("contractor_payments")
        .select("id, paid_on, amount_cents, lot_id, note", { count: "exact" })
        .eq("org_id", orgId)
        .eq("contractor_id", contractorId),
    ),
    // Só quem cadastra facções lê o link (RLS); para os outros vem vazio.
    supabase
      .from("contractor_links")
      .select("id, token, expires_at, last_opened_at")
      .eq("org_id", orgId)
      .eq("contractor_id", contractorId)
      .is("revoked_at", null)
      .maybeSingle(),
    supabase.from("orgs").select("name").eq("id", orgId).maybeSingle(),
    // Vazio para quem não tem "Produção e facções".
    readContractorDetails(supabase, orgId, [contractorId]),
  ]);
  const c = conRes.data;
  if (!c) notFound();
  const showMoney = canSeeContractorMoney(member);
  const priced = showMoney && !lotRes.error ? withRates(lotRes.data, await readRates(supabase, orgId)) : null;
  const canManage = canManageContractors(member, plan);
  // Sem a resposta, o formulário abriria em branco e apagaria contato, documento e observações ao salvar.
  if (lotRes.error || priced === "falhou" || details === "falhou" || (canManage && !details.has(c.id)) || (showMoney && payRes.error)) {
    throw new Error("Facção: a leitura do banco falhou.");
  }
  const info = details.get(c.id);
  const seeValues = canSeeValues(member);
  const lots = (priced ?? lotRes.data.map((l) => ({ ...l, rate_cents: null }))).toSorted((a, b) => b.sent_on.localeCompare(a.sent_on));
  const payments = (payRes.data ?? []).toSorted((a, b) => b.paid_on.localeCompare(a.paid_on));
  const productIds = [...new Set(lots.map((l) => l.product_id))];
  const { data: products } = productIds.length
    ? await supabase.from("products").select("id, name, reference").eq("org_id", orgId).in("id", productIds)
    : { data: [] as { id: string; name: string; reference: string | null }[] };
  const productName = new Map((products ?? []).map((p) => [p.id, p.reference ? `${p.reference} · ${p.name}` : p.name]));

  const today = todayInBrazil();
  const summary = contractorSummaries(
    [c.id],
    lots.map(lotFromRow),
    payments.map((p) => ({ contractorId: c.id, amountCents: p.amount_cents })),
    today,
  ).get(c.id)!;
  const canPay = canPayContractors(member, plan);
  const link = linkRes.data && (!linkRes.data.expires_at || linkRes.data.expires_at > new Date().toISOString()) ? linkRes.data : null;
  const linkUrl = link ? `${await getOrigin()}/faccao/${link.token}` : null;
  const toCheck = lots.filter((l) => returnToCheck({ declaredAt: l.declared_at, checkedAt: l.return_checked_at, status: l.status }));
  const lotLabel = (l: (typeof lots)[number]) => `${productName.get(l.product_id) ?? "Produto"} · romaneio nº ${l.number}`;

  return (
    <div className="space-y-8">
      <PageHeader
        trail={[{ href: `/painel/${orgId}/faccoes`, label: "Facções" }]}
        title={c.name}
        description={[info?.contact, info?.document && formatDocument(info.document), `2ª escolha paga a ${formatPercent(Number(c.second_quality_pct) || 0)}`]
          .filter(Boolean)
          .join(" · ")}
        actions={
          canManage ? (
            <form action={setContractorActive}>
              <input type="hidden" name="orgId" value={orgId} />
              <input type="hidden" name="contractorId" value={c.id} />
              <input type="hidden" name="active" value={c.active ? "false" : "true"} />
              <SubmitButton variant="ghost" pendingText="…">
                {c.active ? "Desativar" : "Reativar"}
              </SubmitButton>
            </form>
          ) : undefined
        }
      />
      {!planAllows(plan, "producao") && <PlanLock feature="producao" />}
      {!c.active && <p className={ui.muted}>Desativada: não aparece para novas remessas. As remessas e os pagamentos ficam.</p>}

      {!info && (
        <p className={ui.muted} data-details-hidden>
          Contato, CPF ou CNPJ e observações: só para quem tem o acesso &ldquo;Produção e facções&rdquo;.
        </p>
      )}
      {!seeValues && (
        <p className={ui.muted} data-values-hidden>
          Saldo e valores: {HIDDEN_VALUE.toLowerCase()}.
        </p>
      )}

      {canManage && c.active && !seeValues && (
        <section className={ui.card} aria-labelledby="link-faccao" data-contractor-link>
          <h2 id="link-faccao" className={`${ui.eyebrow} mb-2`}>
            Link da facção
          </h2>
          <p className={`${ui.muted} text-sm`}>O link mostra quanto a facção recebe. {noAccessText("valores")}</p>
        </section>
      )}

      {canManage && c.active && seeValues && (
        <section className={ui.card} aria-labelledby="link-faccao" data-contractor-link>
          <h2 id="link-faccao" className={`${ui.eyebrow} mb-2`}>
            Link da facção
          </h2>
          <p className={`${ui.muted} mb-4 text-sm`}>
            Pelo celular, sem conta: a facção vê as remessas dela, confirma o que chegou, informa o retorno e vê quanto vai receber. O que ela
            informa fica a conferir até você conferir aqui.
          </p>
          {link && linkUrl && (
            <div className="mb-4 space-y-2">
              <CopyLink link={linkUrl} label="Link da facção" />
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <a href={contractorWhatsappUrl(linkUrl, c.name, orgRes.data?.name ?? "", info?.contact)} target="_blank" rel="noreferrer" className={ui.buttonGhost}>
                  Mandar pelo WhatsApp
                </a>
                <span className="text-tinta-suave">
                  {link.last_opened_at ? `Aberto pela última vez em ${formatDate(link.last_opened_at)}` : "Ainda não foi aberto"}
                  {link.expires_at && ` · vale até ${formatDate(link.expires_at)}`}
                </span>
                <form action={revokeContractorLink}>
                  <input type="hidden" name="orgId" value={orgId} />
                  <input type="hidden" name="contractorId" value={c.id} />
                  <input type="hidden" name="linkId" value={link.id} />
                  <SubmitButton variant="ghost" pendingText="…">
                    Cancelar link
                  </SubmitButton>
                </form>
              </div>
            </div>
          )}
          <CreateLinkForm orgId={orgId} contractorId={c.id} hasLink={Boolean(link)} />
        </section>
      )}

      {toCheck.length > 0 && (
        <section className="space-y-3 rounded-2xl border border-linha/30 bg-linha/5 p-4" aria-labelledby="a-conferir" data-to-check>
          <ScrollOnHash id="a-conferir" />
          <h2 id="a-conferir" className={`${ui.h2} scroll-mt-24`}>
            Retorno a conferir ({toCheck.length})
          </h2>
          <p className={`${ui.muted} text-sm`}>A facção informou pelo link. Conte as peças e confira: só o conferido entra no saldo.</p>
          <ul className="space-y-3">
            {toCheck.map((l) => {
              const declaredBySize = readReturnBySize(l.declared_by_size);
              const received = readReceivedCounts(l.received_quantities);
              return (
              <li key={l.id} className="rounded-xl border border-tinta/10 bg-white p-3">
                <p className="font-medium">{lotLabel(l)}</p>
                <p className="text-sm text-tinta-suave">
                  Declarado: {l.declared_first_qty ?? 0} de 1ª, {l.declared_second_qty ?? 0} de 2ª, {l.declared_lost_qty ?? 0} extraviada(s)
                  {declaredBySize && <span className="block">{returnBySizeText(declaredBySize)}</span>}
                  {l.declared_notes && ` · "${l.declared_notes}"`}
                </p>
                {canManage && (
                  <div className="mt-2">
                    <CheckReturnForm
                      key={l.declared_at}
                      orgId={orgId}
                      contractorId={c.id}
                      lotId={l.id}
                      limits={returnLimits(readSizeCounts(l.sent_quantities), received)}
                      received={received !== null}
                      bySize={declaredBySize}
                      totals={{ first: l.declared_first_qty ?? 0, second: l.declared_second_qty ?? 0, lost: l.declared_lost_qty ?? 0 }}
                    />
                  </div>
                )}
              </li>
              );
            })}
          </ul>
        </section>
      )}

      <dl className={`grid gap-3 ${showMoney ? "sm:grid-cols-4" : "sm:grid-cols-2"}`} data-contractor-summary>
        <div className="rounded-2xl border border-tinta/10 bg-white px-5 py-4">
          <dt className={ui.eyebrow}>Peças com ela</dt>
          <dd className="mt-1 font-display text-2xl font-semibold">{summary.piecesHeld}</dd>
        </div>
        <div className="rounded-2xl border border-tinta/10 bg-white px-5 py-4">
          <dt className={ui.eyebrow}>Remessas atrasadas</dt>
          <dd className={`mt-1 font-display text-2xl font-semibold ${summary.lateLots > 0 ? "text-linha" : ""}`}>{summary.lateLots}</dd>
        </div>
        {showMoney && (
          <>
            <div className="rounded-2xl border border-tinta/10 bg-white px-5 py-4">
              <dt className={ui.eyebrow}>Devido pelo conferido</dt>
              <dd className="mt-1 font-display text-2xl font-semibold">
                {summary.unpricedLots > 0 && summary.earnedCents === 0 ? "a combinar" : formatMoney(summary.earnedCents)}
                {summary.unpricedLots > 0 && (
                  <span className="block font-sans text-xs font-normal text-tinta-suave" data-unpriced>
                    {summary.unpricedLots} remessa{summary.unpricedLots === 1 ? "" : "s"} com valor a combinar, fora desta soma
                  </span>
                )}
              </dd>
            </div>
            <div className="rounded-2xl border border-tinta/10 bg-white px-5 py-4">
              <dt className={ui.eyebrow}>Saldo a pagar</dt>
              <dd className="mt-1 font-display text-2xl font-semibold" data-balance>
                {balanceText(summary.balanceCents, summary.unpricedLots)}
              </dd>
            </div>
          </>
        )}
      </dl>

      <section className="space-y-3" aria-labelledby="remessas">
        <h2 id="remessas" className={ui.h2}>
          Remessas
        </h2>
        {lots.length === 0 ? (
          <EmptyState icon="faccoes" title="Nenhuma remessa para esta facção">
            A remessa sai da aba Produção do produto, em &ldquo;Nova remessa para facção&rdquo;.
          </EmptyState>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-tinta/10 bg-white">
            <table className="w-full text-sm" data-contractor-lots>
              <thead className="text-left text-tinta-suave">
                <tr>
                  <th className="px-4 py-2 font-medium">Produto</th>
                  <th className="px-4 py-2 font-medium">Enviada</th>
                  <th className="px-4 py-2 font-medium">Prazo</th>
                  <th className="px-4 py-2 font-medium">Situação</th>
                  <th className="px-4 py-2 text-right font-medium">Com ela</th>
                  {showMoney && <th className="px-4 py-2 text-right font-medium">Devido</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-tinta/10">
                {lots.map((l) => {
                  const st = lotState(lotFromRow(l), today);
                  return (
                    <tr key={l.id} data-lot-late={st.late ? "sim" : undefined}>
                      <td className="px-4 py-2">
                        <Link href={`/painel/${orgId}/produtos/${l.product_id}?aba=producao`} className={ui.link}>
                          {productName.get(l.product_id) ?? "Produto"}
                        </Link>
                        <span className="block text-xs text-tinta-suave">
                          Romaneio nº {l.number}
                          {l.colorway_name && ` · ${l.colorway_name}`}
                        </span>
                        {l.received_at && (
                          <span className="block text-xs" data-lot-received>
                            {(() => {
                              const diff = receiptDiff(readSizeCounts(l.sent_quantities), readReceivedCounts(l.received_quantities));
                              return diff.length > 0
                                ? `A facção recebeu com diferença: ${diff.map((d) => `${d.size} ${d.received} de ${d.sent}`).join(", ")}`
                                : "A facção confirmou o recebimento";
                            })()}
                            {l.received_notes && ` · "${l.received_notes}"`}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2">{formatDay(l.sent_on)}</td>
                      <td className={`px-4 py-2 ${st.late ? "font-semibold text-linha" : ""}`}>
                        {l.due_on ? formatDay(l.due_on) : "—"}
                        {st.late && <span className="block text-xs">{st.daysLate} dia{st.daysLate === 1 ? "" : "s"} de atraso</span>}
                      </td>
                      <td className="px-4 py-2">{SUBCONTRACT_STATUS_PT[l.status]}</td>
                      <td className="px-4 py-2 text-right">
                        {st.pendingQty}
                        {st.pendingQty > 0 && st.pendingBySize && <span className="block font-mono text-[11px] text-tinta-suave">{sizesText(st.pendingBySize)}</span>}
                        {st.notArrivedQty > 0 && (
                          <span className="block text-xs text-linha" data-not-arrived>
                            Não chegou: {sizesText(st.notArrivedBySize) || st.notArrivedQty}
                          </span>
                        )}
                      </td>
                      {showMoney && <td className="px-4 py-2 text-right">{rateText(st.earnedCents)}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showMoney && (
        <section className="space-y-3" aria-labelledby="pagamentos">
          <h2 id="pagamentos" className={ui.h2}>
            Pagamentos registrados
          </h2>
          {canPay && (
            <div className={ui.card}>
              <PaymentForm orgId={orgId} contractorId={c.id} today={today} lots={lots.map((l) => ({ id: l.id, label: lotLabel(l) }))} />
            </div>
          )}
          {payments.length === 0 ? (
            <p className={ui.muted}>Nenhum pagamento registrado.</p>
          ) : (
            <ul className={ui.list} data-contractor-payments>
              {payments.map((p) => {
                const lot = p.lot_id ? lots.find((l) => l.id === p.lot_id) : undefined;
                return (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <span>
                      <span className="font-semibold">{formatMoney(p.amount_cents)}</span>
                      <span className="text-tinta-suave"> · {formatDay(p.paid_on)}</span>
                      {(lot || p.note) && (
                        <span className="block text-xs text-tinta-suave">{[lot && lotLabel(lot), p.note].filter(Boolean).join(" · ")}</span>
                      )}
                    </span>
                    {canPay && (
                      <form action={deletePayment}>
                        <input type="hidden" name="orgId" value={orgId} />
                        <input type="hidden" name="contractorId" value={c.id} />
                        <input type="hidden" name="paymentId" value={p.id} />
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
      )}

      {canManage && (
        <section className={ui.card} aria-label="Dados da facção">
          <h2 className={`${ui.eyebrow} mb-4`}>Dados da facção</h2>
          <ContractorForm
            orgId={orgId}
            contractorId={c.id}
            values={{
              name: c.name,
              contact: info?.contact ?? "",
              document: info?.document ? formatDocument(info.document) : "",
              secondQualityPct: String(Number(c.second_quality_pct) || 0).replace(".", ","),
              notes: info?.notes ?? "",
            }}
          />
        </section>
      )}
    </div>
  );
}
