import { BuildDiagnosticReport } from "@/wailsjs/go/app/App";
import type { config } from "@/wailsjs/go/models";
import { Button } from "@/ui/button";
import { Select } from "@/ui/select";
import { LOG_LEVELS } from "@/ui/settings/bridge-log-helpers";
import { SettingRow } from "@/ui/settings/native-bridge-row";
import { SettingsGroup } from "@/ui/settings/setting-controls";
import { IconCheck, IconCopy, IconFileText, IconFolder, IconTerminal2 } from "@tabler/icons-react";
import type React from "react";
import { useState } from "react";
import { toast } from "sonner";

interface BridgeDiagnosticsSectionProps {
  config: config.Config;
  onOpenLogFile: () => Promise<void>;
  onOpenLogFolder: () => Promise<void>;
  onOpenLogsModal: () => void;
  update: <K extends keyof config.Config>(key: K, value: config.Config[K]) => void;
}

export const BridgeDiagnosticsSection: React.FC<BridgeDiagnosticsSectionProps> = ({
  config,
  onOpenLogFile,
  onOpenLogFolder,
  onOpenLogsModal,
  update,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopyReport = async () => {
    try {
      const report = await BuildDiagnosticReport();
      await navigator.clipboard.writeText(report);
      setCopied(true);
      toast.success("Diagnostic report copied");
      window.setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      toast.error(`Failed to copy report: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  return (
    <SettingsGroup title="Diagnostics & Logs">
      <SettingRow title="Log level" description="Verbosity of bridge logs written to bridge.log.">
        <Select value={config.log_level || "info"} onChange={(val) => update("log_level", val)} options={LOG_LEVELS} />
      </SettingRow>

      <SettingRow
        title="Open log file"
        description="Open bridge.log in your default text editor, or reveal its folder."
      >
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" hasIcon onClick={() => void onOpenLogFile()}>
            <IconFileText size={14} />
            Open log
          </Button>
          <Button size="sm" variant="ghost" hasIcon onClick={() => void onOpenLogFolder()}>
            <IconFolder size={14} />
            Open folder
          </Button>
        </div>
      </SettingRow>

      <SettingRow
        title="Copy diagnostic report"
        description="Versions, sanitized config, and recent activity. Useful when reporting an issue."
      >
        <Button size="sm" variant="secondary" hasIcon onClick={() => void handleCopyReport()}>
          {copied ? <IconCheck size={14} className="text-composer-positive" /> : <IconCopy size={14} />}
          {copied ? "Copied" : "Copy report"}
        </Button>
      </SettingRow>

      <SettingRow
        title="Live log viewer"
        description="Search, filter by severity, and inspect structured bridge logs inside Composer."
      >
        <Button size="sm" variant="secondary" hasIcon onClick={onOpenLogsModal}>
          <IconTerminal2 size={14} />
          View logs
        </Button>
      </SettingRow>
    </SettingsGroup>
  );
};
