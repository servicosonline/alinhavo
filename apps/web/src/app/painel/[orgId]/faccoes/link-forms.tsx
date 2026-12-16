"use client";

import { useActionState } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { checkLotReturn, createContractorLink } from "./actions";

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

/** "Enviar link para a facção" (ou trocar o link: o anterior deixa de valer). */
export function CreateLinkForm({ orgId, contractorId, hasLink }: { orgId: string; contractorId: string; hasLink: boolean }) {
  const [state, action, pending] = useActionState(createContractorLink.bind(null, orgId, contractorId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="flex flex-wrap items-end gap-3" data-form="link-faccao">
      <label className="block">
        <span className={ui.label}>Validade</span>
        <select name="days" defaultValue="" className={ui.input}>
          <option value="">Sem prazo (até cancelar)</option>
          <option value="30">30 dias</option>
          <option value="90">90 dias</option>
        </select>
      </label>
      <SubmitButton variant={hasLink ? "ghost" : "primary"} pendingText="Criando…">
        {hasLink ? "Trocar link" : "Criar link para a facção"}
      </SubmitButton>
      <div className="w-full">
        <Feedback state={state} />
      </div>
    </ActionForm>
  );
}

/** "Conferir": a confecção grava o que contou, começando pelo que a facção declarou. */
export function CheckReturnForm({
  orgId,
  contractorId,
  lotId,
  declared,
}: {
  orgId: string;
  contractorId: string;
  lotId: string;
  declared: { first: number; second: number; lost: number };
}) {
  const [state, action, pending] = useActionState(checkLotReturn.bind(null, orgId, contractorId, lotId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="flex flex-wrap items-end gap-2" data-form="conferir-retorno">
      {(
        [
          ["first", "1ª", declared.first],
          ["second", "2ª", declared.second],
          ["lost", "Extravio", declared.lost],
        ] as const
      ).map(([name, label, value]) => (
        <label key={name} className="block w-20">
          <span className="text-xs text-tinta-suave">{label}</span>
          <input name={name} type="number" inputMode="numeric" min={0} defaultValue={value} className={ui.input} />
        </label>
      ))}
      <SubmitButton pendingText="Conferindo…">Conferir</SubmitButton>
      <div className="w-full">
        <Feedback state={state} />
      </div>
    </ActionForm>
  );
}
