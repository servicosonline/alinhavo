import { Fragment } from "react";
import { Container, PageHeader, PageShell } from "@/components/page-shell";
import { ui } from "@/components/ui";
import { parseLegal, type Inline } from "@/lib/legal-markdown";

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

/** Página de texto legal: coluna de leitura, título com âncora, tabela que rola sozinha no celular. */
export function LegalPage({ title, source }: { title: string; source: string }) {
  return (
    <PageShell>
      <Container size="narrow">
        <PageHeader title={title} />
        <article className="mt-8 space-y-4 text-[15px] leading-relaxed text-tinta-suave">
          {parseLegal(source).map((b, i) => {
            switch (b.kind) {
              case "h2":
                return (
                  <h2 key={i} id={b.id} className={`${ui.h2} scroll-mt-6 pt-6 text-tinta`}>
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
                    {b.items.map((item, n) => (
                      <li key={n}>
                        <Text inlines={item} />
                      </li>
                    ))}
                  </ul>
                );
              case "table":
                return (
                  <div key={i} className="overflow-x-auto rounded-2xl border border-tinta/10 bg-white" tabIndex={0} role="region" aria-label="Tabela">
                    <table className="w-full min-w-[34rem] text-left text-sm">
                      <thead className="border-b border-tinta/15 text-tinta">
                        <tr>
                          {b.head.map((c, n) => (
                            <th key={n} scope="col" className="px-4 py-3 font-semibold">
                              <Text inlines={c} />
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-tinta/10">
                        {b.rows.map((row, r) => (
                          <tr key={r}>
                            {row.map((c, n) => (
                              <td key={n} className="px-4 py-3 align-top">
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
        </article>
      </Container>
    </PageShell>
  );
}
