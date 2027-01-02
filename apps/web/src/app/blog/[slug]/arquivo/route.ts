import { connection } from "next/server";
import { fileError, sendBlogFile } from "@/lib/blog/files";
import { readArticle } from "@/lib/blog/read";

/** O arquivo para baixar, sem cadastro. */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const found = await readArticle((await params).slug);
  if (!found.ok) return fileError(503);
  const { file_path, file_name } = found.post ?? {};
  if (!file_path || !file_name) return fileError(404);
  return sendBlogFile("blog-arquivos", file_path, file_name);
}
