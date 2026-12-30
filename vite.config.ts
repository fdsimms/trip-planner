import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { readdirSync, readFileSync } from "node:fs";
import type { Plugin } from "vite";

/**
 * What pdf.js asks for only when a PDF needs it (web/src/pdf.ts): how Japanese, Chinese and Korean text is written, the fonts a PDF may leave out, and the
 * pictures of scanned pages. They go beside the other files, with the version in their address, because a phone keeps them for good.
 */
const pdfjs = "node_modules/pdfjs-dist/", version = JSON.parse(readFileSync(`${pdfjs}package.json`, "utf8")).version as string;
const PDF_FILES = `/assets/pdf-${version}/`;
const pdfFiles = (): Plugin => {
  const all = ["cmaps", "standard_fonts", "wasm"].flatMap((dir) => readdirSync(pdfjs + dir).filter((f) => /\.(bcmap|pfb|ttf)$|_nowasm_fallback\.js$/.test(f)).map((f) => ({ name: `${dir}/${f}`, from: `${pdfjs}${dir}/${f}` })));
  return {
    name: "pdf-files",
    generateBundle() { for (const f of all) this.emitFile({ type: "asset", fileName: `${PDF_FILES.slice(1)}${f.name}`, source: readFileSync(f.from) }); },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const f = all.find((x) => req.url === PDF_FILES + x.name);
        if (!f) return next();
        if (f.name.endsWith(".js")) res.setHeader("Content-Type", "text/javascript");
        res.end(readFileSync(f.from));
      });
    },
  };
};

// The server serves the built app itself, so everything is on one address. In development, Vite passes /api along.
export default defineConfig({
  root: "web",
  plugins: [react(), pdfFiles()],
  define: { PDF_FILES: JSON.stringify(PDF_FILES) },
  build: { outDir: "../dist", emptyOutDir: true },
  server: { port: 5173, proxy: { "/api": { target: "http://localhost:8787", changeOrigin: false } } },
  test: {
    root: ".", include: ["server/test/**/*.test.ts"], environment: "node",
    // Node reads the app's files itself. Vite would look for Expo's settings first, and Expo is only installed in phone/, where it isn't needed to run the tests.
    server: { deps: { external: [/\/phone\//] } },
  },
});
