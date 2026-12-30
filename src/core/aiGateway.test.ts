import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChatRequest,
  parseChatResponse,
  parseStreamLine,
  streamChatResponse,
} from './aiGateway';
import type { ProviderConfig } from './settings';

const local: ProviderConfig = {
  id: 'ollama',
  label: 'Ollama',
  kind: 'local',
  endpoint: 'http://localhost:11434',
  model: 'llama3',
};

test('buildChatRequest targets /v1/chat/completions and adds the bearer key', () => {
  const request = buildChatRequest(local, 'secret-key', [
    { role: 'user', content: 'Hi' },
  ]);
  assert.equal(request.url, 'http://localhost:11434/v1/chat/completions');
  assert.equal(request.headers.Authorization, 'Bearer secret-key');
  const body = JSON.parse(request.body) as { model: string; stream: boolean };
  assert.equal(body.model, 'llama3');
  assert.equal(body.stream, false);
});

test('buildChatRequest omits Authorization when no key is set and trims trailing slashes', () => {
  const request = buildChatRequest(
    { ...local, endpoint: 'http://localhost:11434/' },
    null,
    [{ role: 'user', content: 'Hi' }],
  );
  assert.equal(request.url, 'http://localhost:11434/v1/chat/completions');
  assert.equal(request.headers.Authorization, undefined);
});

test('parseChatResponse reads OpenAI-style choices[0].message.content', () => {
  const text = parseChatResponse({ choices: [{ message: { content: 'Hello there' } }] });
  assert.equal(text, 'Hello there');
});

test('parseChatResponse reads Ollama-style message.content', () => {
  assert.equal(parseChatResponse({ message: { content: 'Local reply' } }), 'Local reply');
});

test('parseChatResponse throws on responses with no text', () => {
  assert.throws(() => parseChatResponse({ choices: [] }));
  assert.throws(() => parseChatResponse('not json object'));
});

test('buildChatRequest turns streaming on when asked', () => {
  const request = buildChatRequest(local, null, [{ role: 'user', content: 'Hi' }], { stream: true });
  const body = JSON.parse(request.body) as { stream: boolean };
  assert.equal(body.stream, true);
});

test('parseStreamLine reads OpenAI deltas, Ollama NDJSON and the DONE marker', () => {
  assert.deepEqual(
    parseStreamLine('data: {"choices":[{"delta":{"content":"Hel"}}]}'),
    { text: 'Hel', done: false },
  );
  assert.deepEqual(parseStreamLine('{"message":{"content":"lo"},"done":false}'), {
    text: 'lo',
    done: false,
  });
  assert.deepEqual(parseStreamLine('{"message":{"content":""},"done":true}'), {
    text: '',
    done: true,
  });
  assert.deepEqual(parseStreamLine('data: [DONE]'), { text: '', done: true });
  assert.deepEqual(parseStreamLine(': keepalive'), { text: '', done: false });
  assert.deepEqual(parseStreamLine('data: not-json'), { text: '', done: false });
});

function streamResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(body, { status: 200 });
}

test('streamChatResponse forwards deltas and reassembles the text', async () => {
  const response = streamResponse([
    'data: {"choices":[{"delta":{"content":"Hel"}}]}\n',
    'data: {"choices":[{"delta":{"content":"lo "}}]}\n',
    'data: {"choices":[{"delta":{"content":"world"}}]}\n',
    'data: [DONE]\n',
  ]);
  const deltas: string[] = [];
  const text = await streamChatResponse(response, (delta) => deltas.push(delta));
  assert.equal(text, 'Hello world');
  assert.deepEqual(deltas, ['Hel', 'lo ', 'world']);
});

test('streamChatResponse handles a line split across chunks', async () => {
  const response = streamResponse([
    'data: {"choices":[{"delta":{"content":"par',
    't one"}}]}\n\ndata: {"choices":[{"delta":{"content":" two"}}]}\n',
  ]);
  const deltas: string[] = [];
  const text = await streamChatResponse(response, (delta) => deltas.push(delta));
  assert.equal(text, 'part one two');
  assert.deepEqual(deltas, ['part one', ' two']);
});

test('streamChatResponse throws when there is no body', async () => {
  await assert.rejects(
    () => streamChatResponse(new Response(null), () => undefined),
    /no body stream/,
  );
});
