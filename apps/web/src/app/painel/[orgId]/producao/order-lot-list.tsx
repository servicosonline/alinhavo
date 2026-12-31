import { SUBCONTRACT_STATUS_PT } from "@alinhavo/export/subcontract-pdf";
import Link from "next/link";
import { ui } from "@/components/ui";
import { formatDay } from "@/lib/collection";
import { balanceText, lotFromRow, lotState, rateText, type ContractorMoney } from "@/lib/contractors";
import { checkPrefill } from "@/lib/contractor-link";
import { readReturnBySize, returnBySizeText, returnLimits, sizesText } from "@/lib/lot-return";
import { HIDDEN_VALUE } from "@/lib/member-access";
import { formatMoney } from "@/lib/money";
import { gradeText, readSizeCounts } from "@/lib/production";
import { subcontractLotItem, type LotExtra } from "@/lib/subcontract-item";
import type { Database } from "@/lib/supabase/database.types";
import { PaymentForm } from "../faccoes/contractor-forms";
import { CheckReturnForm } from "../faccoes/link-forms";
import { DownloadSubcontractPdfButton, SetRateForm } from "../produtos/[productId]/subcontract-view";
import { LotCheckPanel, LotWhatsappButton } from "./order-lots";

/** As colunas da remessa que os cartões leem (o mesmo `select` da página da OP). */
export const ORDER_LOT_COLUMNS =
  "id, number, contractor_id, second_quality_pct, contractor_name, colorway_name, sent_on, due_on, returned_on, status, sent_quantities, returned_first_qty, returned_second_qty, lost_qty, received_quantities, returned_by_size, declared_first_qty, declared_second_qty, declared_lost_qty, declared_by_size, declared_notes, declared_at, return_checked_at, seam_notes, return_notes";

export type OrderLotRow = Pick<
  Database["public"]["Tables"]["product_subcontract_lots"]["Row"],
  | "id" | "number" | "contractor_id" | "second_quality_pct" | "contractor_name" | "colorway_name"
  | "sent_on" | "due_on" | "returned_on" | "status" | "sent_quantities" | "returned_first_qty"
  | "returned_second_qty" | "lost_qty" | "received_quantities" | "returned_by_size" | "declared_first_qty"
  | "declared_second_qty" | "declared_lost_qty" | "declared_by_size" | "declared_notes" | "declared_at"
  | "return_checked_at" | "seam_notes" | "return_notes"
>;
export type LotContractor = { contact: string | null; active: boolean };

/**
 * As remessas de uma OP (Fase 20.5): cada uma num cartão, com o aviso no WhatsApp, o "Conferir" e o romaneio.
 * Os botões são só de quem cuida da produção; os valores e o "Registrar pagamento", só de quem tem
 * "Pagamentos às facções" (Fase 20.6).
 */
