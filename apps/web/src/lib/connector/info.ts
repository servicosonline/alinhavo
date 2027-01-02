/** O conector de IA ("na sua IA"): o que é igual em toda parte. Puro. Fase 19, docs/24-plano-conector-ia.md. */

/** O nome do produto nos textos do conector: um lugar só. */
export const CONNECTOR_PRODUCT = "Sartelia";
export const CONNECTOR_PATH = "/api/mcp";
export const METADATA_PATH = `/.well-known/oauth-protected-resource${CONNECTOR_PATH}`;

export const connectorUrl = (origin: string) => `${origin}${CONNECTOR_PATH}`;

/** O código de um aplicativo no Supabase é um UUID. Outra coisa (uma senha colada por engano) não vai para a tela. */
export function readClientId(raw: string | undefined): string | null {
  const id = raw?.trim().toLowerCase() ?? "";
  return /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(id) ? id : null;
}

/** Diz à IA onde a pessoa autoriza. `resource` precisa ser igual ao endereço que ela cola. */
export function resourceMetadata(origin: string, supabaseUrl: string) {
  return {
    resource: connectorUrl(origin),
    authorization_servers: [`${supabaseUrl}/auth/v1`],
    bearer_methods_supported: ["header"],
    scopes_supported: ["email"],
    resource_name: CONNECTOR_PRODUCT,
  };
}

/** O 401 que faz a IA abrir a tela de permissão. */
export function challenge(origin: string, invalidToken: boolean): string {
  return `Bearer ${invalidToken ? 'error="invalid_token", ' : ""}resource_metadata="${origin}${METADATA_PATH}"`;
}

/** O código do banco (`private.ai_connector`) para a permissão dada com uma lista antiga. */
export const OUTDATED = "IA001";

/** O que a IA diz à pessoa. Desligar corta a sessão da IA, e é isso que a faz pedir a permissão de novo. */
export const outdatedText = (origin: string) =>
  `A lista do que a IA pode consultar na ${CONNECTOR_PRODUCT} mudou, e a pessoa precisa autorizar de novo. Nada foi consultado. Diga a ela para: 1) abrir ${origin}/painel/conta e, em "Aplicativos de IA ligados", clicar em Desligar; 2) conectar a ${CONNECTOR_PRODUCT} de novo aqui na IA; 3) ler a lista e clicar em Permitir. Não tente de novo antes disso.`;

/** Para onde a pessoa volta depois de permitir: o domínio, ou o próprio computador. */
export function returnPlace(redirectUri: string): string {
  try {
    const url = new URL(redirectUri);
    if (["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return "um programa neste computador";
    return url.protocol === "https:" || url.protocol === "http:" ? url.host : `o aplicativo ${url.protocol.replace(":", "")}`;
  } catch {
    return "um endereço desconhecido";
  }
}

/** O endereço que o Supabase devolveu, sem nada que rode código na nossa página. */
export function safeReturnUrl(url: string): string | null {
  try {
    return /^(javascript|data|vbscript|blob|file|about):$/i.test(new URL(url).protocol) ? null : url;
  } catch {
    return null;
  }
}
