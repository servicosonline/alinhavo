"use client";

import { useActionState } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import type { PaidPlanId } from "@/lib/billing/quote";
import { formatMoney } from "@/lib/money";
import { planById } from "@/lib/plans";
import { changePlan, openPortal } from "./actions";

function ErrorText({ text }: { text: string | undefined }) {
  return text ? (
    <p className={ui.error} role="alert">
      {text}
    </p>
  ) : null;
}

/** Leva ao portal do Stripe. */
export function PortalButton({ orgId, overdue }: { orgId: string; overdue: boolean }) {
  const [state, action, pending] = useActionState(openPortal.bind(null, orgId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} className="space-y-2">
      <SubmitButton variant={overdue ? "accent" : "ghost"} pendingText="Abrindo…">
        {overdue ? "Acertar o pagamento" : "Cartão, recibos e cancelamento"}
      </SubmitButton>
      <ErrorText text={state?.error} />
    </ActionForm>
  );
}

/** Trocar de plano: ver o valor e, só então, confirmar. */
export function ChangePlan({ orgId, to, loses }: { orgId: string; to: PaidPlanId; loses: string | null }) {
  const [state, action, pending] = useActionState(changePlan.bind(null, orgId), undefined);
  const plan = planById(to);
  const preview = state?.preview;
  const per = preview?.quote.billing === "anual" ? "ano" : "mês";
  return (
    <section className={`${ui.card} space-y-4`} aria-labelledby="trocar">
      <h2 id="trocar" className={ui.eyebrow}>
        Trocar de plano
      </h2>
      <div className="space-y-1">
        <p className="font-medium">Mudar para o {plan.nome}</p>
        <p className={ui.muted}>{plan.publico}</p>
        {loses && <p className="text-sm">{loses}</p>}
      </div>
      {preview && (
        <div className="space-y-3 border-t border-tinta/10 pt-4" aria-live="polite" data-previa={preview.todayCents}>
          <ul className="space-y-1 text-sm">
            {preview.quote.items.map((i) => (
              <li key={i.product} className="flex justify-between gap-3">
                <span>
                  {i.quantity} × {i.label}
                </span>
                <span>{formatMoney(i.quantity * i.unitCents)}</span>
              </li>
            ))}
          </ul>
          <p className="font-display text-2xl font-semibold">
            {formatMoney(preview.quote.totalCents)}
            <span className="font-sans text-sm font-normal text-tinta-suave"> por {per}, a partir da próxima renovação</span>
          </p>
          <p className="text-sm">
            {preview.todayCents > 0 ? (
              <>
                Hoje: <b>{formatMoney(preview.todayCents)}</b> no cartão, a diferença pelos dias que faltam.
              </>
            ) : preview.todayCents < 0 ? (
              <>
                Hoje não cobra nada. Você fica com <b>{formatMoney(-preview.todayCents)}</b> de crédito, descontado das próximas faturas.
              </>
            ) : (
              "Hoje não cobra nada."
            )}
          </p>
        </div>
      )}
      <ErrorText text={state?.error} />
      <ActionForm action={action} state={undefined} pending={pending} resetOnOk={false} className="flex flex-wrap gap-2">
        <input type="hidden" name="plano" value={to} />
        {preview && (
          <>
            <input type="hidden" name="total" value={preview.quote.totalCents} />
            <input type="hidden" name="desde" value={preview.prorationDate} />
            <SubmitButton variant="accent" name="passo" value="confirmar" pendingText="Trocando…">
              {preview.todayCents > 0 ? `Trocar e pagar ${formatMoney(preview.todayCents)}` : "Trocar de plano"}
            </SubmitButton>
          </>
        )}
        <SubmitButton variant="ghost" name="passo" value="ver" pendingText="Calculando…">
          {preview ? "Calcular de novo" : "Ver o valor"}
        </SubmitButton>
      </ActionForm>
    </section>
  );
}
