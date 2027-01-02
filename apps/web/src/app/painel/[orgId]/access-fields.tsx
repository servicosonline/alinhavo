"use client";

import { useState } from "react";
import { ROLE_LABEL, ui } from "@/components/ui";
import { rolePriceCents, type TeamRole } from "@/lib/invite-price";
import { ACCESS_HINT, ACCESS_NAME, accessKeysFor, accessRule, roleCan, roleFor, toggleAccess, VALUES_NOTE, type AccessDiff, type AccessKey } from "@/lib/member-access";
import { formatMoney } from "@/lib/money";
import type { PlanId } from "@/lib/plans";

/**
 * Os acessos de uma pessoa (docs/21): o mínimo do papel vem marcado e travado, os opcionais se escolhem e os
 * que pedem outro papel mostram qual e quanto custa. Só aparecem os que o plano tem. O formulário leva a
 * diferença no campo oculto `access`; quem confere é o banco. O preço muda só pelo papel, nunca pelas caixas.
 */
export function AccessFields({
  id,
  role,
  access,
  onChange,
  onPickRole,
  plan,
  planId,
}: {
  /** Prefixo dos ids (há um painel por pessoa na mesma página). */
  id: string;
  role: TeamRole;
  access: AccessDiff;
  onChange: (next: AccessDiff) => void;
  onPickRole: (role: "modelista" | "estilista") => void;
  /** O plano que vale agora (o que libera). */
  plan: PlanId;
  /** O plano gravado (o do preço). */
  planId: string | null;
}) {
  const [note, setNote] = useState<string | null>(null);
  if (role === "owner" || role === "admin") return <p className={ui.muted}>Dono e admin têm todos os acessos, sem personalizar.</p>;
  const keys = accessKeysFor(plan);

  const toggle = (key: AccessKey, on: boolean) => {
    const next = toggleAccess(role, access, key, on);
    const along = keys.filter((k) => k !== key && roleCan(role, access, k) !== roleCan(role, next, k)).map((k) => ACCESS_NAME[k]);
    setNote(along.length ? `${on ? "Ligado" : "Desligado"} também, porque um depende do outro: ${along.join(" e ")}.` : null);
    onChange(next);
  };

  return (
    <div className="space-y-3">
      <ul className="space-y-3">
        <li className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked disabled readOnly className="mt-0.5" id={`${id}-ver`} />
          <label htmlFor={`${id}-ver`}>
            Ver o trabalho da equipe e comentar <span className="text-xs text-tinta-suave">· faz parte do papel</span>
          </label>
        </li>
        {keys.map((key) => {
          const rule = accessRule(role, key);
          const locked = rule === "minimo" || rule === "bloqueado";
          const other = roleFor(key);
          const cents = rolePriceCents(planId, other);
          return (
            <li key={key} className="flex items-start gap-2 text-sm" data-access={key} data-rule={rule}>
              <input
                type="checkbox"
                id={`${id}-${key}`}
                className="mt-0.5"
                checked={roleCan(role, access, key)}
                disabled={locked}
                onChange={(e) => toggle(key, e.target.checked)}
              />
              <div>
                <label htmlFor={`${id}-${key}`} className={rule === "bloqueado" ? "text-tinta-suave" : undefined}>
                  {ACCESS_NAME[key]}
                  {rule === "minimo" && <span className="text-xs text-tinta-suave"> · faz parte do papel</span>}
                  <span className="block text-xs text-tinta-suave">{ACCESS_HINT[key]}</span>
                </label>
                {key === "valores" && <span className="mt-0.5 block text-xs text-tinta-suave">{VALUES_NOTE}</span>}
                {rule === "bloqueado" && (
                  <span className="mt-0.5 block text-xs text-tinta-suave">
                    Pede {ROLE_LABEL[other]}
                    {cents ? `, ${formatMoney(cents)}/mês` : ""}.{" "}
                    <button
                      type="button"
                      className={ui.link}
                      onClick={() => {
                        setNote(null);
                        onPickRole(other);
                      }}
                    >
                      Mudar para {ROLE_LABEL[other]}
                    </button>
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-tinta-suave" aria-live="polite">
        {note}
      </p>
    </div>
  );
}
