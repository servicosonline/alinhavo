import type { NextRequest } from "next/server";
import { blogProxy, isBlogPath } from "@/lib/blog/proxy";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  // O blog é público e não usa sessão: ali o proxy só decide o status e o cabeçalho dos buscadores.
  return isBlogPath(request.nextUrl.pathname) ? blogProxy(request) : updateSession(request);
}

export const config = {
  // Tudo menos arquivos estáticos, imagens e o que autentica sem sessão: a API pública (chave
  // de API) e o conector de IA (token da pessoa).
  matcher: ["/((?!api/v1/|api/mcp$|\\.well-known/|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
