/** Config normalization utilities for declarativeNetRequest redirect rules. */

/**
 * @typedef {Object} ConfigEntry
 * @property {string} from - A static URL filter or wildcard route source
 * @property {string} to - A destination URL or capture template (e.g. "https://example.com/$1")
 */

/**
 * @typedef {ConfigEntry & {regexFilter?: string, regexSubstitution?: string}} RedirectConfigEntry
 * A normalized redirect entry, with regex fields present for wildcard templates.
 */

/**
 * @typedef {ConfigEntry | [string, string]} RawConfigEntry
 * A config entry in either object `{from, to}` or array `[from, to]` format.
 */

/** @type {number} Maximum capture references supported by Chrome DNR substitutions. */
const MAX_WILDCARD_CAPTURES = 9;

/** @type {RegExp} Safe URL path-segment characters for wildcard captures. */
const SAFE_WILDCARD_SEGMENT = /^[A-Za-z0-9_-][A-Za-z0-9._~-]*$/;

/**
 * Normalize a single config entry to `{from, to}` object format.
 * Accepts both `{from, to}` objects and `[from, to]` arrays.
 *
 * @param {RawConfigEntry} item - A config entry in any supported format
 * @returns {ConfigEntry | null} Normalized entry, or null if the input is invalid
 */
export function normalizeEntry(item) {
  if (Array.isArray(item) && item.length === 2) {
    return { from: String(item[0] ?? ""), to: String(item[1] ?? "") };
  }
  if (item && typeof item === "object" && !Array.isArray(item)) {
    return { from: String(item.from ?? ""), to: String(item.to ?? "") };
  }
  return null;
}

/**
 * Normalize an array of raw config entries to `{from, to}` objects.
 * Filters out any entries that cannot be normalized.
 *
 * @param {RawConfigEntry[]} entries - Array of config entries in any supported format
 * @returns {ConfigEntry[]} Array of normalized entries
 */
export function normalizeEntries(entries) {
  if (!Array.isArray(entries)) return [];
  return entries.map(normalizeEntry).filter(Boolean);
}

/**
 * Normalize a static `from` field for use as a declarativeNetRequest urlFilter.
 * Ensures it starts with `||` and ends with `^`; wildcard templates compile separately.
 *
 * @param {string} from - The raw from value
 * @returns {string} Normalized urlFilter pattern
 */
export function normalizeFrom(from) {
  let result = String(from ?? "")
    .replace(/[^\x20-\x7E]/g, "") // Strip invisible/non-ASCII unicode characters
    .trim()
    .toLowerCase();
  if (!result.startsWith("||")) result = "||" + result;
  if (!result.endsWith("^")) result = result + "^";
  return result;
}

/**
 * Parse a wildcard route pattern into static path segments and captures.
 * Each path segment containing `*` becomes one capture; adjacent stars and labels collapse.
 * @param {string} from - Raw or normalized alias pattern
 * @returns {{host: string, segments: Array<{type: "literal", value: string} | {type: "capture", index: number}>, captureCount: number} | {error: string} | null}
 * Parsed route, an error, or null when the pattern has no wildcard
 */
function parseWildcardRoute(from) {
  let pattern = String(from ?? "")
    .replace(/[^\x20-\x7E]/g, "")
    .trim()
    .toLowerCase();
  if (pattern.startsWith("||")) pattern = pattern.slice(2);
  if (pattern.endsWith("^")) pattern = pattern.slice(0, -1);
  if (!pattern.includes("*")) return null;

  const slashIndex = pattern.indexOf("/");
  const host = slashIndex < 0 ? pattern : pattern.slice(0, slashIndex);
  const labels = host.split(".");
  if (
    host.includes("*") ||
    !host ||
    labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label))
  ) {
    return { error: "Wildcard tokens must appear after a valid host." };
  }
  if (slashIndex < 0) return { error: "Wildcard tokens must appear in URL path segments." };

  const rawSegments = pattern.slice(slashIndex + 1).split("/");
  if (rawSegments.at(-1) === "") rawSegments.pop();
  if (!rawSegments.length || rawSegments.some((segment) => !segment)) {
    return { error: "Wildcard routes cannot contain empty path segments." };
  }

  let captureCount = 0;
  const segments = [];
  for (const segment of rawSegments) {
    if (segment.includes("*")) {
      if (!/^[a-z0-9_*-]+$/.test(segment)) {
        return {
          error:
            "Wildcard path segments may contain only letters, numbers, underscores, hyphens, and stars.",
        };
      }
      captureCount++;
      segments.push({ type: "capture", index: captureCount });
      continue;
    }

    if (!/^[a-z0-9._~-]+$/.test(segment)) {
      return {
        error: "Wildcard routes support only simple URL path segments.",
      };
    }
    segments.push({ type: "literal", value: segment });
  }

  if (captureCount > MAX_WILDCARD_CAPTURES) {
    return {
      error: `Wildcard routes support at most ${MAX_WILDCARD_CAPTURES} captures.`,
    };
  }
  return { host, segments, captureCount };
}

