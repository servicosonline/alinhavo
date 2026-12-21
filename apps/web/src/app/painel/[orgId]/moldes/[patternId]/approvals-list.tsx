import { SubmitButton } from "@/components/submit-button";
import { ui } from "@/components/ui";
import { getOrigin } from "@/lib/origin";
import { MoreMenu } from "@/components/more-menu";
import {
  approvalLink,
  approvalLinkState,
  deleteApprovalConfirm,
  formatDate,
  readSettings,
  settingsLabel,
  STATUS_LABEL,
} from "@/lib/prova/approval";
import type { createClient } from "@/lib/supabase/server";
import { CopyLink } from "../../copy-link";
import { DeleteApprovalButton } from "./delete-approval";
import { closeApproval } from "./prova/actions";

type Client = Awaited<ReturnType<typeof createClient>>;

const STATUS_STYLE = {
  pendente: "bg-papel-escuro text-tinta",
  aprovado: "bg-emerald-100 text-emerald-900",
  ajustes: "bg-linha/10 text-linha",
} as const;

/**
 * Aprovações pedidas pela Prova: status, quem respondeu e o link (enquanto valer).
 * "Encerrar link" fecha o link e guarda tudo (Fase 14.3); apagar fica no ⋯, com confirmação.
 */
export async function ApprovalsList({
  supabase,
  orgId,
  patternId,
  canEdit,
}: {
  supabase: Client;
  orgId: string;
  patternId: string;
  canEdit: boolean;
}) {
  const { data } = await supabase
    .from("approvals")
    .select("id, version_number, token, settings, status, reviewer_name, reviewer_comment, decided_at, expires_at, created_at, closed_at, video_path")
    .eq("pattern_id", patternId)
    .eq("org_id", orgId)
    .order("created_at", { ascending: false })
    .limit(20);
  const rows = data ?? [];
  if (rows.length === 0) return null;
  const origin = await getOrigin();
  // Data do servidor no momento da requisição (a página já é dinâmica: lê cookies).
  const now = new Date().toISOString();

  return (
    <section className={`${ui.card} space-y-3 p-4`} aria-labelledby="aprovacoes" data-approvals>
      <h2 id="aprovacoes" className={ui.h2}>
        Aprovações
      </h2>
      <ul className="divide-y divide-tinta/10">
        {rows.map((a) => {
          const link = approvalLinkState(a, now);
          const open = link === "aberto";
          const details = settingsLabel(readSettings(a.settings));
          return (
            <li key={a.id} className="space-y-2 py-3" data-approval-row={a.status}>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className={`rounded px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[a.status]}`}>
                  {a.status === "pendente" && link === "vencido" ? "Venceu sem resposta" : STATUS_LABEL[a.status]}
                </span>
                <span>
                  Versão {a.version_number}
                  {details && ` · ${details}`}
                </span>
                <span className="text-xs text-tinta-suave">
                  pedida em {formatDate(a.created_at)}
                  {open && ` · vale até ${formatDate(a.expires_at)}`}
                  {a.closed_at && ` · link encerrado em ${formatDate(a.closed_at)}`}
                </span>
              </div>
              {a.status !== "pendente" && (
                <p className="text-sm">
                  <strong>{a.reviewer_name}</strong>
                  {a.decided_at && <span className="text-tinta-suave"> em {formatDate(a.decided_at)}</span>}
                  {a.reviewer_comment && <span className="block whitespace-pre-line text-tinta-suave">“{a.reviewer_comment}”</span>}
                </p>
              )}
              {open && <CopyLink link={approvalLink(origin, a.token)} label="Link de aprovação" />}
              {canEdit && (
                <div className="flex flex-wrap items-center gap-2">
                  {open && (
                    <form action={closeApproval}>
                      <input type="hidden" name="orgId" value={orgId} />
                      <input type="hidden" name="patternId" value={patternId} />
                      <input type="hidden" name="approvalId" value={a.id} />
                      <SubmitButton variant="ghost" pendingText="Encerrando…">
                        Encerrar link
                      </SubmitButton>
                    </form>
                  )}
                  <MoreMenu label={`Ações da aprovação da versão ${a.version_number}`}>
                    <DeleteApprovalButton orgId={orgId} patternId={patternId} approvalId={a.id} confirmText={deleteApprovalConfirm(a)} />
                  </MoreMenu>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
