import type { Metadata } from "next";
import { Suspense } from "react";
import { BrandSymbol } from "@/components/brand-mark";
import { Container, Loading, NotConfigured, PageShell } from "@/components/page-shell";
import { ui } from "@/components/ui";
import { formatDay, todayInBrazil } from "@/lib/collection";
import { lotMoney, readContractorView, receiptDiff, returnToCheck, viewTotals, type PublicLot } from "@/lib/contractor-link";
import { isUuid } from "@/lib/ids";
import { returnBySizeText, returnLimits } from "@/lib/lot-return";
import { rateText } from "@/lib/contractors";
import { formatMoney } from "@/lib/money";
import { gradeText, sumCounts } from "@/lib/production";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { ReceiptForm, ReturnForm } from "./lot-forms";
import { formatDate } from "@/lib/prova/approval";

// O link é da facção: fora de buscadores.
export const metadata: Metadata = {
  title: "Remessas da facção",
  description: "As remessas da confecção, o recebimento, o retorno e quanto você vai receber.",
  robots: { index: false, follow: false },
};

/**
 * Página pública da facção (Fase 11.9), feita para o celular: sem conta, só as remessas desta facção
 * (o banco monta a resposta em public_contractor). O que ela informa fica declarado até a confecção conferir.
 */
export default function FaccaoLinkPage({ params }: PageProps<"/faccao/[token]">) {
  return (
    <PageShell>
      <Container size="narrow">
        {getSupabaseConfig() ? (
          <Suspense fallback={<Loading label="Abrindo as remessas…" />}>
            <Remessas params={params} />
          </Suspense>
        ) : (
          <NotConfigured />
        )}
      </Container>
    </PageShell>
  );
}

function Indisponivel() {
  return (
    <div className="mx-auto max-w-md py-10 text-center">
      <BrandSymbol className="mx-auto size-14" />
      <h1 className={`${ui.h1} mt-6`}>Link indisponível</h1>
      <p className={`mt-3 ${ui.muted}`}>Este link foi trocado, cancelado ou não existe. Peça o link novo para a confecção.</p>
    </div>
  );
}

const STATUS: Record<PublicLot["status"], string> = {
  enviado: "Com você",
  parcial: "Retorno parcial",
  concluido: "Encerrada",
  cancelado: "Cancelada",
};

