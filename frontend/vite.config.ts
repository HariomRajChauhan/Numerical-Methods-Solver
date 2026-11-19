import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

// JSON "bundle visualizer": lists the npm packages whose modules actually end
// up in each emitted chunk. generate-notices.mjs cross-checks this against the
// committed inventory so notices never advertise an unshipped dependency.
function bundleInventory(): Plugin {
  return {
    name: "nms-bundle-inventory",
    apply: "build",
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle)
        .filter((item) => item.type === "chunk")
        .map((chunk) => {
          const ids = chunk.moduleIds.filter((id: string) => id.includes("node_modules"));
          const packages = new Set<string>();
          for (const id of ids) {
            const match = id.replace(/\\/g, "/").match(/node_modules\/((?:@[^/]+\/)?[^/]+)/);
            if (match) packages.add(match[1]);
          }
          return {
            fileName: chunk.fileName,
            nodeModuleCount: ids.length,
            packages: [...packages].sort(),
          };
        })
        .sort((a, b) => a.fileName.localeCompare(b.fileName));
      this.emitFile({
        type: "asset",
        fileName: ".vite/bundle-inventory.json",
        source: `${JSON.stringify({ chunks }, null, 2)}\n`,
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), bundleInventory()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      // Local dev: forward API calls to the FastAPI backend so requests are
      // same-origin (no CORS preflight, works from localhost/127.0.0.1/LAN).
      "/api": {
        target: "http://localhost:8000",
        changeOrigin: true,
      },
    },
  },
  preview: {
    proxy: {
      // Keep `vite preview` usable for Lighthouse and manual checks.
      "/api": {
        target: "http://localhost:8000",
        changeOrigin: true,
      },
    },
  },
  build: {
    // Emitted as dist/.vite/manifest.json. The notices check uses it to list
    // only npm packages that are actually present in the built bundle.
    manifest: true,
    chunkSizeWarningLimit: 800,
    rolldownOptions: {
      output: {
        manualChunks(id: string) {
          if (!id.includes("node_modules")) return undefined;
          // Plotly, mathjs and KaTeX are imported on demand, so each gets its
          // own chunk and stays out of the initial route payload.
          if (id.includes("plotly")) return "vendor-plotly";
          if (id.includes("mathjs")) return "vendor-mathjs";
          if (id.includes("katex")) return "vendor-katex";
          return "vendor";
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    css: false,
    exclude: [
      "**/node_modules/**",
      "**/dist/**",
      "src/test/e2e/**",
    ],
  },
});
