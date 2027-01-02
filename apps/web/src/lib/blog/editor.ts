/**
 * A aba Blog do superadmin: o formulário do artigo, o endereço, o que os botões escrevem no texto, os arquivos e as
 * perguntas antes de cada chave. Puro; o que os botões escrevem é o que lib/blog/markdown.ts lê.
 */
import { IMAGE_PATH, isSlug } from "./paths";

// ---------------------------------------------------------------------------
// O formulário
// ---------------------------------------------------------------------------

/** Os campos que `platform_save_blog_post` grava, todos sempre. "" = sem valor. */
export const FIELDS = ["slug", "title", "summary", "body", "author", "reviewed_by", "cover_path", "cover_caption", "file_path", "file_name"] as const;
export type Field = (typeof FIELDS)[number];
export type ArticleForm = Record<Field, string>;

export const LIMITS = { slug: 80, title: 120, summary: 300, body: 60000, author: 80, reviewed_by: 80, cover_caption: 200, file_name: 100 } as const;

/** Do banco para os campos. O campo de texto só conhece "\n": com "\r\n" os botões errariam o lugar. */
export const formFrom = (post: Record<Field, string | null>): ArticleForm =>
  Object.fromEntries(FIELDS.map((f) => [f, (post[f] ?? "").replace(/\r\n/g, "\n")])) as ArticleForm;

/** Como vai para o banco: endereço sem hífen sobrando e nome de arquivo que ele aceita. */
export function finishForm(form: ArticleForm): ArticleForm {
  const ext = /\.([a-z]+)$/.exec(form.file_path)?.[1];
  return { ...form, slug: slugFromTitle(form.slug), file_name: ext ? downloadName(form.file_name, ext) : "" };
}

export const sameForm = (a: ArticleForm, b: ArticleForm) => FIELDS.every((f) => a[f] === b[f]);

/** Um formulário vindo de fora. Falta um campo = `null`: o que não veio apagaria o que está gravado. */
export function readForm(value: unknown): ArticleForm | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (!FIELDS.every((f) => typeof record[f] === "string")) return null;
  return Object.fromEntries(FIELDS.map((f) => [f, record[f]])) as ArticleForm;
}

/** O que falta para o banco aceitar o endereço e o título; o resto ele mesmo diz, em português. */
export function formProblem(form: ArticleForm): string | null {
  if (!form.title.trim()) return "Escreva o título.";
  if (!isSlug(form.slug)) return "O endereço usa só letras minúsculas sem acento, números e hífen. Confira o campo Endereço.";
  return null;
}

// ---------------------------------------------------------------------------
// O endereço
// ---------------------------------------------------------------------------

const plain = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Enquanto a pessoa digita o endereço: o hífen do fim fica, para poder continuar. */
export const typedSlug = (text: string) =>
  plain(text)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-/, "")
    .slice(0, LIMITS.slug);

export const slugFromTitle = (title: string) => typedSlug(title).replace(/-$/, "");

// ---------------------------------------------------------------------------
// Os botões do texto
// ---------------------------------------------------------------------------

/** Troca o trecho `from`–`to` por `text` e deixa `select` marcado (posições do texto já trocado). */
export type TextEdit = { from: number; to: number; text: string; select: [number, number] };

export const applyEdit = (source: string, edit: TextEdit) => source.slice(0, edit.from) + edit.text + source.slice(edit.to);

/** As linhas inteiras que a seleção toca. */
function lineRange(source: string, start: number, end: number): [number, number] {
  const from = source.lastIndexOf("\n", start - 1) + 1;
  // Seleção que termina no começo de uma linha não a leva junto.
  const last = end > start && source[end - 1] === "\n" ? end - 1 : end;
  const next = source.indexOf("\n", last);
  return [from, next < 0 ? source.length : next];
}

