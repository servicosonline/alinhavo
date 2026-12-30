import type { NextConfig } from "next";
import { SEARCH_ENGINES_ALLOWED } from "./src/lib/search-engines";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // O molde salvo leva as imagens dentro: o teto dele é o do banco (2 MB), não o 1 MB padrão das Server Actions.
  // A Vercel aceita até 4,5 MB por pedido.
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
  // A tela que dá acesso à conta nunca abre dentro de outro site (um botão "Permitir" escondido).
  headers: async () => [
    // Em todo o site: sem adivinhar tipo de arquivo, sem mandar o caminho da página a outros sites e sem
    // abrir dentro da moldura de outro site. A regra de /oauth/consent vem depois porque a última vale.
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        // Fora dos buscadores, inclusive imagens e PDFs (lib/search-engines.ts).
        ...(SEARCH_ENGINES_ALLOWED ? [] : [{ key: "X-Robots-Tag", value: "noindex, nofollow" }]),
      ],
    },
    {
      source: "/oauth/consent",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      ],
    },
  ],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
