/**
 * HI AI gateway (M2 seed) — OpenAI-compatible chat completions.
 *
 * The gateway only talks to the endpoint the user configured in Settings.
 * Requests run in the Electron main process so API keys never enter the page.
 * Local servers (e.g. Ollama at http://localhost:11434) expose the same path.
 */

import type { ProviderConfig } from './settings';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatRequestInit {
  url: string;
  headers: Record<string, string>;
  body: string;
}

/** Build the HTTP request for a chat completion against a provider. */
export function buildChatRequest(
  provider: ProviderConfig,
  apiKey: string | null,
  messages: ChatMessage[],
): ChatRequestInit {
  const base = provider.endpoint.replace(/\/+$/, '');
  const url = `${base}/v1/chat/completions`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const body = JSON.stringify({
    model: provider.model,
    messages,
    stream: false,
  });
  return { url, headers, body };
}

/** Extract the assistant text from an OpenAI-compatible or Ollama response. */
export function parseChatResponse(payload: unknown): string {
  if (typeof payload !== 'object' || payload === null) {
    throw new Error('Model response was not JSON');
  }
  const record = payload as Record<string, unknown>;
  const choices = record.choices;
  if (Array.isArray(choices) && choices.length > 0) {
    const first = choices[0] as Record<string, unknown>;
    const message = first.message as Record<string, unknown> | undefined;
    if (message && typeof message.content === 'string') return message.content;
    if (typeof first.text === 'string') return first.text;
  }
  const message = record.message as Record<string, unknown> | undefined;
  if (message && typeof message.content === 'string') return message.content;
  throw new Error('Model response did not contain any text');
}
