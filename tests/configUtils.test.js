/**
 * Tests for configUtils — sanitizeBookmarkTitle, normalizeFrom, normalizeTo,
 * stripAlias, cleanAlias, cleanUrl, and validateAlias.
 */

import { describe, it, expect } from "vitest";
import {
  sanitizeBookmarkTitle,
  normalizeFrom,
  normalizeTo,
  stripAlias,
  cleanAlias,
  cleanUrl,
  validateAlias,
  normalizeEntry,
  normalizeEntries,
  normalizeEntryForRedirect,
  normalizeEntriesForRedirect,
  findDuplicateEntry,
  resolveWildcardDestination,
  validateWildcardTemplate,
  safeDecodeURIComponent,
} from "../src/helpers/configUtils.js";

describe("sanitizeBookmarkTitle", () => {
  it("replaces # with /", () => {
    expect(sanitizeBookmarkTitle("section#anchor")).toBe("section/anchor");
  });

  it("replaces | with /", () => {
    expect(sanitizeBookmarkTitle("left|right")).toBe("left/right");
  });

  it("does not add spaces around /", () => {
    expect(sanitizeBookmarkTitle("3/26")).toBe("3/26");
    expect(sanitizeBookmarkTitle("2025/03/19")).toBe("2025/03/19");
  });

  it("preserves existing slashes without adding spaces", () => {
    expect(sanitizeBookmarkTitle("a / b")).toBe("a / b");
    expect(sanitizeBookmarkTitle("path/to/file")).toBe("path/to/file");
  });

  it("strips http:// protocol prefix", () => {
    expect(sanitizeBookmarkTitle("http://example.com/page")).toBe("example.com/page");
  });

  it("strips https:// protocol prefix", () => {
    expect(sanitizeBookmarkTitle("https://example.com/page")).toBe("example.com/page");
  });

  it("strips www. prefix", () => {
    expect(sanitizeBookmarkTitle("www.example.com")).toBe("example.com");
  });

  it("strips www2. prefix", () => {
    expect(sanitizeBookmarkTitle("www2.example.com")).toBe("example.com");
  });

  it("strips www3. prefix", () => {
    expect(sanitizeBookmarkTitle("www3.example.com")).toBe("example.com");
  });

  it("strips both protocol and www prefix", () => {
    expect(sanitizeBookmarkTitle("https://www.example.com/page")).toBe("example.com/page");
    expect(sanitizeBookmarkTitle("http://www2.example.com")).toBe("example.com");
  });

  it("collapses multiple spaces", () => {
    expect(sanitizeBookmarkTitle("hello   world")).toBe("hello world");
  });

  it("trims whitespace", () => {
    expect(sanitizeBookmarkTitle("  hello  ")).toBe("hello");
  });

  it("handles null/undefined", () => {
    expect(sanitizeBookmarkTitle(null)).toBe("");
    expect(sanitizeBookmarkTitle(undefined)).toBe("");
  });

  it("handles empty string", () => {
    expect(sanitizeBookmarkTitle("")).toBe("");
  });

  it("handles combined transformations", () => {
    expect(sanitizeBookmarkTitle("https://www.example.com/path#section")).toBe(
      "example.com/path/section",
    );
  });
});

describe("normalizeFrom", () => {
  it("adds || prefix and ^ suffix", () => {
    expect(normalizeFrom("example")).toBe("||example^");
  });

  it("does not double-add delimiters", () => {
    expect(normalizeFrom("||example^")).toBe("||example^");
  });

  it("lowercases", () => {
    expect(normalizeFrom("MyAlias")).toBe("||myalias^");
  });

  it("strips non-ASCII characters", () => {
    expect(normalizeFrom("test\u200Balias")).toBe("||testalias^");
  });

  it("trims whitespace", () => {
    expect(normalizeFrom("  foo  ")).toBe("||foo^");
  });
});

