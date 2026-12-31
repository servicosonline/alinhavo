"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  exportSubcontractNotePdf,
  minuteCostCheck,
  SUBCONTRACT_STATUS_PT,
  summarizeSubcontractLot,
  type ReturnBySize,
  type SubcontractNoteStatus,
} from "@alinhavo/export/subcontract-pdf";
import { ActionForm } from "@/components/action-form";
import { LotReturnFields } from "@/components/lot-return-fields";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { formatDay } from "@/lib/collection";
import { rateText } from "@/lib/contractors";
import { returnBySizeText, returnLimits, sizesText } from "@/lib/lot-return";
import { HIDDEN_VALUE } from "@/lib/member-access";
import { formatMoney, parseMoneyToCents } from "@/lib/money";
import { createSubcontractLot, deleteSubcontractLot, setSubcontractRate, updateSubcontractReturn } from "../subcontract-actions";

function Feedback({ state }: { state: { error?: string; ok?: string } | undefined }) {
  if (state?.error)
    return (
      <p className={`${ui.error} text-sm`} role="alert">
        {state.error}
      </p>
    );
  if (state?.ok)
    return (
      <p className={`${ui.success} text-sm`} role="status">
        {state.ok}
      </p>
    );
  return null;
}

export type SubcontractLotItem = {
  id: string;
  number: number;
  /** Facção cadastrada (Fase 11.7); null só em romaneio que o banco ainda não ligou. */
  contractorId: string | null;
  /** % da 2ª escolha combinada na remessa. */
  secondQualityPct: number;
  contractorName: string;
  contractorContact: string | null;
  colorwayName: string | null;
  sentOn: string;
  dueOn: string | null;
  returnedOn: string | null;
  status: SubcontractNoteStatus;
  /** null = a combinar, ou oculto (veja `rateHidden`). */
  rateCents: number | null;
  /** Quem vê a tela não tem "Ver valores". */
  rateHidden: boolean;
  sentQuantities: Record<string, number>;
  returnedFirstQty: number;
  returnedSecondQty: number;
  lostQty: number;
  /** O que a facção confirmou ter recebido; null sem confirmação. */
  receivedQuantities: Record<string, number> | null;
  /** Retorno conferido por tamanho (Fase 13.8); null nos romaneios só com os totais. */
  returnedBySize: ReturnBySize | null;
  /** A facção informou um retorno que a confecção ainda não conferiu. */
  toCheck: boolean;
  seamNotes: string | null;
  returnNotes: string | null;
};

type Props = {
  orgId: string;
  productId: string;
  canEdit: boolean;
  sizes: string[];
  colorwayNames: string[];
  /** Tem "Ver valores": sem ele o formulário não pede o valor. */
  canSeeValues: boolean;
  defaultRateCents: number | null;
  totalSewingMinutes?: number | null;
  minuteCostCents?: number | null;
  lots: SubcontractLotItem[];
  /** Facções ativas, para a remessa nova. */
  contractors: { id: string; name: string }[];
  /** OPs abertas do produto, para a remessa sair de uma (Fase 11.8). */
  orders?: { id: string; number: number }[];
  productMeta: {
    reference: string | null;
    name: string;
    collection: string | null;
    fileBase: string;
  };
};

