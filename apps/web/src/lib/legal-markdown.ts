/**
 * O pedaço de Markdown que os textos legais usam: títulos (##, ###), parágrafo, lista com "- ", tabela, **negrito**
 * e [link](endereço). Puro; quem desenha é components/legal/legal-page.tsx. O resto sai como texto comum.
 */
export type Inline = { text: string; bold?: boolean; href?: string };
export type Block =
  | { kind: "h2" | "h3"; text: string; id: string }
  | { kind: "p"; inlines: Inline[] }
  | { kind: "ul"; items: Inline[][] }
  | { kind: "table"; head: Inline[][]; rows: Inline[][][] };

/** Só endereço que não executa nada: site, caminho nosso ou e-mail. `/\site.com` fica de fora: o navegador lê como `//`. */
const SAFE_HREF = /^(https:\/\/|\/(?![/\\])|mailto:)/;
const TOKEN = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)|([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    if (m[1] !== undefined) out.push(...parseInline(m[1]).map((i) => ({ ...i, bold: true })));
    else if (m[2] !== undefined) out.push(SAFE_HREF.test(m[3]!) ? { text: m[2], href: m[3] } : { text: m[2] });
    else out.push({ text: m[4]!, href: `mailto:${m[4]}` });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

export const headingId = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const cells = (line: string) =>
  line
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => parseInline(c.trim()));

export function parseLegal(source: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of source.replace(/\r\n/g, "\n").split(/\n{2,}/)) {
    let text: string[] = [];
    let items: Inline[][] = [];
    const flush = () => {
      if (text.length) blocks.push({ kind: "p", inlines: parseInline(text.join(" ")) });
      if (items.length) blocks.push({ kind: "ul", items });
      text = [];
      items = [];
    };
    const lines = chunk.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length > 1 && lines[0]!.startsWith("|") && /^\|[\s:|-]+\|$/.test(lines[1]!)) {
      blocks.push({ kind: "table", head: cells(lines[0]!), rows: lines.slice(2).map(cells) });
      continue;
    }
    for (const line of lines) {
      const h = /^(##|###) (.+)$/.exec(line);
      if (h) {
        flush();
        blocks.push({ kind: h[1] === "##" ? "h2" : "h3", text: h[2]!, id: headingId(h[2]!) });
      } else if (line.startsWith("- ")) {
        if (text.length) flush();
        items.push(parseInline(line.slice(2)));
      } else {
        if (items.length) flush();
        text.push(line);
      }
    }
    flush();
  }
  return blocks;
}

/** O que impede publicar: marca de rascunho e lacuna entre colchetes (link não conta). */
export function legalProblems(source: string): string[] {
  const out: string[] = [];
  if (!source.trim()) out.push("texto vazio");
  if (/rascunho — revisar|^>/im.test(source)) out.push("ainda tem a marca de rascunho");
  for (const m of source.matchAll(/\[[^\]]*\](?!\()/g)) out.push(`lacuna: ${m[0]}`);
  return out;
}