describe("normalizeTo", () => {
  it("adds https:// if no protocol", () => {
    expect(normalizeTo("example.com")).toBe("https://example.com");
  });

  it("preserves http://", () => {
    expect(normalizeTo("http://example.com")).toBe("http://example.com");
  });

  it("preserves https://", () => {
    expect(normalizeTo("https://example.com")).toBe("https://example.com");
  });

  it("lowercases static URLs", () => {
    expect(normalizeTo("Example.COM")).toBe("https://example.com");
  });

  it("preserves destination path case in wildcard templates", () => {
    expect(normalizeTo("https://Example.COM/Repo/$1")).toBe("https://example.com/Repo/$1");
  });

  it("trims whitespace", () => {
    expect(normalizeTo("  example.com  ")).toBe("https://example.com");
  });
});

describe("stripAlias", () => {
  it("strips || prefix and ^ suffix", () => {
    expect(stripAlias("||example^")).toBe("example");
  });

  it("handles bare alias without delimiters", () => {
    expect(stripAlias("example")).toBe("example");
  });

  it("handles only prefix", () => {
    expect(stripAlias("||example")).toBe("example");
  });

  it("handles only suffix", () => {
    expect(stripAlias("example^")).toBe("example");
  });
});

describe("cleanAlias", () => {
  it("trims and lowercases", () => {
    expect(cleanAlias("  MyAlias  ")).toBe("myalias");
  });

  it("strips non-ASCII", () => {
    expect(cleanAlias("test\u00A0alias")).toBe("testalias");
  });
});

describe("cleanUrl", () => {
  it("trims and lowercases", () => {
    expect(cleanUrl("  Example.COM  ")).toBe("https://example.com");
  });

  it("preserves existing protocol", () => {
    expect(cleanUrl("http://example.com")).toBe("http://example.com");
  });

  it("adds https:// if missing", () => {
    expect(cleanUrl("example.com")).toBe("https://example.com");
  });

  it("returns empty for empty input", () => {
    expect(cleanUrl("")).toBe("");
  });
});

describe("validateAlias", () => {
  it("returns error for empty input", () => {
    expect(validateAlias("")).toBeTruthy();
    expect(validateAlias("  ")).toBeTruthy();
  });

  it("returns null for valid alias", () => {
    expect(validateAlias("my-alias")).toBeNull();
  });

  it("warns about non-ASCII characters", () => {
    const result = validateAlias("test\u200B");
    expect(result).toContain("non-ASCII");
  });
});

describe("normalizeEntry", () => {
  it("normalizes {from, to} objects", () => {
    expect(normalizeEntry({ from: "a", to: "b" })).toMatchInlineSnapshot(`
      {
        "from": "a",
        "to": "b",
      }
    `);
  });

  it("normalizes [from, to] arrays", () => {
    expect(normalizeEntry(["a", "b"])).toMatchInlineSnapshot(`
      {
        "from": "a",
        "to": "b",
      }
    `);
  });

  it("returns null for invalid input", () => {
    expect(normalizeEntry(null)).toBeNull();
    expect(normalizeEntry("string")).toBeNull();
    expect(normalizeEntry([1])).toBeNull();
  });
});

describe("normalizeEntries", () => {
  it("normalizes a mixed array of valid and invalid entries", () => {
    const out = normalizeEntries([{ from: "a", to: "b" }, ["c", "d"], null, "not-entry"]);
    expect(out).toMatchInlineSnapshot(`
      [
        {
          "from": "a",
          "to": "b",
        },
        {
          "from": "c",
          "to": "d",
        },
      ]
    `);
  });

  it("returns [] for non-array input", () => {
    expect(normalizeEntries(null)).toEqual([]);
    expect(normalizeEntries("nope")).toEqual([]);
  });
});

