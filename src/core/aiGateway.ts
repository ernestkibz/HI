/**
 * HI AI gateway (M2 seed) — OpenAI-compatible chat completions.
 *
 * The gateway only talks to the endpoint the user configured in Settings.
 * Requests run in the Electron main process so API keys never enter the page.
 * Local servers (e.g. Ollama at http://localhost:11434) expose the same path.
 */

import type { ProviderConfig } from './settings';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  /** Assistant messages: the tool calls the model asked for. */
  toolCalls?: ToolCall[];
  /** Tool messages: the id of the call this result answers. */
  toolCallId?: string;
}

/** One tool call requested by a model. `arguments` stays as the raw JSON text. */
export interface ToolCall {
  id: string;
  name: string;
  arguments: string;
}

/** A tool the model may call, described in OpenAI function-calling form. */
export interface ChatTool {
  name: string;
  description?: string;
  parameters?: Record<string, unknown>;
}

export interface ChatRequestInit {
  url: string;
  headers: Record<string, string>;
  body: string;
}

/** Wire shape of one message: OpenAI chat completions, tool messages included. */
function toWireMessage(message: ChatMessage): Record<string, unknown> {
  if (message.role === 'assistant' && message.toolCalls && message.toolCalls.length > 0) {
    return {
      role: 'assistant',
      content: message.content,
      tool_calls: message.toolCalls.map((call) => ({
        id: call.id,
        type: 'function',
        function: { name: call.name, arguments: call.arguments },
      })),
    };
  }
  if (message.role === 'tool') {
    return { role: 'tool', tool_call_id: message.toolCallId ?? '', content: message.content };
  }
  return { role: message.role, content: message.content };
}

/** URL of the OpenAI-compatible model list for a provider. */
export function providerModelsUrl(provider: Pick<ProviderConfig, 'endpoint'>): string {
  const base = provider.endpoint.replace(/\/+$/, '');
  return `${base}/v1/models`;
}

/**
 * Read model ids from a `/v1/models` reply. OpenAI-compatible servers return
 * `{ data: [{ id }] }`; Ollama's native shape is `{ models: [{ name }] }`.
 */
export function parseModelList(payload: unknown): string[] {
  if (typeof payload !== 'object' || payload === null) return [];
  const record = payload as Record<string, unknown>;
  const list = Array.isArray(record.data)
    ? record.data
    : Array.isArray(record.models)
      ? record.models
      : [];
  const ids = new Set<string>();
  for (const entry of list) {
    if (typeof entry !== 'object' || entry === null) continue;
    const item = entry as Record<string, unknown>;
    const id = typeof item.id === 'string' ? item.id : typeof item.name === 'string' ? item.name : '';
    if (id.trim()) ids.add(id.trim());
  }
  return [...ids].sort();
}

/** Build the HTTP request for a chat completion against a provider. */
export function buildChatRequest(
  provider: ProviderConfig,
  apiKey: string | null,
  messages: ChatMessage[],
  options: { stream?: boolean; tools?: ChatTool[] } = {},
): ChatRequestInit {
  const base = provider.endpoint.replace(/\/+$/, '');
  const url = `${base}/v1/chat/completions`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const body: Record<string, unknown> = {
    model: provider.model,
    messages: messages.map(toWireMessage),
    stream: options.stream === true,
  };
  if (options.tools && options.tools.length > 0) {
    body.tools = options.tools.map((tool) => ({
      type: 'function',
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters ?? { type: 'object', properties: {} },
      },
    }));
  }
  return { url, headers, body: JSON.stringify(body) };
}

/** Read the `tool_calls` array of an assistant message, ignoring malformed entries. */
function readToolCalls(message: Record<string, unknown>): ToolCall[] {
  if (!Array.isArray(message.tool_calls)) return [];
  const calls: ToolCall[] = [];
  for (const entry of message.tool_calls) {
    if (typeof entry !== 'object' || entry === null) continue;
    const record = entry as Record<string, unknown>;
    const fn = record.function;
    if (typeof fn !== 'object' || fn === null) continue;
    const fnRecord = fn as Record<string, unknown>;
    if (typeof fnRecord.name !== 'string' || !fnRecord.name) continue;
    const args = fnRecord.arguments;
    calls.push({
      id: typeof record.id === 'string' && record.id ? record.id : `call-${calls.length}`,
      name: fnRecord.name,
      arguments: typeof args === 'string' ? args : JSON.stringify(args ?? {}),
    });
  }
  return calls;
}

/** Assistant text plus any tool calls requested in one completion. */
export interface ChatCompletion {
  text: string;
  toolCalls: ToolCall[];
}

