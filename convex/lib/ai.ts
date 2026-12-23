/**
 * Provider boundary for LLM and embeddings. Model names and keys come from env.
 * Supports OpenRouter (OpenAI-compatible chat + embeddings) when OPENROUTER_API_KEY is set,
 * otherwise the Anthropic Messages API for chat and an OpenAI-compatible embeddings URL.
 * Throws a clear error when the deployment is not configured; never fakes a response.
 */

export class AiNotConfiguredError extends Error {
  constructor(missing: string) {
    super(`AI is not configured: set ${missing} in the Convex deployment environment.`);
    this.name = "AiNotConfiguredError";
  }
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new AiNotConfiguredError(name);
  return value;
}

export function hasChatProviderKey(): boolean {
  return Boolean(process.env.OPENROUTER_API_KEY || process.env.ANTHROPIC_API_KEY);
}

export function embeddingsConfigured(): boolean {
  return Boolean(process.env.EMBEDDINGS_MODEL && (process.env.EMBEDDINGS_API_KEY || process.env.OPENROUTER_API_KEY));
}

export type CompleteOptions = {
  model: string;
  system?: string;
  prompt: string;
  maxTokens?: number;
  json?: boolean;
};

export type EmbedResult = { embeddings: number[][]; tokens: number };

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION = "2023-06-01";
const OPENROUTER_DEFAULT_BASE = "https://openrouter.ai/api/v1";
const EMBEDDING_DIMENSIONS = 1536;

type ChatProvider =
  | { kind: "openrouter"; url: string; apiKey: string }
  | { kind: "anthropic"; url: string; apiKey: string };

function chatProvider(): ChatProvider {
  if (process.env.OPENROUTER_API_KEY) {
    const base = (process.env.OPENROUTER_BASE_URL ?? OPENROUTER_DEFAULT_BASE).replace(/\/$/, "");
    return { kind: "openrouter", url: `${base}/chat/completions`, apiKey: process.env.OPENROUTER_API_KEY };
  }
  if (process.env.ANTHROPIC_API_KEY) {
    return { kind: "anthropic", url: ANTHROPIC_URL, apiKey: process.env.ANTHROPIC_API_KEY };
  }
  throw new AiNotConfiguredError("ANTHROPIC_API_KEY or OPENROUTER_API_KEY");
}

function openRouterHeaders(apiKey: string): Record<string, string> {
  return {
    "content-type": "application/json",
    authorization: `Bearer ${apiKey}`,
    "x-title": "Parley",
  };
}

export async function complete(opts: CompleteOptions): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
  const provider = chatProvider();
  if (provider.kind === "openrouter") {
    const messages: Array<{ role: "system" | "user"; content: string }> = [];
    if (opts.system) messages.push({ role: "system", content: opts.system });
    messages.push({ role: "user", content: opts.prompt });
    const response = await fetch(provider.url, {
      method: "POST",
      headers: openRouterHeaders(provider.apiKey),
      body: JSON.stringify({
        model: opts.model,
        max_tokens: opts.maxTokens ?? 1024,
        // Reasoning models spend the whole token budget on hidden thinking and return empty content.
        reasoning: { enabled: false },
        messages,
      }),
    });
    if (!response.ok) {
      const body = await response.text();
      if (response.status === 429) {
        throw new Error("Parley has reached today's model limit. Try again later, or ask an admin to add provider credits.");
      }
      throw new Error(`AI provider error (${response.status}): ${body.slice(0, 200)}`);
    }
    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
      error?: { message?: string };
    };
    if (data.error?.message) throw new Error(`AI provider error: ${data.error.message.slice(0, 300)}`);
    const text = data.choices?.[0]?.message?.content ?? "";
    return {
      text: typeof text === "string" ? text : "",
      inputTokens: data.usage?.prompt_tokens ?? 0,
      outputTokens: data.usage?.completion_tokens ?? 0,
    };
  }

  const response = await fetch(provider.url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": provider.apiKey,
      "anthropic-version": ANTHROPIC_VERSION,
    },
    body: JSON.stringify({
      model: opts.model,
      max_tokens: opts.maxTokens ?? 1024,
      system: opts.system,
      messages: [{ role: "user", content: opts.prompt }],
    }),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`AI provider error (${response.status}): ${body.slice(0, 300)}`);
  }
  const data = (await response.json()) as {
    content: Array<{ type: string; text?: string }>;
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  const text = data.content
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join("");
  return {
    text,
    inputTokens: data.usage?.input_tokens ?? 0,
    outputTokens: data.usage?.output_tokens ?? 0,
  };
}

