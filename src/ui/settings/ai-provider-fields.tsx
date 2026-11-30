import {
  AI_PROVIDER_LIST,
  type AiProviderPreset,
  getAiProviderConfig,
  isAiProviderConfigured,
} from "@/domain/language/ai-providers";
import { testAiConnection } from "@/services/ai-language-client";
import { Button } from "@/ui/button";
import { INPUT_STYLES } from "@/ui/input-styles";
import { Select } from "@/ui/select";
import { cn } from "@/utils/cn";
import { IconCheck, IconExclamationCircle, IconLoader2 } from "@tabler/icons-react";
import { useState } from "react";

// -- Interfaces ---------------------------------------------------------------

interface AiProviderFieldsProps {
  preset: AiProviderPreset;
  apiKey: string;
  baseUrl: string;
  model: string;
  layout?: "rows" | "stacked";
  onPresetChange: (preset: AiProviderPreset) => void;
  onApiKeyChange: (apiKey: string) => void;
  onBaseUrlChange: (baseUrl: string) => void;
  onModelChange: (model: string) => void;
}

interface FieldRowProps {
  label: string;
  description?: string;
  stacked: boolean;
  children: React.ReactNode;
}

// -- Constants ----------------------------------------------------------------

const CUSTOM_MODEL_VALUE = "__custom__";

// -- Helpers ------------------------------------------------------------------

const FieldRow: React.FC<FieldRowProps> = ({ label, description, stacked, children }) =>
  stacked ? (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-medium text-composer-text-muted">{label}</span>
      {children}
      {description && <span className="text-[11px] text-composer-text-muted">{description}</span>}
    </div>
  ) : (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <div className="flex flex-col gap-0.5 min-w-0">
        <span className="text-[13px] font-medium text-composer-text">{label}</span>
        {description && <span className="text-xs text-composer-text-muted">{description}</span>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );

// -- Component ----------------------------------------------------------------

const AiProviderFields: React.FC<AiProviderFieldsProps> = ({
  preset,
  apiKey,
  baseUrl,
  model,
  layout = "rows",
  onPresetChange,
  onApiKeyChange,
  onBaseUrlChange,
  onModelChange,
}) => {
  const config = getAiProviderConfig(preset);
  const effectiveModel = model.trim() || config.defaultModel;
  const presetMatch = config.recommendedModels.some((m) => m.id === effectiveModel);
  const [customOpen, setCustomOpen] = useState(!presetMatch);
  const [testState, setTestState] = useState<
    { status: "idle" } | { status: "testing" } | { status: "ok" } | { status: "error"; message: string }
  >({ status: "idle" });
  const showCustomInput = customOpen || !presetMatch;
  const selectedModelOption = showCustomInput ? CUSTOM_MODEL_VALUE : effectiveModel;
  const stacked = layout === "stacked";
  const controlWidth = stacked ? "w-full" : "w-64";
  const canTest = isAiProviderConfigured(preset, apiKey, baseUrl, effectiveModel);

  const resetTest = () => setTestState({ status: "idle" });

  const handleTest = async () => {
    if (!canTest || testState.status === "testing") return;
    setTestState({ status: "testing" });
    try {
      await testAiConnection({ preset, apiKey, baseUrl, model: effectiveModel });
      setTestState({ status: "ok" });
    } catch (error) {
      setTestState({ status: "error", message: error instanceof Error ? error.message : String(error) });
    }
  };

  const handlePresetSelect = (next: string) => {
    const nextPreset = next as AiProviderPreset;
    const nextConfig = getAiProviderConfig(nextPreset);
    resetTest();
    onPresetChange(nextPreset);
    onModelChange(nextConfig.defaultModel);
    setCustomOpen(false);
    if (nextPreset !== "custom") onBaseUrlChange("");
  };

  const handleModelSelect = (value: string) => {
    if (value === CUSTOM_MODEL_VALUE) {
      setCustomOpen(true);
      return;
    }
    resetTest();
    setCustomOpen(false);
    onModelChange(value);
  };

  return (
    <div className={cn(stacked ? "flex flex-col gap-3" : "divide-y divide-(--divider)")}>
      <FieldRow label="AI provider" stacked={stacked}>
        <Select
          aria-label="AI provider"
          value={preset}
          onChange={handlePresetSelect}
          className={stacked ? "w-full justify-between" : undefined}
          options={AI_PROVIDER_LIST.map((item) => ({ value: item.id, label: item.label }))}
        />
      </FieldRow>

      {preset === "custom" && (
        <FieldRow label="Base URL" description="OpenAI-compatible endpoint" stacked={stacked}>
          <input
            aria-label="Base URL"
            type="url"
            value={baseUrl}
            onChange={(e) => {
              resetTest();
              onBaseUrlChange(e.target.value);
            }}
            placeholder={config.baseUrlPlaceholder}
            className={cn(INPUT_STYLES, controlWidth, "h-8 font-mono text-xs")}
          />
        </FieldRow>
      )}

      <FieldRow label="Model" stacked={stacked}>
        <Select
          aria-label="AI model"
          value={selectedModelOption}
          onChange={handleModelSelect}
          className={stacked ? "w-full justify-between" : undefined}
          options={[
            ...config.recommendedModels.map((item) => ({
              value: item.id,
              label: item.label,
              badge: item.recommended ? "Recommended" : undefined,
              detail: item.note,
            })),
            { value: CUSTOM_MODEL_VALUE, label: "Custom model ID…" },
          ]}
        />
      </FieldRow>

      {showCustomInput && (
        <FieldRow label="Custom model ID" stacked={stacked}>
          <input
            aria-label="Custom model ID"
            type="text"
            value={model}
            onChange={(e) => {
              resetTest();
              onModelChange(e.target.value);
            }}
            placeholder={config.defaultModel}
            className={cn(INPUT_STYLES, controlWidth, "h-8 font-mono text-xs")}
          />
        </FieldRow>
      )}

      <FieldRow
        label="API key"
        description={config.requiresApiKey ? undefined : "Optional for local endpoints"}
        stacked={stacked}
      >
        <input
          aria-label="API key"
          type="password"
          value={apiKey}
          onChange={(e) => {
            resetTest();
            onApiKeyChange(e.target.value);
          }}
          placeholder={config.requiresApiKey ? "Paste your API key" : "Optional"}
          autoComplete="off"
          className={cn(INPUT_STYLES, controlWidth, "h-8 font-mono text-xs")}
        />
      </FieldRow>

      <div className={cn("flex items-center justify-between gap-3", stacked ? "pt-1" : "py-2.5")}>
        <div className="min-w-0 text-xs">
          {testState.status === "ok" && (
            <span className="inline-flex items-center gap-1.5 text-composer-positive">
              <IconCheck className="size-3.5 shrink-0" />
              Connected ({effectiveModel})
            </span>
          )}
          {testState.status === "error" && (
            <span className="inline-flex items-start gap-1.5 text-composer-negative">
              <IconExclamationCircle className="size-3.5 shrink-0 mt-0.5" />
              <span className="break-words">{testState.message}</span>
            </span>
          )}
        </div>
        <Button
          variant="secondary"
          size="sm"
          hasIcon
          disabled={!canTest || testState.status === "testing"}
          onClick={() => void handleTest()}
          className="shrink-0"
        >
          {testState.status === "testing" && <IconLoader2 className="size-3.5 animate-spin" />}
          {testState.status === "testing" ? "Testing…" : "Test connection"}
        </Button>
      </div>
    </div>
  );
};

// -- Exports ------------------------------------------------------------------

export { AiProviderFields };
