/**
 * Entrega, pelo endereço do próprio site, um arquivo de um artigo no ar. O caminho no Storage sai sempre do banco,
 * nunca do endereço pedido. Sempre fora dos buscadores e sem cache: tirar o artigo do ar fecha na hora.
 */
import { blogClient } from "./client";
import { NOINDEX } from "./proxy";

const TYPES: Record<string, string> = {
  webp: "image/webp",
  jpg: "image/jpeg",
  png: "image/png",
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

const HEADERS = { "X-Robots-Tag": NOINDEX, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

export const fileError = (status: 404 | 503) =>
  new Response(status === 404 ? "Arquivo não encontrado." : "Não foi possível baixar agora. Tente de novo em um minuto.", {
    status,
    headers: { ...HEADERS, "Content-Type": "text/plain; charset=utf-8" },
  });

/** `downloadName`: baixa com esse nome (a trava do banco só deixa letra, número, espaço, ponto, `_` e hífen). */
export async function sendBlogFile(bucket: "blog-imagens" | "blog-arquivos", path: string, downloadName?: string): Promise<Response> {
  const client = blogClient();
  if (!client) return fileError(503);
  const { data, error } = await client.storage.from(bucket).download(path);
  if (error || !data) {
    console.error(`[blog] o Storage não entregou de ${bucket}: ${error?.message ?? "sem conteúdo"}`);
    return fileError(503);
  }
  // Em fluxo: a Vercel recusa resposta inteira acima de 4,5 MB, e o arquivo pode ter 5 MB.
  return new Response(data.stream(), {
    headers: {
      ...HEADERS,
      "Content-Type": TYPES[path.slice(path.lastIndexOf(".") + 1)] ?? "application/octet-stream",
      "Content-Length": String(data.size),
      ...(downloadName ? { "Content-Disposition": `attachment; filename="${downloadName}"` } : {}),
    },
  });
}
