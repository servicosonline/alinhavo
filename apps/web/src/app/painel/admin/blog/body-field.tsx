"use client";

import { useId, useRef, useState } from "react";
import { ui } from "@/components/ui";
import {
  applyEdit,
  insertImage,
  insertLink,
  insertTable,
  LIMITS,
  linkHref,
  toggleBold,
  toggleLines,
  type TextEdit,
} from "@/lib/blog/editor";
import { uploadImage } from "./upload";

type Selection = { start: number; end: number };

/** O texto do artigo com os botões. Nada aqui precisa da pessoa conhecer a marcação. */
export function BodyField({
  postId,
  value,
  onChange,
  onBusy,
}: {
  postId: string;
  value: string;
  onChange: (body: string) => void;
  onBusy: (busy: boolean) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  /** A tela de outro artigo pode continuar guardada escondida: um id fixo se repetiria. */
  const id = useId();
  const [panel, setPanel] = useState<({ kind: "link" | "img" } & Selection) | null>(null);
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selection = (): Selection => ({ start: ref.current?.selectionStart ?? value.length, end: ref.current?.selectionEnd ?? value.length });

  /** Pela digitação do navegador, quando dá: assim o Ctrl+Z desfaz o botão. */
  function apply(edit: TextEdit) {
    const el = ref.current;
    if (!el) return;
    const wanted = applyEdit(el.value, edit);
    el.focus();
    el.setSelectionRange(edit.from, edit.to);
    if (document.execCommand("insertText", false, edit.text) && el.value === wanted) el.setSelectionRange(...edit.select);
    else {
      onChange(wanted);
      // O campo só recebe o texto novo no próximo desenho.
      requestAnimationFrame(() => el.setSelectionRange(...edit.select));
    }
  }

  const press = (make: (source: string, s: Selection) => TextEdit) => {
    setPanel(null);
    apply(make(ref.current?.value ?? value, selection()));
  };

  function open(kind: "link" | "img") {
    const s = selection();
    setError(null);
    setFile(null);
    setUrl("");
    setLabel(kind === "link" ? value.slice(s.start, s.end) : "");
    setPanel({ kind, ...s });
  }

  function addLink() {
    const href = linkHref(url);
    if (!href) return setError("Use um endereço que comece com https://, um e-mail ou um caminho do site, como /experimentar.");
    const { start, end } = panel!;
    setPanel(null);
    apply(insertLink(start, end, label, href));
  }

  async function addImage() {
    if (!file) return setError("Escolha a imagem.");
    if (!label.trim()) return setError("Descreva em poucas palavras o que aparece na imagem.");
    const at = panel!.end;
    setSending(true);
    onBusy(true);
    setError(null);
    const sent = await uploadImage(postId, file);
    setSending(false);
    onBusy(false);
    if ("error" in sent) return setError(sent.error);
    setPanel(null);
    // O texto pode ter mudado durante o envio: o lugar é o do cursor de antes, dentro do que existe agora.
    const source = ref.current?.value ?? value;
    apply(insertImage(source, Math.min(at, source.length), sent.path, label));
  }

  const button = `${ui.buttonGhost} min-h-9`;
  return (
    <div className="space-y-2">
      <label className={ui.label} htmlFor={id}>
        Texto
      </label>
      <div className="flex flex-wrap gap-1.5" role="toolbar" aria-label="Formatação do texto">
        <button type="button" className={button} onClick={() => press((v, s) => toggleLines(v, s.start, s.end, "h2"))}>
          Subtítulo
        </button>
        <button type="button" className={button} onClick={() => press((v, s) => toggleLines(v, s.start, s.end, "h3"))}>
          Subtítulo menor
        </button>
        <button type="button" className={`${button} font-bold`} onClick={() => press((v, s) => toggleBold(v, s.start, s.end))}>
          Negrito
        </button>
        <button type="button" className={button} onClick={() => press((v, s) => toggleLines(v, s.start, s.end, "ul"))}>
          Lista
        </button>
        <button type="button" className={button} onClick={() => press((v, s) => toggleLines(v, s.start, s.end, "ol"))}>
          Lista numerada
        </button>
        <button type="button" className={button} onClick={() => press((v, s) => insertTable(v, s.end))}>
          Tabela
        </button>
        <button type="button" className={button} aria-expanded={panel?.kind === "link"} onClick={() => open("link")}>
          Link
        </button>
        <button type="button" className={button} aria-expanded={panel?.kind === "img"} onClick={() => open("img")}>
          Imagem
        </button>
      </div>

      {panel && (
        <div
          className="space-y-3 rounded-xl border border-tinta/15 bg-papel p-4"
          onKeyDown={(e) => {
            if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement) || e.target.type === "file" || sending) return;
            e.preventDefault();
            if (panel.kind === "link") addLink();
            else void addImage();
          }}
        >
          {panel.kind === "link" ? (
            <>
              <label className="block">
                <span className={ui.label}>Palavras que viram o link</span>
                <input className={ui.input} value={label} onChange={(e) => setLabel(e.target.value)} />
              </label>
              <label className="block">
                <span className={ui.label}>Endereço</span>
                <input className={ui.input} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
              </label>
            </>
          ) : (
            <>
              <label className="block">
                <span className={ui.label}>Imagem</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" className="mt-1 block max-w-full text-sm" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </label>
              <label className="block">
                <span className={ui.label}>O que aparece nela</span>
                <input className={ui.input} value={label} onChange={(e) => setLabel(e.target.value)} />
              </label>
              <p className="text-xs text-tinta-suave">Se a imagem foi feita por IA, diga isso no texto, embaixo dela.</p>
            </>
          )}
          {error && (
            <p className={ui.error} role="alert">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={ui.buttonPrimary} disabled={sending} onClick={panel.kind === "link" ? addLink : addImage}>
              {panel.kind === "link" ? "Pôr o link" : sending ? "Enviando…" : "Enviar e pôr no texto"}
            </button>
            <button type="button" className={ui.buttonSecondary} disabled={sending} onClick={() => setPanel(null)}>
              Cancelar
            </button>
          </div>
        </div>
      )}

      <textarea
        id={id}
        ref={ref}
        value={value}
        maxLength={LIMITS.body}
        onChange={(e) => onChange(e.target.value)}
        rows={22}
        className={`${ui.input} font-mono text-[14px] leading-relaxed`}
      />
      <p className="text-right font-mono text-[11px] text-tinta-suave">
        {value.length.toLocaleString("pt-BR")} de {LIMITS.body.toLocaleString("pt-BR")} letras
      </p>
    </div>
  );
}
