import { getCurrentUser } from "@/lib/auth";
import { IMAGE_PATH } from "@/lib/blog/paths";
import { createClient } from "@/lib/supabase/server";

/**
 * A imagem de um artigo para o dono e o suporte, também em rascunho: baixada com a sessão da própria pessoa, nunca
 * com o cliente de visitante. O proxy.ts não passa por endereço de imagem, então quem confere é aqui e o Storage.
 */
const TYPES: Record<string, string> = { webp: "image/webp", jpg: "image/jpeg", png: "image/png" };
const notFound = () => new Response("Imagem não encontrada.", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; nome: string }> }) {
  const { id, nome } = await params;
  const path = `${id}/${nome}`;
  if (!IMAGE_PATH.test(path) || !(await getCurrentUser())) return notFound();
  const supabase = await createClient();
  const { data: role } = await supabase.rpc("my_platform_role");
  if (role !== "dono" && role !== "suporte") return notFound();
  const { data, error } = await supabase.storage.from("blog-imagens").download(path);
  if (error || !data) return notFound();
  return new Response(data.stream(), {
    headers: {
      "Content-Type": TYPES[path.slice(path.lastIndexOf(".") + 1)]!,
      // A prévia redesenha a cada letra; o nome do arquivo nunca é reaproveitado.
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