/**
 * Convert a literal URL segment to a regex that preserves URL-filter case-insensitivity.
 * @param {string} value - Literal segment text
 * @returns {string} Regex-escaped, ASCII case-insensitive segment
 */
function escapeWildcardLiteral(value) {
  return [...value]
    .map((character) => {
      if (/[a-z]/.test(character)) return `[${character}${character.toUpperCase()}]`;
      return character.replace(/[.*+?^${}()|[\\]\\]/g, "\\$&");
    })
    .join("");
}

/**
 * Build a Chrome DNR regex filter from a parsed wildcard route.
 * @param {{host: string, segments: Array<{type: "literal", value: string} | {type: "capture", index: number}>}} route
 * @returns {string} Regex filter with one capture group per wildcard path segment
 */
function buildWildcardRegexFilter(route) {
  const hostPattern = route.host.split(".").map(escapeWildcardLiteral).join("\\.");
  const pathPattern = route.segments
    .map((segment) =>
      segment.type === "capture"
        ? "([A-Za-z0-9_-][A-Za-z0-9._~-]*)"
        : escapeWildcardLiteral(segment.value),
    )
    .join("/");
  return `^https?://(?:[A-Za-z0-9-]+\\.)*${hostPattern}(?::[0-9]+)?/${pathPattern}/?$`;
}

/**
 * Normalize an HTTP(S) destination while preserving path case and capture placeholders.
 * @param {string} to - Destination URL or host/path template
 * @returns {string | null} Normalized HTTP(S) URL, or null when invalid
 */
function normalizeWildcardDestination(to) {
  let value = String(to ?? "").trim();
  if (!value) return null;
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;

  try {
    const url = new URL(value);
    if (!/^https?:$/.test(url.protocol) || !url.hostname || url.username || url.password)
      return null;
    if (url.host.includes("$")) return null;
    return url.href;
  } catch {
    return null;
  }
}

/**
 * Compile a wildcard route only when its destination uses numeric capture references.
 * @param {string} from - Source route pattern
 * @param {string} to - Destination URL template
 * @returns {{valid: true, destination: string, regexFilter: string, regexSubstitution: string, route: object} | {valid: false, error: string} | null}
 * Compiled route, validation error, or null for a static redirect
 */
function compileWildcardRoute(from, to) {
  const references = [...String(to ?? "").matchAll(/\$(\d+)/g)].map((match) => Number(match[1]));
  if (!hasWildcardTemplate(from, to)) return null;

  const route = parseWildcardRoute(from);
  if (!route)
    return {
      valid: false,
      error: "Destination references require wildcard path segments.",
    };
  if ("error" in route) return { valid: false, error: route.error };

  const unsupportedReference = references.find(
    (reference) => reference < 1 || reference > MAX_WILDCARD_CAPTURES,
  );
  if (unsupportedReference !== undefined) {
    return {
      valid: false,
      error: `Destination references must use $1 through $${MAX_WILDCARD_CAPTURES}.`,
    };
  }
  const missingReference = references.find((reference) => reference > route.captureCount);
  if (missingReference !== undefined) {
    return {
      valid: false,
      error: `Destination reference $${missingReference} has no matching wildcard.`,
    };
  }

  const destination = normalizeWildcardDestination(to);
  if (!destination)
    return {
      valid: false,
      error: "Wildcard destinations must be valid HTTP(S) URLs.",
    };

  return {
    valid: true,
    destination,
    regexFilter: buildWildcardRegexFilter(route),
    regexSubstitution: destination.replace(/\$(\d+)/g, (_match, reference) => `\\${reference}`),
    route,
  };
}

/**
 * Check whether an entry uses wildcard captures in its destination template.
 * @param {string} from - Source route pattern
 * @param {string} to - Destination URL template
 * @returns {boolean} Whether the entry uses dynamic path captures
 */
export function hasWildcardTemplate(from, to) {
  return String(from ?? "").includes("*") && /\$(\d+)/.test(String(to ?? ""));
}

/**
 * Validate a wildcard route and its destination references.
 * @param {string} from - Source route pattern
 * @param {string} to - Destination URL template
 * @returns {string | null} Validation error or null when valid or static
 */
