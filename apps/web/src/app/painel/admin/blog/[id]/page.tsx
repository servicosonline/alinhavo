import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Loading, NotConfigured, PageHeader, Trail } from "@/components/page-shell";
import { ui } from "@/components/ui";
import { requirePlatform } from "@/lib/admin-server";
import { getCurrentUser } from "@/lib/auth";
import { formFrom, KEYS, situation } from "@/lib/blog/editor";
import { isUuid } from "@/lib/ids";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { ArticleEditor } from "../article-editor";
import { ArticlePreview } from "../article-preview";

export const metadata: Metadata = { title: "Artigo · Superadmin" };

type Props = { params: Promise<{ id: string }> };

export default function ArticleAdminPage({ params }: Props) {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading label="Abrindo o artigo…" />}>
      <ArticleAdmin params={params} />
    </Suspense>
  );
}

async function ArticleAdmin({ params }: Props) {
  const { id } = await params;
  const { supabase, role } = await requirePlatform(`/painel/admin/blog/${id}`);
  if (!isUuid(id)) notFound();
  const { data, error } = await supabase.rpc("platform_blog_post", { p_id: id });
  if (error)
    return (
      <p className={ui.error} role="alert">
        Não foi possível abrir o artigo agora. Atualize a página em um minuto.
      </p>
    );
  const post = data?.[0];
  if (!post) notFound();
  const user = await getCurrentUser();

  return (
    <div className="space-y-6">
      <Trail items={[{ label: "Blog", href: "/painel/admin/blog" }, { label: post.title }]} />
      <PageHeader eyebrow="Superadmin · Blog" title={post.title} />
      {role === "dono" && user ? (
        <ArticleEditor key={post.id} userId={user.id} post={post} />
      ) : (
        <div className="space-y-4">
          <p className={ui.success}>
            Só o dono da plataforma edita. Situação: {situation(post)} · {KEYS.map((k) => `${k.label}: ${k.on(post) ? "sim" : "não"}`).join(" · ")}
          </p>
          <div className="max-w-3xl">
            <ArticlePreview id={post.id} form={formFrom(post)} />
          </div>
        </div>
      )}
    </div>
  );
}
