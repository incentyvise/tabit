import path from "node:path";
import { defineConfig } from "vitest/config";

// On its own, so tests don't run the router plugin of vite.config.ts.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "./src") } },
  test: { name: "admin", include: ["src/**/*.test.ts"] },
});