const MARK = /^\s*(#{2,3} |- |\d{1,3}\. )/;

export type LineKind = "h2" | "h3" | "ul" | "ol";
const PREFIX: Record<LineKind, (n: number) => string> = { h2: () => "## ", h3: () => "### ", ul: () => "- ", ol: (n) => `${n}. ` };
const HAS: Record<LineKind, RegExp> = { h2: /^## /, h3: /^### /, ul: /^- /, ol: /^\d{1,3}\. / };
const SAMPLE: Record<LineKind, string> = { h2: "Subtítulo", h3: "Subtítulo menor", ul: "item", ol: "item" };

/** Subtítulo e listas: marca as linhas escolhidas, ou tira a marca se todas já a têm. */
export function toggleLines(source: string, start: number, end: number, kind: LineKind): TextEdit {
  const [from, to] = lineRange(source, start, end);
  const lines = source.slice(from, to).split("\n");
  const filled = lines.filter((l) => l.trim());
  if (!filled.length) {
    const prefix = PREFIX[kind](1);
    const at = from + prefix.length;
    return { from, to, text: prefix + SAMPLE[kind], select: [at, at + SAMPLE[kind].length] };
  }
  const remove = filled.every((l) => HAS[kind].test(l.trim()));
  let n = 0;
  const text = lines
    .map((line) => {
      if (!line.trim()) return line;
      const bare = line.replace(MARK, "").trim();
      return remove ? bare : PREFIX[kind](++n) + bare;
    })
    .join("\n");
  return { from, to, text, select: [from, from + text.length] };
}

/** Negrito no trecho marcado, linha por linha; a marca de lista ou subtítulo fica de fora. */
export function toggleBold(source: string, start: number, end: number): TextEdit {
  // Os asteriscos em volta entram no trecho, para o segundo clique desfazer.
  if (source.slice(start - 2, start) === "**" && source.slice(end, end + 2) === "**" && end > start) {
    const inner = source.slice(start, end);
    return { from: start - 2, to: end + 2, text: inner, select: [start - 2, start - 2 + inner.length] };
  }
  const chosen = source.slice(start, end);
  if (!chosen.trim()) {
    const word = "texto em negrito";
    return { from: start, to: end, text: `**${word}**`, select: [start + 2, start + 2 + word.length] };
  }
  const text = chosen
    .split("\n")
    .map((line, i) => {
      const mark = i > 0 || start === 0 || source[start - 1] === "\n" ? (MARK.exec(line)?.[0] ?? "") : "";
      const rest = line.slice(mark.length);
      const inner = rest.trim();
      if (!inner) return line;
      const bare = inner.startsWith("**") && inner.endsWith("**") && inner.length > 4 ? inner.slice(2, -2) : `**${inner}**`;
      return mark + rest.replace(inner, () => bare);
    })
    .join("\n");
  return { from: start, to: end, text, select: [start, start + text.length] };
}

/** Um bloco sozinho (tabela, imagem), depois da linha do cursor, com uma linha em branco de cada lado. */
function block(source: string, end: number, body: string, select: [number, number]): TextEdit {
  const [lineStart, lineEnd] = lineRange(source, end, end);
  const onEmpty = !source.slice(lineStart, lineEnd).trim();
  const from = onEmpty ? lineStart : lineEnd;
  const before = source.slice(0, from);
  const after = source.slice(lineEnd);
  const lead = !before.trim() ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const tail = !after.trim() ? "\n" : after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
  const at = from + lead.length;
  return { from, to: lineEnd, text: lead + body + tail, select: [at + select[0], at + select[1]] };
}

const TABLE = "| Item | Valor |\n|---|---|\n| Tecido | 0,00 |\n| Costura | 0,00 |";

export function insertTable(source: string, end: number): TextEdit {
  const at = TABLE.indexOf("Item");
  return block(source, end, TABLE, [at, at + "Item".length]);
}

const oneLine = (text: string) => text.replace(/[[\]\s]+/g, " ").trim();

/** `path`: o da imagem já enviada ao bucket. */
export function insertImage(source: string, end: number, path: string, alt: string): TextEdit {
  if (!IMAGE_PATH.test(path)) throw new Error("caminho de imagem inválido");
  const line = `![${oneLine(alt)}](${path})`;
  return block(source, end, line, [line.length, line.length]);
}

/** O endereço como o texto o aceita (https, e-mail ou caminho do site). Null = não serve. */
export function linkHref(typed: string): string | null {
  let href = typed.trim();
  if (!href) return null;
  if (/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(href)) href = `mailto:${href}`;
  else if (/^[\w-]+(\.[\w-]+)+([/?#]|$)/.test(href)) href = `https://${href}`;
  if (!/^(https:\/\/[^/]|\/(?![/\\])|mailto:.)/.test(href)) return null;
  // Espaço e parênteses cortariam o endereço no meio.
  return href.replace(/\s/g, "%20").replace(/\(/g, "%28").replace(/\)/g, "%29");
}

export function insertLink(start: number, end: number, label: string, href: string): TextEdit {
  const text = `[${oneLine(label) || href.replace(/^(https:\/\/|mailto:)/, "")}](${href})`;
  return { from: start, to: end, text, select: [start + text.length, start + text.length] };
}

// ---------------------------------------------------------------------------
// Arquivos
// ---------------------------------------------------------------------------

export const FILE_MAX_BYTES = 5 * 1024 * 1024;
const FILE_TYPES = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const;

/** O nome com que o arquivo é baixado: sem acento nem sinal, com a terminação dele (trava do banco). */
export function downloadName(typed: string, ext: string): string {
  const base = typed
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(new RegExp(`\\.${ext}$`, "i"), "")
    .replace(/[^A-Za-z0-9 ._-]+/g, "-")
    .replace(/^[^A-Za-z0-9]+/, "")
    .slice(0, LIMITS.file_name - ext.length - 1)
    .replace(/[ .-]+$/, "");
  return `${base || "arquivo"}.${ext}`;
}

/** O arquivo para baixar, antes de enviar. O tipo sai da terminação: no Windows, o do xlsx às vezes vem vazio. */
export function checkAttachment(file: { name: string; size: number }): { ext: "pdf" | "xlsx"; contentType: string; name: string } | { error: string } {
  const ext = /\.([a-z]+)$/i.exec(file.name)?.[1]?.toLowerCase();
  if (ext !== "pdf" && ext !== "xlsx") return { error: "O arquivo precisa ser uma planilha (.xlsx) ou um PDF." };
  if (file.size === 0) return { error: "Esse arquivo está vazio." };
  if (file.size > FILE_MAX_BYTES) return { error: "O arquivo passa de 5 MB. Escolha um menor." };
  return { ext, contentType: FILE_TYPES[ext], name: downloadName(file.name, ext) };
}

/** A imagem do artigo vista pelo superadmin, também no rascunho. */
export const adminImageRoute = (postId: string, path: string) => `/painel/admin/blog/${postId}/imagem/${path.slice(path.indexOf("/") + 1)}`;

// ---------------------------------------------------------------------------
// Situação e chaves
// ---------------------------------------------------------------------------

export type BlogKey = "publicado" | "buscadores" | "ias";
export type Keys = { published: boolean; search_allowed: boolean; ai_allowed: boolean; published_at: string | null };

export const KEYS: { key: BlogKey; label: string; on: (k: Keys) => boolean; hint: string }[] = [
  { key: "publicado", label: "Publicado", on: (k) => k.published, hint: "Quem tem o endereço abre." },
  { key: "buscadores", label: "Buscadores", on: (k) => k.search_allowed, hint: "Aparece na lista do blog e pode aparecer no Google." },
  { key: "ias", label: "IAs", on: (k) => k.ai_allowed, hint: "Os robôs de IA podem ler." },
];

export const situation = (k: Pick<Keys, "published" | "published_at">) => (k.published ? "No ar" : k.published_at ? "Fora do ar" : "Rascunho");

/** IAs ligada com Buscadores desligada: o endereço fica à mostra no robots.txt. */
export const ROBOTS_WARNING = "Com IAs ligada e Buscadores desligada, o endereço do artigo aparece no robots.txt, que qualquer pessoa pode ler.";
const NO_WAY_BACK = "Não tem volta completa: desligar vale daqui para a frente, e o que já foi lido não se recolhe.";

export type Question = { title: string; lines: string[]; action: string };

/** O que perguntar antes de mexer numa chave. Null = não precisa. */
export function keyQuestion(key: BlogKey, on: boolean, post: Keys & { slug: string }): Question | null {
  if (key === "publicado") {
    return on
      ? {
          title: "Publicar o artigo?",
          lines: [
            `Quem tiver o endereço /blog/${post.slug} passa a abrir.`,
            ...(post.published_at ? [] : ["Depois de publicado, o endereço não muda mais."]),
            "Ele continua fora dos buscadores e das IAs até você ligar essas chaves.",
          ],
          action: "Publicar",
        }
      : {
          title: "Tirar o artigo do ar?",
          lines: ["O endereço para de abrir e as três chaves são desligadas.", "Para voltar, publique de novo e ligue de novo o que quiser."],
          action: "Tirar do ar",
        };
  }
  if (!on) return null;
  return key === "buscadores"
    ? {
        title: "Liberar para buscadores?",
        lines: ["O artigo entra na lista do blog e pode aparecer no Google, também nas respostas de IA da busca.", NO_WAY_BACK],
        action: "Liberar",
      }
    : {
        title: "Liberar para IAs?",
        lines: [
          "Os robôs de IA podem ler o artigo, para responder e para treinar.",
          NO_WAY_BACK,
          ...(post.search_allowed ? [] : [ROBOTS_WARNING]),
        ],
        action: "Liberar",
      };
}

// ---------------------------------------------------------------------------
// O texto ainda não salvo, guardado no aparelho
// ---------------------------------------------------------------------------

/** `base`: o `updated_at` do artigo de onde a edição partiu. */
export type LocalDraft = { form: ArticleForm; base: string; at: number };

export const draftKey = (userId: string, postId: string) => `alinhavo:blog:${userId}:${postId}`;

export function readDraft(raw: string | null): LocalDraft | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<LocalDraft>;
    const form = readForm(value.form);
    return form && typeof value.base === "string" && typeof value.at === "number" ? { form, base: value.base, at: value.at } : null;
  } catch {
    return null;
  }
}
