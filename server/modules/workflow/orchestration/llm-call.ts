/**
 * Shared LLM call utilities — provider resolution, model selection, and
 * multi-provider HTTP call (OpenAI-compatible, Anthropic, Google).
 *
 * Extracted from ceo-orchestrator so that any module needing a one-shot LLM
 * call can reuse the same logic.
 */

import type { DatabaseSync } from "node:sqlite";
import { decryptSecret } from "../../../oauth/helpers.ts";
import { isBlockedSsrfTarget } from "../../../security/ssrf.ts";
import { logger } from "../../../observability/logger.ts";

const log = logger.child({ module: "llm-call" });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ApiProviderRow = {
  id: string;
  name: string;
  type: string;
  base_url: string;
  api_key_enc: string | null;
  models_cache: string | null;
  enabled: number;
};

// ---------------------------------------------------------------------------
// Provider helpers
// ---------------------------------------------------------------------------

export function getFirstEnabledProvider(db: Pick<DatabaseSync, "prepare">): ApiProviderRow | null {
  return (
    (db.prepare("SELECT * FROM api_providers WHERE enabled = 1 ORDER BY created_at ASC LIMIT 1").get() as
      | ApiProviderRow
      | undefined) ?? null
  );
}

export function resolveModel(provider: ApiProviderRow, settingModel: string): string {
  if (settingModel) return settingModel;
  if (provider.models_cache) {
    try {
      const models = JSON.parse(provider.models_cache) as string[];
      if (models.length > 0) return models[0];
    } catch {
      /* ignore */
    }
  }
  return "gpt-4o-mini"; // fallback
}

// ---------------------------------------------------------------------------
// LLM call
// ---------------------------------------------------------------------------

export async function callLlm(
  provider: ApiProviderRow,
  model: string,
  systemPrompt: string,
  userMessage: string,
): Promise<string> {
  const apiKey = provider.api_key_enc ? decryptSecret(provider.api_key_enc) : "";
  let baseUrl = provider.base_url.replace(/\/+$/, "");
  baseUrl = baseUrl.replace(/\/(v\d+)\/(chat\/completions|models|messages)$/i, "/$1");

  let url: string;
  let headers: Record<string, string>;
  let body: string;

  if (provider.type === "anthropic") {
    url = baseUrl.endsWith("/v1") ? `${baseUrl}/messages` : `${baseUrl}/v1/messages`;
    headers = {
      "x-api-key": apiKey,
      "Content-Type": "application/json",
      "anthropic-version": "2023-06-01",
    };
    body = JSON.stringify({
      model,
      max_tokens: 2000,
      stream: false,
      messages: [{ role: "user", content: userMessage }],
      system: systemPrompt,
    });
  } else if (provider.type === "google") {
    const googleBase = baseUrl.endsWith("/v1beta") ? baseUrl : `${baseUrl}/v1beta`;
    url = `${googleBase}/models/${model}:generateContent`;
    headers = { "Content-Type": "application/json", "x-goog-api-key": apiKey };
    body = JSON.stringify({
      contents: [{ role: "user", parts: [{ text: userMessage }] }],
      systemInstruction: { parts: [{ text: systemPrompt }] },
    });
  } else {
    // OpenAI-compatible
    url = /\/v\d+$/.test(baseUrl) ? `${baseUrl}/chat/completions` : `${baseUrl}/v1/chat/completions`;
    headers = { "Content-Type": "application/json" };
    if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;
    body = JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userMessage },
      ],
      stream: false,
      max_tokens: 2000,
    });
  }

  if (isBlockedSsrfTarget(url, { allowLocal: true })) {
    throw new Error(`LLM provider '${provider.name}' base_url targets a blocked address range`);
  }

  log.debug({ provider: provider.name, model, url }, "calling LLM");

  const resp = await fetch(url, {
    method: "POST",
    headers,
    body,
    signal: AbortSignal.timeout(30_000),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`LLM call failed: ${resp.status} ${errText.slice(0, 200)}`);
  }

  const data = (await resp.json()) as Record<string, any>;

  // Parse response based on provider type
  if (provider.type === "anthropic") {
    const content = data.content;
    if (Array.isArray(content)) {
      return content
        .filter((b: any) => b.type === "text")
        .map((b: any) => b.text)
        .join("");
    }
    return String(content ?? "");
  }

  if (provider.type === "google") {
    const candidates = data.candidates;
    if (Array.isArray(candidates) && candidates.length > 0) {
      const parts = candidates[0]?.content?.parts;
      if (Array.isArray(parts)) {
        return parts.map((p: any) => p.text ?? "").join("");
      }
    }
    return "";
  }

  // OpenAI-compatible
  const choices = data.choices;
  if (Array.isArray(choices) && choices.length > 0) {
    return String(choices[0]?.message?.content ?? "");
  }
  return "";
}