export async function* stream(
  opts: CompleteOptions,
): AsyncGenerator<{ type: "text"; text: string } | { type: "done"; inputTokens: number; outputTokens: number }> {
  const provider = chatProvider();
  if (provider.kind === "openrouter") {
    const messages: Array<{ role: "system" | "user"; content: string }> = [];
    if (opts.system) messages.push({ role: "system", content: opts.system });
    messages.push({ role: "user", content: opts.prompt });
    const response = await fetch(provider.url, {
      method: "POST",
      headers: openRouterHeaders(provider.apiKey),
      body: JSON.stringify({
        model: opts.model,
        max_tokens: opts.maxTokens ?? 1024,
        stream: true,
        reasoning: { enabled: false },
        messages,
      }),
    });
    if (!response.ok || !response.body) {
      const body = await response.text();
      throw new Error(`AI provider error (${response.status}): ${body.slice(0, 300)}`);
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let inputTokens = 0;
    let outputTokens = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const raw = trimmed.slice(5).trim();
        if (!raw || raw === "[DONE]") continue;
        try {
          const event = JSON.parse(raw) as {
            choices?: Array<{ delta?: { content?: string | null } }>;
            usage?: { prompt_tokens?: number; completion_tokens?: number };
          };
          const text = event.choices?.[0]?.delta?.content;
          if (typeof text === "string" && text) yield { type: "text", text };
          if (event.usage?.prompt_tokens) inputTokens = event.usage.prompt_tokens;
          if (event.usage?.completion_tokens) outputTokens = event.usage.completion_tokens;
        } catch {
          // Ignore malformed keep-alive lines from the stream.
        }
      }
    }
    yield { type: "done", inputTokens, outputTokens };
    return;
  }

  const response = await fetch(provider.url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": provider.apiKey,
      "anthropic-version": ANTHROPIC_VERSION,
    },
    body: JSON.stringify({
      model: opts.model,
      max_tokens: opts.maxTokens ?? 1024,
      system: opts.system,
      stream: true,
      messages: [{ role: "user", content: opts.prompt }],
    }),
  });
  if (!response.ok || !response.body) {
    const body = await response.text();
    throw new Error(`AI provider error (${response.status}): ${body.slice(0, 300)}`);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let inputTokens = 0;
  let outputTokens = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const payload = line.split("\n").find((l) => l.startsWith("data: "));
      if (!payload) continue;
      const raw = payload.slice(6);
      if (raw === "[DONE]") continue;
      try {
        const event = JSON.parse(raw) as {
          type: string;
          delta?: { type?: string; text?: string };
          message?: { usage?: { input_tokens?: number; output_tokens?: number } };
          usage?: { input_tokens?: number; output_tokens?: number };
        };
        if (event.type === "content_block_delta" && event.delta?.text) {
          yield { type: "text", text: event.delta.text };
        }
        if (event.type === "message_start" && event.message?.usage?.input_tokens) {
          inputTokens = event.message.usage.input_tokens;
        }
        if (event.type === "message_delta" && event.usage?.output_tokens) {
          outputTokens = event.usage.output_tokens;
        }
      } catch {
        // Ignore malformed keep-alive lines from the stream.
      }
    }
  }
  yield { type: "done", inputTokens, outputTokens };
}

