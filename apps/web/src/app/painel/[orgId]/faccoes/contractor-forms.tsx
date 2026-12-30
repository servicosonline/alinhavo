"use client";

import { useActionState } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { createContractor, registerPayment, updateContractor } from "./actions";

function Feedback({ state }: { state: { error?: string; ok?: string } | undefined }) {
  return (
    <>
      {state?.error && (
        <p className={`${ui.error} text-sm sm:col-span-full`} role="alert">
          {state.error}
        </p>
      )}
      {state?.ok && (
        <p className={`${ui.success} text-sm sm:col-span-full`} role="status">
          {state.ok}
        </p>
      )}
    </>
  );
}

export type ContractorFormValues = {
  name: string;
  contact: string;
  document: string;
  secondQualityPct: string;
  notes: string;
};

/** Cadastro e edição da facção. */
export function ContractorForm({ orgId, contractorId, values }: { orgId: string; contractorId?: string; values?: ContractorFormValues }) {
  const fn = contractorId ? updateContractor.bind(null, orgId, contractorId) : createContractor.bind(null, orgId);
  const [state, action, pending] = useActionState(fn, undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} className="grid gap-3 sm:grid-cols-4" data-form="faccao" resetOnOk={!contractorId}>
      <label className="block sm:col-span-2">
        <span className={ui.label}>Nome da facção</span>
        <input name="name" required maxLength={120} defaultValue={values?.name} placeholder="Ex.: Facção Rio Norte" className={ui.input} />
      </label>
      <label className="block">
        <span className={ui.label}>Contato / WhatsApp</span>
        <input name="contact" maxLength={120} defaultValue={values?.contact} placeholder="(47) 99999-0000" className={ui.input} />
      </label>
      <label className="block">
        <span className={ui.label}>CPF ou CNPJ (opcional)</span>
        <input name="document" autoCapitalize="characters" maxLength={30} defaultValue={values?.document} className={ui.input} />
      </label>
      <label className="block">
        <span className={ui.label}>Paga pela 2ª escolha (%)</span>
        <input name="secondQualityPct" inputMode="decimal" defaultValue={values?.secondQualityPct ?? "0"} className={ui.input} data-second-pct />
        <span className="mt-1 block text-xs text-tinta-suave">0% = só a 1ª escolha é paga. Vale para as remessas novas.</span>
      </label>
      <label className="block sm:col-span-3">
        <span className={ui.label}>Observações</span>
        <input name="notes" maxLength={600} defaultValue={values?.notes} placeholder="Ex.: costura malha e plano; não faz caseado" className={ui.input} />
      </label>
      <div className="sm:col-span-full">
        <SubmitButton pendingText="Salvando…">{contractorId ? "Salvar facção" : "Cadastrar facção"}</SubmitButton>
      </div>
      <Feedback state={state} />
    </ActionForm>
  );
}

/** "Registrar pagamento": o que a confecção já pagou à facção (não move dinheiro). */
export function PaymentForm({
  orgId,
  contractorId,
  today,
  lots = [],
  lotId,
  compact = false,
}: {
  orgId: string;
  contractorId: string;
  today: string;
  lots?: { id: string; label: string }[];
  /** A remessa já escolhida (na OP): o pagamento vai ligado a ela, sem a lista. */
  lotId?: string;
  compact?: boolean;
}) {
  const [state, action, pending] = useActionState(registerPayment.bind(null, orgId, contractorId), undefined);
  return (
    <ActionForm action={action} state={state} pending={pending} className={`grid gap-3 ${compact ? "sm:grid-cols-3" : "sm:grid-cols-4"}`} data-form="pagamento">
      {lotId && <input type="hidden" name="lotId" value={lotId} />}
      <label className="block">
        <span className={ui.label}>Valor pago (R$)</span>
        <input name="amount" required inputMode="decimal" placeholder="Ex.: 350,00" className={ui.input} />
      </label>
      <label className="block">
        <span className={ui.label}>Data</span>
        <input name="paidOn" type="date" defaultValue={today} className={ui.input} />
      </label>
      {lots.length > 0 && (
        <label className="block">
          <span className={ui.label}>Remessa (opcional)</span>
          <select name="lotId" defaultValue="" className={ui.input}>
            <option value="">Sem remessa</option>
            {lots.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className={`block ${compact ? "" : "sm:col-span-1"}`}>
        <span className={ui.label}>Observação</span>
        <input name="note" maxLength={600} placeholder="Ex.: Pix" className={ui.input} />
      </label>
      <div className="sm:col-span-full">
        <SubmitButton pendingText="Registrando…">Registrar pagamento</SubmitButton>
      </div>
      <Feedback state={state} />
    </ActionForm>
  );
}