export function DownloadSubcontractPdfButton({
  productMeta,
  sizes,
  totalSewingMinutes,
  minuteCostCents,
  lot,
}: {
  productMeta: Props["productMeta"];
  sizes: string[];
  totalSewingMinutes?: number | null;
  minuteCostCents?: number | null;
  lot: SubcontractLotItem;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={ui.buttonGhost}
      disabled={busy}
      data-download-subcontract-pdf={lot.number}
      onClick={async () => {
        setBusy(true);
        try {
          const bytes = await exportSubcontractNotePdf({
            generatedAt: new Date().toISOString(),
            product: {
              reference: productMeta.reference,
              name: productMeta.name,
              collection: productMeta.collection,
            },
            sizes,
            totalSewingMinutes,
            minuteCostCents: lot.rateHidden ? null : minuteCostCents,
            hideValues: lot.rateHidden,
            lot: {
              number: lot.number,
              contractorName: lot.contractorName,
              contractorContact: lot.contractorContact,
              colorwayName: lot.colorwayName,
              sentOn: lot.sentOn,
              dueOn: lot.dueOn,
              returnedOn: lot.returnedOn,
              status: lot.status,
              rateCents: lot.rateCents,
              sentQuantities: lot.sentQuantities,
              returnedFirstQty: lot.returnedFirstQty,
              returnedSecondQty: lot.returnedSecondQty,
              lostQty: lot.lostQty,
              seamNotes: lot.seamNotes,
              returnNotes: lot.returnNotes,
              receivedQuantities: lot.receivedQuantities,
              returnedBySize: lot.returnedBySize,
              secondQualityPct: lot.secondQualityPct,
            },
          });
          const blob = new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `romaneio-faccao-${productMeta.fileBase}-${lot.number}.pdf`;
          a.click();
          URL.revokeObjectURL(url);
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? "Gerando PDF…" : "Baixar Romaneio (PDF)"}
    </button>
  );
}

/** O valor por peça não cobre o custo da costura pelo minuto: ao digitar a remessa e no romaneio. */
function MinuteCostAlert({ rateCents, calculatedCents, deficitCents }: { rateCents: number; calculatedCents: number; deficitCents: number }) {
  return (
    <p className={ui.error} role="status" data-subcontract-minute-cost-alert>
      Abaixo do custo-minuto: {formatMoney(rateCents)} por peça são {formatMoney(deficitCents)} a menos que o custo da costura pela sequência
      operacional ({formatMoney(calculatedCents)} por peça).
    </p>
  );
}

/** A remessa ficou "a combinar": quem vê valores informa o valor por peça aqui (Fase 18.5). */
export function SetRateForm({
  orgId,
  productId,
  lotId,
  sewingCents,
}: {
  orgId: string;
  productId: string;
  lotId: string;
  /** O custo de costura do produto, só como referência: nunca entra sozinho. */
  sewingCents: number | null;
}) {
  const [state, action, pending] = useActionState(setSubcontractRate.bind(null, orgId, productId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} className="space-y-2 rounded-xl border border-linha/30 bg-linha/5 p-3" data-set-rate>
      <input type="hidden" name="lotId" value={lotId} />
      <p className="text-sm">
        Valor a combinar: informe o valor por peça quando fechar com a facção.
        {sewingCents != null && <span className="block text-xs text-tinta-suave">Costura cadastrada no produto: {formatMoney(sewingCents)} por peça.</span>}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="block">
          <span className={ui.label}>Valor por peça (R$)</span>
          <input name="rate" inputMode="decimal" required placeholder="Ex.: 8,50" className={ui.input} />
        </label>
        <SubmitButton variant="ghost" pendingText="Salvando…">
          Informar valor
        </SubmitButton>
      </div>
      <Feedback state={state} />
    </ActionForm>
  );
}

/** OP de onde a remessa sai (Fase 11.8): a cor e o que falta mandar já vêm preenchidos. */
export type LotOrderPreset = { id: string; number: number; colorwayName: string | null; remaining: Record<string, number> };

export function NewSubcontractLotForm({
  orgId,
  productId,
  sizes,
  colorwayNames,
  canSeeValues,
  defaultRateCents,
  totalSewingMinutes,
  minuteCostCents,
  contractors,
  order,
  orders = [],
}: {
  orgId: string;
  productId: string;
  sizes: string[];
  colorwayNames: string[];
  canSeeValues: boolean;
  defaultRateCents: number | null;
  /** Os dois juntos dão o custo da costura por peça, para avisar enquanto a pessoa digita o valor. */
  totalSewingMinutes?: number | null;
  minuteCostCents?: number | null;
  contractors: { id: string; name: string }[];
  /** Na página da OP: a remessa sai dela. */
  order?: LotOrderPreset;
  /** Na aba Produção: as OPs abertas do produto, para escolher (opcional). */
  orders?: { id: string; number: number }[];
}) {
  const [state, action, pending] = useActionState(createSubcontractLot.bind(null, orgId, productId), undefined);
  // Sem facção cadastrada, começa em "nova facção".
  const [contractorId, setContractorId] = useState(contractors[0]?.id ?? "nova");
  const defaultRateStr = defaultRateCents != null ? (defaultRateCents / 100).toFixed(2).replace(".", ",") : "";
  const [rate, setRate] = useState(defaultRateStr);
  const rateCents = parseMoneyToCents(rate);
  const minuteCost = rateCents != null ? minuteCostCheck(rateCents, { totalSewingMinutes, minuteCostCents }) : null;
  return (
    <ActionForm
      action={action}
      state={state}
      pending={pending}
      onReset={() => setRate(defaultRateStr)}
      className="space-y-3 rounded border border-tinta/15 bg-papel/40 p-3"
      data-new-subcontract-form
    >
      <p className="text-xs font-semibold text-tinta">{order ? `Mandar a OP nº ${order.number} para a facção` : "Nova remessa para facção"}</p>
      {order ? (
        <input type="hidden" name="orderId" value={order.id} />
      ) : (
        orders.length > 0 && (
          <label className="block max-w-xs">
            <span className={ui.label}>Da ordem de produção (opcional)</span>
            <select name="orderId" defaultValue="" className={ui.input}>
              <option value="">Sem OP</option>
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  OP nº {o.number}
                </option>
              ))}
            </select>
          </label>
        )
      )}
      <div className="grid gap-2 sm:grid-cols-4">
        <label className={`block ${contractorId === "nova" ? "" : "sm:col-span-3"}`}>
          <span className={ui.label}>Facção destinatária</span>
          <select
            name="contractorId"
            value={contractorId}
            onChange={(e) => setContractorId(e.target.value)}
            className={ui.input}
            data-contractor-select
          >
            {contractors.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value="nova">Nova facção…</option>
          </select>
          <span className="mt-1 block text-xs">
            <Link href={`/painel/${orgId}/faccoes`} className={ui.link}>
              Facções cadastradas
            </Link>
          </span>
        </label>
        {contractorId === "nova" && (
          <>
            <label className="block">
              <span className={ui.label}>Nome da facção nova</span>
              <input name="contractorName" required maxLength={120} placeholder="Ex.: Facção Costura Certa" className={ui.input} />
            </label>
            <label className="block">
              <span className={ui.label}>Contato / WhatsApp</span>
              <input name="contractorContact" maxLength={120} placeholder="(47) 99999-0000" className={ui.input} />
            </label>
          </>
        )}
        <label className="block">
          <span className={ui.label}>Variante / Cor (opcional)</span>
          <input
            name="colorwayName"
            defaultValue={order?.colorwayName ?? undefined}
            list={`cw-list-${productId}`}
            maxLength={80}
            placeholder="Ex.: Azul Marinho"
            className={ui.input}
          />
          {colorwayNames.length > 0 && (
            <datalist id={`cw-list-${productId}`}>
              {colorwayNames.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          )}
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {canSeeValues ? (
          <label className="block">
            <span className={ui.label}>Valor por peça 1ª escolha (R$)</span>
            <input name="rate" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="Ex.: 8,50" className={ui.input} />
          </label>
        ) : (
          <p className="text-sm" data-rate-hidden>
            <span className={ui.label}>Valor por peça</span>
            <span className="block text-tinta-suave">{HIDDEN_VALUE}. A remessa sai com o valor a combinar, e quem vê valores é avisado.</span>
          </p>
        )}
        <label className="block">
          <span className={ui.label}>Prazo acordado de retorno</span>
          <input name="dueOn" type="date" className={ui.input} />
        </label>
        <label className="block">
          <span className={ui.label}>Instruções de costura / margens</span>
          <input
            name="seamNotes"
            maxLength={600}
            placeholder="Ex.: Overloque 0,7 cm sem comer margem; casar piques"
            className={ui.input}
          />
        </label>
      </div>
      {minuteCost && minuteCost.calculatedCents !== null && minuteCost.deficitCents > 0 && (
        <MinuteCostAlert rateCents={rateCents!} calculatedCents={minuteCost.calculatedCents} deficitCents={minuteCost.deficitCents} />
      )}
      <div>
        <span className={ui.label}>Grade de peças remetidas por tamanho</span>
        <div className="mt-1 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {sizes.map((s) => (
            <label key={s} className="block">
              <span className="text-xs text-tinta-suave">{s}</span>
              <input name={`qty_${s}`} type="number" min={0} max={100000} defaultValue={order?.remaining[s] ?? 0} className={ui.input} />
            </label>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Feedback state={state} />
        <SubmitButton variant="ghost" pendingText="Registrando…">
          Registrar remessa
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

function SubcontractLotCard({
  lot,
  sizes,
  canEdit,
  orgId,
  productId,
  sewingCents,
  totalSewingMinutes,
  minuteCostCents,
  productMeta,
}: {
  sewingCents: number | null;
  lot: SubcontractLotItem;
  sizes: string[];
  canEdit: boolean;
  orgId: string;
  productId: string;
  totalSewingMinutes?: number | null;
  minuteCostCents?: number | null;
  productMeta: Props["productMeta"];
}) {
  const summary = summarizeSubcontractLot(lot, { totalSewingMinutes, minuteCostCents });
  const pendingQty = lot.status === "concluido" || lot.status === "cancelado" ? 0 : summary.pendingQty;
  const [updateState, updateAction, updatePending] = useActionState(
    updateSubcontractReturn.bind(null, orgId, productId),
    undefined,
  );
  return (
    <div className="rounded border border-tinta/15 bg-papel/60 p-3 space-y-2 text-sm" data-subcontract-lot={lot.number}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className="font-semibold text-tinta">
            Romaneio nº {lot.number} ·{" "}
            {lot.contractorId ? (
              <Link href={`/painel/${orgId}/faccoes/${lot.contractorId}`} className="hover:underline">
                {lot.contractorName}
              </Link>
            ) : (
              lot.contractorName
            )}
          </span>
          {lot.contractorContact && <span className="ml-2 text-xs text-tinta-suave">({lot.contractorContact})</span>}
          {lot.colorwayName && <span className="ml-2 rounded bg-tinta/10 px-1.5 py-0.5 text-xs">{lot.colorwayName}</span>}
          <span className="ml-2 rounded border border-tinta/20 px-1.5 py-0.5 text-xs font-medium" data-subcontract-status={lot.status}>
            {SUBCONTRACT_STATUS_PT[lot.status]}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DownloadSubcontractPdfButton
            productMeta={productMeta}
            sizes={sizes}
            totalSewingMinutes={totalSewingMinutes}
            minuteCostCents={minuteCostCents}
            lot={lot}
          />
          {canEdit && (
            <form action={deleteSubcontractLot}>
              <input type="hidden" name="orgId" value={orgId} />
              <input type="hidden" name="productId" value={productId} />
              <input type="hidden" name="lotId" value={lot.id} />
              <SubmitButton variant="ghost" pendingText="…">
                Apagar
              </SubmitButton>
            </form>
          )}
        </div>
      </div>
      <p className="text-xs text-tinta-suave">
        Enviado em <strong>{formatDay(lot.sentOn)}</strong>
        {lot.dueOn ? ` · Prazo: ${formatDay(lot.dueOn)}` : ""}
        {lot.returnedOn ? ` · Retorno: ${formatDay(lot.returnedOn)}` : ""}
        {!lot.rateHidden && (
          <>
            {" · "}Valor/peça 1ª escolha: <strong>{rateText(lot.rateCents)}</strong>
          </>
        )}
        {" · "}Remessa: <strong>{summary.sentTotal} pçs</strong>
        {!lot.rateHidden && (
          <>
            {" · "}Líquido a pagar ({summary.secondPayableCents ? `1ª escolha + ${String(lot.secondQualityPct).replace(".", ",")}% da 2ª` : "1ª escolha"}):{" "}
            <strong>{rateText(summary.netPayableCents)}</strong>
          </>
        )}
      </p>
      {lot.rateHidden && (
        <p className="text-xs text-tinta-suave" data-rate-hidden>
          Valor por peça: {HIDDEN_VALUE.toLowerCase()}.
        </p>
      )}
      {!lot.rateHidden && lot.rateCents === null && canEdit && lot.status !== "cancelado" && (
        <SetRateForm orgId={orgId} productId={productId} lotId={lot.id} sewingCents={sewingCents} />
      )}
      <div className="flex flex-wrap gap-1.5" data-subcontract-grade>
        {sizes.map((s) => (
          <span key={s} className="rounded border border-tinta/15 bg-papel px-2 py-0.5 font-mono text-xs">
            {s}: <strong>{lot.sentQuantities[s] ?? 0}</strong>
          </span>
        ))}
      </div>
      {lot.seamNotes && (
        <p className="text-xs text-tinta-suave">
          Costura/margens: <span className="text-tinta">{lot.seamNotes}</span>
        </p>
      )}
      {summary.notArrivedQty > 0 && lot.status !== "cancelado" && (
        <p className="text-xs font-semibold text-linha" data-subcontract-not-arrived>
          Não chegou à facção, pela contagem dela: {sizesText(summary.notArrivedBySize) || `${summary.notArrivedQty} pçs`}.
        </p>
      )}
      {pendingQty > 0 && summary.accountedTotal > 0 && (
        <p className="text-xs text-tinta-suave" data-subcontract-pending>
          Ainda com a facção: <strong>{sizesText(summary.pendingBySize) || `${pendingQty} pçs`}</strong>.
        </p>
      )}
      {lot.toCheck && lot.contractorId && (
        <p className="text-xs">
          A facção informou um retorno pelo link.{" "}
          <Link href={`/painel/${orgId}/faccoes/${lot.contractorId}#a-conferir`} className={ui.link}>
            Conferir o que ela informou
          </Link>
        </p>
      )}
      {summary.highLossAlert && (
        <p className="rounded border border-linha/40 bg-linha/10 px-2.5 py-1 text-xs font-semibold text-linha" data-subcontract-loss-alert>
          Alerta de qualidade na facção: {String(summary.lossPct).replace(".", ",")}% de não-conformidade (2ª escolha + extravios acima de 3%).
        </p>
      )}
      {summary.belowMinuteCostAlert && summary.calculatedMinuteCostCents !== null && (
        <MinuteCostAlert rateCents={lot.rateCents!} calculatedCents={summary.calculatedMinuteCostCents} deficitCents={summary.minuteCostDeficitPerPieceCents} />
      )}
      {canEdit ? (
        <ActionForm
          action={updateAction}
          state={updateState}
          pending={updatePending}
          resetOnOk={false}
          className="grid gap-2 border-t border-tinta/10 pt-2 sm:grid-cols-3"
        >
          <input type="hidden" name="lotId" value={lot.id} />
          <label className="block">
            <span className="text-xs text-tinta-suave">Situação</span>
            <select name="status" defaultValue={lot.status} className={ui.input}>
              <option value="enviado">Enviado</option>
              <option value="parcial">Retorno parcial</option>
              <option value="concluido">Concluído</option>
              <option value="cancelado">Cancelado</option>
            </select>
          </label>
          <label className="block sm:col-span-2">
            <span className="text-xs text-tinta-suave">Observações da revisão</span>
            <input name="returnNotes" maxLength={600} defaultValue={lot.returnNotes ?? ""} placeholder="Ex.: 2 pçs com costura franzida" className={ui.input} />
          </label>
          <div className="sm:col-span-3">
            <LotReturnFields
              limits={returnLimits(lot.sentQuantities, lot.receivedQuantities)}
              received={lot.receivedQuantities !== null}
              bySize={lot.returnedBySize}
              totals={{ first: lot.returnedFirstQty, second: lot.returnedSecondQty, lost: lot.lostQty }}
            />
          </div>
          <div className="flex items-center justify-between gap-2 sm:col-span-3">
            <Feedback state={updateState} />
            <SubmitButton variant="ghost" pendingText="Salvando…">
              Salvar conferência
            </SubmitButton>
          </div>
        </ActionForm>
      ) : (
        <p className="text-xs text-tinta-suave">
          1ª escolha: <strong>{lot.returnedFirstQty}</strong> · 2ª escolha: <strong>{lot.returnedSecondQty}</strong> · Perdas: <strong>{lot.lostQty}</strong> · Pendente: <strong>{pendingQty}</strong>
          {lot.returnedBySize && summary.accountedTotal > 0 ? ` · ${returnBySizeText(lot.returnedBySize)}` : ""}
          {lot.returnNotes ? ` · ${lot.returnNotes}` : ""}
        </p>
      )}
    </div>
  );
}

export function SubcontractLotsSection({
  orgId,
  productId,
  canEdit,
  sizes,
  colorwayNames,
  canSeeValues,
  defaultRateCents,
  totalSewingMinutes,
  minuteCostCents,
  lots,
  contractors,
  orders,
  productMeta,
}: Props) {
  return (
    <section className={`${ui.card} space-y-4`} aria-labelledby="romaneio-faccao" data-section="romaneio-faccao">
      <div>
        <h2 id="romaneio-faccao" className={ui.h2}>
          Romaneio de remessa e retorno de facção
        </h2>
        <p className="text-xs text-tinta-suave">
          Controle os pacotes cortados enviados para costura externa, emita o romaneio em PDF com grade e instruções de máquina e confira o retorno separando 1ª escolha, 2ª escolha e extravios.
        </p>
      </div>
      {lots.length === 0 ? (
        <p className={ui.muted}>Nenhuma remessa para facção registrada ainda.</p>
      ) : (
        <div className="space-y-2.5" data-subcontract-list>
          {lots.map((lot) => (
            <SubcontractLotCard
              key={lot.id}
              lot={lot}
              sizes={sizes}
              canEdit={canEdit}
              orgId={orgId}
              productId={productId}
              sewingCents={defaultRateCents}
              totalSewingMinutes={totalSewingMinutes}
              minuteCostCents={minuteCostCents}
              productMeta={productMeta}
            />
          ))}
        </div>
      )}
      {canEdit && (
        <NewSubcontractLotForm
          orgId={orgId}
          productId={productId}
          sizes={sizes}
          colorwayNames={colorwayNames}
          canSeeValues={canSeeValues}
          defaultRateCents={defaultRateCents}
          totalSewingMinutes={totalSewingMinutes}
          minuteCostCents={minuteCostCents}
          contractors={contractors}
          orders={orders}
        />
      )}
    </section>
  );
}
