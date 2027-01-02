import { ArticleBody } from "@/components/blog/article-body";
import { ui } from "@/components/ui";
import { adminImageRoute, type ArticleForm } from "@/lib/blog/editor";
import { IMAGE_PATH } from "@/lib/blog/paths";

/** O artigo como o leitor vai ver (sem o topo e o rodapé do site). `data-preview`: os links abrem em outra aba. */
export function ArticlePreview({ id, form }: { id: string; form: ArticleForm }) {
  return (
    <article data-preview className="rounded-2xl border border-tinta/10 bg-white px-5 py-7 sm:px-8">
      <h2 className={`${ui.h1} break-words`}>{form.title || "Sem título"}</h2>
      {form.summary && <p className="mt-4 text-lg break-words text-tinta-suave">{form.summary}</p>}
      <p className="mt-4 font-mono text-[12px] leading-relaxed text-tinta-suave">
        {form.author ? `Por ${form.author}` : "Sem autor"}
        {form.reviewed_by && <> · Revisado por {form.reviewed_by}</>}
      </p>
      {IMAGE_PATH.test(form.cover_path) && (
        <figure className="mt-6">
          {/* eslint-disable-next-line @next/next/no-img-element -- imagem privada, pela rota do superadmin */}
          <img src={adminImageRoute(id, form.cover_path)} alt={form.cover_caption} className="max-h-[28rem] w-full rounded-xl object-cover" />
          {form.cover_caption && <figcaption className="mt-2 text-sm text-tinta-suave">{form.cover_caption}</figcaption>}
        </figure>
      )}
      <div className="mt-8">
        {form.body.trim() ? (
          <ArticleBody slug={form.slug} source={form.body} imageSrc={(path) => adminImageRoute(id, path)} />
        ) : (
          <p className={ui.muted}>O texto aparece aqui enquanto você escreve.</p>
        )}
      </div>
      {form.file_path && (
        <div className="mt-10 rounded-2xl border border-tinta/10 bg-papel p-5">
          <span className={`${ui.buttonPrimary} min-h-12 w-full sm:w-auto`}>Baixar {form.file_path.endsWith(".pdf") ? "o PDF" : "a planilha"}</span>
          <p className="mt-2 text-sm break-words text-tinta-suave">{form.file_name} · sem cadastro</p>
        </div>
      )}
    </article>
  );
}
