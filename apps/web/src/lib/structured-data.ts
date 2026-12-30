import { BRAND } from "./brand";
import { hasPrice, publishedPlans } from "./plans";

/*
 * Os dados estruturados (schema.org) da página inicial: só fatos que a página mostra. Os preços saem de
 * lib/plans.ts. Sem avaliação, nota ou cliente: não existem, e não se inventa.
 */
export function homeStructuredData(siteUrl: string) {
  const offers = publishedPlans()
    .filter(hasPrice)
    .map((plan) => {
      const price = String(plan.precoPorUsuarioCents / 100);
      return {
        "@type": "Offer",
        name: plan.nome,
        price,
        priceCurrency: "BRL",
        ...(plan.precoPorUsuarioCents > 0
          ? { priceSpecification: { "@type": "UnitPriceSpecification", price, priceCurrency: "BRL", unitText: "usuário por mês" } }
          : {}),
      };
    });

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${siteUrl}/#empresa`,
        name: BRAND,
        legalName: "Paulo Tecnologia em Vendas LTDA",
        url: siteUrl,
        address: { "@type": "PostalAddress", addressLocality: "Blumenau", addressRegion: "SC", addressCountry: "BR" },
      },
      {
        "@type": "SoftwareApplication",
        name: BRAND,
        url: siteUrl,
        applicationCategory: "DesignApplication",
        operatingSystem: "Navegador (Chrome ou Edge)",
        inLanguage: "pt-BR",
        description: "Molde, prova 3D e encaixe no mesmo arquivo, direto no navegador.",
        publisher: { "@id": `${siteUrl}/#empresa` },
        offers,
      },
    ],
  };
}
