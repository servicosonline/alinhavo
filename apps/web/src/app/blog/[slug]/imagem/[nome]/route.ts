import { connection } from "next/server";
import { fileError, sendBlogFile } from "@/lib/blog/files";
import { articleImages } from "@/lib/blog/markdown";
import { imageRoute } from "@/lib/blog/paths";
import { readArticle } from "@/lib/blog/read";

/** A capa ou uma imagem citada no texto. O nome pedido só escolhe entre as que o artigo usa. */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string; nome: string }> }) {
  await connection();
  const { slug, nome } = await params;
  const found = await readArticle(slug);
  if (!found.ok) return fileError(503);
  const post = found.post;
  if (!post) return fileError(404);
  const path = [post.cover_path, ...articleImages(post.body)].find((p) => p && imageRoute(slug, p) === `/blog/${slug}/imagem/${nome}`);
  return path ? sendBlogFile("blog-imagens", path) : fileError(404);
}
