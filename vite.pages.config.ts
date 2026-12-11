import { resolve } from "node:path";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

function normalizeBasePath(value: string | undefined): string {
  if (value === undefined) return "/rubiks-tower-solver/";
  const trimmed = value.replace(/^\/+|\/+$/g, "");
  return trimmed ? `/${trimmed}/` : "/";
}

export default defineConfig({
  root: resolve(import.meta.dirname, "static-site"),
  publicDir: resolve(import.meta.dirname, "public"),
  base: normalizeBasePath(process.env.PAGES_BASE_PATH),
  plugins: [react()],
  css: {
    postcss: import.meta.dirname,
  },
  worker: {
    format: "es",
  },
  build: {
    outDir: resolve(import.meta.dirname, "dist-pages"),
    emptyOutDir: true,
  },
});
