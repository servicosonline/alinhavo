import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Loading, NotConfigured, PageHeader } from "@/components/page-shell";
import { requirePlatform } from "@/lib/admin-server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { NewArticleForm } from "./new-article-form";

export const metadata: Metadata = { title: "Novo artigo · Superadmin" };

export default function NewArticlePage() {
  if (!getSupabaseConfig()) return <NotConfigured />;
  return (
    <Suspense fallback={<Loading />}>
      <NewArticle />
    </Suspense>
  );
}

async function NewArticle() {
  const { role } = await requirePlatform("/painel/admin/blog/novo");
  if (role !== "dono") notFound();
  return (
    <div className="max-w-xl space-y-8">
      <PageHeader eyebrow="Superadmin · Blog" title="Novo artigo" description="Comece pelo título. Nada aparece para ninguém antes de você publicar." />
      <NewArticleForm />
    </div>
  );
}
