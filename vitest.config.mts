import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    env: { DATABASE_URL: process.env.TEST_DATABASE_URL || "postgresql://postgres:postgres@localhost:5432/facturation_test", DATABASE_URL_UNPOOLED: process.env.TEST_DATABASE_URL || "postgresql://postgres:postgres@localhost:5432/facturation_test" },
    globalSetup: ["./tests/global-setup.ts"],
    fileParallelism: false, // une seule base de test partagée
  },
});
