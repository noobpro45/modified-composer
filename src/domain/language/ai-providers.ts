import { stripTrailingSlashes } from "@/utils/url";

// -- Types --------------------------------------------------------------------

type LanguageProviderMode = "unset" | "google" | "ai";
type AiProviderPreset = "gemini" | "openai" | "openrouter" | "anthropic" | "custom";
type AiWireFormat = "gemini" | "openai" | "anthropic";

interface AiModelRecommendation {
  id: string;
  label: string;
  note: string;
  recommended?: boolean;
}

interface AiProviderConfig {
  id: AiProviderPreset;
  label: string;
  wireFormat: AiWireFormat;
  defaultBaseUrl: string;
  baseUrlPlaceholder: string;
  defaultModel: string;
  requiresApiKey: boolean;
  recommendedModels: readonly AiModelRecommendation[];
}

// -- Constants ----------------------------------------------------------------

const AI_PROVIDER_CONFIGS: Record<AiProviderPreset, AiProviderConfig> = {
  gemini: {
    id: "gemini",
    label: "Google Gemini",
    wireFormat: "gemini",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    baseUrlPlaceholder: "https://generativelanguage.googleapis.com/v1beta",
    defaultModel: "gemini-3.8-flash",
    requiresApiKey: true,
    recommendedModels: [
      { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen", note: "Newest" },
      { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", note: "Fast", recommended: true },
      { id: "gemini-3.6-flash", label: "Gemini 3.6 Flash", note: "Balanced" },
      { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", note: "Lighter, lower cost" },
    ],
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    wireFormat: "openai",
    defaultBaseUrl: "https://api.openai.com/v1",
    baseUrlPlaceholder: "https://api.openai.com/v1",
    defaultModel: "gpt-6-luna",
    requiresApiKey: true,
    recommendedModels: [
      { id: "gpt-6-luna", label: "GPT-6 Luna", note: "Fast, low cost", recommended: true },
      { id: "gpt-6.2-sol", label: "GPT-6.2 Sol", note: "Balanced" },
      { id: "gpt-6.1-terra", label: "GPT-6.1 Terra", note: "Natural phrasing" },
      { id: "gpt-6.2-astra", label: "GPT-6.2 Astra", note: "Flagship" },
    ],
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    wireFormat: "openai",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    baseUrlPlaceholder: "https://openrouter.ai/api/v1",
    defaultModel: "google/gemini-3.8-flash",
    requiresApiKey: true,
    recommendedModels: [
      { id: "google/gemini-3.8-flash", label: "Gemini 3.8 Flash", note: "Fast, multilingual", recommended: true },
      { id: "google/gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", note: "Lighter, lower cost" },
      { id: "anthropic/claude-haiku-5-5", label: "Claude Haiku 5.5", note: "Fast" },
      { id: "openai/gpt-6-luna", label: "GPT-6 Luna", note: "Low cost" },
    ],
  },
  anthropic: {
    id: "anthropic",
    label: "Anthropic Claude",
    wireFormat: "anthropic",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    baseUrlPlaceholder: "https://api.anthropic.com/v1",
    defaultModel: "claude-haiku-5-5",
    requiresApiKey: true,
    recommendedModels: [
      { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", note: "Fast, low cost", recommended: true },
      { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", note: "Balanced" },
      { id: "claude-opus-5-5", label: "Claude Opus 5.5", note: "Flagship" },
    ],
  },
  custom: {
    id: "custom",
    label: "Custom (OpenAI-compatible)",
    wireFormat: "openai",
    defaultBaseUrl: "",
    baseUrlPlaceholder: "http://localhost:11434/v1 or https://api.groq.com/openai/v1",
    defaultModel: "deepseek-chat",
    requiresApiKey: false,
    recommendedModels: [
      { id: "deepseek-chat", label: "deepseek-chat", note: "DeepSeek API", recommended: true },
      { id: "llama-3.3-70b-versatile", label: "llama-3.3-70b-versatile", note: "Groq" },
      { id: "qwen2.5:14b", label: "qwen2.5:14b", note: "Ollama local" },
    ],
  },
};

const AI_PROVIDER_LIST: readonly AiProviderConfig[] = [
  AI_PROVIDER_CONFIGS.gemini,
  AI_PROVIDER_CONFIGS.openai,
  AI_PROVIDER_CONFIGS.openrouter,
  AI_PROVIDER_CONFIGS.anthropic,
  AI_PROVIDER_CONFIGS.custom,
];

// -- Helpers ------------------------------------------------------------------

function getAiProviderConfig(preset: AiProviderPreset): AiProviderConfig {
  return AI_PROVIDER_CONFIGS[preset] ?? AI_PROVIDER_CONFIGS.gemini;
}

function resolveAiEndpoint(preset: AiProviderPreset, customBaseUrl: string): string {
  const config = getAiProviderConfig(preset);
  const raw = customBaseUrl.trim() || config.defaultBaseUrl;
  return stripTrailingSlashes(raw);
}

function resolveAiModel(preset: AiProviderPreset, customModel: string): string {
  const trimmed = customModel.trim();
  return trimmed || getAiProviderConfig(preset).defaultModel;
}

function isAiProviderConfigured(preset: AiProviderPreset, apiKey: string, baseUrl: string, model: string): boolean {
  const config = getAiProviderConfig(preset);
  if (config.requiresApiKey && !apiKey.trim()) return false;
  if (preset === "custom" && !baseUrl.trim()) return false;
  return resolveAiModel(preset, model).length > 0;
}

// -- Exports ------------------------------------------------------------------

export {
  AI_PROVIDER_CONFIGS,
  AI_PROVIDER_LIST,
  getAiProviderConfig,
  isAiProviderConfigured,
  resolveAiEndpoint,
  resolveAiModel,
};
export type { AiModelRecommendation, AiProviderConfig, AiProviderPreset, AiWireFormat, LanguageProviderMode };