export function validateWildcardTemplate(from, to) {
  const compiled = compileWildcardRoute(from, to);
  return compiled && !compiled.valid ? compiled.error : null;
}

/**
 * Validate wildcard templates in a config array before persistence.
 * @param {RawConfigEntry[]} entries - Redirect config entries
 * @returns {string | null} First indexed validation error, or null
 */
export function validateWildcardEntries(entries) {
  if (!Array.isArray(entries)) return null;
  for (let index = 0; index < entries.length; index++) {
    const entry = normalizeEntry(entries[index]);
    if (!entry) continue;
    const error = validateWildcardTemplate(entry.from, entry.to);
    if (error) return `Config entry ${index + 1}: ${error}`;
  }
  return null;
}

/**
 * Match an omnibox route input against a wildcard template and expand its destination.
 * @param {string} from - Source route pattern
 * @param {string} to - Destination URL template
 * @param {string} input - Bare route or HTTP(S) URL entered by the user
 * @returns {string | null} Expanded URL, or null when input does not match
 */
export function resolveWildcardDestination(from, to, input) {
  const compiled = compileWildcardRoute(from, to);
  if (!compiled?.valid) return null;

  let host;
  let pathname;
  const value = String(input ?? "").trim();
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      if (url.search || url.hash) return null;
      host = url.hostname.toLowerCase();
      pathname = url.pathname;
    } catch {
      return null;
    }
  } else {
    let routeInput = value;
    if (routeInput.startsWith("||")) routeInput = routeInput.slice(2);
    if (routeInput.endsWith("^")) routeInput = routeInput.slice(0, -1);
    const slashIndex = routeInput.indexOf("/");
    if (slashIndex < 0) return null;
    host = routeInput.slice(0, slashIndex).toLowerCase();
    pathname = `/${routeInput.slice(slashIndex + 1)}`;
  }

  if (host !== compiled.route.host && !host.endsWith(`.${compiled.route.host}`)) return null;
  const inputSegments = pathname.split("/").slice(1);
  if (inputSegments.at(-1) === "") inputSegments.pop();
  if (inputSegments.length !== compiled.route.segments.length) return null;

  const captures = [];
  for (let index = 0; index < inputSegments.length; index++) {
    const inputSegment = inputSegments[index];
    const patternSegment = compiled.route.segments[index];
    if (patternSegment.type === "capture") {
      if (!SAFE_WILDCARD_SEGMENT.test(inputSegment)) return null;
      captures.push(inputSegment);
      continue;
    }
    if (inputSegment.toLowerCase() !== patternSegment.value) return null;
  }

  return compiled.destination.replace(
    /\$(\d+)/g,
    (_match, reference) => captures[Number(reference) - 1],
  );
}

/**
 * Normalize the `to` field to HTTP(S); preserve path case when it contains capture references.
 *
 * @param {string} to - The raw destination URL
 * @returns {string} URL with protocol prefix
 */
export function normalizeTo(to) {
  const raw = String(to ?? "").trim();
  if (/\$\d+/.test(raw)) {
    const normalizedTemplate = normalizeWildcardDestination(raw);
    if (normalizedTemplate) return normalizedTemplate;
  }

  let result = raw.toLowerCase();
  if (!result.startsWith("http://") && !result.startsWith("https://")) {
    result = "https://" + result;
  }
  return result;
}

/**
 * Normalize a config entry and compile a wildcard destination template when present.
 * Static entries retain their current URL-filter shape.
 * @param {RawConfigEntry} item - A config entry in any supported format
 * @returns {RedirectConfigEntry | null} Normalized redirect data, or null when invalid
 */
export function normalizeEntryForRedirect(item) {
  const entry = normalizeEntry(item);
  if (!entry) return null;

  const wildcardTemplate = compileWildcardRoute(entry.from, entry.to);
  if (wildcardTemplate) {
    if (!wildcardTemplate.valid) return null;
    return {
      from: normalizeFrom(entry.from),
      to: wildcardTemplate.destination,
      regexFilter: wildcardTemplate.regexFilter,
      regexSubstitution: wildcardTemplate.regexSubstitution,
    };
  }

  const from = normalizeFrom(entry.from);
  const to = normalizeTo(entry.to);

  if (!from || !to) return null;
  return { from, to };
}

/**
 * Normalize raw config entries for static filters or wildcard redirect templates.
 * Filters out invalid entries and includes regex fields for valid capture templates.
 *
 * @param {RawConfigEntry[]} entries - Array of config entries in any supported format
 * @returns {RedirectConfigEntry[]} Array of fully normalized entries ready for redirect rules
 */
