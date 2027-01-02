"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ui } from "@/components/ui";
import { useHydrated } from "@/components/use-hydrated";
import {
  adminImageRoute,
  draftKey,
  finishForm,
  formFrom,
  KEYS,
  keyQuestion,
  LIMITS,
  readDraft,
  ROBOTS_WARNING,
  sameForm,
  situation,
  slugFromTitle,
  typedSlug,
  type BlogKey,
  type Field,
  type LocalDraft,
  type Question,
} from "@/lib/blog/editor";
import type { Database } from "@/lib/supabase/database.types";
import { deleteArticle, saveArticle, setArticleKey } from "./actions";
import { ArticlePreview } from "./article-preview";
import { BodyField } from "./body-field";
import { ConfirmDialog } from "./confirm-dialog";
import { uploadAttachment, uploadImage } from "./upload";

export type Post = Database["public"]["Functions"]["platform_blog_post"]["Returns"][number];

const NOT_SAVED =
  "Não deu para salvar. Confira a internet. Se a sessão venceu, abra a Sartelia em outra aba, entre de novo e volte aqui. O que você escreveu continua na tela.";
const NOT_DONE = "Não deu para fazer agora. Confira a internet e se a sessão continua aberta, e tente de novo.";
const LEAVE = "Há alterações sem salvar. Sair mesmo assim?";

const WHEN = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

// O aparelho pode não deixar guardar (navegação anônima, espaço cheio): a edição segue sem a cópia.
const store = {
  get: (key: string) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set: (key: string, draft: LocalDraft) => {
    try {
      localStorage.setItem(key, JSON.stringify(draft));
    } catch {}
  },
  remove: (key: string) => {
    try {
      localStorage.removeItem(key);
    } catch {}
  },
};

