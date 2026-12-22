import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Loading, NotConfigured, PageHeader } from "@/components/page-shell";
import { ScanStudio } from "@/components/scan/scan-studio";
import { ui } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { isUuid } from "@/lib/ids";
import { canEditPatterns, getMember, getOrgPlan } from "@/lib/org-access";
import { planAllows } from "@/lib/plans";
import { PlanLock } from "@/components/plan-lock";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { noAccessText } from "@/lib/member-access";

type Params = PageProps<"/painel/[orgId]/moldes/scan">["params"];

export default function ScanPage({ params }: PageProps<"/painel/[orgId]/moldes/scan">) {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading label="Abrindo o Scan…" />}>
      <Scan params={params} />
    </Suspense>
  );
}

/** Scan no painel: o molde de papel fotografado vira um molde novo (versão 1, origem scan). */
async function Scan({ params }: { params: Params }) {
  const { orgId } = await params;
  if (!isUuid(orgId)) notFound();
  const back = `/painel/${orgId}/moldes`;
  const user = await requireUser(`${back}/scan`);
  const supabase = await createClient();
  const [member, plan] = await Promise.all([getMember(supabase, orgId, user.id), getOrgPlan(supabase, orgId)]);
  if (!member) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        trail={[{ label: "Moldes", href: back }, { label: "Scan" }]}
        title="Escanear molde de papel"
        description="Fotografe o molde ao lado da folha de marcadores. A foto é lida no seu navegador; só o molde pronto vai para o servidor."
      />
      {!planAllows(plan, "scan") ? (
        <PlanLock feature="scan" />
      ) : canEditPatterns(member) ? (
        <ScanStudio mode={{ kind: "panel", orgId }} />
      ) : (
        <p className={ui.error} role="alert">
          {noAccessText("moldes")}
        </p>
      )}
    </div>
  );
}
