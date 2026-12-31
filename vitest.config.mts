import { resolve } from "node:path";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Unit and component tests. The end-to-end tests are Playwright's.
//
// The extension is `.mts` so that the file is loaded as an ES module; the
// package itself is not `"type": "module"`.

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    exclude: ["node_modules/**", ".next/**", "tests/e2e/**"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      exclude: [
        "src/app/**/page.tsx",
        "src/app/**/layout.tsx",
        "**/*.config.{ts,mts,mjs}",
      ],
    },
    // next-auth imports `next/server`. Inlining it lets Vite resolve that
    // import, so that the alias below applies to it.
    server: { deps: { inline: ["next-auth", "@auth/core"] } },
  },
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
      // See the stub for why.
      "server-only": resolve(
        import.meta.dirname,
        "./src/test/server-only-stub.ts",
      ),
      // Vitest does not resolve the bare `next/server` import that
      // next-auth makes; this points it at the file.
      "next/server": resolve(
        import.meta.dirname,
        "./node_modules/next/server.js",
      ),
    },
  },
});
