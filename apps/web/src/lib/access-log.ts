import type { NextRequest, NextResponse } from "next/server";

/**
 * Registro de acesso exigido pelo Marco Civil (art. 15): conta, IP e hora, guardados 6 meses em `access_log`.
 * O cookie só evita perguntar ao banco a cada página: vale 1 hora e para o mesmo IP.
 */
export const ACCESS_COOKIE = "alv_acesso";
const ONE_HOUR = 60 * 60;

/** O IP de quem pede. Na Vercel, ela mesma escreve estes cabeçalhos; o que o navegador mandar é trocado. */
export function clientIp(headers: Headers): string | null {
  const ip = (headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",")[0] ?? "").trim();
  return /^[0-9a-f.:]{3,45}$/i.test(ip) ? ip : null;
}

type Rpc = (ip: string) => PromiseLike<{ error: { code?: string } | null }>;

/** Nunca derruba a página: se o banco falhar, tenta de novo na próxima. */
export async function recordAccess(request: NextRequest, response: NextResponse, rpc: Rpc): Promise<void> {
  const ip = clientIp(request.headers);
  if (!ip || request.cookies.get(ACCESS_COOKIE)?.value === ip) return;
  try {
    const { error } = await rpc(ip);
    if (error) return console.error("[acesso] não registrado:", error.code);
    response.cookies.set(ACCESS_COOKIE, ip, { httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", path: "/painel", maxAge: ONE_HOUR });
  } catch {
    console.error("[acesso] não registrado: sem resposta");
  }
}
