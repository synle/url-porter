/** Vite build configuration for URL Porter Chrome Extension. */
import { defineConfig } from "vite";
import { resolve, dirname, join } from "path";
import { fileURLToPath } from "url";
import {
  copyFileSync,
  mkdirSync,
  existsSync,
  readFileSync,
  writeFileSync,
  rmSync,
  readdirSync,
} from "fs";
import react from "@vitejs/plugin-react";

const __dirname = dirname(fileURLToPath(import.meta.url));

const isDev = process.argv.includes("--watch");

export default defineConfig({
  test: {
    environment: "jsdom",
    coverage: {
      provider: "v8",
      reporter: ["text", "text-summary", "json-summary", "html"],
      reportsDirectory: "coverage",
      // Explicit source globs only — never `**/*`.
      include: ["src/**/*.{js,jsx,ts,tsx}"],
      exclude: [
        "src/**/*.{test,spec}.{js,jsx,ts,tsx}",
        "src/**/*.d.ts",
        "scripts/**",
        ".env*",
        "**/secret*",
        "**/credential*",
        "**/*.pem",
        "**/*.key",
        "**/*.p12",
        "assets/binaries/**",
        "secrets/**",
      ],
      // Coverage floor raised from the v1.84.0 baseline (20% / 20%) once we
      // built out unit-test coverage for helpers, background, and content scripts.
      // The numbers are 1-2pt below the actual stable values to give CI a small
      // flake margin. Raise these as coverage improves; never lower them.
      thresholds: {
        lines: 75,
        statements: 73,
        branches: 60,
        functions: 70,
      },
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    // Chrome refuses `<link rel="modulepreload" crossorigin>` hints on
    // `chrome-extension://` pages ("cross-world extension resource mismatch"),
    // so every preload Vite emits is fetched, discarded, and logged as a console
    // warning. Extension chunks are local, so drop the hints entirely.
    modulePreload: false,
    rollupOptions: {
      input: {
        options: resolve(__dirname, "src/pages/options/options.html"),
        newtab: resolve(__dirname, "src/pages/newtab/newtab.html"),
        addlink: resolve(__dirname, "src/pages/addlink/addlink.html"),
        addrule: resolve(__dirname, "src/pages/addrule/addrule.html"),
        history: resolve(__dirname, "src/pages/history/history.html"),
        background: resolve(__dirname, "src/background/background.js"),
      },
      output: {
        entryFileNames: (chunkInfo) => {
          if (chunkInfo.name === "background") {
            return "background/background.js";
          }
          return "pages/[name]/[name].js";
        },
        chunkFileNames: "chunks/[name]-[hash].js",
        assetFileNames: (assetInfo) => {
          if (assetInfo.name.endsWith(".css")) {
            return "assets/[name].[ext]";
          }
          return "assets/[name]-[hash].[ext]";
        },
      },
    },
  },
  publicDir: "public",
  plugins: [
    react(),
    {
      name: "copy-manifest",
      /** Copy manifest, content scripts, and dev-reload assets to dist/. @returns {void} */
      closeBundle() {
        const manifestDest = resolve(__dirname, "dist/manifest.json");
        copyFileSync(resolve(__dirname, "src/manifest.json"), manifestDest);
        const manifest = JSON.parse(readFileSync(manifestDest, "utf-8"));
        const pkg = JSON.parse(readFileSync(resolve(__dirname, "package.json"), "utf-8"));
        manifest.version = pkg.version;
        if (isDev) {
          manifest.name = "URL Porter (DEV)";

          // Write timestamp file for dev-reload polling
          writeFileSync(resolve(__dirname, "dist/reload-timestamp.txt"), Date.now().toString());

          // Copy dev-reload script and inject import into background.js
          copyFileSync(
            resolve(__dirname, "src/background/dev-reload.js"),
            resolve(__dirname, "dist/background/dev-reload.js"),
          );
          const bgPath = resolve(__dirname, "dist/background/background.js");
          const bgContent = readFileSync(bgPath, "utf-8");
          writeFileSync(bgPath, `import "./dev-reload.js";\n${bgContent}`);
        }
        writeFileSync(manifestDest, JSON.stringify(manifest, null, 2));
        // Copy content scripts
        const contentDir = resolve(__dirname, "dist/content");
        mkdirSync(contentDir, { recursive: true });
        copyFileSync(resolve(__dirname, "src/content/keep.css"), join(contentDir, "keep.css"));
        copyFileSync(resolve(__dirname, "src/content/keep.js"), join(contentDir, "keep.js"));
        copyFileSync(resolve(__dirname, "src/content/cnbc.css"), join(contentDir, "cnbc.css"));
        copyFileSync(resolve(__dirname, "src/content/fav.js"), join(contentDir, "fav.js"));
        copyFileSync(
          resolve(__dirname, "src/content/content-utils.js"),
          join(contentDir, "content-utils.js"),
        );
        copyFileSync(
          resolve(__dirname, "src/content/pr-status-github.js"),
          join(contentDir, "pr-status-github.js"),
        );
        copyFileSync(
          resolve(__dirname, "src/content/pr-status-azure.js"),
          join(contentDir, "pr-status-azure.js"),
        );
        copyFileSync(
          resolve(__dirname, "src/content/jira-status.js"),
          join(contentDir, "jira-status.js"),
        );
        for (const name of ["diagnostics.js", "format-detect.js", "raw-formatter.js"]) {
          copyFileSync(resolve(__dirname, "src/content", name), join(contentDir, name));
        }
        // Vendor Prettier standalone ESM + plugins; raw-formatter.js lazy-imports them.
        const prettierSrc = resolve(__dirname, "node_modules/prettier");
        const prettierDest = resolve(__dirname, "dist/vendor/prettier");
        mkdirSync(join(prettierDest, "plugins"), { recursive: true });
        copyFileSync(join(prettierSrc, "standalone.mjs"), join(prettierDest, "standalone.mjs"));
        for (const file of readdirSync(join(prettierSrc, "plugins"))) {
          if (!file.endsWith(".mjs")) continue;
          copyFileSync(join(prettierSrc, "plugins", file), join(prettierDest, "plugins", file));
        }
        // Vendor marked ESM; raw-formatter.js lazy-imports it for the Markdown preview.
        const markedDest = resolve(__dirname, "dist/vendor/marked");
        mkdirSync(markedDest, { recursive: true });
        copyFileSync(
          resolve(__dirname, "node_modules/marked/lib/marked.esm.js"),
          join(markedDest, "marked.esm.js"),
        );
        // Vendor @andypf/json-viewer (self-contained IIFE web component) for the JSON tree preview.
        const jsonViewerDest = resolve(__dirname, "dist/vendor/json-viewer");
        mkdirSync(jsonViewerDest, { recursive: true });
        copyFileSync(
          resolve(__dirname, "node_modules/@andypf/json-viewer/dist/iife/index.js"),
          join(jsonViewerDest, "json-viewer.js"),
        );
        // Static selection viewer page (opened from the "Preview / Format Selection" context menus).
        const viewerDest = resolve(__dirname, "dist/viewer");
        mkdirSync(viewerDest, { recursive: true });
        for (const name of [
          "textview.html",
          "textview.js",
          "jsonview.html",
          "jsonview.js",
          "mdview.html",
          "mdview.js",
        ]) {
          copyFileSync(resolve(__dirname, "src/viewer", name), join(viewerDest, name));
        }
      },
    },
    {
      name: "move-html",
      /** Move HTML files from dist/src/pages/ to dist/pages/ and fix asset paths. @returns {void} */
      closeBundle() {
        // Move HTML files from dist/src/pages to dist/pages
        const srcPagesDir = resolve(__dirname, "dist/src/pages");
        const destPagesDir = resolve(__dirname, "dist/pages");

        if (existsSync(srcPagesDir)) {
          ["options", "newtab", "addlink", "addrule", "history"].forEach((page) => {
            const srcFile = join(srcPagesDir, page, `${page}.html`);
            const destDir = join(destPagesDir, page);
            const destFile = join(destDir, `${page}.html`);

            if (existsSync(srcFile)) {
              mkdirSync(destDir, { recursive: true });

              // Read, fix paths, and write
              let content = readFileSync(srcFile, "utf-8");

              // Fix script and link paths to be relative
              content = content.replace(/src="\/pages\/[^/]+\/([^"]+)"/g, 'src="./$1"');
              content = content.replace(/href="\/chunks\/([^"]+)"/g, 'href="../../chunks/$1"');
              content = content.replace(/href="\/assets\/([^"]+)"/g, 'href="../../assets/$1"');

              // Fix newtab.html link to options
              if (page === "newtab") {
                content = content.replace(
                  /href="\/src\/pages\/options\/options\.html"/g,
                  'href="../options/options.html"',
                );
              }

              writeFileSync(destFile, content);
            }
          });

          // Clean up src directory
          rmSync(resolve(__dirname, "dist/src"), {
            recursive: true,
            force: true,
          });
        }
      },
    },
  ],
});