function LotCard({ lot, token, today }: { lot: PublicLot; token: string; today: string }) {
  const open = lot.status === "enviado" || lot.status === "parcial";
  const total = sumCounts(lot.sent);
  const diff = receiptDiff(lot.sent, lot.received);
  // Depois de confirmar o recebimento, o cartão mostra o que chegou; o enviado fica embaixo quando difere.
  // (Tamanho ausente no recebido conta como chegou o enviado, a mesma regra de `receiptDiff`.)
  const got = lot.received ? { ...lot.sent, ...lot.received } : null;
  const pieces = got ? { received: true, total: sumCounts(got), grade: got } : { received: false, total, grade: lot.sent };
  const toCheck = returnToCheck(lot);
  const money = lotMoney(lot);
  const late = open && lot.dueOn !== null && lot.dueOn < today;
  return (
    <li className="space-y-3 rounded-2xl border border-tinta/10 bg-white p-4" data-lot={lot.number}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-display text-lg font-semibold">
            {lot.productReference ? `${lot.productReference} · ` : ""}
            {lot.productName}
          </p>
          <p className="text-sm text-tinta-suave">
            Romaneio nº {lot.number}
            {lot.colorwayName && ` · ${lot.colorwayName}`}
          </p>
        </div>
        <span className={`shrink-0 rounded px-2 py-0.5 text-xs ${late ? "bg-linha/10 font-semibold text-linha" : "bg-papel-escuro"}`}>
          {late ? "Prazo passou" : STATUS[lot.status]}
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <div>
          <dt className="text-tinta-suave">{pieces.received ? "Peças recebidas" : "Peças"}</dt>
          <dd className="font-semibold" data-pieces={pieces.total}>
            {pieces.total} <span className="font-mono text-xs font-normal">({gradeText(pieces.grade)})</span>
            {pieces.received && diff.length > 0 && (
              <span className="block text-xs font-normal text-tinta-suave" data-sent={total}>
                Enviado {total} ({gradeText(lot.sent)})
              </span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-tinta-suave">Entrega</dt>
          <dd className="font-semibold">{lot.dueOn ? formatDay(lot.dueOn) : "—"}</dd>
        </div>
        <div>
          <dt className="text-tinta-suave">Por peça</dt>
          <dd className="font-semibold">
            {rateText(lot.rateCents)}
            {lot.secondQualityPct > 0 && <span className="block text-xs font-normal text-tinta-suave">2ª paga {String(lot.secondQualityPct).replace(".", ",")}%</span>}
          </dd>
        </div>
        <div>
          <dt className="text-tinta-suave">A receber</dt>
          <dd className="font-semibold">
            {rateText(money.checkedCents)}
            {money.toCheckCents != null && <span className="block text-xs font-normal text-tinta-suave">{formatMoney(money.toCheckCents)} se a conferência bater</span>}
          </dd>
        </div>
      </dl>
      {lot.seamNotes && <p className="rounded bg-papel/60 px-3 py-2 text-sm">Instruções: {lot.seamNotes}</p>}

      {lot.receivedAt && (
        <p className="text-sm" data-receipt>
          Recebimento confirmado em {formatDate(lot.receivedAt)}
          {diff.length > 0 ? (
            <span className="block text-linha">Diferença: {diff.map((d) => `${d.size} chegou ${d.received} de ${d.sent}`).join(", ")}</span>
          ) : (
            <span className="text-tinta-suave"> · chegou certo</span>
          )}
        </p>
      )}
      {lot.declared && (
        <p className="text-sm" data-declared>
          Você informou: {lot.declared.first} de 1ª, {lot.declared.second} de 2ª, {lot.declared.lost} extraviada(s).{" "}
          {lot.declaredBySize && <span className="block text-xs text-tinta-suave">{returnBySizeText(lot.declaredBySize)}</span>}
          <span className={toCheck ? "font-semibold" : "text-tinta-suave"}>{toCheck ? "A confecção ainda vai conferir." : "Conferido pela confecção."}</span>
        </p>
      )}
      {(lot.checkedAt || lot.status !== "enviado") && (
        <p className="text-xs text-tinta-suave">
          Conferido: {lot.checked.first} de 1ª, {lot.checked.second} de 2ª, {lot.checked.lost} extraviada(s).
          {lot.checkedBySize && <span className="block">{returnBySizeText(lot.checkedBySize)}</span>}
        </p>
      )}

      {open && (
        <div className="space-y-2">
          <details className="rounded-xl border border-tinta/10 bg-papel/40 px-3 py-2" open={!lot.receivedAt}>
            <summary className="cursor-pointer py-1 font-medium">{lot.receivedAt ? "Corrigir o recebimento" : "Confirmar recebimento"}</summary>
            <div className="pt-2">
              <ReceiptForm token={token} lotId={lot.id} sent={lot.sent} received={lot.received} />
            </div>
          </details>
          <details className="rounded-xl border border-tinta/10 bg-papel/40 px-3 py-2" open={Boolean(lot.receivedAt) && !lot.declared}>
            <summary className="cursor-pointer py-1 font-medium">Informar retorno</summary>
            <div className="pt-2">
              <ReturnForm
                token={token}
                lotId={lot.id}
                limits={returnLimits(lot.sent, lot.received)}
                received={lot.received !== null}
                bySize={lot.declaredBySize}
                totals={lot.declared}
              />
            </div>
          </details>
        </div>
      )}
    </li>
  );
}

async function Remessas({ params }: { params: PageProps<"/faccao/[token]">["params"] }) {
  const { token } = await params;
  if (!isUuid(token)) return <Indisponivel />;
  const supabase = await createClient();
  const { data } = await supabase.rpc("public_contractor", { p_token: token });
  const view = readContractorView(data);
  if (!view) return <Indisponivel />;
  const today = todayInBrazil();
  const totals = viewTotals(view.lots);
  const open = view.lots.filter((l) => l.status === "enviado" || l.status === "parcial");
  const closed = view.lots.filter((l) => !open.includes(l));
  return (
    <div className="space-y-6 py-2">
      <header className="space-y-1">
        <p className={ui.eyebrow}>{view.orgName}</p>
        <h1 className={ui.h1}>{view.contractorName}</h1>
        <p className={ui.muted}>Suas remessas. Confirme o que chegou e informe o que voltou.</p>
      </header>

      <section className="grid grid-cols-2 gap-3" aria-label="Quanto vou receber" data-contractor-money>
        <div className="rounded-2xl border border-tinta/10 bg-white px-4 py-3">
          <p className={ui.eyebrow}>Conferido</p>
          <p className="mt-1 font-display text-2xl font-semibold">
            {totals.unpricedLots > 0 && totals.checkedCents === 0 ? "A combinar" : formatMoney(totals.checkedCents)}
          </p>
        </div>
        <div className="rounded-2xl border border-tinta/10 bg-white px-4 py-3">
          <p className={ui.eyebrow}>A conferir</p>
          <p className="mt-1 font-display text-2xl font-semibold">
            {totals.unpricedLots > 0 && totals.toCheckCents === 0 ? "A combinar" : formatMoney(totals.toCheckCents)}
          </p>
        </div>
        {totals.unpricedLots > 0 && (
          <p className="col-span-2 text-sm" data-unpriced>
            {totals.unpricedLots === 1 ? "1 remessa está" : `${totals.unpricedLots} remessas estão`} com o valor a combinar e não entra
            {totals.unpricedLots === 1 ? "" : "m"} nestes totais. Combine com a confecção.
          </p>
        )}
        <p className="col-span-2 text-xs text-tinta-suave">
          Pelas remessas abertas e as encerradas nos últimos 60 dias. O que você informa vale depois que a confecção conferir. O pagamento é
          combinado direto com a confecção.
        </p>
      </section>

      {view.lots.length === 0 ? (
        <p className={ui.muted}>Nenhuma remessa agora.</p>
      ) : (
        <>
          <ul className="space-y-3">
            {open.map((l) => (
              <LotCard key={l.id} lot={l} token={token} today={today} />
            ))}
          </ul>
          {closed.length > 0 && (
            <details>
              <summary className="cursor-pointer text-sm font-medium">Encerradas ({closed.length})</summary>
              <ul className="mt-3 space-y-3">
                {closed.map((l) => (
                  <LotCard key={l.id} lot={l} token={token} today={today} />
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  );
}
