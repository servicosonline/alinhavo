import { cleanName } from "./account";
import { AVATAR_MAX_BYTES, AVATAR_SIZE } from "./avatar-crop";

/** Marca no login (user_metadata) de que o nome e a foto já vieram uma vez: o que a pessoa tirar não volta sozinho. */
export const GOOGLE_PROFILE_MARK = "sartelia_perfil_google";

type Identity = { provider: string; identity_data?: Record<string, unknown> | null };

const text = (v: unknown) => (typeof v === "string" ? v : "");

/** O nome chega inteiro do Google: a primeira palavra é o nome, o resto é o sobrenome. A pessoa corrige em Minha conta. */
export function splitName(full: string): { first: string | null; last: string | null } {
  const [first = "", ...rest] = full.trim().split(/\s+/);
  const f = cleanName(first, 60);
  const l = cleanName(rest.join(" "), 80);
  return { first: f.ok ? f.value : null, last: l.ok ? l.value : null };
}

/** A foto no tamanho do perfil. Só dos servidores de imagem do Google: o servidor vai buscar este endereço. */
export function googlePhotoUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.port || url.username || !/^lh\d+\.googleusercontent\.com$/.test(url.hostname)) return null;
  url.pathname = url.pathname.replace(/=[^/=]*$/, "") + `=s${AVATAR_SIZE}-c`;
  url.search = "";
  return url.href;
}

/** Nome e foto da identidade do Google; `null` para quem nunca entrou com ele. */
export function googleProfile(identities: Identity[] | null | undefined) {
  const data = identities?.find((i) => i.provider === "google")?.identity_data;
  if (!data) return null;
  return { ...splitName(text(data.full_name) || text(data.name)), photo: googlePhotoUrl(text(data.avatar_url) || text(data.picture)) };
}

/** O formato pelos primeiros bytes, sem confiar no que o servidor diz. */
export function imageType(b: Uint8Array): { ext: "jpg" | "png" | "webp"; mime: string } | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", mime: "image/jpeg" };
  if (b[0] === 0x89 && ascii(1, 4) === "PNG") return { ext: "png", mime: "image/png" };
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { ext: "webp", mime: "image/webp" };
  return null;
}

/** Busca a foto com prazo curto: ela nunca pode segurar o login. */
export async function fetchGooglePhoto(url: string, get: typeof fetch = fetch): Promise<{ bytes: Uint8Array; ext: string; mime: string } | null> {
  try {
    const res = await get(url, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(4000) });
    if (!res.ok || Number(res.headers.get("content-length") ?? 0) > AVATAR_MAX_BYTES) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    const type = bytes.length <= AVATAR_MAX_BYTES ? imageType(bytes) : null;
    return type && { bytes, ...type };
  } catch {
    return null;
  }
}
