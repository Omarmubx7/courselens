import { defineConfig } from "vite";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

// The landing page. `npm run site:dev` to work on it, `npm run site:build` for site/dist.
export default defineConfig({
  root: here,
  base: "./",
  server: { port: 8322, strictPort: true, fs: { allow: [resolve(here, "..")] } },
  build: { chunkSizeWarningLimit: 600,
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: { input: { main: resolve(here, "index.html"), privacy: resolve(here, "privacy.html"), feedback: resolve(here, "feedback.html") } },
  },
});
