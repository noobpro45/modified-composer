import type { config } from "@/wailsjs/go/models";
import { Button } from "@/ui/button";
import { INPUT_STYLES } from "@/ui/input-styles";
import { SettingRow } from "@/ui/settings/native-bridge-row";
import { SettingsGroup } from "@/ui/settings/setting-controls";
import { Switch } from "@/ui/switch";
import { cn } from "@/utils/cn";
import { IconFolder } from "@tabler/icons-react";
import type React from "react";

interface BridgeStorageSectionProps {
  config: config.Config;
  librarySize: number | null;
  thumbCacheSize: number | null;
  onChooseDir: (key: "download_dir" | "data_dir") => Promise<void>;
  onOpenLibrary: () => void;
  update: <K extends keyof config.Config>(key: K, value: config.Config[K]) => void;
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export const BridgeStorageSection: React.FC<BridgeStorageSectionProps> = ({
  config,
  librarySize,
  thumbCacheSize,
  onChooseDir,
  onOpenLibrary,
  update,
}) => (
  <SettingsGroup title="Storage & Cache">
    <SettingRow title="Data directory" description="Where library.db, activity.db, cookies, logs, and yt-dlp live.">
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={config.data_dir || ""}
          onChange={(e) => update("data_dir", e.target.value)}
          placeholder="~/.composer-bridge"
          aria-label="Bridge data directory"
          className={cn(INPUT_STYLES, "h-7.5 w-48 text-xs font-mono transition-colors")}
        />
        <Button size="sm" variant="secondary" hasIcon onClick={() => void onChooseDir("data_dir")}>
          <IconFolder size={14} />
          Browse…
        </Button>
      </div>
    </SettingRow>

    <SettingRow
      title="Default Save Directory"
      description="Folder for downloaded YouTube audio files (defaults to ~/Music/Composer)."
    >
      <div className="flex items-center gap-2">
        <span
          className="text-xs font-mono text-composer-text-muted truncate max-w-[180px] select-text"
          title={config.download_dir || "Default (~/Music/Composer)"}
        >
          {config.download_dir || "Default"}
        </span>
        <Button size="sm" variant="secondary" hasIcon onClick={() => void onChooseDir("download_dir")}>
          <IconFolder size={14} />
          Browse…
        </Button>
      </div>
    </SettingRow>

    <SettingRow
      title="Cache streams for offline replay"
      description="Automatically save streamed tracks to the local library cache for instant replay."
    >
      <Switch
        checked={config.auto_download_to_library}
        onCheckedChange={(checked) => update("auto_download_to_library", checked)}
        label="Auto download to library"
      />
    </SettingRow>

    <SettingRow title="Cache usage" description="Disk space used by downloaded audio and cached album art.">
      <div className="flex items-center gap-3">
        <span className="text-xs font-mono text-composer-text-muted select-text whitespace-nowrap">
          Audio {librarySize === null ? "…" : formatBytes(librarySize)} · Thumbnails{" "}
          {thumbCacheSize === null ? "…" : formatBytes(thumbCacheSize)}
        </span>
        <Button size="sm" variant="secondary" onClick={onOpenLibrary}>
          Manage library
        </Button>
      </div>
    </SettingRow>
  </SettingsGroup>
);
