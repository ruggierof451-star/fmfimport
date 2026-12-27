import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// I test girano fuori da Next, che normalmente risolve l'alias "@/..." definito in
// tsconfig: qui glielo ripetiamo, così un test può importare qualsiasi modulo del sito.
export default defineConfig({
  // Il gestionale (manager/) è un'app separata con i propri test.
  test: { exclude: ["manager/**", "**/node_modules/**"] },
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
});