export type VisionOptions = {
  model: string;
  system?: string;
  prompt: string;
  imageDataUrl: string;
  maxTokens?: number;
};

export function parseDataUrl(dataUrl: string): { mime: string; base64: string } | null {
  const match = dataUrl.match(/^data:([^;,]+);base64,(.+)$/s);
  if (!match) return null;
  return { mime: match[1], base64: match[2] };
}

/** Sends one image plus a text prompt to the chat provider's vision support (OpenRouter or Anthropic). */
export async function completeVision(opts: VisionOptions): Promise<{ text: string }> {
  const provider = chatProvider();
  if (provider.kind === "openrouter") {
    const messages: Array<{ role: "system" | "user"; content: unknown }> = [];
    if (opts.system) messages.push({ role: "system", content: opts.system });
    messages.push({
      role: "user",
      content: [
        { type: "text", text: opts.prompt },
        { type: "image_url", image_url: { url: opts.imageDataUrl } },
      ],
    });
    const response = await fetch(provider.url, {
      method: "POST",
      headers: openRouterHeaders(provider.apiKey),
      body: JSON.stringify({
        model: opts.model,
        max_tokens: opts.maxTokens ?? 1500,
        reasoning: { enabled: false },
        messages,
      }),
    });
    if (!response.ok) {
      const body = await response.text();
      if (response.status === 429) {
        throw new Error("Parley has reached today's model limit. Try again later, or ask an admin to add provider credits.");
      }
      throw new Error(`AI provider error (${response.status}): ${body.slice(0, 200)}`);
    }
    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>;
      error?: { message?: string };
    };
    if (data.error?.message) throw new Error(`AI provider error: ${data.error.message.slice(0, 300)}`);
    const text = data.choices?.[0]?.message?.content;
    return { text: typeof text === "string" ? text : "" };
  }

  const image = parseDataUrl(opts.imageDataUrl);
  if (!image) throw new Error("The image data could not be read. Upload the image again.");
  const response = await fetch(provider.url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": provider.apiKey,
      "anthropic-version": ANTHROPIC_VERSION,
    },
    body: JSON.stringify({
      model: opts.model,
      max_tokens: opts.maxTokens ?? 1500,
      ...(opts.system ? { system: opts.system } : {}),
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: image.mime, data: image.base64 } },
            { type: "text", text: opts.prompt },
          ],
        },
      ],
    }),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`AI provider error (${response.status}): ${body.slice(0, 300)}`);
  }
  const data = (await response.json()) as { content?: Array<{ type: string; text?: string }> };
  const text = (data.content ?? [])
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join("");
  return { text };
}

export async function embed(texts: string[]): Promise<EmbedResult> {
  const apiKey = process.env.EMBEDDINGS_API_KEY ?? process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new AiNotConfiguredError("EMBEDDINGS_API_KEY");
  const model = requireEnv("EMBEDDINGS_MODEL");
  const baseUrl =
    process.env.EMBEDDINGS_API_URL ??
    (process.env.OPENROUTER_API_KEY ? process.env.OPENROUTER_BASE_URL ?? OPENROUTER_DEFAULT_BASE : "https://api.openai.com/v1");
  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/embeddings`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, input: texts, dimensions: EMBEDDING_DIMENSIONS }),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Embeddings provider error (${response.status}): ${body.slice(0, 300)}`);
  }
  const data = (await response.json()) as {
    data: Array<{ embedding: number[] }>;
    usage?: { total_tokens?: number };
  };
  const embeddings = data.data.map((item) => item.embedding);
  for (const vector of embeddings) {
    if (!Array.isArray(vector) || vector.length !== EMBEDDING_DIMENSIONS) {
      throw new Error(
        `Embeddings model ${model} returned ${Array.isArray(vector) ? vector.length : 0} dimensions; ${EMBEDDING_DIMENSIONS} are required.`,
      );
    }
  }
  return {
    embeddings,
    tokens: data.usage?.total_tokens ?? 0,
  };
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