export function normalizeEntriesForRedirect(entries) {
  if (!Array.isArray(entries)) return [];
  return entries.map(normalizeEntryForRedirect).filter(Boolean);
}

/**
 * @typedef {Object} DuplicateResult
 * @property {number} index - The index of the duplicate entry in the original array
 * @property {ConfigEntry} entry - The normalized duplicate entry
 */

/**
 * Strip the `||` prefix and `^` suffix from an alias to get the bare keyword.
 *
 * @param {string} alias - The raw alias (may or may not have delimiters)
 * @returns {string} The bare alias without declarativeNetRequest delimiters
 */
export function stripAlias(alias) {
  let result = String(alias ?? "");
  if (result.startsWith("||")) result = result.slice(2);
  if (result.endsWith("^")) result = result.slice(0, -1);
  return result;
}

/**
 * Clean a user-entered alias: trim whitespace and lowercase.
 *
 * @param {string} value - Raw user input
 * @returns {string} Cleaned alias
 */
export function cleanAlias(value) {
  return value
    .replace(/[^\x20-\x7E]/g, "") // Strip invisible/non-ASCII unicode characters
    .trim()
    .toLowerCase();
}

/**
 * Validate an alias for issues that would break declarativeNetRequest rules.
 * Returns an error message string if invalid, or null if valid.
 *
 * @param {string} value - The alias to validate
 * @returns {string | null} Error message or null
 */
export function validateAlias(value) {
  if (!value || !value.trim()) return "Please enter a link alias.";
  if (/[^\x20-\x7E]/.test(value))
    return `Alias "${value}" contains invisible or non-ASCII characters. They will be stripped automatically.`;
  return null;
}

/**
 * Clean a user-entered URL; preserve path case in capture templates and lowercase static URLs.
 *
 * @param {string} value - Raw user input
 * @returns {string} Cleaned URL with protocol
 */
export function cleanUrl(value) {
  const raw = String(value ?? "").trim();
  if (/\$\d+/.test(raw)) {
    const normalizedTemplate = normalizeWildcardDestination(raw);
    if (normalizedTemplate) return normalizedTemplate;
  }

  let result = raw.toLowerCase();
  if (result && !result.startsWith("http://") && !result.startsWith("https://")) {
    result = "https://" + result;
  }
  return result;
}

/**
 * Percent-decode a URI component without throwing.
 *
 * `decodeURIComponent` raises `URIError: URI malformed` when the input holds a
 * literal `%` that is not followed by two hex digits (e.g. the Figma slug
 * `100%-Redesign`). Returns the input unchanged in that case.
 *
 * @param {string} value - The possibly percent-encoded string
 * @returns {string} The decoded string, or the original when it cannot be decoded
 */
export function safeDecodeURIComponent(value) {
  const str = String(value ?? "");
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

/**
 * Sanitize a bookmark title for safe display in external consumers.
 * - Replaces `#` and `|` with `/` to avoid misinterpretation as
 *   markdown headers or nav schema separators.
 *
 * @param {string} title
 * @returns {string}
 */
export function sanitizeBookmarkTitle(title) {
  return String(title ?? "")
    .replace(/^https?:\/\//, "")
    .replace(/^www\d*\./, "")
    .replace(/[#|]/g, "/")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Find an existing entry with the same static alias or wildcard route shape.
 * Wildcard label text does not affect route identity.
 *
 * @param {RawConfigEntry[]} entries - The current config entries (any format)
 * @param {string} alias - The alias to check (raw user input, will be normalized)
 * @param {number} [skipIndex=-1] - Index to skip (for edit mode, so the entry being edited is not matched)
 * @returns {DuplicateResult | null} The duplicate entry and its index, or null if no duplicate
 */
export function findDuplicateEntry(entries, alias, skipIndex = -1) {
  if (!Array.isArray(entries) || !alias) return null;

  const normalizedAlias = normalizeFrom(alias.trim()).toLowerCase();
  const aliasRoute = parseWildcardRoute(alias);
  const aliasRegexFilter =
    aliasRoute && !("error" in aliasRoute) ? buildWildcardRegexFilter(aliasRoute) : null;

  for (let i = 0; i < entries.length; i++) {
    if (i === skipIndex) continue;
    const entry = normalizeEntry(entries[i]);
    if (!entry) continue;
    const existingTemplate = compileWildcardRoute(entry.from, entry.to);
    const sameWildcardRoute =
      aliasRegexFilter &&
      existingTemplate?.valid &&
      aliasRegexFilter === existingTemplate.regexFilter;
    if (sameWildcardRoute || normalizeFrom(entry.from).toLowerCase() === normalizedAlias) {
      return { index: i, entry };
    }
  }
  return null;
}
