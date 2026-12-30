import test from 'node:test';
import assert from 'node:assert/strict';
import { buildChatRequest, parseChatResponse } from './aiGateway';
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
