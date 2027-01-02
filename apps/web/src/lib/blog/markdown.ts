/**
 * O texto de um artigo: o Markdown dos textos legais (subtítulo, negrito, lista, tabela e link) mais lista numerada e
 * imagem. Não há HTML: o que não for reconhecido sai como texto. Puro; quem desenha é components/blog/article-body.tsx.
 *
 * Imagem, sozinha na linha: `![o que aparece nela](<id do artigo>/<uuid>.webp)`. Só as enviadas ao blog: endereço de
 * fora vira só a descrição.
 */
import { parseInline, parseLegal, type Block, type Inline } from "../legal-markdown";
import { IMAGE_PATH } from "./paths";

export type ArticleBlock = Block | { kind: "ol"; start: number; items: Inline[][] } | { kind: "img"; path: string; alt: string };

const IMAGE_LINE = /^!\[([^\]]*)\]\(([^)\s]+)\)$/;
const NUMBERED = /^(\d{1,3})\. (.+)$/;

export function parseArticle(source: string): ArticleBlock[] {
  const blocks: ArticleBlock[] = [];
  let plain: string[] = [];
  let list: { kind: "ol"; start: number; items: Inline[][] } | null = null;
  const flush = () => {
    if (plain.length) blocks.push(...parseLegal(plain.join("\n")));
    if (list) blocks.push(list);
    plain = [];
    list = null;
  };

  for (const raw of source.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trim();
    const image = IMAGE_LINE.exec(line);
    const numbered = NUMBERED.exec(line);
    if (image) {
      flush();
      const [, alt, path] = image as unknown as [string, string, string];
      if (IMAGE_PATH.test(path)) blocks.push({ kind: "img", path, alt });
      else if (alt) blocks.push({ kind: "p", inlines: [{ text: alt }] });
    } else if (numbered) {
      if (!list) {
        flush();
        list = { kind: "ol", start: Number(numbered[1]), items: [] };
      }
      list.items.push(parseInline(numbered[2]!));
    } else {
      if (list) flush();
      // Imagem no meio de uma frase não é desenhada: sobra a descrição.
      // Tabela colada no subtítulo ou no parágrafo: os textos legais só a reconhecem separada por linha em branco.
      const last = plain.at(-1)?.trim();
      if (last && line && last.startsWith("|") !== line.startsWith("|")) plain.push("");
      plain.push(raw.replace(/!\[([^\]]*)\]\([^)\s]+\)/g, "$1"));
    }
  }
  flush();

  // Dois subtítulos iguais não podem ter a mesma âncora.
  const seen = new Map<string, number>();
  return blocks.map((b) => {
    if (b.kind !== "h2" && b.kind !== "h3") return b;
    const n = (seen.get(b.id) ?? 0) + 1;
    seen.set(b.id, n);
    return n === 1 ? b : { ...b, id: `${b.id}-${n}` };
  });
}

/** As imagens que o texto desenha. A rota de imagem só entrega estas e a capa. */
export const articleImages = (source: string) => parseArticle(source).flatMap((b) => (b.kind === "img" ? [b.path] : []));
