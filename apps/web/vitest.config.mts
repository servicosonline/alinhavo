import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// O atalho `@/` do tsconfig, para testar as páginas e as Server Actions.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  oxc: { jsx: { runtime: "automatic" } },
});
