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
  options: { stream?: boolean } = {},
): ChatRequestInit {
  const base = provider.endpoint.replace(/\/+$/, '');
  const url = `${base}/v1/chat/completions`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const body = JSON.stringify({
    model: provider.model,
    messages,
    stream: options.stream === true,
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

/** One parsed stream event: text added to the reply, and whether the stream ended. */
export interface StreamEvent {
  text: string;
  done: boolean;
}

/**
 * Parse one line of a streaming chat response. Supports OpenAI server-sent
 * events (`data: {...}` with `choices[0].delta.content`) and Ollama's NDJSON
 * (`{"message":{"content":"..."},"done":false}`).
 */
export function parseStreamLine(line: string): StreamEvent {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith(':')) return { text: '', done: false };

  let payload = trimmed;
  if (trimmed.startsWith('data:')) payload = trimmed.slice(5).trim();
  if (payload === '[DONE]') return { text: '', done: true };
  if (!payload.startsWith('{')) return { text: '', done: false };

  let json: unknown;
  try {
    json = JSON.parse(payload);
  } catch {
    return { text: '', done: false };
  }
  if (typeof json !== 'object' || json === null) return { text: '', done: false };
  const record = json as Record<string, unknown>;

  const choices = record.choices;
  if (Array.isArray(choices) && choices.length > 0) {
    const first = choices[0] as Record<string, unknown>;
    const delta = first.delta as Record<string, unknown> | undefined;
    if (delta && typeof delta.content === 'string') return { text: delta.content, done: false };
    if (typeof first.text === 'string') return { text: first.text, done: false };
  }
  const message = record.message as Record<string, unknown> | undefined;
  if (message && typeof message.content === 'string') {
    return { text: message.content, done: record.done === true };
  }
  return { text: '', done: record.done === true };
}

/**
 * Consume a streaming chat response, calling `onDelta` for every text fragment.
 * Returns the complete reply text.
 */
export async function streamChatResponse(
  response: Response,
  onDelta: (text: string) => void,
): Promise<string> {
  if (!response.body) throw new Error('Model response has no body stream');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';

  const handleLine = (line: string): boolean => {
    const event = parseStreamLine(line);
    if (event.text) {
      text += event.text;
      onDelta(event.text);
    }
    return event.done;
  };

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newline = buffer.indexOf('\n');
    while (newline >= 0) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      if (handleLine(line)) {
        await reader.cancel().catch(() => undefined);
        return text;
      }
      newline = buffer.indexOf('\n');
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) handleLine(buffer);
  return text;
}
