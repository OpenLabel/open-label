import { createServer, defineConfig, type Plugin, type ResolvedConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import fs from "fs";
import { componentTagger } from "lovable-tagger";
import { assetMarker, injectPrerenderedRoot, resolveAssetMarkers } from "./src/prerender/injectPrerender";

const ASSET_FILE = /\.(svg|png|jpe?g|gif|webp|avif|ico)$/i;
const MIME: Record<string, string> = {
  svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
  gif: "image/gif", webp: "image/webp", avif: "image/avif", ico: "image/x-icon",
};

/**
 * Renders the public landing page to static English HTML at build time and
 * places it inside #root of the built index.html, so clients that do not run
 * JavaScript (search engine first pass, AI assistants, directories) can read it.
 * A failure never breaks the build: index.html is then left as the empty shell.
 */
function prerenderLanding(): Plugin {
  let config: ResolvedConfig;
  return {
    name: "open-label:prerender-landing",
    apply: "build",
    configResolved(resolved) {
      config = resolved;
    },
    async writeBundle(_options, bundle) {
      if (config.build.ssr) return;
      const indexFile = path.resolve(config.root, config.build.outDir, "index.html");
      if (!fs.existsSync(indexFile)) return;

      // Source image -> file name the build gave it (images the build inlined are absent).
      const built = new Map<string, string>();
      for (const item of Object.values(bundle)) {
        if (item.type !== "asset") continue;
        for (const original of item.originalFileNames ?? []) {
          built.set(path.resolve(config.root, original), item.fileName);
        }
      }

      const server = await createServer({
        configFile: false,
        root: config.root,
        mode: config.mode,
        logLevel: "error",
        appType: "custom",
        server: { middlewareMode: true, hmr: false, watch: null },
        optimizeDeps: { noDiscovery: true, include: [] },
        resolve: { alias: { "@": path.resolve(config.root, "src") } },
        // Production JSX runtime: the build runs with NODE_ENV=production.
        esbuild: { jsx: "automatic", jsxDev: false },
        plugins: [
          {
            name: "open-label:prerender-stubs",
            enforce: "pre",
            load(id) {
              const file = id.split("?")[0];
              // No backend calls at build time: the landing page reads no data.
              if (file.endsWith("/src/integrations/supabase/client.ts")) return "export const supabase = {};";
              if (ASSET_FILE.test(file)) return `export default ${JSON.stringify(assetMarker(file))};`;
              return null;
            },
          },
        ],
      });
      try {
        const { renderLandingHtml } = await server.ssrLoadModule("/src/prerender/landing.tsx");
        const markup = resolveAssetMarkers(await renderLandingHtml(), (file) => {
          const fileName = built.get(file);
          if (fileName) return config.base + fileName;
          const ext = path.extname(file).slice(1).toLowerCase();
          return `data:${MIME[ext] ?? "application/octet-stream"};base64,${fs.readFileSync(file).toString("base64")}`;
        });
        const html = fs.readFileSync(indexFile, "utf8");
        fs.writeFileSync(indexFile, injectPrerenderedRoot(html, markup));
        config.logger.info(`prerendered landing page into index.html (${Math.round(markup.length / 1024)} kB)`);
      } catch (error) {
        config.logger.warn(
          `\nWARNING: the landing page could not be prerendered; index.html keeps an empty root.\n${
            error instanceof Error ? error.stack : String(error)
          }\n`,
        );
      } finally {
        await server.close();
      }
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [react(), mode === "development" && componentTagger(), prerenderLanding()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
