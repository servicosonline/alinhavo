import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Só para `npm run bench`: roda o benchmark da Prova (src/benchmark/run.ts), não os testes.
export default defineConfig({
  test: { root: fileURLToPath(new URL("..", import.meta.url)), include: ["src/benchmark/run.ts"], testTimeout: 86_400_000 },
});
