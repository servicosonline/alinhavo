import { Fragment } from "react";
import { ui } from "@/components/ui";
import { parseArticle } from "@/lib/blog/markdown";
import { imageRoute } from "@/lib/blog/paths";
import type { Inline } from "@/lib/legal-markdown";

function Text({ inlines }: { inlines: Inline[] }) {
  return inlines.map((i, n) => {
    const text = i.bold ? <strong className="font-semibold text-tinta">{i.text}</strong> : i.text;
    return i.href ? (
      <a key={n} href={i.href} className={ui.link}>
        {text}
      </a>
    ) : (
      <Fragment key={n}>{text}</Fragment>
    );
  });
}

const items = (list: Inline[][]) =>
  list.map((item, n) => (
    <li key={n}>
      <Text inlines={item} />
    </li>
  ));

/** O texto do artigo. Tudo vira elemento do React: nada do que foi escrito é interpretado como HTML. */
export function ArticleBody({
  slug,
  source,
  imageSrc = (path) => imageRoute(slug, path),
}: {
  slug: string;
  source: string;
  /** O superadmin vê as imagens de um rascunho por outro endereço. */
  imageSrc?: (path: string) => string;
}) {
  return (
    <div className="space-y-5 text-[17px] leading-relaxed break-words text-tinta-suave">
      {parseArticle(source).map((b, i) => {
        switch (b.kind) {
          case "h2":
            return (
              <h2 key={i} id={b.id} className={`${ui.h2} scroll-mt-6 pt-5 text-tinta`}>
                {b.text}
              </h2>
            );
          case "h3":
            return (
              <h3 key={i} id={b.id} className="scroll-mt-6 pt-2 font-semibold text-tinta">
                {b.text}
              </h3>
            );
          case "p":
            return (
              <p key={i}>
                <Text inlines={b.inlines} />
              </p>
            );
          case "ul":
            return (
              <ul key={i} className="list-disc space-y-2 pl-5 marker:text-linha">
                {items(b.items)}
              </ul>
            );
          case "ol":
            return (
              <ol key={i} start={b.start} className="list-decimal space-y-2 pl-6 marker:text-linha">
                {items(b.items)}
              </ol>
            );
          case "img":
            return (
              // Sem next/image: ele guardaria uma cópia depois de o artigo sair do ar.
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={imageSrc(b.path)} alt={b.alt} loading="lazy" decoding="async" className="h-auto max-w-full rounded-xl border border-tinta/10" />
            );
          case "table":
            return (
              <div key={i} className="overflow-x-auto rounded-xl border border-tinta/10" tabIndex={0} role="region" aria-label="Tabela">
                <table className="w-full min-w-[26rem] text-left text-sm">
                  <thead className="border-b border-tinta/15 bg-papel text-tinta">
                    <tr>
                      {b.head.map((c, n) => (
                        <th key={n} scope="col" className="px-3 py-2.5 font-semibold">
                          <Text inlines={c} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-tinta/10">
                    {b.rows.map((row, r) => (
                      <tr key={r}>
                        {row.map((c, n) => (
                          <td key={n} className="px-3 py-2.5 align-top">
                            <Text inlines={c} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
        }
      })}
    </div>
  );
}
