import type { config } from "@/wailsjs/go/models";
import { INPUT_STYLES } from "@/ui/input-styles";
import { SettingRow } from "@/ui/settings/native-bridge-row";
import { SettingsGroup } from "@/ui/settings/setting-controls";
import { Switch } from "@/ui/switch";
import { cn } from "@/utils/cn";
import type React from "react";

interface BridgeServiceSectionProps {
  config: config.Config;
  serverStatus: string;
  autostartSupported: boolean;
  onToggleServer: () => void;
  update: <K extends keyof config.Config>(key: K, value: config.Config[K]) => void;
}

export const BridgeServiceSection: React.FC<BridgeServiceSectionProps> = ({
  config,
  serverStatus,
  autostartSupported,
  onToggleServer,
  update,
}) => {
  const isRunning = serverStatus === "running";
  const transitioning = serverStatus === "starting" || serverStatus === "stopping";

  return (
    <SettingsGroup title="Service & Behavior">
      <SettingRow
        title="Bridge Server"
        description={
          transitioning
            ? "Updating bridge service state…"
            : isRunning
              ? `Listening on http://localhost:${config.listen_port}.`
              : "Composer can't reach the bridge while this is off."
        }
      >
        <div className="flex items-center gap-3">
          <span
            className={cn(
              "text-xs px-2 py-0.5 rounded-md font-mono transition-colors",
              isRunning
                ? "bg-composer-positive/15 text-composer-positive border border-composer-positive/30"
                : "bg-(--well) text-composer-text-muted border border-(--edge)",
            )}
          >
            {isRunning ? `port ${config.listen_port}` : serverStatus === "unknown" ? "stopped" : serverStatus}
          </span>
          <Switch
            checked={isRunning}
            disabled={transitioning}
            onCheckedChange={onToggleServer}
            label="Toggle bridge server"
          />
        </div>
      </SettingRow>

      <SettingRow title="Listen Port" description="HTTP port the bridge serves on. Takes effect on next restart.">
        <input
          type="number"
          min={1024}
          max={65535}
          value={config.listen_port}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (Number.isFinite(parsed) && parsed >= 1024 && parsed <= 65535) update("listen_port", parsed);
          }}
          aria-label="Listen port"
          className={cn(INPUT_STYLES, "h-7.5 w-20 text-xs font-mono text-right transition-colors")}
        />
      </SettingRow>

      <SettingRow
        title="Use random port if busy"
        description="Fall back to an ephemeral port when the preferred port is occupied."
      >
        <Switch
          checked={config.use_random_if_busy}
          onCheckedChange={(checked) => update("use_random_if_busy", checked)}
          label="Random port fallback"
        />
      </SettingRow>

      <SettingRow
        title="Open at login"
        description={
          autostartSupported
            ? "Start the bridge automatically when you sign in."
            : "Auto-start is only supported on macOS for now."
        }
      >
        <Switch
          checked={config.open_at_login}
          disabled={!autostartSupported}
          onCheckedChange={(checked) => update("open_at_login", checked)}
          label="Open at login"
        />
      </SettingRow>

      <SettingRow
        title="Show tray icon when idle"
        description="Keep the system tray / menu bar icon visible even when no work is in flight."
      >
        <Switch
          checked={config.show_menu_bar_icon}
          onCheckedChange={(checked) => update("show_menu_bar_icon", checked)}
          label="Show tray icon when idle"
        />
      </SettingRow>

      <SettingRow title="Max concurrent downloads" description="Upper bound on parallel yt-dlp jobs (1 to 10).">
        <input
          type="number"
          min={1}
          max={10}
          value={config.max_concurrent}
          onChange={(e) => {
            const parsed = Math.max(1, Math.min(10, Number(e.target.value) || 1));
            update("max_concurrent", parsed);
          }}
          aria-label="Max concurrent downloads"
          className={cn(INPUT_STYLES, "h-7.5 w-16 text-xs font-mono text-right transition-colors")}
        />
      </SettingRow>
    </SettingsGroup>
  );
};
