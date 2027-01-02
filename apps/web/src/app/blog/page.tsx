import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { BlogShell } from "@/components/blog/blog-shell";
import { Container, EmptyState, Loading, PageHeader } from "@/components/page-shell";
import { ui } from "@/components/ui";
import { articleDay } from "@/lib/blog/article-data";
import { articlePath, imageRoute } from "@/lib/blog/paths";
import { readListed } from "@/lib/blog/read";
import { BRAND } from "@/lib/brand";
import { canonical } from "@/lib/canonical";

const descricao = "Artigos práticos para quem trabalha em confecção: custo, ficha técnica, molde, corte e produção.";

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const posts = await readListed();
  return {
    title: "Blog",
    description: descricao,
    // Só entra no buscador quando há ao menos um artigo liberado.
    robots: posts?.length ? { index: true, follow: true } : { index: false, follow: false },
    ...canonical("/blog"),
    openGraph: { title: `Blog · ${BRAND}`, description: descricao, siteName: BRAND, locale: "pt_BR", type: "website" },
  };
}

async function ArticleList() {
  await connection();
  const posts = await readListed();
  if (!posts) return <EmptyState title="O blog não abriu agora">Espere um minuto e atualize a página.</EmptyState>;
  if (!posts.length) return <EmptyState title="Os primeiros artigos estão a caminho">Volte daqui a pouco.</EmptyState>;
  return (
    <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
      {posts.map((post) => (
        <li key={post.slug}>
          {/* Sem busca antecipada: cada uma seria uma consulta ao banco, no celular de quem só está rolando. */}
          <Link href={articlePath(post.slug)} prefetch={false} className={`${ui.card} group block h-full overflow-hidden transition hover:border-tinta/30`}>
            {post.cover_path && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imageRoute(post.slug, post.cover_path)} alt="" loading="lazy" decoding="async" className="-mx-6 -mt-6 mb-5 aspect-[16/9] w-[calc(100%+3rem)] max-w-none object-cover" />
            )}
            <h2 className={`${ui.h2} break-words group-hover:underline group-hover:underline-offset-4`}>{post.title}</h2>
            <p className="mt-2 break-words text-tinta-suave">{post.summary}</p>
            <p className="mt-3 font-mono text-[12px] text-tinta-suave">
              {post.author} · {articleDay(post.published_at!)}
              {/* A legenda diz, por exemplo, que a imagem foi feita por IA: acompanha a capa onde ela aparecer. */}
              {post.cover_path && post.cover_caption && <span className="block">Capa: {post.cover_caption}</span>}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function BlogPage() {
  return (
    <BlogShell>
      <Container>
        <PageHeader eyebrow="Blog" title="Para quem faz roupa" description={descricao} />
        <div className="mt-8">
          <Suspense fallback={<Loading />}>
            <ArticleList />
          </Suspense>
        </div>
      </Container>
    </BlogShell>
  );
}
