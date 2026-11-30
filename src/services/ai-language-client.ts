import {
  type AiProviderPreset,
  getAiProviderConfig,
  isAiProviderConfigured,
  resolveAiEndpoint,
  resolveAiModel,
} from "@/domain/language/ai-providers";

// -- Types --------------------------------------------------------------------

interface AiClientConfig {
  preset: AiProviderPreset;
  apiKey: string;
  baseUrl: string;
  model: string;
}

interface RawAiLine {
  id?: unknown;
  text?: unknown;
  romanization?: unknown;
  segments?: unknown;
}

interface RawAiResponse {
  detectedLanguage?: unknown;
  lines?: unknown;
}

// -- Helpers ------------------------------------------------------------------

function extractJsonObject(raw: string): RawAiResponse {
  const trimmed = raw.trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start === -1 || end <= start) {
    throw new Error("AI response did not contain valid JSON.");
  }
  return JSON.parse(trimmed.slice(start, end + 1)) as RawAiResponse;
}

async function callGemini(
  baseUrl: string,
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  signal?: AbortSignal,
): Promise<string> {
  const url = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(url, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: userPrompt }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
    }),
  });
  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Gemini error (${response.status}): ${errText.slice(0, 180) || response.statusText}`);
  }
  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Gemini returned an empty response.");
  return text;
}

async function callOpenAiCompatible(
  baseUrl: string,
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  signal?: AbortSignal,
): Promise<string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (apiKey.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    signal,
    headers,
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
  });
  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`AI API error (${response.status}): ${errText.slice(0, 180) || response.statusText}`);
  }
  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error("AI API returned an empty response.");
  return text;
}

async function callAnthropic(
  baseUrl: string,
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  signal?: AbortSignal,
): Promise<string> {
  const response = await fetch(`${baseUrl}/messages`, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey.trim(),
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model,
      max_tokens: 4096,
      temperature: 0.2,
      system: systemPrompt,
      messages: [{ role: "user", content: userPrompt }],
    }),
  });
  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Anthropic error (${response.status}): ${errText.slice(0, 180) || response.statusText}`);
  }
  const data = (await response.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const text = data.content?.find((part) => part.type === "text")?.text;
  if (!text) throw new Error("Anthropic returned an empty response.");
  return text;
}

async function requestAiJson(
  config: AiClientConfig,
  systemPrompt: string,
  userPrompt: string,
  signal?: AbortSignal,
): Promise<RawAiResponse> {
  if (!isAiProviderConfigured(config.preset, config.apiKey, config.baseUrl, config.model)) {
    throw new Error("AI provider is not configured. Add an API key, base URL, and model before generating.");
  }
  const provider = getAiProviderConfig(config.preset);
  const baseUrl = resolveAiEndpoint(config.preset, config.baseUrl);
  const model = resolveAiModel(config.preset, config.model);
  let raw: string;
  if (provider.wireFormat === "gemini") {
    raw = await callGemini(baseUrl, config.apiKey.trim(), model, systemPrompt, userPrompt, signal);
  } else if (provider.wireFormat === "anthropic") {
    raw = await callAnthropic(baseUrl, config.apiKey, model, systemPrompt, userPrompt, signal);
  } else {
    raw = await callOpenAiCompatible(baseUrl, config.apiKey, model, systemPrompt, userPrompt, signal);
  }
  return extractJsonObject(raw);
}

async function testAiConnection(config: AiClientConfig, signal?: AbortSignal): Promise<void> {
  await requestAiJson(config, 'Respond ONLY with JSON: {"ok":true}.', "ping", signal);
}

// -- Exports ------------------------------------------------------------------

export { requestAiJson, testAiConnection };
export type { AiClientConfig, RawAiLine, RawAiResponse };
