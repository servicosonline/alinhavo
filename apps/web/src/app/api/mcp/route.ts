import { connectorDeps } from "@/lib/connector/config";
import { handleConnector } from "@/lib/connector/server";
import { getOrigin } from "@/lib/origin";

export const maxDuration = 60;

/** O conector de IA (MCP). O login é o token que a pessoa deu à IA; quem confere é `handleConnector` e o banco. */
async function handle(request: Request): Promise<Response> {
  const deps = connectorDeps(await getOrigin());
  if (!deps) return Response.json({ error: "O conector ainda não está disponível." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  return handleConnector(request, deps);
}

export { handle as DELETE, handle as GET, handle as POST };
