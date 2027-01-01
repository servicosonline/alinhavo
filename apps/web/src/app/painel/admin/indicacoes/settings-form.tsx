"use client";

import { useActionState, useState } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { formatMoney } from "@/lib/money";
import { REFERRAL_WAIT_DAYS, parseDiscount, parseLimits, referralCost } from "@/lib/referral";
import type { DiscountKind, ReferralSettingsRow } from "@/lib/supabase/database.types";
import { saveReferralSettings } from "./actions";

/** Valor como a pessoa digita: percentual inteiro ou reais com vírgula. */
function shown(kind: DiscountKind, value: number) {
  return kind === "percentual" ? String(value) : (value / 100).toFixed(2).replace(".", ",");
}

function Side({
  prefix,
  title,
  kind,
  value,
  months,
  disabled,
}: {
  prefix: string;
  title: string;
  kind: DiscountKind;
  value: number;
  months: number;
  disabled: boolean;
}) {
  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className={ui.eyebrow}>{title}</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="block text-sm">
          <span className={ui.label}>Tipo</span>
          <select name={`${prefix}_kind`} defaultValue={kind} className={ui.input}>
            <option value="percentual">Percentual (%)</option>
            <option value="fixo">Valor fixo (R$)</option>
          </select>
        </label>
        <label className="block text-sm">
          <span className={ui.label}>Desconto</span>
          <input name={`${prefix}_value`} defaultValue={shown(kind, value)} inputMode="decimal" className={ui.input} />
        </label>
        <label className="block text-sm">
          <span className={ui.label}>Mensalidades</span>
          <input name={`${prefix}_months`} type="number" min={1} max={12} defaultValue={months} className={ui.input} />
        </label>
      </div>
    </fieldset>
  );
}

/** O que está digitado custa quanto, no pior caso? null enquanto algum campo não dá para ler. */
function costOf(form: HTMLFormElement) {
  const f = new FormData(form);
  const referrer = parseDiscount(f.get("referrer_kind"), f.get("referrer_value"), f.get("referrer_months"));
  const referred = parseDiscount(f.get("referred_kind"), f.get("referred_value"), f.get("referred_months"));
  const limits = parseLimits(f.get("month_cap"), f.get("year_limit"));
  if ("error" in referrer || "error" in referred || "error" in limits) return null;
  return referralCost(referrer, referred, limits.capCents, limits.yearLimit);
}

/** Regras do programa de indicação. Só o dono da plataforma salva; o suporte vê. */
export function ReferralSettingsForm({ settings, canEdit }: { settings: ReferralSettingsRow; canEdit: boolean }) {
  const [state, action, pending] = useActionState(saveReferralSettings, undefined);
  const [cost, setCost] = useState<ReturnType<typeof costOf>>(() =>
    referralCost(
      { kind: settings.referrer_kind, value: settings.referrer_value, months: settings.referrer_months },
      { kind: settings.referred_kind, value: settings.referred_value, months: settings.referred_months },
      settings.month_cap_cents,
      settings.year_limit,
    ),
  );
  return (
    // Sem limpar depois de salvar: o que está nos campos e o custo mostrado são sempre o que foi salvo ou digitado.
    <ActionForm
      action={action}
      state={state}
      pending={pending}
      resetOnOk={false}
      onChange={(e) => setCost(costOf(e.currentTarget))}
      className={`${ui.card} space-y-5`}
      data-referral-settings
    >
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="enabled" defaultChecked={settings.enabled} disabled={!canEdit} />
        Programa ligado: o link aparece em Minha conta e as indicações passam a contar
      </label>
      <Side
        prefix="referrer"
        title="Quem indica ganha"
        kind={settings.referrer_kind}
        value={settings.referrer_value}
        months={settings.referrer_months}
        disabled={!canEdit}
      />
      <Side
        prefix="referred"
        title="Quem é indicado ganha"
        kind={settings.referred_kind}
        value={settings.referred_value}
        months={settings.referred_months}
        disabled={!canEdit}
      />
      <fieldset className="space-y-2" disabled={!canEdit}>
        <legend className={ui.eyebrow}>Limites</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block text-sm">
            <span className={ui.label}>Teto do desconto por mensalidade (R$)</span>
            <input name="month_cap" defaultValue={shown("fixo", settings.month_cap_cents)} inputMode="decimal" className={ui.input} />
          </label>
          <label className="block text-sm">
            <span className={ui.label}>Indicações premiadas por pessoa, por ano</span>
            <input name="year_limit" type="number" min={1} max={100} defaultValue={settings.year_limit} className={ui.input} />
          </label>
        </div>
      </fieldset>
      {cost && (
        <p className={cost.risky ? ui.error : ui.muted} role="status" data-referral-cost>
          Custo máximo: {formatMoney(cost.perReferral)} por indicação e {formatMoney(cost.perReferrerYear)} por ano para cada pessoa que indica, fora o desconto
          dos indicados.{" "}
          {cost.risky
            ? `Atenção: o plano mais barato deixa cerca de ${formatMoney(cost.floorCents)} até o desconto ser liberado (estimativa, já sem taxa e imposto). Com estas regras, uma indicação pode dar prejuízo.`
            : `Cabe no que o plano mais barato deixa até o desconto ser liberado: cerca de ${formatMoney(cost.floorCents)} (estimativa, já sem taxa e imposto).`}
        </p>
      )}
      <p className="text-xs text-tinta-suave">
        O desconto nasce no primeiro pagamento da pessoa indicada, com as regras daquele momento. Ele espera {REFERRAL_WAIT_DAYS} dias e só
        vale se ela continuou assinando, em dia e sem pedir o dinheiro de volta. Depois entra na renovação: um por mensalidade, sem passar do valor
        dela. Mudar as regras não mexe no que já foi ganho. No anual, cada mensalidade é 1/12 do ano. Percentual de 0 a 100; valor fixo até o teto;
        0 = sem desconto daquele lado.
      </p>
      {canEdit ? <SubmitButton pendingText="Salvando…">Salvar regras</SubmitButton> : <p className={ui.muted}>Só o superadmin dono muda as regras.</p>}
      {state?.error && (
        <p className={ui.error} role="alert">
          {state.error}
        </p>
      )}
      {state?.ok && (
        <p className={ui.success} role="status">
          {state.ok}
        </p>
      )}
    </ActionForm>
  );
}
