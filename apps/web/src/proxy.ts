import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Tudo menos arquivos estáticos, imagens e o que autentica sem sessão: a API pública (chave
  // de API) e o conector de IA (token da pessoa).
  matcher: ["/((?!api/v1/|api/mcp$|\\.well-known/|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
