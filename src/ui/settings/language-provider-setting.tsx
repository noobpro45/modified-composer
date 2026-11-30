import type { LanguageProviderMode } from "@/domain/language/ai-providers";
import { useSettingsStore } from "@/stores/settings";
import { settingEntry } from "@/stores/settings-catalog";
import { Select } from "@/ui/select";
import { AiProviderFields } from "@/ui/settings/ai-provider-fields";

// -- Constants ----------------------------------------------------------------

const PROVIDER_MODE_OPTIONS = [
  { value: "unset", label: "Ask on first generate" },
  { value: "google", label: "Google Translate" },
  { value: "ai", label: "AI Provider" },
];

// -- Component ----------------------------------------------------------------

const LanguageProviderSetting: React.FC = () => {
  const entry = settingEntry("languageProvider");
  const mode = useSettingsStore((s) => s.languageProvider);
  const preset = useSettingsStore((s) => s.aiProviderPreset);
  const apiKey = useSettingsStore((s) => s.aiApiKey);
  const baseUrl = useSettingsStore((s) => s.aiBaseUrl);
  const model = useSettingsStore((s) => s.aiModel);
  const set = useSettingsStore((s) => s.set);

  return (
    <div className="py-3">
      <div className="flex items-start justify-between gap-4 mb-2">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-medium text-composer-text">{entry.label}</span>
          <span className="text-xs text-composer-text-muted">{entry.description}</span>
        </div>
        <Select
          aria-label={entry.label}
          value={mode}
          onChange={(value) => set("languageProvider", value as LanguageProviderMode)}
          options={PROVIDER_MODE_OPTIONS}
        />
      </div>

      {mode === "ai" && (
        <div className="mt-2 pl-3.5 border-l-2 border-(--edge)">
          <AiProviderFields
            preset={preset}
            apiKey={apiKey}
            baseUrl={baseUrl}
            model={model}
            layout="rows"
            onPresetChange={(v) => set("aiProviderPreset", v)}
            onApiKeyChange={(v) => set("aiApiKey", v)}
            onBaseUrlChange={(v) => set("aiBaseUrl", v)}
            onModelChange={(v) => set("aiModel", v)}
          />
        </div>
      )}
    </div>
  );
};

// -- Exports ------------------------------------------------------------------

export { LanguageProviderSetting };
