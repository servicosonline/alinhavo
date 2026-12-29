"use server";

import { getCurrentUser } from "@/lib/auth";
import { connectorReady } from "@/lib/connector/config";
import { safeReturnUrl } from "@/lib/connector/info";
import { createClient } from "@/lib/supabase/server";

export type ConsentState = { error?: string; goTo?: string } | undefined;

const EXPIRED = "Este pedido venceu ou já foi respondido. Volte à sua IA e conecte de novo.";

/** Permitir ou cancelar o acesso do aplicativo. O Supabase confere que o pedido é desta pessoa. */
export async function answerConsent(authorizationId: string, _prev: ConsentState, formData: FormData): Promise<ConsentState> {
  if (!(await getCurrentUser())) return { error: "Entre de novo para continuar." };
  if (!connectorReady()) return { error: "O conector ainda não está disponível." };
  const decision = formData.get("decisao");
  if (decision !== "permitir" && decision !== "cancelar") return { error: "Escolha permitir ou cancelar." };
  const { oauth } = (await createClient()).auth;
  const options = { skipBrowserRedirect: true };
  const { data, error } = decision === "permitir" ? await oauth.approveAuthorization(authorizationId, options) : await oauth.denyAuthorization(authorizationId, options);
  if (error) {
    console.error("[conector] permissão não gravada:", error.code ?? error.status);
    return { error: EXPIRED };
  }
  const goTo = data ? safeReturnUrl(data.redirect_url) : null;
  return goTo ? { goTo } : { error: EXPIRED };
}