describe("normalizeEntryForRedirect", () => {
  it("returns null for invalid shape", () => {
    expect(normalizeEntryForRedirect(null)).toBeNull();
  });

  it("returns a fully normalized {from, to} pair", () => {
    const out = normalizeEntryForRedirect({ from: "GH", to: "github.com" });
    expect(out.from).toBe("||gh^");
    expect(out.to).toBe("https://github.com");
  });

  it("normalizes array tuples", () => {
    const out = normalizeEntryForRedirect(["FOO", "foo.com"]);
    expect(out.from).toBe("||foo^");
    expect(out.to).toBe("https://foo.com");
  });

  it("compiles labeled wildcard path segments into positional captures", () => {
    const out = normalizeEntryForRedirect({
      from: "gh/acme_context/*repo/*pr",
      to: "https://github.com/acme/$1/pull/$2",
    });
    const match = new RegExp(out.regexFilter).exec("https://gh/acme_context/Acme-Repo/42");

    expect(match?.slice(1)).toEqual(["Acme-Repo", "42"]);
    expect(out.regexSubstitution).toBe("https://github.com/acme/\\1/pull/\\2");
  });

  it("collapses adjacent stars and token labels into one capture", () => {
    const out = normalizeEntryForRedirect({
      from: "gh/acme_context/*abc*123*",
      to: "https://github.com/$1",
    });
    const match = new RegExp(out.regexFilter).exec("http://gh/acme_context/Acme");

    expect(match?.slice(1)).toEqual(["Acme"]);
  });

  it("treats repeated stars and alpha-numeric labels as one token", () => {
    const out = normalizeEntryForRedirect({
      from: "gh/acme_context/**aZ0-9_",
      to: "https://github.com/$1",
    });
    const match = new RegExp(out.regexFilter).exec("http://gh/acme_context/Acme_1-Repo");

    expect(match?.slice(1)).toEqual(["Acme_1-Repo"]);
  });

  it("escapes literal dots in hosts and path segments", () => {
    const out = normalizeEntryForRedirect({
      from: "tools.example/v1.0/*repo",
      to: "https://code.example/$1",
    });
    const routeRegex = new RegExp(out.regexFilter);

    expect(routeRegex.exec("https://tools.example/V1.0/Acme")?.[1]).toBe("Acme");
    expect(routeRegex.test("https://toolsexample/v1x0/Acme")).toBe(false);
  });
});

describe("wildcard route templates", () => {
  it("expands matching route segments into the destination", () => {
    expect(
      resolveWildcardDestination(
        "gh/acme_context/*repo/*pr",
        "https://github.com/acme/$1/pull/$2",
        "gh/acme_context/Acme-Repo/42",
      ),
    ).toBe("https://github.com/acme/Acme-Repo/pull/42");
  });

  it("rejects unsafe or non-matching route segments", () => {
    const from = "gh/acme_context/*repo/*pr";
    const to = "https://github.com/acme/$1/pull/$2";
    expect(resolveWildcardDestination(from, to, "gh/acme_context/../42")).toBeNull();
    expect(resolveWildcardDestination(from, to, "gh/acme_context/Acme/42?tab=files")).toBeNull();
  });

  it("rejects wildcard tokens outside a valid host and path", () => {
    expect(validateWildcardTemplate("*gh/path/repo", "https://example.com/$1")).toContain(
      "valid host",
    );
  });

  it("rejects token labels with unsupported characters", () => {
    expect(validateWildcardTemplate("gh/path/*repo?", "https://example.com/$1")).toContain(
      "only letters",
    );
  });

  it("rejects empty path segments in wildcard routes", () => {
    expect(validateWildcardTemplate("gh/path//**", "https://example.com/$1")).toContain(
      "empty path segments",
    );
  });

  it("rejects wildcard routes with more than nine captures", () => {
    const from = "gh/*1/*2/*3/*4/*5/*6/*7/*8/*9/*10";
    expect(validateWildcardTemplate(from, "https://example.com/$1")).toContain(
      "at most 9 captures",
    );
  });

  it("rejects destination credentials and capture references in the host", () => {
    expect(validateWildcardTemplate("gh/path/*repo", "https://user:pass@example.com/$1")).toContain(
      "valid HTTP(S) URLs",
    );
    expect(validateWildcardTemplate("gh/path/*repo", "https://$1.example.com/repo")).toContain(
      "valid HTTP(S) URLs",
    );
  });

  it("rejects destinations that reference a missing capture", () => {
    expect(validateWildcardTemplate("gh/path/**", "https://example.com/$2")).toContain(
      "no matching wildcard",
    );
  });

  it("rejects capture references beyond Chrome DNR support", () => {
    expect(validateWildcardTemplate("gh/path/*repo", "https://example.com/$10")).toContain(
      "$1 through $9",
    );
  });
});

