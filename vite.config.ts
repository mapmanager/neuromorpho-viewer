/** Viewer build and optional NicePool Custom Element from the MWC checkout. */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, normalizePath, searchForWorkspaceRoot } from "vite";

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
  }],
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
