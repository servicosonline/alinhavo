"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ui } from "@/components/ui";
import { useHydrated } from "@/components/use-hydrated";
import { LIMITS, slugFromTitle, typedSlug } from "@/lib/blog/editor";
import { createArticle } from "../actions";

export function NewArticleForm() {
  const router = useRouter();
  const ready = useHydrated();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [byHand, setByHand] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const result = await createArticle(title, slugFromTitle(slug));
      if ("error" in result) setError(result.error);
      else {
        // A tela fica guardada escondida (cacheComponents): volta limpa na próxima vez.
        setTitle("");
        setSlug("");
        setByHand(false);
        router.push(`/painel/admin/blog/${result.id}`);
      }
    } catch {
      setError("Não deu para criar. Confira a internet e se a sessão continua aberta, e tente de novo.");
    }
    setPending(false);
  }

  return (
    <form method="post" onSubmit={create}>
      {/* Antes de a página hidratar, o que se digitasse se perderia. */}
      <fieldset disabled={!ready} className={`${ui.card} space-y-4`}>
        <label className="block">
          <span className={ui.label}>Título</span>
          <input
            className={ui.input}
            required
            maxLength={LIMITS.title}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (!byHand) setSlug(slugFromTitle(e.target.value));
            }}
          />
        </label>
        <label className="block">
          <span className={ui.label}>Endereço</span>
          <input
            className={`${ui.input} font-mono text-sm`}
            required
            maxLength={LIMITS.slug}
            value={slug}
            onChange={(e) => {
              setByHand(true);
              setSlug(typedSlug(e.target.value));
            }}
          />
          <span className="mt-1 block text-xs break-all text-tinta-suave">sartelia.com/blog/{slug} · dá para mudar até a primeira publicação</span>
        </label>
        {error && (
          <p className={ui.error} role="alert">
            {error}
          </p>
        )}
        <button type="submit" className={ui.buttonAccent} disabled={!ready || pending}>
          {pending ? "Criando…" : "Criar rascunho"}
        </button>
      </fieldset>
    </form>
  );
}
