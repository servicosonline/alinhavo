import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-url";

export default function robots(): MetadataRoute.Robots {
  return {
    // Os links com token (/aprovar, /acompanhar, /faccao, /convite) ficam fora daqui de propósito:
    // bloqueados, o Google não leria o noindex deles.
    rules: { userAgent: "*", allow: "/", disallow: ["/painel", "/api/"] },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
