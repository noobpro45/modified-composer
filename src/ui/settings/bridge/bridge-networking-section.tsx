import type { config } from "@/wailsjs/go/models";
import { Button } from "@/ui/button";
import { INPUT_STYLES } from "@/ui/input-styles";
import { SettingsGroup } from "@/ui/settings/setting-controls";
import { cn } from "@/utils/cn";
import { stripTrailingSlashes } from "@/utils/url";
import { IconPlus, IconX } from "@tabler/icons-react";
import type React from "react";
import { useState } from "react";

interface BridgeNetworkingSectionProps {
  config: config.Config;
  update: <K extends keyof config.Config>(key: K, value: config.Config[K]) => void;
}

export const BridgeNetworkingSection: React.FC<BridgeNetworkingSectionProps> = ({ config, update }) => {
  const [draft, setDraft] = useState("");
  const origins = config.allowed_origins ?? [];

  const addOrigin = () => {
    const trimmed = stripTrailingSlashes(draft.trim());
    if (!trimmed || origins.includes(trimmed)) return;
    update("allowed_origins", [...origins, trimmed]);
    setDraft("");
  };

  const removeOrigin = (origin: string) => {
    update(
      "allowed_origins",
      origins.filter((item) => item !== origin),
    );
  };

  return (
    <SettingsGroup title="Networking">
      <div className="py-3 flex flex-col gap-2.5">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-medium text-composer-text">Allowed Composer origins</span>
          <span className="text-xs text-composer-text-muted">
            Cross-origin requests from outside this list are blocked by the bridge.
          </span>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addOrigin();
              }
            }}
            placeholder="https://example.com"
            aria-label="Add allowed origin"
            className={cn(INPUT_STYLES, "h-7.5 flex-1 text-xs font-mono")}
          />
          <Button size="sm" variant="secondary" hasIcon disabled={!draft.trim()} onClick={addOrigin}>
            <IconPlus size={14} />
            Add
          </Button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {origins.map((origin) => (
            <span
              key={origin}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-(--well) border border-(--edge) text-xs font-mono text-composer-text-secondary"
            >
              <span className="select-text">{origin}</span>
              <button
                type="button"
                onClick={() => removeOrigin(origin)}
                aria-label={`Remove ${origin}`}
                className="text-composer-text-muted hover:text-composer-negative cursor-pointer"
              >
                <IconX size={12} />
              </button>
            </span>
          ))}
        </div>
      </div>
    </SettingsGroup>
  );
};
