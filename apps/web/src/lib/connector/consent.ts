/**
 * A permissão que a pessoa dá a uma IA: a lista e a versão vêm do banco (`ai_permission`), e o aceite fica lá.
 * O Supabase não mostra a tela a quem já permitiu, então a permissão dada com uma lista antiga é desfeita antes.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { dbErrorMessage } from "../db-error";
import type { Database } from "../supabase/database.types";
import { safeReturnUrl } from "./info";

type Db = SupabaseClient<Database>;
export type AiPermission = { version: number; can_see: string[]; cannot: string[] };
type Ask = { appId: string; appName: string; redirectUri: string; permission: AiPermission; renewed: boolean };
export type Opened = { ask: Ask } | { goTo: string } | { error: string };

export const EXPIRED = "Este pedido venceu ou já foi respondido. Volte à sua IA e conecte de novo.";
const UNAVAILABLE = "Não conseguimos abrir a permissão agora. Nada foi permitido. Atualize a página em alguns minutos.";
const UNSAFE = "O endereço de volta deste aplicativo não é seguro. Nada foi permitido.";

const log = (what: string, error: { code?: string; status?: number } | null) => console.error(`[conector] ${what}:`, error?.code ?? error?.status);

/** Abre o pedido. A ordem importa: ler os detalhes já devolve o acesso a quem tem uma permissão viva no Supabase. */
export async function openConsent(db: Db, authorizationId: string): Promise<Opened> {
  const [list, old] = await Promise.all([db.rpc("ai_permission").maybeSingle(), db.rpc("my_outdated_ai_apps")]);
  if (list.error || !list.data || old.error) {
    log("lista da permissão não lida", list.error ?? old.error);
    return { error: UNAVAILABLE };
  }
  for (const { client_id: clientId } of old.data.filter((a) => a.live)) {
    const { error } = await db.auth.oauth.revokeGrant({ clientId });
    // 404 = já estava desfeita.
    if (error && error.status !== 404) {
      log("permissão antiga não desfeita", error);
      return { error: UNAVAILABLE };
    }
  }

  const { data, error } = await db.auth.oauth.getAuthorizationDetails(authorizationId);
  if (error || !data) {
    log("pedido de permissão não lido", error);
    return { error: EXPIRED };
  }
  if (!("authorization_id" in data)) {
    // A pessoa já tinha permitido este aplicativo, com a lista de agora.
    const goTo = safeReturnUrl(data.redirect_url);
    return goTo ? { goTo } : { error: UNSAFE };
  }
  const { id, name } = data.client;
  return { ask: { appId: id, appName: name, redirectUri: data.redirect_uri, permission: list.data, renewed: old.data.some((a) => a.client_id === id) } };
}

/** Responde o pedido. Permitir grava primeiro o aceite da lista que a pessoa leu: sem ele, nada é permitido. */
export async function answerAuthorization(db: Db, authorizationId: string, allow: boolean, version: number): Promise<{ goTo: string } | { error: string }> {
  const { oauth } = db.auth;
  const options = { skipBrowserRedirect: true };
  if (allow) {
    // O aplicativo vem do pedido no Supabase, nunca do formulário.
    const details = await oauth.getAuthorizationDetails(authorizationId);
    if (details.error || !details.data || !("authorization_id" in details.data)) {
      log("pedido de permissão não lido", details.error);
      return { error: EXPIRED };
    }
    const { error } = await db.rpc("accept_ai_permission", { p_client_id: details.data.client.id, p_version: version });
    if (error) {
      log("aceite não gravado", error);
      return { error: dbErrorMessage(error, { noPermission: UNAVAILABLE, fallback: UNAVAILABLE }) };
    }
  }
  const { data, error } = allow ? await oauth.approveAuthorization(authorizationId, options) : await oauth.denyAuthorization(authorizationId, options);
  if (error) {
    log("permissão não gravada", error);
    return { error: EXPIRED };
  }
  const goTo = data ? safeReturnUrl(data.redirect_url) : null;
  return goTo ? { goTo } : { error: EXPIRED };
}
