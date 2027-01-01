"use client";

import { HiddenField } from "@/components/hidden-field";
import { SEWING_MACHINES, summarizeOperationalCost, type OperationalStep, type PilotMeasurements, type TechPackData } from "@alinhavo/export/tech-pack";
import { createContext, use, useActionState, useState, type ReactNode } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { addTrim, generateTechPack, updateTrimPrice, updateOperationalSequence, updatePilotMeasurements, updateProductBriefingAndBanca, updateProductMixPricing, updateProductOperations, updateProductReissueAndPilot } from "../actions";
import { PRODUCT_MIX_LABEL, PRODUCT_MIX_TIERS, SKETCH_BOARD_DECISION_LABEL, SKETCH_BOARD_DECISIONS, SOURCING_MODE_LABEL, SOURCING_MODES, type ProductMixTier, type ProductSourcingMode, type SketchBoardDecision } from "@/lib/collection";
import { HIDDEN_VALUE, TECH_PACK_NEEDS_VALUES } from "@/lib/member-access";
import { formatMoney } from "@/lib/money";
import { keepFormOnFailure } from "@/lib/form-connection";
import { formatCm } from "@/lib/units";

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

export function TrimForm({ orgId, productId, canSeeValues }: { orgId: string; productId: string; canSeeValues: boolean }) {
  const [state, action, pending] = useActionState(addTrim.bind(null, orgId, productId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] sm:items-end" data-form="aviamento">
      <label className="block">
        <span className={ui.label}>Aviamento</span>
        <input name="name" required maxLength={120} placeholder="Ex.: Zíper 18 cm" className={ui.input} />
      </label>
      <label className="block">
        <span className={ui.label}>Quantidade</span>
        <input name="quantity" required inputMode="decimal" defaultValue="1" className={ui.input} />
      </label>
      <label className="block">
        <span className={ui.label}>Unidade</span>
        <select name="unit" defaultValue="un" className={ui.input}>
          <option value="un">un</option>
          <option value="par">par</option>
          <option value="m">m</option>
          <option value="cm">cm</option>
        </select>
      </label>
      {canSeeValues ? (
        <label className="block">
          <span className={ui.label}>Preço unit. (R$)</span>
          <input name="price" inputMode="decimal" placeholder="Ex.: 2,50" className={ui.input} />
        </label>
      ) : (
        <HiddenField label="Preço unit." note="O aviamento entra sem preço." />
      )}
      <SubmitButton pendingText="…">Adicionar</SubmitButton>
      <div className="sm:col-span-5">
        <Feedback state={state} />
      </div>
    </ActionForm>
  );
}

/** O preço de um aviamento, na linha dele. Aberto, o formulário ocupa a largura toda. */
export function TrimPriceForm({ orgId, productId, trimId, name, priceCents }: { orgId: string; productId: string; trimId: string; name: string; priceCents: number | null }) {
  const [state, action, pending] = useActionState(keepFormOnFailure(updateTrimPrice.bind(null, orgId, productId, trimId)), undefined);
  return (
    <details className="open:order-last open:basis-full" data-trim-price>
      <summary className={`${ui.buttonGhost} cursor-pointer list-none`}>{priceCents === null ? "Pôr preço" : "Mudar preço"}</summary>
      <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="mt-2 flex flex-wrap items-end gap-2" data-form="preco-aviamento">
        <label className="block">
          <span className={ui.label}>Preço unit. (R$)</span>
          <input
            name="price"
            inputMode="decimal"
            aria-label={`Preço unitário de ${name} (R$)`}
            defaultValue={priceCents === null ? "" : formatMoney(priceCents).replace(/^R\$\s*/, "")}
            placeholder="Ex.: 2,50"
            className={ui.input}
          />
        </label>
        <SubmitButton variant="ghost" pendingText="Salvando…">
          Salvar preço
        </SubmitButton>
        <div className="basis-full">
          <Feedback state={state} />
        </div>
      </ActionForm>
    </details>
  );
}

