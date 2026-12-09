import { defineConfig } from "vite";

export default defineConfig({
  root: ".",
  server: {
    port: 5180,
    open: false,
    // Browser cannot call neuromorpho.org directly (CORS / TLS). Dev-only proxy.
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