describe("normalizeEntriesForRedirect", () => {
  it("returns [] for non-array input", () => {
    expect(normalizeEntriesForRedirect(null)).toEqual([]);
  });

  it("keeps legacy static URL-filter wildcards unchanged", () => {
    const [entry] = normalizeEntriesForRedirect([
      { from: "gh/path/*", to: "https://example.com/fixed" },
    ]);
    expect(entry.urlFilter).toBeUndefined();
    expect(entry.regexFilter).toBeUndefined();
    expect(entry.to).toBe("https://example.com/fixed");
  });

  it("filters out null/invalid entries and returns the rest fully normalized", () => {
    const out = normalizeEntriesForRedirect([
      { from: "GH", to: "github.com" },
      null,
      ["GL", "gitlab.com"],
    ]);
    expect(out).toHaveLength(2);
    const froms = out.map((e) => e.from);
    expect(froms).toContain("||gh^");
    expect(froms).toContain("||gl^");
  });
});

describe("findDuplicateEntry", () => {
  it("returns null when no entries", () => {
    expect(findDuplicateEntry([], "x")).toBeNull();
  });

  it("returns null when alias is empty", () => {
    expect(findDuplicateEntry([{ from: "x", to: "y" }], "")).toBeNull();
  });

  it("returns null for non-array entries", () => {
    expect(findDuplicateEntry(null, "x")).toBeNull();
  });

  it("finds a duplicate by normalized from", () => {
    const result = findDuplicateEntry([{ from: "||gh^", to: "https://github.com" }], "gh");
    expect(result).not.toBeNull();
    expect(result.index).toBe(0);
  });

  it("skips the given skipIndex (edit mode)", () => {
    const entries = [
      { from: "||gh^", to: "https://github.com" },
      { from: "||gh^", to: "https://github.com/org" },
    ];
    expect(findDuplicateEntry(entries, "gh", 0).index).toBe(1);
    expect(findDuplicateEntry(entries, "gh", 1).index).toBe(0);
  });

  it("returns null when no entry matches", () => {
    expect(findDuplicateEntry([{ from: "||gh^", to: "https://github.com" }], "gl")).toBeNull();
  });

  it("skips entries that fail normalization", () => {
    const entries = [null, "not-entry", { from: "||gh^", to: "https://github.com" }];
    const result = findDuplicateEntry(entries, "gh");
    expect(result.index).toBe(2);
  });
});

describe("cleanAlias", () => {
  it("trims and lowercases", () => {
    expect(cleanAlias("  Hello  ")).toBe("hello");
  });

  it("strips non-ASCII characters", () => {
    expect(cleanAlias("ali\u200Bas")).toBe("alias");
  });
});

describe("stripAlias", () => {
  it("returns input as-is when no delimiters", () => {
    expect(stripAlias("bare")).toBe("bare");
  });

  it("returns empty for null/undefined", () => {
    expect(stripAlias(null)).toBe("");
    expect(stripAlias(undefined)).toBe("");
  });
});

describe("safeDecodeURIComponent", () => {
  it("decodes a well-formed percent-encoded string", () => {
    expect(safeDecodeURIComponent("My%20Cool%20Mock")).toBe("My Cool Mock");
  });

  it("returns the input unchanged when a lone % makes it undecodable", () => {
    // decodeURIComponent throws URIError: URI malformed on this input.
    expect(safeDecodeURIComponent("100%-Redesign")).toBe("100%-Redesign");
    expect(safeDecodeURIComponent("Bad%ZZ")).toBe("Bad%ZZ");
  });

  it("returns empty string for null/undefined", () => {
    expect(safeDecodeURIComponent(null)).toBe("");
    expect(safeDecodeURIComponent(undefined)).toBe("");
  });
});
