import { readOwnerDay } from "@/lib/owner-day-read";
import { ownerDayView } from "@/lib/owner-day-view";
import { effectivePlan, planAllows } from "@/lib/plans";
import { createClient } from "@/lib/supabase/server";
import { OwnerDayList } from "./owner-day-list";

/**
 * A lista "Hoje" (Fase 20.2). Só para dono e admin, que têm todos os acessos por padrão (`member-access.ts`);
 * quem chama já leu o papel. Fica no próprio Suspense: os módulos não esperam estas leituras.
 */
export async function OwnerDaySection({ orgId, role }: { orgId: string; role: "owner" | "admin" }) {
  const supabase = await createClient();
  // O plano sai daqui, e não de `getOrgPlan`, que devolve Grátis também quando a leitura falha.
  const [planRes, productRes] = await Promise.all([
    supabase.rpc("org_plan_status", { p_org_id: orgId }),
    supabase.from("products").select("id").eq("org_id", orgId).limit(1),
  ]);
  if (planRes.error) console.error("[dia do dono] plano:", planRes.error.code || "sem código");
  const plan = effectivePlan(planRes.data?.[0] ?? null);
  const day = await readOwnerDay(supabase, orgId, { role, access: {} }, plan);
  if (planRes.error) day.failed.push("a produção e as facções");
  const view = ownerDayView(day, Boolean(productRes.error) || (productRes.data ?? []).length > 0);
  return <OwnerDayList view={view} newOrderHref={planAllows(plan, "producao") ? `/painel/${orgId}/producao#nova-op` : null} />;
}
