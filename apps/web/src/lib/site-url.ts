const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;

/** Endereço público do site, sem a barra do fim (robots.txt e sitemap.xml). */
export const siteUrl = (
  process.env.NEXT_PUBLIC_SITE_URL || (vercel ? `https://${vercel}` : "http://localhost:3000")
).replace(/\/$/, "");
