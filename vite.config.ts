import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// The server serves the built app itself, so everything is on one address. In development, Vite passes /api along.
export default defineConfig({
  root: "web",
  plugins: [react()],
  build: { outDir: "../dist", emptyOutDir: true },
  server: { port: 5173, proxy: { "/api": { target: "http://localhost:8787", changeOrigin: false } } },
  test: { root: ".", include: ["server/test/**/*.test.ts"], environment: "node" },
});
