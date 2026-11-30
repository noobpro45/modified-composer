import { type AiProviderPreset, isAiProviderConfigured } from "@/domain/language/ai-providers";
import { useSettingsStore } from "@/stores/settings";
import { Button } from "@/ui/button";
import { Modal } from "@/ui/modal";
import { AiProviderFields } from "@/ui/settings/ai-provider-fields";
import { SettingLink } from "@/ui/setting-link";
import { IconLanguage, IconSparkles } from "@tabler/icons-react";
import { useState } from "react";

// -- Interfaces ---------------------------------------------------------------

interface LanguageProviderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onReady: () => void;
}

// -- Component ----------------------------------------------------------------

const LanguageProviderModal: React.FC<LanguageProviderModalProps> = ({ isOpen, onClose, onReady }) => {
  const initialPreset = useSettingsStore((s) => s.aiProviderPreset);
  const initialApiKey = useSettingsStore((s) => s.aiApiKey);
  const initialBaseUrl = useSettingsStore((s) => s.aiBaseUrl);
  const initialModel = useSettingsStore((s) => s.aiModel);
  const set = useSettingsStore((s) => s.set);

  const [step, setStep] = useState<"choose" | "ai">("choose");
  const [preset, setPreset] = useState<AiProviderPreset>(initialPreset);
  const [apiKey, setApiKey] = useState(initialApiKey);
  const [baseUrl, setBaseUrl] = useState(initialBaseUrl);
  const [model, setModel] = useState(initialModel);

  const handleChooseGoogle = () => {
    set("languageProvider", "google");
    onReady();
  };

  const handleSaveAi = () => {
    if (!isAiProviderConfigured(preset, apiKey, baseUrl, model)) return;
    set("aiProviderPreset", preset);
    set("aiApiKey", apiKey.trim());
    set("aiBaseUrl", baseUrl.trim());
    set("aiModel", model.trim());
    set("languageProvider", "ai");
    onReady();
  };

  const handleClose = () => {
    setStep("choose");
    onClose();
  };

  const aiReady = isAiProviderConfigured(preset, apiKey, baseUrl, model);

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Choose language provider" className="max-w-md">
      {step === "choose" ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-composer-text-muted">
            Pick how Composer generates translations and transliterations. You can change this anytime in{" "}
            <SettingLink setting="languageProvider" />.
          </p>

          <button
            type="button"
            onClick={handleChooseGoogle}
            className="flex items-start gap-3 p-3.5 rounded-xl border border-(--edge) bg-(--well) hover:bg-(--layer-1) text-left transition-colors cursor-pointer"
          >
            <IconLanguage className="size-5 text-composer-text shrink-0 mt-0.5" />
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium text-composer-text">Google Translate</span>
              <span className="text-xs text-composer-text-muted">
                Free and ready right away with no API key required.
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStep("ai")}
            className="flex items-start gap-3 p-3.5 rounded-xl border border-(--edge) bg-(--well) hover:bg-(--layer-1) text-left transition-colors cursor-pointer"
          >
            <IconSparkles className="size-5 text-composer-accent-text shrink-0 mt-0.5" />
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium text-composer-text">AI Provider (Recommended for accuracy)</span>
              <span className="text-xs text-composer-text-muted">
                Use your own API key from Gemini, OpenAI, OpenRouter, Anthropic, or a custom OpenAI-compatible endpoint.
              </span>
            </div>
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-xs text-composer-text-muted">
            Your API key stays stored locally on this device. Change it anytime in{" "}
            <SettingLink setting="languageProvider" />.
          </p>

          <AiProviderFields
            preset={preset}
            apiKey={apiKey}
            baseUrl={baseUrl}
            model={model}
            layout="stacked"
            onPresetChange={setPreset}
            onApiKeyChange={setApiKey}
            onBaseUrlChange={setBaseUrl}
            onModelChange={setModel}
          />

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setStep("choose")}>
              Back
            </Button>
            <Button variant="primary" disabled={!aiReady} onClick={handleSaveAi}>
              Save & Generate
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
};

// -- Exports ------------------------------------------------------------------

export { LanguageProviderModal };
