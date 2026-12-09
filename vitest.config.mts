import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    // Default a "node": la mayoría de lib/* es lógica pura sin DOM. Los
    // componentes que sí lo necesitan lo piden por archivo con
    // `// @vitest-environment happy-dom` (más liviano que jsdom y sin sus
    // problemas de interop ESM/CJS con paquetes recientes).
    environment: "node",
    setupFiles: ["./vitest.setup.ts"],
    // #093 — la parte pura del helper de auth de las Edge Functions (sin Deno).
    include: ["src/**/*.test.{ts,tsx}", "eslint-rules/**/*.test.ts", "supabase/functions/_shared/**/*.test.ts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
