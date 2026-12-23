/**
 * Shared placeholder and helper text constants for form fields.
 * Used by AddLink popup and Options dialogs to keep guidance consistent.
 */

/** @type {string} Placeholder text for the alias input field. */
export const ALIAS_PLACEHOLDER = "e.g. my-shortcut";

/** @type {string} Helper text explaining alias pattern syntax. */
export const ALIAS_HELPER_TEXT =
  '"||" anchors to the host. A path segment containing "*" captures one value. ' +
  'Adjacent stars and labels (letters, numbers, "_" or "-") collapse into one capture; labels are ignored. ' +
  'Use "$1" through "$9" in the destination. Example: "gh/acme_context/*repo/*pr" → ' +
  '"https://github.com/acme/$1/pull/$2".';

/** @type {string} Placeholder text for the URL input field. */
export const URL_PLACEHOLDER = "https://example.com";

/** @type {string} Helper text for the URL input field. */
export const URL_HELPER_TEXT = "The URL this alias will redirect to";
