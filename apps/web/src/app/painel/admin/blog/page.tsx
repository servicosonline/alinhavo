import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, Loading, NotConfigured, PageHeader } from "@/components/page-shell";
import { ui } from "@/components/ui";
import { requirePlatform } from "@/lib/admin-server";
import { KEYS, situation } from "@/lib/blog/editor";
import { getSupabaseConfig } from "@/lib/supabase/config";

export const metadata: Metadata = { title: "Blog · Superadmin" };

export default function AdminBlogPage() {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading label="Carregando os artigos…" />}>
      <Articles />
    </Suspense>
  );
}

async function Articles() {
  const { supabase, role } = await requirePlatform("/painel/admin/blog");
  const { data, error } = await supabase.rpc("platform_blog_posts");
  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Superadmin"
        title="Blog"
        description="Os artigos do blog público. Cada um começa como rascunho, que ninguém de fora vê."
        actions={
          role === "dono" ? (
            <Link href="/painel/admin/blog/novo" className={ui.buttonAccent}>
              Novo artigo
            </Link>
          ) : undefined
        }
      />
      {error ? (
        <p className={ui.error} role="alert">
          Não foi possível ler os artigos agora. Atualize a página em um minuto.
        </p>
      ) : !data?.length ? (
        <EmptyState character="tesourinha" title="Nenhum artigo ainda" />
      ) : (
        <ul className={ui.list}>
          {data.map((post) => (
            <li key={post.id}>
              <Link href={`/painel/admin/blog/${post.id}`} className={`${ui.row} flex-wrap`}>
                <span className="min-w-0 flex-1 basis-60">
                  <span className="block font-medium break-words">{post.title}</span>
                  <span className="block font-mono text-[12px] break-all text-tinta-suave">/blog/{post.slug}</span>
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <span className={post.published ? ui.tagAlert : ui.tag}>{situation(post)}</span>
                  {KEYS.map((k) => (
                    <span key={k.key} className={`${ui.tag} ${k.on(post) ? "border-tinta bg-tinta !text-papel" : "opacity-60"}`}>
                      {k.label}: {k.on(post) ? "sim" : "não"}
                    </span>
                  ))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
