import type { config } from "@/wailsjs/go/models";
import { IconButton } from "@/ui/icon-button";
import { INPUT_STYLES } from "@/ui/input-styles";
import { Select } from "@/ui/select";
import { SettingRow } from "@/ui/settings/native-bridge-row";
import { SettingsGroup } from "@/ui/settings/setting-controls";
import { cn } from "@/utils/cn";
import { IconRefresh } from "@tabler/icons-react";
import type React from "react";
import { useState } from "react";
import { toast } from "sonner";

interface BridgeYtdlpSectionProps {
  config: config.Config;
  bridgeVersion: string;
  ytdlpVersion: string;
  onForceUpdateYtdlp: () => Promise<string>;
  update: <K extends keyof config.Config>(key: K, value: config.Config[K]) => void;
}

export const BridgeYtdlpSection: React.FC<BridgeYtdlpSectionProps> = ({
  config,
  bridgeVersion,
  ytdlpVersion,
  onForceUpdateYtdlp,
  update,
}) => {
  const [updatingYtdlp, setUpdatingYtdlp] = useState(false);

  const handleForceUpdate = async () => {
    setUpdatingYtdlp(true);
    try {
      const version = await onForceUpdateYtdlp();
      toast.success(version ? `yt-dlp updated to ${version}` : "yt-dlp is up to date");
    } catch (err) {
      toast.error(`Update failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setUpdatingYtdlp(false);
    }
  };

  return (
    <SettingsGroup title="YouTube & Audio (yt-dlp)">
      <SettingRow
        title="yt-dlp update channel"
        description="Which release track to follow for automated yt-dlp updates."
      >
        <div className="flex items-center gap-2">
          <Select
            value={config.ytdlp_channel || "stable"}
            onChange={(val) => update("ytdlp_channel", val)}
            options={[
              { value: "stable", label: "Stable" },
              { value: "nightly", label: "Nightly" },
              { value: "off", label: "Disabled" },
            ]}
          />
          <IconButton
            label="Check for yt-dlp update now"
            icon={<IconRefresh size={14} className={updatingYtdlp ? "animate-spin" : ""} />}
            variant="secondary"
            onClick={handleForceUpdate}
            disabled={updatingYtdlp}
          />
        </div>
      </SettingRow>

      <SettingRow
        title="Custom yt-dlp binary path"
        description="Override with your own yt-dlp executable path. Leave empty to use the managed binary."
      >
        <input
          type="text"
          value={config.ytdlp_binary_path || ""}
          onChange={(e) => update("ytdlp_binary_path", e.target.value)}
          placeholder="Managed yt-dlp"
          aria-label="Custom yt-dlp binary path"
          className={cn(INPUT_STYLES, "h-7.5 w-56 text-xs font-mono transition-colors")}
        />
      </SettingRow>

      <SettingRow title="Default audio format" description="Codec preference for downloaded tracks.">
        <Select
          value={config.audio_format || "opus"}
          onChange={(val) => update("audio_format", val)}
          options={[
            { value: "opus", label: "opus" },
            { value: "m4a", label: "m4a" },
            { value: "webm", label: "webm" },
            { value: "mp3", label: "mp3" },
          ]}
        />
      </SettingRow>

      <SettingRow title="Default audio quality" description="Target bitrate tier when fetching YouTube audio.">
        <Select
          value={config.audio_quality || "best"}
          onChange={(val) => update("audio_quality", val)}
          options={[
            { value: "best", label: "Best" },
            { value: "high", label: "High" },
            { value: "medium", label: "Medium" },
          ]}
        />
      </SettingRow>

      <SettingRow title="Versions" description="Embedded Composer Bridge and managed yt-dlp versions.">
        <span className="text-xs font-mono text-composer-text-muted select-text">
          bridge {bridgeVersion || "…"} · yt-dlp {ytdlpVersion || "…"}
        </span>
      </SettingRow>
    </SettingsGroup>
  );
};
