import type { app, ytdlp } from "@/wailsjs/go/models";
import { Button } from "@/ui/button";
import { INPUT_STYLES } from "@/ui/input-styles";
import { SettingRow } from "@/ui/settings/native-bridge-row";
import { SettingsGroup } from "@/ui/settings/setting-controls";
import { Switch } from "@/ui/switch";
import { cn } from "@/utils/cn";
import { IconCheck, IconShieldCheck, IconTrash, IconUpload } from "@tabler/icons-react";
import type React from "react";
import { useRef, useState } from "react";
import { toast } from "sonner";

interface BridgeCookiesSectionProps {
  cookiesStatus: app.CookiesStatus | null;
  preferPremiumAudio: boolean;
  onUploadCookies: (content: string) => Promise<void>;
  onRemoveCookies: () => Promise<void>;
  onSetCookiesEnabled: (enabled: boolean) => Promise<void>;
  onSetPreferPremiumAudio: (enabled: boolean) => Promise<void>;
  onVerifyCookies: () => Promise<ytdlp.VerifyResult | null>;
}

export const BridgeCookiesSection: React.FC<BridgeCookiesSectionProps> = ({
  cookiesStatus,
  preferPremiumAudio,
  onUploadCookies,
  onRemoveCookies,
  onSetCookiesEnabled,
  onSetPreferPremiumAudio,
  onVerifyCookies,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [verification, setVerification] = useState<ytdlp.VerifyResult | null>(null);

  const present = cookiesStatus?.present ?? false;
  const enabled = cookiesStatus?.enabled ?? false;

  const uploadText = async (content: string) => {
    setBusy(true);
    setVerification(null);
    try {
      await onUploadCookies(content);
      setDraft("");
      setPasteOpen(false);
      toast.success("YouTube cookies uploaded");
    } catch (err) {
      toast.error(`Failed to upload cookies: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    e.target.value = "";
    await uploadText(text);
  };

  const runAction = async (action: () => Promise<void>, errorLabel: string, successToast?: string) => {
    setBusy(true);
    try {
      await action();
      if (successToast) toast.success(successToast);
    } catch (err) {
      toast.error(`${errorLabel}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async () => {
    setBusy(true);
    setVerification(null);
    try {
      const result = await onVerifyCookies();
      if (!result) {
        toast.error("Could not verify cookies");
        return;
      }
      setVerification(result);
      if (!result.loaded) {
        toast.error(result.detail || "Cookies verification failed");
      } else if (result.rotated) {
        toast.warning(result.detail || "Cookies have expired or been rotated");
      } else if (result.authenticated) {
        toast.success(result.detail || "Cookies verified");
      } else {
        toast.warning(result.detail || "Cookies loaded, but YouTube treated the session as anonymous");
      }
    } catch (err) {
      toast.error(`Verification failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const statusDescription = !cookiesStatus
    ? "Checking cookies status…"
    : !present
      ? "No cookies uploaded. yt-dlp runs anonymously."
      : enabled
        ? "Active. The bridge passes your cookies to yt-dlp."
        : "Uploaded but paused. Toggle to re-enable without deleting.";

  return (
    <SettingsGroup title="Cookies & YouTube Music">
      <SettingRow title="Cookies status" description={statusDescription}>
        {present && (
          <Switch
            checked={enabled}
            disabled={busy}
            onCheckedChange={(checked) =>
              void runAction(() => onSetCookiesEnabled(checked), "Failed to update cookies state")
            }
            label="Enable YouTube cookies"
          />
        )}
      </SettingRow>

      <SettingRow
        title="YouTube Cookies (.txt / .json)"
        description="Upload Netscape (.txt) or JSON (.json) cookies from your browser to bypass age gates or bot checks."
      >
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.json,text/plain,application/json"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />
          {present && (
            <span className="text-xs text-composer-positive flex items-center gap-1 font-medium">
              <IconCheck size={14} />
              Loaded
            </span>
          )}
          <Button size="sm" variant="secondary" hasIcon disabled={busy} onClick={() => fileInputRef.current?.click()}>
            <IconUpload size={14} />
            Upload…
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setPasteOpen((prev) => !prev)}>
            Paste
          </Button>
          {present && (
            <Button
              size="sm"
              variant="danger"
              hasIcon
              disabled={busy}
              onClick={() => void runAction(onRemoveCookies, "Failed to remove cookies", "Cookies removed")}
              title="Remove cookies"
              className="bg-composer-negative/10"
            >
              <IconTrash size={14} />
              Remove
            </Button>
          )}
        </div>
      </SettingRow>

      {pasteOpen && (
        <div className="py-3 flex flex-col gap-2">
          <textarea
            rows={4}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="# Netscape HTTP Cookie File or [{...}]"
            aria-label="Cookies file contents"
            className={cn(INPUT_STYLES, "w-full text-xs font-mono resize-y")}
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setPasteOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" disabled={busy || !draft.trim()} onClick={() => void uploadText(draft)}>
              Save cookies
            </Button>
          </div>
        </div>
      )}

      {present && (
        <SettingRow
          title="Verify cookies"
          description="Runs a quick yt-dlp probe to check whether the session is still valid."
        >
          <Button size="sm" variant="secondary" hasIcon disabled={busy} onClick={() => void handleVerify()}>
            <IconShieldCheck size={14} />
            {busy ? "Verifying…" : "Verify now"}
          </Button>
        </SettingRow>
      )}

      {verification && (
        <div
          className={cn(
            "my-2 px-3 py-2 rounded-md border text-xs select-text",
            !verification.loaded
              ? "bg-composer-negative/10 border-composer-negative/30 text-composer-negative"
              : verification.authenticated
                ? "bg-composer-positive/10 border-composer-positive/30 text-composer-positive"
                : "bg-(--well) border-(--edge) text-composer-text-secondary",
          )}
        >
          {verification.detail || (verification.authenticated ? "Cookies look good." : "Not authenticated.")}
          {verification.rotated && (
            <span className="ml-1 text-composer-text-muted">
              (YouTube rotated the cookies. Re-export from your browser if this keeps happening.)
            </span>
          )}
        </div>
      )}

      {present && enabled && (
        <SettingRow
          title="Prefer Premium Audio"
          description="Request higher quality audio streams from YouTube Music when cookies have a Premium sign-in."
        >
          <Switch
            checked={preferPremiumAudio}
            disabled={busy}
            onCheckedChange={(checked) =>
              void runAction(() => onSetPreferPremiumAudio(checked), "Failed to update Premium audio setting")
            }
            label="Prefer premium audio"
          />
        </SettingRow>
      )}
    </SettingsGroup>
  );
};
