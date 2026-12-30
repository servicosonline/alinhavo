import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // O molde salvo leva as imagens dentro: o teto dele é o do banco (2 MB), não o 1 MB padrão das Server Actions.
  // A Vercel aceita até 4,5 MB por pedido.
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
  // A tela que dá acesso à conta nunca abre dentro de outro site (um botão "Permitir" escondido).
  headers: async () => [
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