/** Read text and tool calls from an OpenAI-compatible or Ollama response. */
export function parseChatCompletion(payload: unknown): ChatCompletion {
  if (typeof payload !== 'object' || payload === null) {
    throw new Error('Model response was not JSON');
  }
  const record = payload as Record<string, unknown>;
  const choices = record.choices;

  let message: Record<string, unknown> | undefined;
  let text = '';
  if (Array.isArray(choices) && choices.length > 0) {
    const first = choices[0] as Record<string, unknown>;
    const candidate = first.message as Record<string, unknown> | undefined;
    if (candidate && typeof candidate === 'object') message = candidate;
    if (candidate && typeof candidate.content === 'string') text = candidate.content;
    else if (typeof first.text === 'string') text = first.text;
  }
  if (!message) {
    const candidate = record.message as Record<string, unknown> | undefined;
    if (candidate && typeof candidate === 'object') message = candidate;
  }
  if (!text && message && typeof message.content === 'string') text = message.content;

  const toolCalls = message ? readToolCalls(message) : [];
  if (!text && toolCalls.length === 0) throw new Error('Model response did not contain any text');
  return { text, toolCalls };
}

/** Extract the assistant text from an OpenAI-compatible or Ollama response. */
export function parseChatResponse(payload: unknown): string {
  return parseChatCompletion(payload).text;
}

/** One parsed stream event: text added to the reply, and whether the stream ended. */
export interface StreamEvent {
  text: string;
  done: boolean;
  /** A fragment of a tool call, when the model is requesting one. */
  toolCall?: ToolCallDelta;
}

/** A piece of a streamed tool call; `index` groups the pieces of one call. */
export interface ToolCallDelta {
  index: number;
  id?: string;
  name?: string;
  args?: string;
}

function toolCallDeltaFrom(call: Record<string, unknown>, fallbackIndex: number): ToolCallDelta | null {
  const fn = call.function;
  if (typeof fn !== 'object' || fn === null) return null;
  const fnRecord = fn as Record<string, unknown>;
  const args = fnRecord.arguments;
  const delta: ToolCallDelta = {
    index: typeof call.index === 'number' ? call.index : fallbackIndex,
  };
  if (typeof call.id === 'string' && call.id) delta.id = call.id;
  if (typeof fnRecord.name === 'string' && fnRecord.name) delta.name = fnRecord.name;
  if (typeof args === 'string') delta.args = args;
  else if (args !== undefined) delta.args = JSON.stringify(args);
  return delta.name || delta.args ? delta : null;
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
    if (delta && Array.isArray(delta.tool_calls)) {
      for (let index = 0; index < delta.tool_calls.length; index += 1) {
        const entry = delta.tool_calls[index];
        if (typeof entry !== 'object' || entry === null) continue;
        const piece = toolCallDeltaFrom(entry as Record<string, unknown>, index);
        if (piece) return { text: '', done: false, toolCall: piece };
      }
    }
    if (delta && typeof delta.content === 'string') return { text: delta.content, done: false };
    if (typeof first.text === 'string') return { text: first.text, done: false };
  }
  const message = record.message as Record<string, unknown> | undefined;
  if (message && Array.isArray(message.tool_calls)) {
    for (let index = 0; index < message.tool_calls.length; index += 1) {
      const entry = message.tool_calls[index];
      if (typeof entry !== 'object' || entry === null) continue;
      const piece = toolCallDeltaFrom(entry as Record<string, unknown>, index);
      if (piece) return { text: '', done: record.done === true, toolCall: piece };
    }
  }
  if (message && typeof message.content === 'string') {
    return { text: message.content, done: record.done === true };
  }
  return { text: '', done: record.done === true };
}

/**
 * Consume a streaming chat response, calling `onDelta` for every text fragment.
 * Returns the complete reply text and the tool calls the model asked for.
 */
export async function streamChatCompletion(
  response: Response,
  onDelta: (text: string) => void,
): Promise<ChatCompletion> {
  if (!response.body) throw new Error('Model response has no body stream');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  const calls = new Map<number, { id: string; name: string; arguments: string }>();

  const addToolCall = (delta: ToolCallDelta): void => {
    const existing = calls.get(delta.index) ?? { id: '', name: '', arguments: '' };
    if (delta.id) existing.id = delta.id;
    if (delta.name) existing.name = delta.name;
    if (delta.args) existing.arguments += delta.args;
    calls.set(delta.index, existing);
  };

  const finish = (): ChatCompletion => ({
    text,
    toolCalls: [...calls.entries()]
      .sort(([left], [right]) => left - right)
      .map(([index, call]) => ({
        id: call.id || `call-${index}`,
        name: call.name,
        arguments: call.arguments,
      }))
      .filter((call) => call.name !== ''),
  });

  const handleLine = (line: string): boolean => {
    const event = parseStreamLine(line);
    if (event.toolCall) addToolCall(event.toolCall);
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
        return finish();
      }
      newline = buffer.indexOf('\n');
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) handleLine(buffer);
  return finish();
}

/**
 * Consume a streaming chat response, calling `onDelta` for every text fragment.
 * Returns the complete reply text.
 */
export async function streamChatResponse(
  response: Response,
  onDelta: (text: string) => void,
): Promise<string> {
  return (await streamChatCompletion(response, onDelta)).text;
}
