import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DxfImportStudio } from "@/components/import/dxf-import-studio";
import { Loading, NotConfigured, PageHeader } from "@/components/page-shell";
import { PlanLock } from "@/components/plan-lock";
import { ui } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { isUuid } from "@/lib/ids";
import { canEditPatterns, getMember, getOrgPlan } from "@/lib/org-access";
import { planAllows } from "@/lib/plans";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { noAccessText } from "@/lib/member-access";

type Params = PageProps<"/painel/[orgId]/moldes/importar">["params"];

export default function ImportPage({ params }: PageProps<"/painel/[orgId]/moldes/importar">) {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading label="Abrindo a importação…" />}>
      <Import params={params} />
    </Suspense>
  );
}

/** Importar DXF no painel: o arquivo do outro CAD vira um molde novo (versão 1, origem importação). */
async function Import({ params }: { params: Params }) {
  const { orgId } = await params;
  if (!isUuid(orgId)) notFound();
  const back = `/painel/${orgId}/moldes`;
  const user = await requireUser(`${back}/importar`);
  const supabase = await createClient();
  const [member, plan] = await Promise.all([getMember(supabase, orgId, user.id), getOrgPlan(supabase, orgId)]);
  if (!member) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        trail={[{ label: "Moldes", href: back }, { label: "Importar DXF" }]}
        title="Importar DXF"
        description="Traga um molde do Audaces, do Lectra ou de outro CAD em DXF-AAMA. O arquivo é lido no seu navegador; só o molde pronto vai para o servidor."
      />
      {!planAllows(plan, "importar") ? (
        <PlanLock feature="importar" />
      ) : canEditPatterns(member) ? (
        <DxfImportStudio mode={{ kind: "panel", orgId }} />
      ) : (
        <p className={ui.error} role="alert">
          {noAccessText("moldes")}
        </p>
      )}
    </div>
  );
}
