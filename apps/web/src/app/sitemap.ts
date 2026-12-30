import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-url";

/** As páginas públicas que o Google deve achar. Página pública nova entra aqui. */
const PAGES = ["", "/estilistas", "/confeccoes", "/experimentar", "/experimentar/prova", "/experimentar/scan", "/experimentar/importar"];

export default function sitemap(): MetadataRoute.Sitemap {
  return PAGES.map((path) => ({ url: `${siteUrl}${path}` }));
}
