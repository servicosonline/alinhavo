import { Suspense } from "react";
import { Container } from "@/components/page-shell";
import { trialNotice } from "@/lib/account";
import { getCurrentUser } from "@/lib/auth";
import { billingOpen } from "@/lib/billing/server";
import { isUuid } from "@/lib/ids";
import { canSeeValues, getMember } from "@/lib/org-access";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { OrgBarView } from "./org-bar";

/** Painel de uma organização: barra com o nome e os módulos, e a coluna de conteúdo. */
export default function OrgLayout({ children, params }: LayoutProps<"/painel/[orgId]">) {
  return (
    <>
      {getSupabaseConfig() && (
        <Suspense fallback={<div className="h-[6.25rem] border-b border-tinta/10 bg-papel sm:h-[3.25rem]" />}>
          <OrgBar params={params} />
        </Suspense>
      )}
      <Container>{children}</Container>
    </>
  );
}

async function OrgBar({ params }: { params: LayoutProps<"/painel/[orgId]">["params"] }) {
  const { orgId } = await params;
  if (!isUuid(orgId)) return null;
  const supabase = await createClient();
  // Organização alheia some na RLS: a página mostra o 404, a barra não aparece.
  const user = await getCurrentUser();
  const [{ data }, { data: plan }, member] = await Promise.all([
    supabase.from("orgs").select("name").eq("id", orgId).maybeSingle(),
    supabase.rpc("org_plan_status", { p_org_id: orgId }),
    user ? getMember(supabase, orgId, user.id) : null,
  ]);
  const notice = trialNotice(plan?.[0] ?? null);
  if (!data) return null;
  // Quem pode assinar (o dono, com o pagamento aberto) vai direto; os outros, para a conta.
  const role = member?.role ?? null;
  const canSubscribe = notice !== null && role === "owner" && (await billingOpen(supabase)) !== null;
  const overdue = Boolean(plan?.[0]?.payment_due_at);
  const pix = Boolean(plan?.[0]?.paid_until);
  // Na tolerância (ou com o ano do Pix no fim) nada mudou para a equipe: só quem administra vê.
  const showNotice = notice !== null && !((overdue || pix) && plan?.[0]?.status === "ativa" && role !== "owner" && role !== "admin");
  return (
    <OrgBarView
      orgId={orgId}
      name={data.name}
      seeValues={canSeeValues(member)}
      notice={
        showNotice
          ? {
              ...notice,
              href: canSubscribe ? `/painel/${orgId}/assinar` : "/painel/conta",
              action: !canSubscribe ? "Ver o plano" : overdue ? "Acertar" : pix ? "Renovar" : "Assinar",
            }
          : null
      }
    />
  );
}
