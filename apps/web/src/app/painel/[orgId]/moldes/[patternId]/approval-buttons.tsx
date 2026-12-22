"use client";

import { menuItem } from "@/components/more-menu";
import { SubmitButton } from "@/components/submit-button";
import { closeApproval, revokeApproval } from "./prova/actions";

interface ApprovalButtonProps {
  orgId: string;
  patternId: string;
  approvalId: string;
  /** A pergunta pronta, dizendo o que muda (lib/prova/approval.ts). */
  confirmText: string;
}

/** Formulário de uma aprovação que pergunta antes de enviar; cancelar não envia nada. */
function ConfirmForm({
  action,
  orgId,
  patternId,
  approvalId,
  confirmText,
  children,
}: ApprovalButtonProps & { action: (formData: FormData) => Promise<void>; children: React.ReactNode }) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(confirmText)) e.preventDefault();
      }}
    >
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="patternId" value={patternId} />
      <input type="hidden" name="approvalId" value={approvalId} />
      {children}
    </form>
  );
}

/** "Encerrar link": fecha o link e guarda tudo. */
export function CloseApprovalButton(props: ApprovalButtonProps) {
  return (
    <ConfirmForm action={closeApproval} {...props}>
      <SubmitButton variant="ghost" pendingText="Encerrando…">
        Encerrar link
      </SubmitButton>
    </ConfirmForm>
  );
}

/** "Apagar" do menu ⋯ da aprovação. */
export function DeleteApprovalButton(props: ApprovalButtonProps) {
  return (
    <ConfirmForm action={revokeApproval} {...props}>
      <button type="submit" className={`${menuItem} text-linha`}>
        Apagar aprovação
      </button>
    </ConfirmForm>
  );
}