export function ArticleEditor({ userId, post }: { userId: string; post: Post }) {
  const router = useRouter();
  const ready = useHydrated();
  const key = draftKey(userId, post.id);

  const [form, setForm] = useState(() => formFrom(post));
  /** O que está gravado, como a tela conhece, e o dia dele. */
  const [saved, setSaved] = useState(() => formFrom(post));
  const [base, setBase] = useState(post.updated_at);
  const [seen, setSeen] = useState(post.updated_at);
  /** O endereço acompanha o título até a pessoa mexer nele. */
  const [slugByHand, setSlugByHand] = useState(() => post.slug !== slugFromTitle(post.title));

  const [busy, setBusy] = useState<"save" | "key" | "delete" | null>(null);
  const [uploading, setUploading] = useState(false);
  const [fileError, setFileError] = useState<{ field: "cover" | "file"; text: string } | null>(null);
  const [message, setMessage] = useState<{ error?: string; ok?: string } | null>(null);
  const [asking, setAsking] = useState<{ question: Question; run: () => void } | null>(null);
  const [recover, setRecover] = useState<LocalDraft | null>(null);
  const [view, setView] = useState<"write" | "preview">("write");

  const dirty = !sameForm(form, saved);

  // A página foi lida de novo e o artigo mudou lá fora: sem nada por salvar, mostra o de agora.
  if (post.updated_at !== seen) {
    setSeen(post.updated_at);
    if (!dirty && post.updated_at !== base) {
      setForm(formFrom(post));
      setSaved(formFrom(post));
      setBase(post.updated_at);
    }
  }

  const latest = useRef({ form, dirty, save: async () => {} });
  /** Já houve alteração nesta tela: só então "nada por salvar" apaga a cópia (ao abrir, não). */
  const touched = useRef(false);
  /** O artigo foi apagado: sair não pergunta e nada mais é guardado. */
  const gone = useRef(false);

  // Ao abrir: há texto guardado neste aparelho que não é o que está na tela?
  useEffect(() => {
    const timer = setTimeout(() => {
      const draft = readDraft(store.get(key));
      if (draft && !sameForm(draft.form, latest.current.form)) setRecover(draft);
    });
    return () => clearTimeout(timer);
  }, [key]);

  useEffect(() => {
    if (recover || gone.current) return;
    if (!dirty) {
      if (touched.current) store.remove(key);
      touched.current = false;
      return;
    }
    touched.current = true;
    const timer = setTimeout(() => store.set(key, { form, base, at: Date.now() }), 500);
    return () => clearTimeout(timer);
  }, [form, dirty, base, key, recover]);

  // Fechar, recarregar ou clicar num link do app com alteração por salvar. Os links da prévia abrem em outra aba.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (latest.current.dirty && !gone.current) e.preventDefault();
    };
    const click = (e: MouseEvent) => {
      const anchor = (e.target as Element | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.closest("[data-preview]")) {
        e.preventDefault();
        e.stopPropagation();
        window.open(anchor.href, "_blank", "noopener,noreferrer");
      } else if (anchor.target !== "_blank" && latest.current.dirty && !gone.current && !window.confirm(LEAVE)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const shortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!e.repeat) void latest.current.save();
      }
    };
    window.addEventListener("beforeunload", warn);
    window.addEventListener("keydown", shortcut);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("keydown", shortcut);
      document.removeEventListener("click", click, true);
    };
  }, []);

  const set = (field: Field, value: string) => {
    setMessage(null);
    setForm((f) => ({ ...f, [field]: value }));
  };
  const setTitle = (title: string) => {
    setMessage(null);
    setForm((f) => ({ ...f, title, slug: post.published_at || slugByHand ? f.slug : slugFromTitle(title) || f.slug }));
  };

  async function save() {
    if (busy || uploading || recover || !dirty) return;
    const sent = finishForm(form);
    setForm(sent);
    store.set(key, { form: sent, base, at: Date.now() });
    touched.current = true;
    setBusy("save");
    setMessage(null);
    try {
      const result = await saveArticle(post.id, sent, base);
      if ("error" in result) setMessage({ error: result.error });
      else {
        setSaved(result.form);
        setBase(result.updatedAt);
        // O que a pessoa digitou enquanto salvava fica, ainda por salvar.
        setForm((f) => (sameForm(f, sent) ? result.form : f));
        setMessage({ ok: post.published ? "Salvo. A página no ar já mudou." : "Salvo." });
      }
    } catch {
      setMessage({ error: NOT_SAVED });
    }
    setBusy(null);
  }
  useEffect(() => {
    latest.current = { form, dirty, save };
  });

  async function changeKey(blogKey: BlogKey, on: boolean) {
    setBusy("key");
    setMessage(null);
    try {
      const result = await setArticleKey(post.id, blogKey, on, base);
      if ("error" in result) setMessage({ error: result.error });
    } catch {
      setMessage({ error: NOT_DONE });
    }
    setBusy(null);
  }

  function pressKey(blogKey: BlogKey, on: boolean) {
    const question = keyQuestion(blogKey, on, post);
    if (question) setAsking({ question, run: () => void changeKey(blogKey, on) });
    else void changeKey(blogKey, on);
  }

  async function remove() {
    setBusy("delete");
    setMessage(null);
    try {
      const result = await deleteArticle(post.id);
      if ("error" in result) setMessage({ error: result.error });
      else {
        gone.current = true;
        store.remove(key);
        if (result.filesLeft) window.alert("O rascunho foi apagado, mas algum arquivo dele ficou guardado. Ele não aparece para ninguém.");
        router.replace("/painel/admin/blog");
        return;
      }
    } catch {
      setMessage({ error: NOT_DONE });
    }
    setBusy(null);
  }

  async function pick(field: "cover" | "file", input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    setUploading(true);
    setFileError(null);
    setMessage(null);
    const sent = field === "cover" ? await uploadImage(post.id, file) : await uploadAttachment(post.id, file);
    setUploading(false);
    if ("error" in sent) return setFileError({ field, text: sent.error });
    setForm((f) =>
      field === "cover" ? { ...f, cover_path: sent.path } : { ...f, file_path: sent.path, file_name: "name" in sent ? (sent.name as string) : "" },
    );
  }

  const counter = (field: "title" | "summary") => (
    <span className="float-right font-mono text-[11px] text-tinta-suave">
      {form[field].length}/{LIMITS[field]}
    </span>
  );
  const text = (field: Field, label: string, max: number, placeholder?: string) => (
    <label className="block">
      <span className={ui.label}>{label}</span>
      <input className={ui.input} value={form[field]} maxLength={max} placeholder={placeholder} onChange={(e) => set(field, e.target.value)} />
    </label>
  );

  return (
    <div className="space-y-6">
      <section className={`${ui.card} space-y-4`} aria-labelledby="situacao">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="situacao" className={ui.eyebrow}>
            Situação
          </h2>
          <span className={post.published ? ui.tagAlert : ui.tag}>{situation(post)}</span>
          {post.published && (
            <a href={`/blog/${post.slug}`} target="_blank" rel="noreferrer" className={`${ui.link} text-sm`}>
              Abrir no site
            </a>
          )}
        </div>
        <ul className="grid gap-3 sm:grid-cols-3">
          {KEYS.map((k) => {
            const on = k.on(post);
            const blocked = !on && (dirty || (k.key !== "publicado" && !post.published));
            return (
              <li key={k.key} className="flex items-start justify-between gap-3 rounded-xl border border-tinta/10 p-3">
                <div>
                  <p className="text-sm font-medium">{k.label}</p>
                  <p className="text-xs text-tinta-suave">{k.hint}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-label={k.label}
                  disabled={!ready || busy !== null || uploading || blocked}
                  onClick={() => pressKey(k.key, !on)}
                  className={`relative h-7 w-12 shrink-0 rounded-full border transition disabled:cursor-not-allowed disabled:opacity-40 ${on ? "border-linha bg-linha" : "border-tinta/30 bg-papel-escuro"}`}
                >
                  <span className={`absolute top-0.5 size-5.5 rounded-full bg-white shadow transition-all ${on ? "left-[1.4rem]" : "left-0.5"}`} />
                </button>
              </li>
            );
          })}
        </ul>
        {dirty && <p className="text-sm text-tinta-suave">Salve o artigo antes de ligar uma chave.</p>}
        {!post.published && <p className="text-sm text-tinta-suave">Buscadores e IAs só ligam com o artigo publicado.</p>}
        {post.ai_allowed && !post.search_allowed && <p className={ui.error}>{ROBOTS_WARNING}</p>}
      </section>

      {recover && (
        <div className={`${ui.card} space-y-3 border-linha/50`} role="alert">
          <p className="text-sm">
            Há texto não salvo guardado neste aparelho, de {WHEN.format(recover.at)}.
            {recover.base !== base && " Atenção: o artigo foi salvo depois disso em outro lugar; recuperar passa por cima."}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={ui.buttonPrimary}
              onClick={() => {
                // A capa e o arquivo que mudaram depois já não existem no Storage.
                const old = recover.base === base ? {} : { cover_path: form.cover_path, file_path: form.file_path, file_name: form.file_name };
                setForm({ ...recover.form, ...old, ...(post.published_at ? { slug: post.slug } : {}) });
                setSlugByHand(recover.form.slug !== slugFromTitle(recover.form.title));
                touched.current = true;
                setRecover(null);
              }}
            >
              Recuperar
            </button>
            <button
              type="button"
              className={ui.buttonSecondary}
              onClick={() => {
                store.remove(key);
                setRecover(null);
              }}
            >
              Descartar
            </button>
          </div>
        </div>
      )}

      <div className="flex gap-1 lg:hidden" role="tablist" aria-label="Escrever ou ver a prévia">
        {(
          [
            ["write", "Escrever"],
            ["preview", "Prévia"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} className={view === id ? ui.buttonPrimary : ui.buttonSecondary} onClick={() => setView(id)}>
            {label}
          </button>
        ))}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <fieldset disabled={!ready || recover !== null || busy === "delete"} className={`${ui.card} min-w-0 space-y-5 ${view === "write" ? "" : "max-lg:hidden"}`}>
          <label className="block">
            <span className={ui.label}>Título</span>
            {counter("title")}
            <input className={ui.input} value={form.title} maxLength={LIMITS.title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="block">
            <span className={ui.label}>Endereço</span>
            <input
              className={`${ui.input} font-mono text-sm read-only:bg-papel-escuro`}
              value={form.slug}
              maxLength={LIMITS.slug}
              readOnly={post.published_at !== null}
              onChange={(e) => {
                setSlugByHand(true);
                set("slug", typedSlug(e.target.value));
              }}
            />
            <span className="mt-1 block text-xs break-all text-tinta-suave">
              sartelia.com/blog/{form.slug}
              {post.published_at ? " · travado: já foi publicado" : ""}
            </span>
          </label>
          <label className="block">
            <span className={ui.label}>Resumo</span>
            {counter("summary")}
            <textarea className={ui.input} rows={3} value={form.summary} maxLength={LIMITS.summary} onChange={(e) => set("summary", e.target.value.replace(/\n/g, " "))} />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            {text("author", "Quem assina", LIMITS.author)}
            {text("reviewed_by", "Revisado por (opcional)", LIMITS.reviewed_by, "Só com uma revisão de verdade")}
          </div>

          <BodyField postId={post.id} value={form.body} onChange={(body) => set("body", body)} onBusy={setUploading} />

          <div className="space-y-2">
            <span className={ui.label}>Capa (opcional)</span>
            {form.cover_path && (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element -- imagem privada, pela rota do superadmin */}
                <img src={adminImageRoute(post.id, form.cover_path)} alt="" className="max-h-40 rounded-lg border border-tinta/10" />
              </>
            )}
            <input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Escolher a capa" disabled={uploading} className="block max-w-full text-sm" onChange={(e) => void pick("cover", e.target)} />
            {form.cover_path && (
              <>
                {text("cover_caption", "Legenda da capa", LIMITS.cover_caption, "Imagem ilustrativa criada com IA")}
                <button type="button" className={ui.buttonGhost} onClick={() => setForm((f) => ({ ...f, cover_path: "", cover_caption: "" }))}>
                  Tirar a capa
                </button>
              </>
            )}
            {fileError?.field === "cover" && (
              <p className={ui.error} role="alert">
                {fileError.text}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <span className={ui.label}>Arquivo para baixar (opcional): planilha .xlsx ou PDF, até 5 MB</span>
            <input type="file" accept=".xlsx,.pdf" aria-label="Escolher o arquivo para baixar" disabled={uploading} className="block max-w-full text-sm" onChange={(e) => void pick("file", e.target)} />
            {form.file_path && (
              <>
                {text("file_name", "Nome com que o leitor baixa", LIMITS.file_name)}
                <button type="button" className={ui.buttonGhost} onClick={() => setForm((f) => ({ ...f, file_path: "", file_name: "" }))}>
                  Tirar o arquivo
                </button>
              </>
            )}
            {fileError?.field === "file" && (
              <p className={ui.error} role="alert">
                {fileError.text}
              </p>
            )}
          </div>
        </fieldset>

        <section
          aria-label="Prévia do artigo"
          className={`min-w-0 lg:sticky lg:top-4 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto ${view === "preview" ? "" : "max-lg:hidden"}`}
        >
          <ArticlePreview id={post.id} form={form} />
        </section>
      </div>

      {/* Sempre à vista: o texto é comprido. */}
      <div className="sticky bottom-0 z-20 -mx-1 space-y-2 border-t border-tinta/10 bg-papel px-1 py-3">
        {post.published && <p className="text-sm text-linha">Este artigo está no ar: salvar muda a página na hora.</p>}
        {message?.error && (
          <p className={ui.error} role="alert">
            {message.error}
          </p>
        )}
        {message?.ok && !dirty && (
          <p className={ui.success} role="status">
            {message.ok}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={ui.buttonAccent} disabled={!ready || !dirty || busy !== null || uploading || recover !== null} onClick={() => void save()}>
            {busy === "save" ? "Salvando…" : uploading ? "Enviando arquivo…" : "Salvar"}
          </button>
          <span className="text-sm text-tinta-suave">{dirty ? "Há alterações sem salvar." : "Tudo salvo."}</span>
          <Link href="/painel/admin/blog" className={`${ui.link} text-sm`}>
            Voltar à lista
          </Link>
          {!post.published_at && (
            <button
              type="button"
              className="ml-auto text-sm text-linha underline underline-offset-4 disabled:opacity-50"
              disabled={!ready || busy !== null || uploading}
              onClick={() =>
                setAsking({
                  question: { title: "Apagar este rascunho?", lines: ["O texto, as imagens e o arquivo dele são apagados. Não tem como recuperar."], action: "Apagar" },
                  run: () => void remove(),
                })
              }
            >
              {busy === "delete" ? "Apagando…" : "Apagar rascunho"}
            </button>
          )}
        </div>
      </div>

      {asking && (
        <ConfirmDialog
          question={asking.question}
          onCancel={() => setAsking(null)}
          onConfirm={() => {
            setAsking(null);
            asking.run();
          }}
        />
      )}
    </div>
  );
}