export function OperationsForm({
  orgId,
  productId,
  canSeeValues,
  sewingCents,
  laundryCents,
  wastePct,
}: {
  orgId: string;
  productId: string;
  canSeeValues: boolean;
  sewingCents: number | null;
  laundryCents: number | null;
  wastePct: number | null;
}) {
  const [state, action, pending] = useActionState(updateProductOperations.bind(null, orgId, productId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end" data-form="operacoes">
      {canSeeValues ? (
        <>
          <label className="block">
            <span className={ui.label}>Costura / facção (R$/peça)</span>
            <input
              name="sewing"
              inputMode="decimal"
              defaultValue={sewingCents == null ? "" : formatMoney(sewingCents).replace(/^R\$\s*/, "")}
              placeholder="Ex.: 14,50"
              className={ui.input}
            />
          </label>
          <label className="block">
            <span className={ui.label}>Lavanderia / benef. (R$/peça)</span>
            <input
              name="laundry"
              inputMode="decimal"
              defaultValue={laundryCents == null ? "" : formatMoney(laundryCents).replace(/^R\$\s*/, "")}
              placeholder="Ex.: 4,00"
              className={ui.input}
            />
          </label>
        </>
      ) : (
        <HiddenField label="Costura / facção e lavanderia" className="sm:col-span-2" />
      )}
      <label className="block">
        <span className={ui.label}>Perda de corte (%)</span>
        <input
          name="waste"
          inputMode="decimal"
          defaultValue={wastePct == null ? "" : String(Number(wastePct)).replace(".", ",")}
          placeholder="Ex.: 3"
          className={ui.input}
        />
      </label>
      <SubmitButton variant="ghost" pendingText="Salvando…">
        {canSeeValues ? "Salvar custos" : "Salvar perda de corte"}
      </SubmitButton>
      <div className="sm:col-span-4">
        <Feedback state={state} />
      </div>
    </ActionForm>
  );
}

export function OperationalSequenceForm({
  orgId,
  productId,
  initialSteps,
  canSeeValues,
  minuteCostCents,
  sewingCents,
}: {
  orgId: string;
  productId: string;
  canSeeValues: boolean;
  initialSteps: OperationalStep[];
  minuteCostCents: number | null;
  sewingCents: number | null;
}) {
  const [state, action, pending] = useActionState(updateOperationalSequence.bind(null, orgId, productId), undefined);
  const [steps, setSteps] = useState<OperationalStep[]>(initialSteps);
  const [newOp, setNewOp] = useState("");
  const [newMachine, setNewMachine] = useState<string>(SEWING_MACHINES[0]);
  const [newTime, setNewTime] = useState("1,5");
  const [newSeam, setNewSeam] = useState("1,0");
  const [newNotes, setNewNotes] = useState("");

  const summary = summarizeOperationalCost(steps, minuteCostCents, sewingCents);

  function addStep() {
    const op = newOp.trim();
    if (!op) return;
    const t = Number(newTime.replace(",", "."));
    const timeMinutes = Number.isFinite(t) && t >= 0 ? Math.round(t * 100) / 100 : 1;
    const s = newSeam.trim() ? Number(newSeam.replace(",", ".")) : null;
    const seamAllowanceCm = s !== null && Number.isFinite(s) && s >= 0 ? Math.round(s * 100) / 100 : null;
    const next: OperationalStep[] = [
      ...steps,
      {
        order: steps.length + 1,
        operation: op,
        machine: newMachine,
        timeMinutes,
        ...(seamAllowanceCm !== null ? { seamAllowanceCm } : {}),
        ...(newNotes.trim() ? { notes: newNotes.trim() } : {}),
      },
    ];
    setSteps(next);
    setNewOp("");
    setNewNotes("");
  }

  function removeStep(idx: number) {
    const next = steps.filter((_, i) => i !== idx).map((st, i) => ({ ...st, order: i + 1 }));
    setSteps(next);
  }

  return (
    <div className="space-y-3" data-operational-sequence>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-tinta/10 bg-papel/50 px-3 py-2 text-xs">
        <span>
          Tempo padrão total: <strong>{String(summary.totalMinutes).replace(".", ",")} min</strong>
          {!canSeeValues ? ` · Custo-minuto e custo da costura: ${HIDDEN_VALUE.toLowerCase()}` : summary.minuteCostCents != null ? ` · Custo-minuto da fábrica: ${formatMoney(summary.minuteCostCents)}/min` : " · Configure o custo-minuto em Configurações › Geral"}
          {summary.calculatedSewingCents != null && (
            <>
              {" · "}Custo pelo minuto costurado: <strong className="text-tinta">{formatMoney(summary.calculatedSewingCents)}/peça</strong>
            </>
          )}
        </span>
      </div>

      {summary.belowMinuteCostAlert && (
        <p className={`${ui.error} text-xs`} role="alert" data-minute-cost-alert>
          Atenção: o valor de costura/facção cadastrado ({formatMoney(sewingCents ?? 0)}/peça) está{" "}
          <strong>{formatMoney(summary.deficitPerPieceCents)} abaixo</strong> do seu custo-minuto para {String(summary.totalMinutes).replace(".", ",")} min de costura ({formatMoney(summary.calculatedSewingCents!)}/peça).
        </p>
      )}

      {steps.length === 0 ? (
        <p className={ui.muted}>Nenhuma etapa de costura adicionada ainda.</p>
      ) : (
        <ul className="divide-y divide-tinta/10 rounded border border-tinta/10 bg-papel/40 text-xs" data-operational-steps>
          {steps.map((st, idx) => (
            <li key={`${st.order}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <span>
                <strong>{st.order}.</strong> {st.operation} · <span className="text-tinta-suave">{st.machine}</span>
                {st.seamAllowanceCm != null && <span className="text-tinta-suave"> · margem {String(st.seamAllowanceCm).replace(".", ",")} cm</span>}
                {" · "}<strong>{String(st.timeMinutes).replace(".", ",")} min</strong>
                {st.notes && <span className="text-tinta-suave"> ({st.notes})</span>}
              </span>
              <button
                type="button"
                className="text-xs text-linha underline"
                onClick={() => removeStep(idx)}
                data-remove-step={st.order}
              >
                Remover
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="grid gap-2 rounded border border-tinta/10 bg-papel/30 p-2.5 sm:grid-cols-[2fr_1.4fr_0.8fr_0.8fr_1.2fr_auto] sm:items-end">
        <label className="block">
          <span className={ui.label}>Operação de costura</span>
          <input
            value={newOp}
            onChange={(e) => setNewOp(e.target.value)}
            maxLength={160}
            placeholder="Ex.: Unir ombros e fechar laterais"
            className={ui.input}
            data-step-op
          />
        </label>
        <label className="block">
          <span className={ui.label}>Máquina</span>
          <select value={newMachine} onChange={(e) => setNewMachine(e.target.value)} className={ui.input} data-step-machine>
            {SEWING_MACHINES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={ui.label}>Tempo (min)</span>
          <input value={newTime} onChange={(e) => setNewTime(e.target.value)} inputMode="decimal" placeholder="1,5" className={ui.input} data-step-time />
        </label>
        <label className="block">
          <span className={ui.label}>Margem (cm)</span>
          <input value={newSeam} onChange={(e) => setNewSeam(e.target.value)} inputMode="decimal" placeholder="0,7" className={ui.input} data-step-seam />
        </label>
        <label className="block">
          <span className={ui.label}>Observação / Bitola</span>
          <input value={newNotes} onChange={(e) => setNewNotes(e.target.value)} maxLength={240} placeholder="Ex.: Fio 120, casar piques" className={ui.input} data-step-notes />
        </label>
        <button type="button" className={ui.buttonGhost} onClick={addStep} data-add-step>
          + Etapa
        </button>
      </div>

      <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="space-y-2" data-form="sequencia-operacional">
        <input type="hidden" name="steps_json" value={JSON.stringify(steps)} />
        {canSeeValues && <input type="hidden" name="suggested_sewing_cents" value={summary.calculatedSewingCents ?? ""} />}
        {summary.calculatedSewingCents != null && (
          <label className="flex cursor-pointer items-center gap-2 text-xs text-tinta-suave">
            <input type="checkbox" name="apply_suggested_sewing" value="1" className="h-4 w-4 accent-tinta" />
            <span>
              Atualizar também o custo de Costura / facção da peça para <strong>{formatMoney(summary.calculatedSewingCents)}</strong> (calculado pelo minuto costurado)
            </span>
          </label>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton variant="ghost" pendingText="Salvando…">
            Salvar sequência operacional
          </SubmitButton>
          <Feedback state={state} />
        </div>
      </ActionForm>
    </div>
  );
}

export function MixPricingForm({
  orgId,
  productId,
  canSeeValues,
  mixTier,
  targetPriceCents,
  costCeilingCents,
  collectionCeilingCents,
}: {
  orgId: string;
  productId: string;
  canSeeValues: boolean;
  mixTier: ProductMixTier | null;
  targetPriceCents: number | null;
  costCeilingCents: number | null;
  collectionCeilingCents: number | null;
}) {
  const [state, action, pending] = useActionState(updateProductMixPricing.bind(null, orgId, productId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end" data-form="mix-preco-alvo">
      <label className="block">
        <span className={ui.label}>Categoria no mix</span>
        <select name="mix_tier" defaultValue={mixTier ?? ""} className={ui.input}>
          <option value="">Sem categoria</option>
          {PRODUCT_MIX_TIERS.map((t) => (
            <option key={t} value={t}>
              {PRODUCT_MIX_LABEL[t]}
            </option>
          ))}
        </select>
      </label>
      {canSeeValues ? (
        <>
          <label className="block">
            <span className={ui.label}>Preço-alvo de venda (R$)</span>
            <input
              name="target_price"
              inputMode="decimal"
              defaultValue={targetPriceCents == null ? "" : formatMoney(targetPriceCents).replace(/^R\$\s*/, "")}
              placeholder="Ex.: 199,90"
              className={ui.input}
            />
          </label>
          <label className="block">
            <span className={ui.label}>
              Teto de custo (R$){collectionCeilingCents != null ? ` · coleção ${formatMoney(collectionCeilingCents)}` : ""}
            </span>
            <input
              name="cost_ceiling"
              inputMode="decimal"
              defaultValue={costCeilingCents == null ? "" : formatMoney(costCeilingCents).replace(/^R\$\s*/, "")}
              placeholder={collectionCeilingCents != null ? `Padrão: ${formatMoney(collectionCeilingCents).replace(/^R\$\s*/, "")}` : "Ex.: 45,00"}
              className={ui.input}
            />
          </label>
        </>
      ) : (
        <HiddenField label="Preço-alvo de venda e teto de custo" className="sm:col-span-2" />
      )}
      <SubmitButton variant="ghost" pendingText="Salvando…">
        {canSeeValues ? "Salvar metas" : "Salvar categoria"}
      </SubmitButton>
      <div className="sm:col-span-4">
        <Feedback state={state} />
      </div>
    </ActionForm>
  );
}

export function ReissueAndPilotForm({
  orgId,
  productId,
  reissuedFromProductId,
  pilotConsumptionM,
  candidateProducts,
}: {
  orgId: string;
  productId: string;
  reissuedFromProductId: string | null;
  pilotConsumptionM: number | null;
  candidateProducts: { id: string; reference: string | null; name: string }[];
}) {
  const [state, action, pending] = useActionState(updateProductReissueAndPilot.bind(null, orgId, productId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="space-y-2.5" data-form="reedicao-piloto">
      <div className="grid gap-2 sm:grid-cols-[2fr_1fr_auto] sm:items-end">
        <label className="block">
          <span className={ui.label}>Base (&ldquo;caixa&rdquo;) / Reedição de modelo (carryover)</span>
          <select name="reissued_from_product_id" defaultValue={reissuedFromProductId ?? ""} className={ui.input}>
            <option value="">Modelo inédito (não é reedição)</option>
            {candidateProducts.map((cp) => (
              <option key={cp.id} value={cp.id}>
                {cp.reference ? `${cp.reference} · ` : ""}{cp.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={ui.label}>Consumo medido na piloto (m/peça)</span>
          <input
            name="pilot_consumption_m"
            inputMode="decimal"
            defaultValue={pilotConsumptionM == null ? "" : String(Number(pilotConsumptionM)).replace(".", ",")}
            placeholder="Ex.: 1,38"
            className={ui.input}
          />
        </label>
        <SubmitButton variant="ghost" pendingText="Salvando…">
          Salvar reedição e piloto
        </SubmitButton>
      </div>
      <label className="flex cursor-pointer items-center gap-2 text-xs text-tinta-suave">
        <input type="checkbox" name="inherit_box" value="1" className="h-4 w-4 accent-tinta" />
        <span>
          Herdar da &ldquo;caixa&rdquo; selecionada os aviamentos-padrão e os custos operacionais (costura, lavanderia e perda) para pré-custo rápido
        </span>
      </label>
      <div>
        <Feedback state={state} />
      </div>
    </ActionForm>
  );
}

/** O que a modelista mediu na piloto, um tamanho só (Fase 12.11). Em branco = não mediu. */
export function PilotMeasurementsForm({
  orgId,
  productId,
  sizes,
  rows,
  pilot,
}: {
  orgId: string;
  productId: string;
  sizes: string[];
  rows: { key: string; name: string }[];
  pilot: PilotMeasurements | null;
}) {
  const [state, action, pending] = useActionState(updatePilotMeasurements.bind(null, orgId, productId), undefined);
  const values: Record<string, number | undefined> = pilot?.values ?? {};
  // O tamanho medido continua na lista mesmo se saiu da grade.
  const options = pilot && !sizes.includes(pilot.size) ? [pilot.size, ...sizes] : sizes;
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="space-y-3 border-t border-tinta/10 pt-3" data-form="medidas-piloto">
      <h3 className="text-sm font-medium">Medido na piloto</h3>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className={ui.label}>Tamanho da piloto</span>
          <select name="pilot_size" defaultValue={pilot?.size ?? sizes[Math.floor((sizes.length - 1) / 2)]} className={ui.input}>
            {options.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={ui.label}>Quando foi medida</span>
          <select name="pilot_washed" defaultValue={pilot?.washed ? "1" : "0"} className={ui.input}>
            <option value="0">Antes da lavanderia</option>
            <option value="1">Depois da lavanderia</option>
          </select>
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((r) => (
          <label key={r.key} className="block">
            <span className={ui.label}>{r.name}, cm</span>
            <input name={`pilot_${r.key}`} inputMode="decimal" defaultValue={values[r.key] === undefined ? "" : formatCm(values[r.key]!)} className={ui.input} />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton variant="ghost" pendingText="Salvando…">
          Salvar medidas da piloto
        </SubmitButton>
        <Feedback state={state} />
      </div>
    </ActionForm>
  );
}

export function BriefingAndBancaForm({
  orgId,
  productId,
  sourcingMode,
  sketchBoardDecision,
  surfaceBriefing,
  laundryBriefing,
}: {
  orgId: string;
  productId: string;
  sourcingMode: ProductSourcingMode;
  sketchBoardDecision: SketchBoardDecision;
  surfaceBriefing: string | null;
  laundryBriefing: string | null;
}) {
  const [state, action, pending] = useActionState(updateProductBriefingAndBanca.bind(null, orgId, productId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="space-y-3" data-form="briefing-banca">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className={ui.label}>Decisão na banca de croquis</span>
          <select name="sketch_board_decision" defaultValue={sketchBoardDecision} className={ui.input}>
            {SKETCH_BOARD_DECISIONS.map((d) => (
              <option key={d} value={d}>
                {SKETCH_BOARD_DECISION_LABEL[d]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={ui.label}>Origem de produção</span>
          <select name="sourcing_mode" defaultValue={sourcingMode} className={ui.input}>
            {SOURCING_MODES.map((m) => (
              <option key={m} value={m}>
                {SOURCING_MODE_LABEL[m]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className={ui.label}>Briefing de estampa / superfície / bordado</span>
          <textarea
            name="surface_briefing"
            rows={3}
            maxLength={3000}
            defaultValue={surfaceBriefing ?? ""}
            placeholder="Ex.: Estampa localizada frente 22×28 cm a 7 cm do decote, serigrafia toque zero, Pantone 19-4052 TCX…"
            className={ui.input}
          />
        </label>
        <label className="block">
          <span className={ui.label}>Briefing de lavanderia / beneficiamento</span>
          <textarea
            name="laundry_briefing"
            rows={3}
            maxLength={3000}
            defaultValue={laundryBriefing ?? ""}
            placeholder="Ex.: Lavagem estonada enzimática 35 min + amaciamento siliconado; bigode suave no quadril; proibido alvejar…"
            className={ui.input}
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton variant="ghost" pendingText="Salvando…">
          Salvar banca e briefings
        </SubmitButton>
        <Feedback state={state} />
      </div>
    </ActionForm>
  );
}

const CanGenerate = createContext(true);

/** Diz aos botões de gerar ficha, em qualquer aba, se a pessoa vê valores: a ficha guarda o custo (Fase 18.5). */
export function TechPackAccess({ canSeeValues, children }: { canSeeValues: boolean; children: ReactNode }) {
  return <CanGenerate value={canSeeValues}>{children}</CanGenerate>;
}

export function GenerateTechPack({ orgId, productId, disabledReason }: { orgId: string; productId: string; disabledReason: string | null }) {
  const reason = use(CanGenerate) ? disabledReason : TECH_PACK_NEEDS_VALUES;
  const [state, action, pending] = useActionState(generateTechPack.bind(null, orgId, productId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} className="space-y-2" data-form="ficha">
      {reason ? (
        <p className="text-sm text-tinta-suave" data-tech-pack-blocked>
          {reason}
        </p>
      ) : (
        <SubmitButton pendingText="Gerando…">Gerar ficha técnica</SubmitButton>
      )}
      <Feedback state={state} />
    </ActionForm>
  );
}

/**
 * Piloto lacrada sem a ficha, na aba Provas: um aviso só, com o motivo mais recente (a nova tentativa, o lacre ou a
 * falta do acesso), e o botão de gerar para quem pode.
 */
export function SealPackMissing({ orgId, productId, canEdit, sealError }: { orgId: string; productId: string; canEdit: boolean; sealError: string | undefined }) {
  const canGenerate = use(CanGenerate);
  const [state, action, pending] = useActionState(generateTechPack.bind(null, orgId, productId), undefined);
  const why = !canGenerate ? TECH_PACK_NEEDS_VALUES : (state?.error ?? sealError ?? (canEdit ? "Gere de novo: ela entra neste lacre." : ""));
  return (
    <ActionForm action={action} state={state} pending={pending} className="space-y-2" data-form="ficha" data-seal-pack-missing>
      <p className={`${ui.error} text-sm`} role="alert" data-tech-pack-blocked={canGenerate ? undefined : true}>
        Piloto lacrada, mas a ficha não saiu. {why}
      </p>
      {canEdit && canGenerate && <SubmitButton pendingText="Gerando…">Gerar ficha técnica</SubmitButton>}
    </ActionForm>
  );
}

/**
 * Baixa o PDF ou planilha .xlsx da ficha (gerados no navegador, sem passar pelo servidor). Com `valuesHidden`, a ficha já
 * chegou sem os valores, e os arquivos dizem isso.
 */
export function DownloadTechPack({ data, number, fileName, valuesHidden }: { data: TechPackData; number: number; fileName: string; valuesHidden: boolean }) {
  const [busy, setBusy] = useState<"pdf" | "xlsx" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const xlsxName = fileName.replace(/\.pdf$/i, ".xlsx");
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={ui.buttonGhost}
        disabled={busy !== null}
        data-download-ficha={number}
        onClick={async () => {
          setBusy("pdf");
          setError(null);
          try {
            const { exportTechPackPdf } = await import("@alinhavo/export/tech-pack-pdf");
            const bytes = await exportTechPackPdf(data, { number, valuesHidden });
            const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
            const a = document.createElement("a");
            a.href = url;
            a.download = fileName;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 10_000);
          } catch {
            setError("Não foi possível gerar o PDF.");
          } finally {
            setBusy(null);
          }
        }}
      >
        {busy === "pdf" ? "Gerando PDF…" : "Baixar PDF"}
      </button>
      <button
        type="button"
        className={ui.buttonGhost}
        disabled={busy !== null}
        data-download-ficha-xlsx={number}
        onClick={() => {
          setBusy("xlsx");
          setError(null);
          try {
            import("@alinhavo/export/tech-pack-xlsx")
              .then(({ exportTechPackXlsx }) => {
                const bytes = exportTechPackXlsx(data, { number, valuesHidden });
                const url = URL.createObjectURL(
                  new Blob([bytes as BlobPart], {
                    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                  }),
                );
                const a = document.createElement("a");
                a.href = url;
                a.download = xlsxName;
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 10_000);
              })
              .catch(() => setError("Não foi possível gerar a planilha."))
              .finally(() => setBusy(null));
          } catch {
            setError("Não foi possível gerar a planilha.");
            setBusy(null);
          }
        }}
      >
        {busy === "xlsx" ? "Gerando planilha…" : "Baixar planilha (.xlsx)"}
      </button>
      {error && <span className="text-xs text-linha">{error}</span>}
    </span>
  );
}
