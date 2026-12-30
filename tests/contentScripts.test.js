/**
 * Tests for static content-script wiring that must stay in sync.
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const ROOT = resolve(import.meta.dirname, "..");

/**
 * Read a repository file as UTF-8 text.
 * @param {string} relativePath - Repository-relative path.
 * @returns {string} File contents.
 */
function readRepoFile(relativePath) {
  return readFileSync(resolve(ROOT, relativePath), "utf-8");
}

describe("content script wiring", () => {
  it("registers the CNBC custom style in manifest and build copy", () => {
    const manifest = JSON.parse(readRepoFile("src/manifest.json"));
    const cnbcEntry = manifest.content_scripts.find(
      (entry) =>
        Array.isArray(entry.matches) &&
        entry.matches.includes("https://www.cnbc.com/*") &&
        Array.isArray(entry.css) &&
        entry.css.includes("content/cnbc.css"),
    );

    expect(cnbcEntry).toMatchInlineSnapshot(`
      {
        "css": [
          "content/cnbc.css",
        ],
        "matches": [
          "https://www.cnbc.com/*",
        ],
      }
    `);
    expect(readRepoFile("vite.config.js")).toContain(
      'copyFileSync(resolve(__dirname, "src/content/cnbc.css"), join(contentDir, "cnbc.css"));',
    );
  });

  it("keeps the CNBC article unlock selectors", () => {
    expect(readRepoFile("src/content/cnbc.css")).toMatchInlineSnapshot(`
      "/** Custom styles for CNBC article pages. */
      .ArticleBody-extraData {
        display: block !important;
      }

      .ArticleBody-extraData,
      .xyz-data {
        display: block !important;
        line-height: 2rem !important;
        font-size: 1.25rem !important;
      }

      .ArticleGate-proGate {
        display: none !important;
      }
      "
    `);
  });
});