export function OrderLotList({
  orgId,
  orgName,
  lots,
  today,
  sizes,
  product,
  totalSewingMinutes,
  minuteCostCents,
  extras,
  sewingCents,
  contractors,
  links,
  canManage,
  canCheck,
  canSend,
  money,
  canPay,
}: {
  orgId: string;
  orgName: string;
  lots: OrderLotRow[];
  today: string;
  sizes: string[];
  product: { id: string; label: string; reference: string | null; name: string; collection: string | null; fileBase: string };
  totalSewingMinutes: number | null;
  minuteCostCents: number | null;
  /** Contato e valor de cada remessa, das funções do banco (Fase 18.5). */
  extras: ReadonlyMap<string, LotExtra>;
  /** Custo de costura do produto, como referência ao informar o valor; null sem "Ver valores". */
  sewingCents: number | null;
  contractors: ReadonlyMap<string, LotContractor>;
  /** Link ativo de cada facção (endereço inteiro). */
  links: ReadonlyMap<string, string>;
  /** Produção e facções, no plano: baixa o romaneio. */
  canManage: boolean;
  /** Pode gravar na remessa (o mesmo que o banco cobra). */
  canCheck: boolean;
  /** Pode criar e ler o link da facção. */
  canSend: boolean;
  /** null = sem o acesso (nenhum valor vem do servidor); "falhou" = a leitura falhou. */
  money: ContractorMoney | "falhou" | null;
  /** Pode registrar pagamento (o acesso e o plano). */
  canPay: boolean;
}) {
  return (
    <ul className="space-y-3" data-order-lots>
      {lots.map((l) => {
        const extra = extras.get(l.id)!;
        const item = subcontractLotItem(l, extra);
        const st = lotState(lotFromRow({ ...l, rate_cents: item.rateCents }), today);
        const contractor = l.contractor_id ? contractors.get(l.contractor_id) : undefined;
        const open = l.status === "enviado" || l.status === "parcial";
        const declared = { first: l.declared_first_qty ?? 0, second: l.declared_second_qty ?? 0, lost: l.declared_lost_qty ?? 0 };
        const declaredBySize = readReturnBySize(l.declared_by_size);
        const prefill = checkPrefill({
          toCheck: item.toCheck,
          declaredBySize,
          declared,
          checkedBySize: item.returnedBySize,
          checked: { first: l.returned_first_qty, second: l.returned_second_qty, lost: l.lost_qty },
        });
        const checked = l.returned_first_qty + l.returned_second_qty + l.lost_qty > 0;
        const values = money === "falhou" ? null : money;
        const paidCents = values?.paidByLot.get(l.id) ?? 0;
        const balance = l.contractor_id ? values?.balances.get(l.contractor_id) : undefined;
        return (
          <li key={l.id} className="space-y-3 rounded-2xl border border-tinta/10 bg-white p-4" data-order-lot={l.number}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <p className="font-medium">
                Romaneio nº {l.number} ·{" "}
                {l.contractor_id ? (
                  <Link href={`/painel/${orgId}/faccoes/${l.contractor_id}`} className={ui.link}>
                    {l.contractor_name}
                  </Link>
                ) : (
                  l.contractor_name
                )}
              </p>
              <span className="text-sm text-tinta-suave" data-lot-status={l.status}>
                {SUBCONTRACT_STATUS_PT[l.status]}
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-xs text-tinta-suave">Enviada em {formatDay(l.sent_on)}</dt>
                <dd className="font-mono text-xs">{gradeText(readSizeCounts(l.sent_quantities), sizes)}</dd>
              </div>
              <div className={st.late ? "font-semibold text-linha" : ""}>
                <dt className="text-xs text-tinta-suave">Prazo</dt>
                <dd>
                  {l.due_on ? formatDay(l.due_on) : "—"}
                  {st.late && <span className="block text-xs">{st.daysLate} d de atraso</span>}
                </dd>
              </div>
              <div data-lot-held={st.pendingQty}>
                <dt className="text-xs text-tinta-suave">Com ela</dt>
                <dd>
                  {st.pendingQty}
                  {st.pendingQty > 0 && st.pendingBySize && <span className="block font-mono text-[11px] text-tinta-suave">{sizesText(st.pendingBySize)}</span>}
                  {st.notArrivedQty > 0 && (
                    <span className="block text-xs text-linha" data-not-arrived>
                      Não chegou: {sizesText(st.notArrivedBySize) || st.notArrivedQty}
                    </span>
                  )}
                </dd>
              </div>
            </dl>
            {item.toCheck && (
              <p className="rounded-xl border border-linha/30 bg-linha/5 px-3 py-2 text-sm" data-lot-to-check>
                A facção informou {declared.first} de 1ª, {declared.second} de 2ª e {declared.lost} extraviada(s). Conte as peças e confira.
                {declaredBySize && <span className="block text-xs text-tinta-suave">{returnBySizeText(declaredBySize)}</span>}
                {l.declared_notes && <span className="block text-xs text-tinta-suave">&ldquo;{l.declared_notes}&rdquo;</span>}
              </p>
            )}
            {canManage && (
              <div className="flex flex-wrap items-start gap-2">
                {canSend && open && l.contractor_id && contractor?.active && (
                  <LotWhatsappButton
                    orgId={orgId}
                    contractorId={l.contractor_id}
                    contact={contractor.contact ?? extra.contact}
                    link={links.get(l.contractor_id) ?? null}
                    message={{
                      contractorName: l.contractor_name,
                      orgName,
                      number: l.number,
                      productName: product.label,
                      colorwayName: l.colorway_name,
                      sent: item.sentQuantities,
                      dueOn: l.due_on,
                    }}
                  />
                )}
                <DownloadSubcontractPdfButton
                  productMeta={product}
                  sizes={sizes}
                  totalSewingMinutes={totalSewingMinutes}
                  minuteCostCents={minuteCostCents}
                  lot={item}
                />
                {/* Concluída fica para a aba Produção: conferir aqui recalcularia a situação que a pessoa escolheu. */}
                {canCheck && (open || item.toCheck) && l.contractor_id && (
                  <LotCheckPanel label="Conferir" startOpen={item.toCheck}>
                    <CheckReturnForm
                      key={l.declared_at ?? "sem-retorno"}
                      orgId={orgId}
                      contractorId={l.contractor_id}
                      lotId={l.id}
                      limits={returnLimits(item.sentQuantities, item.receivedQuantities)}
                      received={item.receivedQuantities !== null}
                      bySize={prefill.bySize}
                      totals={prefill.totals}
                    />
                  </LotCheckPanel>
                )}
              </div>
            )}
            {item.rateHidden && (
              <p className="text-xs text-tinta-suave" data-rate-hidden>
                Valor por peça: {HIDDEN_VALUE.toLowerCase()}.
              </p>
            )}
            {!item.rateHidden && item.rateCents === null && l.status !== "cancelado" && (
              <>
                {canCheck ? (
                  <SetRateForm orgId={orgId} productId={product.id} lotId={l.id} sewingCents={sewingCents} />
                ) : (
                  <p className="text-xs text-tinta-suave">Valor por peça a combinar.</p>
                )}
              </>
            )}
            {money === "falhou" && checked && (
              <p className={`${ui.error} text-sm`} role="status">
                Não foi possível carregar os valores desta remessa. Atualize a página.
              </p>
            )}
            {values && !item.rateHidden && (checked || paidCents > 0) && (
              <div className="space-y-3 rounded-xl border border-tinta/10 bg-papel/40 p-3" data-lot-money>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm sm:grid-cols-3">
                  <div data-lot-earned>
                    <dt className="text-xs text-tinta-suave">Vale pelo conferido</dt>
                    <dd className="font-semibold">{rateText(st.earnedCents)}</dd>
                  </div>
                  <div data-lot-paid>
                    <dt className="text-xs text-tinta-suave">Já pago por ela</dt>
                    <dd className="font-semibold">{formatMoney(paidCents)}</dd>
                  </div>
                  {balance !== undefined && (
                    <div className="col-span-2 sm:col-span-1" data-lot-balance>
                      <dt className="text-xs text-tinta-suave">Saldo total de {l.contractor_name}</dt>
                      <dd className="font-semibold">{balanceText(balance.cents, balance.unpricedLots)}</dd>
                    </div>
                  )}
                </dl>
                {canPay && l.contractor_id && l.status !== "cancelado" && (
                  <details>
                    <summary className={`${ui.buttonGhost} inline-flex cursor-pointer`}>Registrar pagamento</summary>
                    <div className="mt-3 space-y-2">
                      <p className="text-xs text-tinta-suave">
                        O pagamento fica ligado ao romaneio nº {l.number}. É um controle: a Sartelia não faz o pagamento.
                      </p>
                      <PaymentForm orgId={orgId} contractorId={l.contractor_id} today={today} lotId={l.id} compact />
                    </div>
                  </details>
                )}
              </div>
            )}
            {open && canSend && contractor && !contractor.active && (
              <p className="text-xs text-tinta-suave">Facção desativada: o link dela não abre. Reative na ficha dela para avisar.</p>
            )}
            {!l.contractor_id && (
              <p className="text-xs text-tinta-suave">
                Romaneio sem facção cadastrada: a conferência é na{" "}
                <Link href={`/painel/${orgId}/produtos/${product.id}?aba=producao`} className={ui.link}>
                  aba Produção do produto
                </Link>
                .
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
