import type { MetadataRoute } from "next";
import { SEARCH_ENGINES_ALLOWED } from "@/lib/search-engines";
import { siteUrl } from "@/lib/site-url";

export default function robots(): MetadataRoute.Robots {
  return {
    // Os links com token (/aprovar, /acompanhar, /faccao, /convite) ficam fora daqui de propósito:
    // bloqueados, o Google não leria o noindex deles.
    rules: { userAgent: "*", allow: "/", disallow: ["/painel", "/api/"] },
    sitemap: SEARCH_ENGINES_ALLOWED ? `${siteUrl}/sitemap.xml` : undefined,
  };
}
