import { connection } from "next/server";
import { connectorReady } from "@/lib/connector/config";
import { resourceMetadata } from "@/lib/connector/info";
import { getOrigin } from "@/lib/origin";
import { getSupabaseConfig } from "@/lib/supabase/config";

/** Público: diz à IA onde a pessoa autoriza o conector (RFC 9728). */
export async function GET(): Promise<Response> {
  // O endereço depende do pedido: nunca pronto no build.
  await connection();
  const config = getSupabaseConfig();
  if (!config || !connectorReady()) return Response.json({ error: "O conector ainda não está disponível." }, { status: 404 });
  return Response.json(resourceMetadata(await getOrigin(), config.url), { headers: { "Access-Control-Allow-Origin": "*" } });
}
