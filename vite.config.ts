import { defineConfig } from "vite";

// GitHub Pages project site needs a non-root base (set VITE_BASE in CI).
const base = process.env.VITE_BASE || "/";

export default defineConfig({
  base,
  root: ".",
  server: {
    port: 5180,
    open: false,
    // Dev-only proxy: browser CORS often blocks neuromorpho.org.
    proxy: {
      "/nmo-api": {
        target: "https://neuromorpho.org",
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path.replace(/^\/nmo-api/, ""),
      },
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
