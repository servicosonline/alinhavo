"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { ActionForm } from "@/components/action-form";
import { ProductionGateFields } from "@/components/production-gate";
import { SubmitButton } from "@/components/submit-button";
import { useHydrated } from "@/components/use-hydrated";
import { menuItem } from "@/components/more-menu";
import { ui, type FormState } from "@/components/ui";
import {
  PRODUCT_STATUS_LABEL,
  PRODUCT_STATUSES,
  SKETCH_BOARD_DECISION_LABEL,
  SKETCH_BOARD_DECISIONS,
  SOURCING_MODE_LABEL,
  SOURCING_MODES,
  type ProductSourcingMode,
  type ProductStatus,
  type SketchBoardDecision,
} from "@/lib/collection";
import type { ProductionGate } from "@/lib/production";
import { keepFormOnFailure } from "@/lib/form-connection";
import { acceptSuggestedStatus, changeProductStatus, deleteMilestone, linkProductPattern, setProductDue, setProductSketchBoard, toggleMilestone } from "./actions";

/** O erro do formulário. Dentro do menu ⋯, que recolhe ao enviar, abre o menu de volta para ele aparecer. */
function FormError({ state }: { state: FormState }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const details = state?.error ? ref.current?.closest("details") : null;
    if (details) details.open = true;
  }, [state]);
  return state?.error ? (
    <p ref={ref} className={`${ui.error} w-full`} role="alert">
      {state.error}
    </p>
  ) : null;
}

/**
 * Estágio do produto, na página dele e no menu ⋯ da coleção. Escolher Produção com algo faltando mostra
 * a lista antes de mudar e, sem a piloto lacrada, pede o motivo (Fase 13.4).
 */
