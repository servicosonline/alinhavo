"use client";

import { useActionState, useState } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ROLE_LABEL, ui } from "@/components/ui";
import type { TeamRole } from "@/lib/invite-price";
import { accessToSend, type AccessDiff } from "@/lib/member-access";
import type { PlanId } from "@/lib/plans";
import { AccessFields } from "../access-fields";
import { saveMemberAccess } from "./actions";

/** Papel, acessos e "pode criar organizações" de uma pessoa da equipe, salvos de uma vez. */
export function MemberAccessForm({
  orgId,
  userId,
  name,
  role: savedRole,
  access: savedAccess,
  canCreate: savedCanCreate,
  roles,
  plan,
  planId,
}: {
  orgId: string;
  userId: string;
  name: string;
  role: TeamRole;
  access: AccessDiff;
  canCreate: boolean;
  /** Os papéis que quem está logado pode dar, com o preço no rótulo. */
  roles: { value: TeamRole; label: string }[];
  plan: PlanId;
  planId: string | null;
}) {
  const [state, action, pending] = useActionState(saveMemberAccess.bind(null, orgId, userId), undefined);
  const [role, setRole] = useState(savedRole);
  const [access, setAccess] = useState(savedAccess);
  const [canCreate, setCanCreate] = useState(savedCanCreate);
  // Trocar o papel volta as caixas ao padrão dele; voltar ao papel salvo traz o que está salvo.
  const pickRole = (r: TeamRole) => {
    setRole(r);
    setAccess(r === savedRole ? savedAccess : {});
  };
  const id = `acessos-${userId}`;

  return (
    <details
      className="group w-full"
      data-member-access={userId}
      onToggle={(e) => {
        if (!e.currentTarget.open) return;
        // Abre sempre com o que está salvo.
        setRole(savedRole);
        setAccess(savedAccess);
        setCanCreate(savedCanCreate);
      }}
    >
      <summary className={`${ui.buttonGhost} cursor-pointer list-none [&::-webkit-details-marker]:hidden`} aria-label={`Acessos de ${name}`}>
        Acessos
        <span aria-hidden="true" className="transition group-open:rotate-180">
          ▾
        </span>
      </summary>
      <ActionForm action={action} state={state} pending={pending} resetOnOk={false} className="mt-3 space-y-4 rounded-xl border border-tinta/10 bg-papel/40 p-4">
        <input type="hidden" name="access" value={JSON.stringify(accessToSend(role, access))} />
        <div>
          <label htmlFor={`${id}-papel`} className={ui.label}>
            Papel
          </label>
          <select id={`${id}-papel`} name="role" value={role} onChange={(e) => pickRole(e.target.value as TeamRole)} className={`${ui.input} sm:max-w-xs`}>
            {roles.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
        <fieldset className="space-y-3">
          <legend className={`${ui.label} mb-2`}>O que esta pessoa pode fazer e ver</legend>
          <AccessFields id={id} role={role} access={access} onChange={setAccess} onPickRole={pickRole} plan={plan} planId={planId} />
        </fieldset>
        {role !== "owner" && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="can_create_orgs" checked={canCreate} onChange={(e) => setCanCreate(e.target.checked)} className="mt-0.5" />
            <span>
              Pode criar organizações próprias
              <span className="block text-xs text-tinta-suave">Desmarcado, a pessoa usa a conta só nas organizações em que está.</span>
            </span>
          </label>
        )}
        {role !== savedRole && (
          <p className="text-xs text-tinta-suave">
            O papel muda de {ROLE_LABEL[savedRole]} para {ROLE_LABEL[role]}, e os acessos começam no padrão do papel novo.
          </p>
        )}
        <SubmitButton pendingText="Salvando…">Salvar acessos</SubmitButton>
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
    </details>
  );
}
