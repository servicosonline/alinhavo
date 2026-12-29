"use client";

import { useActionState, useState } from "react";
import { ImageCropper } from "@/components/account/image-cropper";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { formatMoney } from "@/lib/money";
import { renameOrg, setAiConnector, setOrgCover, updateOrgMinuteCost } from "./actions";

export function RenameOrgForm({ orgId, name }: { orgId: string; name: string }) {
  const [state, action, pending] = useActionState(renameOrg.bind(null, orgId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="grid max-w-md gap-3">
      <div>
        <label htmlFor="org-nome" className={ui.label}>
          Nome da organização
        </label>
        <input id="org-nome" name="name" defaultValue={name} maxLength={80} required className={ui.input} />
      </div>
      <div>
        <SubmitButton pendingText="Salvando…">Salvar nome</SubmitButton>
      </div>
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

export function AiConnectorForm({ orgId, enabled }: { orgId: string; enabled: boolean }) {
  const [state, action, pending] = useActionState(setAiConnector.bind(null, orgId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} className="grid gap-3">
      <input type="hidden" name="ligado" value={enabled ? "nao" : "sim"} />
      <div>
        <SubmitButton variant={enabled ? "ghost" : "primary"} pendingText="Salvando…">
          {enabled ? "Desligar para todos" : "Ligar para a equipe"}
        </SubmitButton>
      </div>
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

/** Capa quadrada (512 px) no bucket `org-capas`, pasta da organização. */
export function OrgCoverCropper({ orgId, hasCover }: { orgId: string; hasCover: boolean }) {
  return (
    <ImageCropper
      bucket="org-capas"
      folder={orgId}
      onSave={setOrgCover.bind(null, orgId)}
      hasImage={hasCover}
      size={512}
      maxBytes={300 * 1024}
      round={false}
      noun="capa"
    />
  );
}

/**
 * Configuração do custo-minuto da fábrica/facção (R$/min) com calculadora rápida
 * (Despesas Fixas + Folha ÷ [Costureiras × Jornada mensal em min × Eficiência %]).
 */
export function MinuteCostForm({
  orgId,
  minuteCostCents,
  openCalculator = false,
}: {
  orgId: string;
  minuteCostCents: number | null;
  /** Abre com a calculadora à mostra (o pedido da aba Produção, quando o valor ainda está vazio). */
  openCalculator?: boolean;
}) {
  const [state, action, pending] = useActionState(updateOrgMinuteCost.bind(null, orgId), undefined);
  const [inputVal, setInputVal] = useState(
    minuteCostCents == null ? "" : formatMoney(minuteCostCents).replace(/^R\$\s*/, ""),
  );
  const [showCalc, setShowCalc] = useState(openCalculator);
  const [monthlyExpenses, setMonthlyExpenses] = useState("35000");
  const [sewers, setSewers] = useState("10");
  const [monthlyHours, setMonthlyHours] = useState("176");
  const [efficiencyPct, setEfficiencyPct] = useState("80");

  const exp = Number(monthlyExpenses.replace(",", ".")) || 0;
  const nSewers = Math.max(1, Number(sewers) || 1);
  const hours = Math.max(1, Number(monthlyHours.replace(",", ".")) || 176);
  const eff = Math.min(100, Math.max(10, Number(efficiencyPct.replace(",", ".")) || 80)) / 100;
  const productiveMinutes = Math.round(nSewers * hours * 60 * eff);
  const suggestedPerMin = productiveMinutes > 0 && exp > 0 ? exp / productiveMinutes : null;

  return (
    <div className="space-y-3" data-section="custo-minuto">
      <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="grid max-w-md gap-3" data-form="custo-minuto">
        <div>
          <label htmlFor="org-minute-cost" className={ui.label}>
            Custo-minuto da fábrica / facção (R$/min)
          </label>
          <input
            id="org-minute-cost"
            name="minuteCost"
            inputMode="decimal"
            value={inputVal}
            onChange={(e) => setInputVal(e.target.value)}
            placeholder="Ex.: 0,85"
            className={ui.input}
          />
          <p className="mt-1 text-xs text-tinta-suave">
            Usado na Ficha Técnica e no Romaneio de Facção para calcular o custo do minuto costurado e alertar quando o valor pago por peça não cobre a operação.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SubmitButton pendingText="Salvando…">Salvar custo-minuto</SubmitButton>
          <button
            type="button"
            className={ui.buttonGhost}
            onClick={() => setShowCalc((v) => !v)}
            data-toggle-minute-calc
          >
            {showCalc ? "Fechar calculadora" : "Calcular meu custo-minuto"}
          </button>
        </div>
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

      {showCalc && (
        <div className="rounded-md border border-tinta/15 bg-papel/50 p-3 space-y-2.5 text-xs" data-minute-cost-calculator>
          <p className="font-semibold text-tinta">
            Calculadora rápida de custo-minuto (Folha + Custos Fixos ÷ Minutos Produtivos)
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block">
              <span className="text-tinta-suave">Folha + encargos + custos fixos/mês (R$)</span>
              <input
                type="text"
                inputMode="decimal"
                value={monthlyExpenses}
                onChange={(e) => setMonthlyExpenses(e.target.value)}
                className={ui.input}
              />
            </label>
            <label className="block">
              <span className="text-tinta-suave">Nº de costureiras diretas</span>
              <input
                type="number"
                min={1}
                max={500}
                value={sewers}
                onChange={(e) => setSewers(e.target.value)}
                className={ui.input}
              />
            </label>
            <label className="block">
              <span className="text-tinta-suave">Jornada mensal por costureira (horas)</span>
              <input
                type="number"
                min={20}
                max={300}
                value={monthlyHours}
                onChange={(e) => setMonthlyHours(e.target.value)}
                className={ui.input}
              />
            </label>
            <label className="block">
              <span className="text-tinta-suave">Eficiência real de chão de fábrica (%)</span>
              <input
                type="number"
                min={30}
                max={100}
                value={efficiencyPct}
                onChange={(e) => setEfficiencyPct(e.target.value)}
                className={ui.input}
              />
            </label>
          </div>
          {suggestedPerMin !== null && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-tinta-suave">
                Minutos produtivos/mês: <strong>{productiveMinutes.toLocaleString("pt-BR")} min</strong> · Custo-minuto:{" "}
                <strong className="text-tinta">R$ {suggestedPerMin.toFixed(2).replace(".", ",")}/min</strong>
              </span>
              <button
                type="button"
                className={ui.buttonGhost}
                onClick={() => setInputVal(suggestedPerMin.toFixed(2).replace(".", ","))}
                data-apply-minute-calc
              >
                Usar R$ {suggestedPerMin.toFixed(2).replace(".", ",")}/min
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