export function ProductStatusForm({
  orgId,
  productId,
  back,
  status,
  gate,
  label,
  compact = false,
}: {
  orgId: string;
  productId: string;
  back: string;
  status: ProductStatus;
  gate: ProductionGate;
  label: string;
  /** No menu ⋯: ocupa a largura toda, com o seletor pequeno. */
  compact?: boolean;
}) {
  const [state, action, pending] = useActionState(changeProductStatus.bind(null, orgId, productId, back), undefined);
  const [chosen, setChosen] = useState<ProductStatus>(status);
  const confirming = chosen === "producao" && status !== "producao" && gate.missing.length > 0;
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="space-y-2" data-form="status-produto">
      <div className="flex flex-wrap items-end gap-2">
        <label className={compact ? "block min-w-0 flex-1" : "block"}>
          <span className={ui.label}>{label}</span>
          <select
            name="status"
            value={chosen}
            onChange={(e) => setChosen(e.target.value as ProductStatus)}
            className={compact ? `${ui.select} w-full` : ui.input}
          >
            {PRODUCT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {PRODUCT_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        {!confirming && (
          <SubmitButton variant="ghost" pendingText="…">
            {compact ? "Mudar" : "Mudar status"}
          </SubmitButton>
        )}
      </div>
      {/* Com confirmação, o botão vem depois da lista e do motivo. */}
      {confirming && (
        <>
          <ProductionGateFields gate={gate} />
          <SubmitButton pendingText="Mandando…">Mandar mesmo assim</SubmitButton>
        </>
      )}
      <FormError state={state} />
    </ActionForm>
  );
}

/** Ligar o produto a um molde, na página dele e no menu ⋯ da coleção. Sem internet, o aviso sai aqui e a escolha fica. */
export function ProductPatternForm({
  orgId,
  productId,
  back,
  patternId,
  patterns,
  label,
  compact = false,
}: {
  orgId: string;
  productId: string;
  back: string;
  patternId: string | null;
  /** Os moldes livres e o ligado a este produto. */
  patterns: { id: string; name: string }[];
  label: string;
  compact?: boolean;
}) {
  const [state, action, pending] = useActionState(keepFormOnFailure(linkProductPattern.bind(null, orgId, productId, back)), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="flex flex-wrap items-end gap-2" data-form="molde-produto">
      <label className={compact ? "block min-w-0 flex-1" : "block"}>
        <span className={ui.label}>{label}</span>
        <select name="patternId" defaultValue={patternId ?? ""} className={compact ? `${ui.select} w-full` : ui.input}>
          <option value="">Sem molde</option>
          {patterns.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <SubmitButton variant="ghost" pendingText="…">
        Ligar
      </SubmitButton>
      <FormError state={state} />
    </ActionForm>
  );
}

/** Banca de croquis e origem do produto, no menu ⋯ da coleção. */
export function SketchBoardForm({
  orgId,
  productId,
  back,
  decision,
  sourcing,
}: {
  orgId: string;
  productId: string;
  back: string;
  decision: SketchBoardDecision;
  sourcing: ProductSourcingMode;
}) {
  const [state, action, pending] = useActionState(setProductSketchBoard.bind(null, orgId, productId, back), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="space-y-2 border-t border-tinta/10 pt-2" data-form="banca">
      <label className="block">
        <span className={ui.label}>Banca de croquis</span>
        <select name="sketch_board_decision" defaultValue={decision} className={`${ui.select} w-full`}>
          {SKETCH_BOARD_DECISIONS.map((d) => (
            <option key={d} value={d}>
              {SKETCH_BOARD_DECISION_LABEL[d]}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className={ui.label}>Origem</span>
        <select name="sourcing_mode" defaultValue={sourcing} className={`${ui.select} w-full`}>
          {SOURCING_MODES.map((m) => (
            <option key={m} value={m}>
              {SOURCING_MODE_LABEL[m]}
            </option>
          ))}
        </select>
      </label>
      <SubmitButton variant="ghost" pendingText="…">
        Salvar banca
      </SubmitButton>
      <FormError state={state} />
    </ActionForm>
  );
}

/** Os campos escondidos que `simple` (actions.ts) confere. */
function Hidden(fields: Record<string, string>) {
  return Object.entries(fields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />);
}

/** Data de entrega, na página do produto e no menu ⋯ da coleção. Sem internet, o aviso sai aqui e a data fica. */
export function ProductDueForm({ orgId, productId, back, dueOn, compact = false }: { orgId: string; productId: string; back: string; dueOn: string | null; compact?: boolean }) {
  const [state, action, pending] = useActionState(keepFormOnFailure(setProductDue), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="flex flex-wrap items-end gap-2" data-form="prazo-produto">
      {Hidden({ orgId, back, productId })}
      <label className={compact ? "block min-w-0 flex-1" : "block"}>
        <span className={ui.label}>{compact ? "Entrega" : "Data de entrega"}</span>
        <input name="due_on" type="date" defaultValue={dueOn ?? ""} className={compact ? `${ui.select} w-full` : ui.input} />
      </label>
      <SubmitButton variant="ghost" pendingText="…">
        {compact ? "Salvar" : "Salvar prazo"}
      </SubmitButton>
      <FormError state={state} />
    </ActionForm>
  );
}

/** O estágio sugerido depois da aprovação no 3D: o texto e o botão que aceita. */
export function SuggestedStatusForm({
  orgId,
  productId,
  back,
  status,
  message,
  button,
  pendingText,
}: {
  orgId: string;
  productId: string;
  back: string;
  status: "prova" | "aprovado";
  message: string;
  button: string;
  pendingText: string;
}) {
  const [state, action, pending] = useActionState(keepFormOnFailure(acceptSuggestedStatus), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className={`${ui.success} flex flex-wrap items-center justify-between gap-2 text-sm`} data-suggest={status}>
      {Hidden({ orgId, back, productId, status })}
      <span>{message}</span>
      <SubmitButton variant="ghost" pendingText={pendingText}>
        {button}
      </SubmitButton>
      <FormError state={state} />
    </ActionForm>
  );
}

/** A caixa de concluir uma etapa do cronograma. O aviso de falha desce para uma linha própria (a linha da etapa quebra). */
export function MilestoneToggleForm({ orgId, back, milestoneId, title, done }: { orgId: string; back: string; milestoneId: string; title: string; done: boolean }) {
  const [state, action, pending] = useActionState(keepFormOnFailure(toggleMilestone), undefined);
  const hydrated = useHydrated();
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="contents">
      {Hidden({ orgId, back, milestoneId, done: done ? "0" : "1" })}
      <button
        type="submit"
        disabled={!hydrated || pending}
        aria-label={done ? `Reabrir ${title}` : `Concluir ${title}`}
        title={done ? "Reabrir" : "Concluir"}
        className={`flex size-6 shrink-0 items-center justify-center rounded-md border transition ${done ? "border-tinta bg-tinta text-papel" : "border-tinta/30 bg-white hover:border-tinta"}`}
      >
        {done && (
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
            <path d="m5 12 5 5 9-10" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </button>
      {state?.error && (
        <p className={`${ui.error} order-last basis-full text-sm`} role="alert">
          {state.error}
        </p>
      )}
    </ActionForm>
  );
}

/** "Apagar etapa", no menu ⋯ dela. */
export function DeleteMilestoneForm({ orgId, back, milestoneId }: { orgId: string; back: string; milestoneId: string }) {
  const [state, action, pending] = useActionState(keepFormOnFailure(deleteMilestone), undefined);
  const hydrated = useHydrated();
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false}>
      {Hidden({ orgId, back, milestoneId })}
      <button type="submit" disabled={!hydrated || pending} className={`${menuItem} text-linha`}>
        Apagar etapa
      </button>
      <FormError state={state} />
    </ActionForm>
  );
}
