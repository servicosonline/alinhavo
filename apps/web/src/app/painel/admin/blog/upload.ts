/**
 * O envio direto do navegador ao Storage, com a sessão da pessoa (uma Server Action não aceita 5 MB). Quem pode
 * enviar é a regra do banco: só o dono, na pasta de um artigo que existe. Cada envio é um arquivo novo.
 */
import { checkAttachment } from "@/lib/blog/editor";
import { shrinkImage } from "@/lib/shrink-image";
import { getBrowserClient } from "@/lib/supabase/client";

const FAILED = "Não deu para enviar. Confira a internet e se você continua com a sessão aberta, e tente de novo.";

async function put(bucket: "blog-imagens" | "blog-arquivos", path: string, body: Blob, contentType: string): Promise<boolean> {
  const client = getBrowserClient();
  if (!client) return false;
  try {
    // Cache curto: tirar o artigo do ar precisa fechar logo.
    const { error } = await client.storage.from(bucket).upload(path, body, { contentType, cacheControl: "60", upsert: false });
    return !error;
  } catch {
    return false;
  }
}

export async function uploadImage(postId: string, file: File): Promise<{ path: string } | { error: string }> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return { error: "Escolha uma imagem JPG, PNG ou WebP." };
  let small: Awaited<ReturnType<typeof shrinkImage>>;
  try {
    small = await shrinkImage(file);
  } catch {
    return { error: "Não foi possível preparar essa imagem. Tente outra, menor." };
  }
  const path = `${postId}/${crypto.randomUUID()}.${small.ext}`;
  return (await put("blog-imagens", path, small.blob, small.blob.type)) ? { path } : { error: FAILED };
}

export async function uploadAttachment(postId: string, file: File): Promise<{ path: string; name: string } | { error: string }> {
  const checked = checkAttachment(file);
  if ("error" in checked) return checked;
  const path = `${postId}/${crypto.randomUUID()}.${checked.ext}`;
  return (await put("blog-arquivos", path, file, checked.contentType)) ? { path, name: checked.name } : { error: FAILED };
}
