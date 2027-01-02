import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ArticleBody } from "@/components/blog/article-body";
import { BlogShell } from "@/components/blog/blog-shell";
import { Container, EmptyState, Loading, Trail } from "@/components/page-shell";
import { ui } from "@/components/ui";
import { articleDay, articleJsonLd, coverUrl, updatedDay } from "@/lib/blog/article-data";
import { articlePath, fileRoute, imageRoute } from "@/lib/blog/paths";
import { readArticle } from "@/lib/blog/read";
import { BRAND } from "@/lib/brand";
import { canonical } from "@/lib/canonical";
import { TRIAL_DAYS } from "@/lib/plans";
import { signupHref } from "@/lib/signup-origin";
import { siteUrl } from "@/lib/site-url";

type Props = { params: Promise<{ slug: string }> };

const CLOSED = { index: false, follow: false };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  await connection();
  const found = await readArticle(slug);
  const post = found.ok ? found.post : null;
  if (!post) return { title: "Artigo", robots: CLOSED };
  const image = coverUrl(siteUrl, post);
  return {
    title: post.title,
    description: post.summary,
    robots: post.search_allowed ? { index: true, follow: true } : CLOSED,
    ...canonical(articlePath(post.slug)),
    openGraph: {
      type: "article",
      title: post.title,
      description: post.summary,
      siteName: BRAND,
      locale: "pt_BR",
      publishedTime: post.published_at!,
      modifiedTime: post.updated_at,
      authors: [post.author],
      ...(image ? { images: [image] } : {}),
    },
  };
}

async function ArticleView({ params }: Props) {
  const { slug } = await params;
  await connection();
  const found = await readArticle(slug);
  if (!found.ok) return <EmptyState title="O artigo não abriu agora">Espere um minuto e atualize a página.</EmptyState>;
  const post = found.post;
  // O status 404 sai do proxy; aqui é a conferência de quem chegou depois dele.
  if (!post) notFound();
  const updated = updatedDay(post);

  return (
    <>
      <Trail items={[{ label: "Blog", href: "/blog" }, { label: post.title }]} />
      <article className="mt-5 rounded-2xl border border-tinta/10 bg-white px-5 py-7 sm:px-10 sm:py-10">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: articleJsonLd(siteUrl, post) }} />
        <header>
          <h1 className={`${ui.h1} break-words`}>{post.title}</h1>
          <p className="mt-4 text-lg break-words text-tinta-suave">{post.summary}</p>
          <p className="mt-4 font-mono text-[12px] leading-relaxed text-tinta-suave">
            Por {post.author}
            {post.reviewed_by && <> · Revisado por {post.reviewed_by}</>}
            <br />
            Publicado em <time dateTime={post.published_at!}>{articleDay(post.published_at!)}</time>
            {updated && (
              <>
                {" "}
                · Atualizado em <time dateTime={post.updated_at}>{updated}</time>
              </>
            )}
          </p>
        </header>
        {post.cover_path && (
          <figure className="mt-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageRoute(post.slug, post.cover_path)} alt={post.cover_caption ?? ""} decoding="async" className="max-h-[28rem] w-full rounded-xl object-cover" />
            {post.cover_caption && <figcaption className="mt-2 text-sm text-tinta-suave">{post.cover_caption}</figcaption>}
          </figure>
        )}
        <div className="mt-8">
          <ArticleBody slug={post.slug} source={post.body} />
        </div>
        {post.file_path && post.file_name && (
          <div className="mt-10 rounded-2xl border border-tinta/10 bg-papel p-5">
            <a href={fileRoute(post.slug)} className={`${ui.buttonPrimary} min-h-12 w-full sm:w-auto`}>
              Baixar {post.file_path.endsWith(".pdf") ? "o PDF" : "a planilha"}
            </a>
            <p className="mt-2 text-sm break-words text-tinta-suave">{post.file_name} · sem cadastro</p>
          </div>
        )}
      </article>
      <aside className="mt-8 rounded-2xl border border-tinta/10 bg-white p-6 text-center">
        <p className="font-display text-2xl font-semibold">Prove antes de cortar</p>
        <p className="mx-auto mt-2 max-w-md text-tinta-suave">
          Molde, prova em 3D e encaixe no navegador, com a Sartelia. Teste {TRIAL_DAYS} dias, sem cartão.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          <Link href={signupHref()} className={ui.buttonAccent}>
            Testar grátis
          </Link>
          <Link href="/experimentar" prefetch={false} className={ui.buttonSecondary}>
            Experimentar sem cadastro
          </Link>
        </div>
      </aside>
    </>
  );
}

export default function ArticlePage({ params }: Props) {
  return (
    <BlogShell>
      <Container>
        <Suspense fallback={<Loading />}>
          <ArticleView params={params} />
        </Suspense>
      </Container>
    </BlogShell>
  );
}
