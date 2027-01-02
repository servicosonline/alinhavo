"use client";

import { useActionState, useState } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { COUNTRY_CLOSED, OPEN_COUNTRIES, UFS, type BillingDetails } from "@/lib/billing/details";
import { PIX_MINUTES } from "@/lib/billing/pix";
import { paidPlans, quoteFor, type PaidPlanId } from "@/lib/billing/quote";
import { formatDocument } from "@/lib/document";
import type { TeamRole } from "@/lib/invite-price";
import { formatMoney } from "@/lib/money";
import { ANNUAL_MONTHS, founderPlan, planById, type Billing } from "@/lib/plans";
import { subscribe } from "./actions";

const choice = "flex cursor-pointer items-start gap-3 rounded-xl border border-tinta/15 bg-white p-4 has-checked:border-tinta has-checked:ring-1 has-checked:ring-tinta";

/** Como se paga: a assinatura no cartão (mensal ou anual) ou o ano avulso no Pix. */
export type PayChoice = Billing | "pix";

/** Plano, ciclo, dados da nota e o total. O valor daqui é só para ver: o servidor refaz a conta. */
export function SubscribeForm({
  orgId,
  founder,
  roles,
  details,
  initialPlan,
  initialBilling,
  pixOpen = false,
  renewal = null,
}: {
  orgId: string;
  /** Paga o preço de lançamento (o servidor confere de novo). */
  founder: boolean;
  roles: TeamRole[];
  details: BillingDetails | null;
  initialPlan: PaidPlanId;
  initialBilling: PayChoice;
  /** O anual no Pix aparece como opção. */
  pixOpen?: boolean;
  /** Renovação do ano pago no Pix: plano e forma fixos; `text` diz o período novo. */
  renewal?: { text: string } | null;
}) {
  const [state, action, pending] = useActionState(subscribe.bind(null, orgId), undefined);
  const [plan, setPlan] = useState<PaidPlanId>(initialPlan);
  const [billing, setBilling] = useState<PayChoice>(initialBilling === "pix" && !pixOpen ? "anual" : initialBilling);
  const [country, setCountry] = useState(details?.country ?? "BR");
  const quoted = quoteFor(plan, billing === "pix" ? "anual" : billing, roles, founder);
  const open = OPEN_COUNTRIES.includes(country);
  const pix = billing === "pix";
  const per = billing === "mensal" ? "mês" : "ano";

  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="grid items-start gap-6 lg:grid-cols-[1.2fr_0.8fr]">
      <div className="space-y-6">
        {renewal && (
          <>
            <input type="hidden" name="plano" value={plan} />
            <input type="hidden" name="ciclo" value="pix" />
          </>
        )}
        <fieldset className={`${ui.card} space-y-3`} hidden={renewal !== null} disabled={renewal !== null}>
          <legend className="sr-only">Plano</legend>
          <p className={ui.eyebrow} aria-hidden>
            Plano
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {paidPlans().map((id) => {
              const p = founder ? founderPlan(planById(id)) : planById(id);
              return (
                <label key={id} className={choice}>
                  <input type="radio" name="plano" value={id} checked={plan === id} onChange={() => setPlan(id)} className="mt-1 accent-tinta" />
                  <span>
                    <span className="block font-medium">{p.nome}</span>
                    <span className="block text-sm text-tinta-suave">{p.publico}</span>
                    <span className="mt-1 block text-sm">
                      {formatMoney(p.precoPorUsuarioCents)} por {p.precoEstilistaCents === undefined ? "usuário" : "assento cheio"} por mês
                      {p.precoEstilistaCents !== undefined && `; Estilista ${formatMoney(p.precoEstilistaCents)}`}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <fieldset className={`${ui.card} space-y-3`} hidden={renewal !== null} disabled={renewal !== null}>
          <legend className="sr-only">Cobrança</legend>
          <p className={ui.eyebrow} aria-hidden>
            Cobrança
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={choice}>
              <input type="radio" name="ciclo" value="mensal" checked={billing === "mensal"} onChange={() => setBilling("mensal")} className="mt-1 accent-tinta" />
              <span>
                <span className="block font-medium">Mensal</span>
                <span className="block text-sm text-tinta-suave">Renova todo mês no cartão.</span>
              </span>
            </label>
            <label className={choice}>
              <input type="radio" name="ciclo" value="anual" checked={billing === "anual"} onChange={() => setBilling("anual")} className="mt-1 accent-tinta" />
              <span>
                <span className="block font-medium">{pixOpen ? "Anual no cartão" : "Anual"}</span>
                <span className="block text-sm text-tinta-suave">Paga {ANNUAL_MONTHS} meses e usa 12. Renova todo ano no cartão.</span>
              </span>
            </label>
            {pixOpen && (
              <label className={choice}>
                <input type="radio" name="ciclo" value="pix" checked={pix} onChange={() => setBilling("pix")} className="mt-1 accent-tinta" />
                <span>
                  <span className="block font-medium">Anual no Pix</span>
                  <span className="block text-sm text-tinta-suave">Paga {ANNUAL_MONTHS} meses de uma vez e usa 12. Não renova sozinho: avisamos antes de vencer.</span>
                </span>
              </label>
            )}
          </div>
        </fieldset>

        <section className={`${ui.card} space-y-4`} aria-labelledby="dados-nota">
          <div className="space-y-1">
            <h2 id="dados-nota" className={ui.eyebrow}>
              Dados da nota fiscal
            </h2>
            <p className={ui.muted}>Só o dono da organização vê estes dados.</p>
          </div>
          <div>
            <label htmlFor="nota-pais" className={ui.label}>
              País
            </label>
            <select id="nota-pais" name="country" value={country} onChange={(e) => setCountry(e.target.value)} className={ui.input}>
              <option value="BR">Brasil</option>
              <option value="ZZ">Outro país</option>
            </select>
          </div>
          {open ? (
            <div className="grid gap-4 sm:grid-cols-6">
              <Field id="legal_name" label="Nome ou razão social" className="sm:col-span-4" value={details?.legal_name} maxLength={150} autoComplete="organization" />
              <Field id="document" label="CPF ou CNPJ" className="sm:col-span-2" value={formatDocument(details?.document)} maxLength={30} autoCapitalize="characters" />
              <Field id="postal_code" label="CEP" className="sm:col-span-2" value={details?.postal_code.replace(/^(\d{5})(\d{3})$/, "$1-$2")} maxLength={10} inputMode="numeric" autoComplete="postal-code" />
              <Field id="street" label="Rua" className="sm:col-span-4" value={details?.street} maxLength={150} autoComplete="address-line1" />
              <Field id="number" label="Número" className="sm:col-span-2" value={details?.number} maxLength={20} />
              <Field id="complement" label="Complemento (opcional)" className="sm:col-span-4" value={details?.complement ?? ""} maxLength={80} optional autoComplete="address-line2" />
              <Field id="district" label="Bairro" className="sm:col-span-2" value={details?.district} maxLength={80} />
              <Field id="city" label="Cidade" className="sm:col-span-3" value={details?.city} maxLength={80} autoComplete="address-level2" />
              <div className="sm:col-span-1">
                <label htmlFor="nota-state" className={ui.label}>
                  UF
                </label>
                <select id="nota-state" name="state" required defaultValue={details?.state ?? ""} className={ui.input} autoComplete="address-level1">
                  <option value="" disabled>
                    UF
                  </option>
                  {UFS.map((uf) => (
                    <option key={uf}>{uf}</option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <p className={ui.error} role="alert">
              {COUNTRY_CLOSED}
            </p>
          )}
        </section>
      </div>

      <section className={`${ui.card} space-y-4 lg:sticky lg:top-6`} aria-labelledby="total">
        <h2 id="total" className={ui.eyebrow}>
          Total
        </h2>
        {quoted.ok ? (
          <>
            <ul className="space-y-1 text-sm">
              {quoted.quote.items.map((i) => (
                <li key={i.product} className="flex justify-between gap-3">
                  <span>
                    {i.quantity} × {i.label}
                  </span>
                  <span>{formatMoney(i.quantity * i.unitCents)}</span>
                </li>
              ))}
            </ul>
            <p className="border-t border-tinta/10 pt-3 font-display text-3xl font-semibold" aria-live="polite" data-total={quoted.quote.totalCents}>
              {formatMoney(quoted.quote.totalCents)}
              <span className="font-sans text-sm font-normal text-tinta-suave"> {pix ? "por 12 meses" : `por ${per}`}</span>
            </p>
            <input type="hidden" name="total" value={quoted.quote.totalCents} />
            <p className={ui.muted}>
              {renewal
                ? `${renewal.text} Conta pela equipe de hoje; quem só lê não paga.`
                : pix
                  ? "Conta pela equipe de hoje; quem só lê não paga. Os 12 meses contam do dia do pagamento, e os dias que faltam do teste grátis não somam. Gente nova no meio do ano paga só a diferença até o vencimento."
                  : "Conta pela equipe de hoje; quem só lê não paga. A cobrança começa hoje, e os dias que faltam do teste grátis não somam."}
            </p>
            <SubmitButton variant="accent" block pendingText="Abrindo o pagamento…" disabled={!open}>
              {pix ? "Gerar o Pix" : "Ir para o pagamento"}
            </SubmitButton>
            <p className="text-xs text-tinta-suave">
              {pix
                ? `O código aparece na página do Stripe, que processa o pagamento, e vale cerca de ${PIX_MINUTES - 1} minutos. O plano entra quando o Pix for confirmado.`
                : "O cartão é digitado na página do Stripe, que processa o pagamento. A Sartelia não vê o número dele."}
            </p>
          </>
        ) : (
          <p className={ui.error} role="alert">
            {quoted.error}
          </p>
        )}
        {state?.error && (
          <p className={ui.error} role="alert">
            {state.error}
          </p>
        )}
      </section>
    </ActionForm>
  );
}

function Field({
  id,
  label,
  value,
  className,
  optional = false,
  ...input
}: { id: string; label: string; value: string | undefined; className: string; optional?: boolean } & Pick<
  React.InputHTMLAttributes<HTMLInputElement>,
  "maxLength" | "inputMode" | "autoComplete" | "autoCapitalize"
>) {
  return (
    <div className={className}>
      <label htmlFor={`nota-${id}`} className={ui.label}>
        {label}
      </label>
      <input id={`nota-${id}`} name={id} defaultValue={value ?? ""} required={!optional} className={ui.input} {...input} />
    </div>
  );
}
