"use client";

import { menuItem } from "@/components/more-menu";
import { revokeApproval } from "./prova/actions";

/** "Apagar" do menu ⋯ da aprovação: pergunta antes, dizendo o que some (texto pronto em `confirmText`). */
export function DeleteApprovalButton({
  orgId,
  patternId,
  approvalId,
  confirmText,
}: {
  orgId: string;
  patternId: string;
  approvalId: string;
  confirmText: string;
}) {
  return (
    <form
      action={revokeApproval}
      onSubmit={(e) => {
        if (!window.confirm(confirmText)) e.preventDefault();
      }}
    >
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="patternId" value={patternId} />
      <input type="hidden" name="approvalId" value={approvalId} />
      <button type="submit" className={`${menuItem} text-linha`}>
        Apagar aprovação
      </button>
    </form>
  );
}
