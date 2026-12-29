/** Viewer build with its analyzed examples and build details, and optional NicePool Custom Element from the MWC checkout. */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { buildInfo } from "./src/demo/build-info.ts";
import { buildExample } from "./src/demo/example-build.ts";
import { EXAMPLE_PMIDS, examplePath } from "./src/demo/example.ts";
import { defineConfig, normalizePath, searchForWorkspaceRoot } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// GitHub Pages project site needs a non-root base (set VITE_BASE in CI).
const base = process.env.VITE_BASE || "/";
const mwcRoot = resolve(process.env.NICEPOOL_ROOT || "../mapmanager-web-components");
const nicePoolEntry = normalizePath(resolve(mwcRoot, "packages/nicepool/dist-element/nicepool-element.js"));
const nicePoolAvailable = existsSync(nicePoolEntry);
if (process.env.NICEPOOL_ROOT && !nicePoolAvailable) {
  throw new Error(`NicePool build is missing: ${nicePoolEntry}`);
}

export default defineConfig({
  base,
  root: ".",
  plugins: [{
    name: "nicepool-element",
    resolveId(id) {
      if (id === "virtual:nicepool-element") return "\0virtual:nicepool-element";
    },
    load(id) {
      if (id !== "\0virtual:nicepool-element") return;
      return nicePoolAvailable
        ? `import ${JSON.stringify(nicePoolEntry)};`
        : `throw new Error("Build NicePool in the sibling checkout with npm run build:element --workspace @mapmanager/nicepool, then restart Vite.");`;
    },
  }, {
    name: "examples",
    configureServer(server) {
      for (const pmid of EXAMPLE_PMIDS) {
        let example: Promise<Uint8Array> | undefined;
        server.middlewares.use(base + examplePath(pmid), (_request, response, next) => {
          example ??= buildExample(pmid);
          example.then(file => response.setHeader("content-length", file.length).end(file), next);
        });
      }
    },
    async generateBundle() {
      for (const pmid of EXAMPLE_PMIDS) {
        this.emitFile({ type: "asset", fileName: examplePath(pmid), source: await buildExample(pmid) });
      }
    },
  }, {
    name: "build-info",
    transformIndexHtml: html => html.replace("%BUILD_INFO%", buildInfo(nicePoolAvailable ? mwcRoot : null)),
  },
  // Stores the viewer, plots and examples in the browser for offline use. A new version takes
  // over once every open viewer is closed ("prompt" without a prompt), never during work.
  VitePWA({
    registerType: "prompt",
    injectRegister: "script-defer",
    manifest: false, // public/manifest.webmanifest
    workbox: {
      globPatterns: ["**/*.{html,js,css,svg,png,webmanifest,gzip}"],
      maximumFileSizeToCacheInBytes: 10_000_000, // Plotly and the examples are 5 to 9 MB each.
      navigateFallbackDenylist: [/\/docs(\/|$)/], // The docs stay online only.
    },
  })],
  server: {
    port: 5180,
    open: false,
    fs: { allow: [searchForWorkspaceRoot("."), ...(nicePoolAvailable ? [mwcRoot] : [])] },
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
