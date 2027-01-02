"use client";

import { useActionState, useState } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { seatQuote, type PixSegment, type Seats } from "@/lib/billing/pix";
import { formatDay } from "@/lib/collection";
import { formatMoney } from "@/lib/money";
import { planById, type PlanId } from "@/lib/plans";
import { buySeats } from "./actions";

/** Assentos a mais no ano pago no Pix. O valor daqui é só para ver: o servidor refaz a conta. */
export function SeatsForm({
  orgId,
  segments,
  gap,
  founder,
  today,
  pending,
}: {
  orgId: string;
  segments: PixSegment[];
  /** O que falta para a equipe e os convites pendentes: vem preenchido. */
  gap: Seats & { from: string | null };
  founder: boolean;
  today: string;
  pending: number;
}) {
  const [state, action, sending] = useActionState(buySeats.bind(null, orgId), undefined);
  const [full, setFull] = useState(String(gap.full));
  const [stylists, setStylists] = useState(String(gap.stylists));
  const hasStylist = planById(segments[0]!.plan_id as PlanId).precoEstilistaCents !== undefined;
  const count = (v: string) => (/^\d{1,3}$/.test(v.trim()) ? Number(v) : v.trim() === "" ? 0 : NaN);
  const extra = { full: count(full), stylists: hasStylist ? count(stylists) : 0 };
  const none = extra.full === 0 && extra.stylists === 0;
  const quoted = seatQuote(segments, extra, { gap, founder, today });
  const missing = gap.full + gap.stylists;
  return (
    <ActionForm action={action} state={state} pending={sending} resetOnOk={false} className="space-y-4">
      <p className={ui.muted}>
        {missing > 0
          ? `${missing === 1 ? "Falta 1 assento" : `Faltam ${missing} assentos`} para ${pending > 0 ? "a equipe e os convites pendentes" : "a equipe de hoje"}. A pessoa só entra depois do pagamento.`
          : "Há lugar para toda a equipe e os convites pendentes. Quem sai deixa o assento livre para outra pessoa."}{" "}
        Você paga só a diferença até o vencimento.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="mais-cheios" className={ui.label}>
            {hasStylist ? "Assentos cheios a mais" : "Usuários a mais"}
          </label>
          <input id="mais-cheios" name="cheios" inputMode="numeric" maxLength={3} value={full} onChange={(e) => setFull(e.target.value)} className={ui.input} />
          <p className="mt-1 text-xs text-tinta-suave">{hasStylist ? "Dono, admin ou modelista." : "Todos, menos quem só lê."}</p>
        </div>
        {hasStylist && (
          <div>
            <label htmlFor="mais-estilistas" className={ui.label}>
              Assentos Estilista a mais
            </label>
            <input id="mais-estilistas" name="estilistas" inputMode="numeric" maxLength={3} value={stylists} onChange={(e) => setStylists(e.target.value)} className={ui.input} />
          </div>
        )}
      </div>
      {quoted.ok ? (
        <div className="space-y-2" aria-live="polite">
          <p className="font-display text-2xl font-semibold" data-total={quoted.value.quote.totalCents}>
            {formatMoney(quoted.value.quote.totalCents)}
          </p>
          <p className="text-sm text-tinta-suave">
            {quoted.value.quote.items.map((i) => `${i.quantity} × ${i.label} a ${formatMoney(i.unitCents)}`).join("; ")}. De {formatDay(quoted.value.from)} a{" "}
            {formatDay(quoted.value.until)} ({quoted.value.days} {quoted.value.days === 1 ? "dia" : "dias"}).
          </p>
          <input type="hidden" name="total" value={quoted.value.quote.totalCents} />
        </div>
      ) : (
        !none && (
          <p className={ui.error} role="alert">
            {quoted.error}
          </p>
        )
      )}
      <SubmitButton pendingText="Gerando o Pix…" disabled={!quoted.ok}>
        Gerar o Pix da diferença
      </SubmitButton>
      {state?.error && (
        <p className={ui.error} role="alert">
          {state.error}
        </p>
      )}
    </ActionForm>
  );
}
