"use client";

import { useActionState, useState } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ROLE_LABEL, ui } from "@/components/ui";
import type { SubscriptionStatus } from "@/lib/account";
import { accessKeysFor, accessSummary, accessToSend, type AccessDiff } from "@/lib/member-access";
import type { Billing, PlanId } from "@/lib/plans";
import { inviteQuote, rolePriceCents, type TeamRole } from "@/lib/invite-price";
import { formatMoney } from "@/lib/money";
import { AccessFields } from "./access-fields";
import { createInvite } from "./actions";
import { CopyLink } from "./copy-link";

const ROLES = ["modelista", "estilista", "leitura", "admin"] as const;

/**
 * Convidar pessoa: e-mail, papel (com o preço do assento ao lado), o que ela pode fazer (recolhido, no padrão do papel), se ela pode criar organizações próprias
 * (começa desmarcado) e, antes de enviar, a mensalidade de hoje e a com este convite. No teste e na cortesia
 * nada é cobrado, mas o valor de quando assinar aparece igual.
 */
export function InviteForm({
  orgId,
  plan,
  planId,
  status,
  billing,
  pix = false,
  members,
  pending,
}: {
  orgId: string;
  /** O plano que vale agora: decide quais acessos aparecem. */
  plan: PlanId;
  planId: string | null;
  status: SubscriptionStatus | null;
  /** O ciclo da assinatura cobrada; null sem assinatura. */
  billing: Billing | null;
  /** O ano foi pago no Pix: assento novo é pago antes de a pessoa entrar. */
  pix?: boolean;
  members: TeamRole[];
  pending: TeamRole[];
}) {
  const [state, action, sending] = useActionState(createInvite.bind(null, orgId), undefined);
  const [role, setRole] = useState<(typeof ROLES)[number]>("modelista");
  const [access, setAccess] = useState<AccessDiff>({});
  // Trocar o papel volta as caixas ao padrão dele.
  const pickRole = (r: (typeof ROLES)[number]) => {
    setRole(r);
    setAccess({});
  };
  const quote = inviteQuote({ planId, status, billing, members, pending, role });
  const priceLabel = (r: TeamRole) => {
    const c = rolePriceCents(planId, r);
    if (c === null) return "";
    return c === 0 ? " · grátis" : ` · ${formatMoney(c)}/mês`;
  };

  return (
    <div className="space-y-4">
      {/* Depois do envio certo o formulário volta ao começo; o papel e os acessos (estado) voltam junto, senão ficam os do anterior. */}
      <ActionForm action={action} state={state} pending={sending} onReset={() => pickRole("modelista")} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
          <div>
            <label htmlFor="invite-email" className={ui.label}>
              E-mail
            </label>
            <input id="invite-email" name="email" type="email" required placeholder="pessoa@confeccao.com.br" className={ui.input} />
          </div>
          <div>
            <label htmlFor="invite-role" className={ui.label}>
              Papel
            </label>
            <select
              id="invite-role"
              name="role"
              value={role}
              onChange={(e) => pickRole(e.target.value as (typeof ROLES)[number])}
              className={ui.input}
              data-invite-role
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                  {priceLabel(r)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <input type="hidden" name="access" value={JSON.stringify(accessToSend(role, access))} />
        <details className="group rounded-lg border border-tinta/10 px-4 py-3" data-invite-access>
          <summary className="flex cursor-pointer list-none items-start justify-between gap-3 text-sm [&::-webkit-details-marker]:hidden">
            <span>
              <span className="font-medium">O que esta pessoa pode fazer e ver</span>
              <span className="block text-xs text-tinta-suave" data-access-summary>
                {role === "admin" ? "Tudo, inclusive cuidar da equipe" : accessSummary(role, access, accessKeysFor(plan))}
              </span>
            </span>
            <span className={`${ui.link} shrink-0`}>
              <span className="group-open:hidden">Personalizar</span>
              <span className="hidden group-open:inline">Recolher</span>
            </span>
          </summary>
          <div className="pt-4">
            <AccessFields id="convite" role={role} access={access} onChange={setAccess} onPickRole={pickRole} plan={plan} planId={planId} />
          </div>
        </details>

        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="can_create_orgs" className="mt-0.5" data-invite-can-create />
          <span>
            Pode criar organizações próprias
            <span className="block text-xs text-tinta-suave">
              Desmarcado, a pessoa usa a conta só na sua organização. Você pode liberar depois, na aba Equipe.
            </span>
          </span>
        </label>

        {quote && (
          <div className="rounded-lg border border-tinta/10 bg-papel px-4 py-3 text-sm" data-invite-quote aria-live="polite">
            <p>
              {ROLE_LABEL[role]}: <b>{quote.roleCents === 0 ? "grátis" : `${formatMoney(quote.roleCents)}/${quote.per}`}</b>
            </p>
            <p className="mt-1 text-tinta-suave">
              {quote.charging ? quote.per === "ano" ? "Anuidade hoje" : "Mensalidade hoje" : "Ao assinar, a mensalidade"}: {formatMoney(quote.beforeCents)}
              {" → "}
              <b className="text-tinta">com este convite, {formatMoney(quote.afterCents)}</b>
              {quote.deltaCents > 0 && ` (+${formatMoney(quote.deltaCents)})`}
            </p>
            {pending.length > 0 && (
              <p className="mt-1 text-xs text-tinta-suave">
                Já conta {pending.length === 1 ? "o convite pendente" : `os ${pending.length} convites pendentes`}.
              </p>
            )}
            {quote.charging && pix && quote.deltaCents > 0 && (
              <p className="mt-1 text-xs text-tinta-suave">
                O ano foi pago no Pix. Sem assento livre, a pessoa só entra depois que o dono pagar a diferença, proporcional aos dias que faltam, na página da assinatura.
              </p>
            )}
            {quote.charging && !pix && quote.deltaCents > 0 && (
              <p className="mt-1 text-xs text-tinta-suave">
                A cobrança só muda quando a pessoa aceitar, proporcional aos dias que faltam
                {quote.per === "ano" ? ", e sai no cartão na hora." : ", e a diferença entra na próxima fatura."}
              </p>
            )}
            {!quote.charging && <p className="mt-1 text-xs text-tinta-suave">Durante o teste grátis ou a cortesia, nada é cobrado.</p>}
          </div>
        )}

        <SubmitButton pendingText="Criando…">
          {quote && quote.deltaCents > 0 && !pix ? `Convidar (+${formatMoney(quote.deltaCents)}/${quote.per})` : "Convidar"}
        </SubmitButton>
      </ActionForm>
      {state?.error && (
        <p className={ui.error} role="alert">
          {state.error}
        </p>
      )}
      {state?.ok && (
        <div className="space-y-2" role="status">
          <p className={ui.success}>{state.ok}</p>
          {state.link && <CopyLink link={state.link} />}
        </div>
      )}
    </div>
  );
}
