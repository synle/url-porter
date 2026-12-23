/** Sync settings dialog for fetching config from a remote server URL. */
import { useState, useEffect } from "react";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
  TextField,
  Button,
} from "@mui/material";
import {
  getSyncUrl,
  setSyncUrlToStorage,
  setConfig,
  saveHomepageUrl,
  isValidUrl,
  DEFAULT_SYNC_URL,
} from "../helpers/storage.js";
import { validateWildcardEntries } from "../helpers/configUtils.js";
import { parse as parseJsonc, printParseErrorCode } from "jsonc-parser";

/**
 * Dialog component for syncing settings from a remote server URL.
 *
 * @param {object} props
 * @param {boolean} props.open - Whether the dialog is visible
 * @param {() => void} props.onClose - Callback to close the dialog
 * @param {(response: object) => void} props.onSuccess - Callback on successful sync
 * @param {(message: string) => void} props.onError - Callback on sync failure
 * @returns {React.ReactElement}
 */
export default function SyncDialog({ open, onClose, onSuccess, onError }) {
  const [syncUrl, setSyncUrl] = useState(DEFAULT_SYNC_URL);

  useEffect(() => {
    if (open) {
      getSyncUrl().then(setSyncUrl);
    }
  }, [open]);

  /**
   * Validate the URL and wildcard templates, then apply fetched JSONC config to local storage.
   * @returns {Promise<void>}
   */
  const handleSyncSubmit = async () => {
    if (!isValidUrl(syncUrl)) {
      onError("Please enter a valid URL starting with http:// or https://");
      return;
    }

    await setSyncUrlToStorage(syncUrl);

    try {
      const res = await fetch(syncUrl, { method: "GET" });
      if (!res.ok) throw new Error("Failed to sync settings from server");

      const parseErrors = [];
      const ajaxResponse = parseJsonc(await res.text(), parseErrors, {
        allowTrailingComma: true,
      });
      if (parseErrors.length) {
        const { error, offset } = parseErrors[0];
        throw new Error(`Invalid JSONC: ${printParseErrorCode(error)} at offset ${offset}`);
      }
      if (
        !ajaxResponse ||
        typeof ajaxResponse !== "object" ||
        !("homepage" in ajaxResponse) ||
        !("configs" in ajaxResponse)
      ) {
        throw new Error("Invalid response format");
      }

      const configs = ajaxResponse.configs ?? [];
      const wildcardError = validateWildcardEntries(configs);
      if (wildcardError) {
        onError(wildcardError);
        return;
      }

      onClose();

      await setConfig(JSON.stringify(configs));
      await saveHomepageUrl((ajaxResponse.homepage || "").trim());
      chrome.runtime.sendMessage({ type: "Myevent.updateConfig" });

      onSuccess(ajaxResponse);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      onError("Sync failed: " + message);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Sync Settings</DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ mb: 2 }}>
          Enter the URL of your settings configuration file.
        </DialogContentText>
        <TextField
          label="Server URL"
          type="url"
          fullWidth
          value={syncUrl}
          onChange={(e) => setSyncUrl(e.target.value)}
          placeholder="https://example.com/config.json"
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={handleSyncSubmit}>
          Sync Now
        </Button>
      </DialogActions>
    </Dialog>
  );
}
