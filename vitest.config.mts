import { configDefaults, defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["**/*.test.ts"],
    exclude: [...configDefaults.exclude, ".next/**"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "@slipnote/config": path.resolve(__dirname, "packages/config/src/index.ts"),
      "@slipnote/print-engine": path.resolve(__dirname, "packages/print-engine/src/index.ts"),
    },
  },
});