import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChatRequest,
  parseChatCompletion,
  parseChatResponse,
  parseModelList,
  parseStreamLine,
  providerModelsUrl,
  streamChatCompletion,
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

test('buildChatRequest sends tool definitions when tools are given', () => {
  const request = buildChatRequest(local, null, [{ role: 'user', content: 'Hi' }], {
    tools: [
      {
        name: 'hi_command',
        description: 'Suggest a document command',
        parameters: { type: 'object', properties: { command: { type: 'string' } } },
      },
    ],
  });
  const body = JSON.parse(request.body) as {
    tools?: Array<{ type: string; function: { name: string; parameters: unknown } }>;
  };
  assert.equal(body.tools?.length, 1);
  assert.equal(body.tools?.[0].type, 'function');
  assert.equal(body.tools?.[0].function.name, 'hi_command');
  assert.deepEqual(body.tools?.[0].function.parameters, {
    type: 'object',
    properties: { command: { type: 'string' } },
  });

  const withoutTools = JSON.parse(
    buildChatRequest(local, null, [{ role: 'user', content: 'Hi' }]).body,
  ) as { tools?: unknown };
  assert.equal(withoutTools.tools, undefined);
});

test('buildChatRequest writes assistant tool calls and tool results in OpenAI form', () => {
  const request = buildChatRequest(local, null, [
    { role: 'user', content: 'Change A1' },
    {
      role: 'assistant',
      content: '',
      toolCalls: [{ id: 'call_1', name: 'hi_command', arguments: '{"command":"sheet.setCell"}' }],
    },
    { role: 'tool', toolCallId: 'call_1', content: 'Queued as a suggestion' },
  ]);
  const body = JSON.parse(request.body) as {
    messages: Array<Record<string, unknown>>;
  };
  assert.deepEqual(body.messages[1], {
    role: 'assistant',
    content: '',
    tool_calls: [
      {
        id: 'call_1',
        type: 'function',
        function: { name: 'hi_command', arguments: '{"command":"sheet.setCell"}' },
      },
    ],
  });
  assert.deepEqual(body.messages[2], {
    role: 'tool',
    tool_call_id: 'call_1',
    content: 'Queued as a suggestion',
  });
  assert.deepEqual(body.messages[0], { role: 'user', content: 'Change A1' });
});

test('parseChatCompletion reads OpenAI tool calls next to empty text', () => {
  const completion = parseChatCompletion({
    choices: [
      {
        message: {
          content: null,
          tool_calls: [
            {
              id: 'call_abc',
              type: 'function',
              function: { name: 'hi_command', arguments: '{"command":"sheet.setCell","args":{}}' },
            },
          ],
        },
      },
    ],
  });
  assert.equal(completion.text, '');
  assert.deepEqual(completion.toolCalls, [
    { id: 'call_abc', name: 'hi_command', arguments: '{"command":"sheet.setCell","args":{}}' },
  ]);
});

test('parseChatCompletion accepts Ollama tool calls whose arguments are an object', () => {
  const completion = parseChatCompletion({
    message: {
      content: '',
      tool_calls: [{ function: { name: 'hi_command', arguments: { command: 'sheet.rename', args: { title: 'Q1' } } } }],
    },
  });
  assert.equal(completion.toolCalls.length, 1);
  assert.equal(completion.toolCalls[0].id, 'call-0');
  assert.equal(completion.toolCalls[0].name, 'hi_command');
  assert.deepEqual(JSON.parse(completion.toolCalls[0].arguments), {
    command: 'sheet.rename',
    args: { title: 'Q1' },
  });
});

test('parseChatCompletion still throws when there is neither text nor a tool call', () => {
  assert.throws(() => parseChatCompletion({ choices: [{ message: { content: null } }] }));
});

test('parseStreamLine reports tool-call deltas', () => {
  assert.deepEqual(
    parseStreamLine(
      'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","function":{"name":"hi_command","arguments":"{\\"command\\":"}}]}}]}',
    ),
    { text: '', done: false, toolCall: { index: 0, id: 'call_1', name: 'hi_command', args: '{"command":' } },
  );
});

test('streamChatCompletion assembles a tool call split across chunks', async () => {
  const response = streamResponse([
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","function":{"name":"hi_command","arguments":"{\\"command\\":"}}]}}]}\n',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"sheet.setCell\\"}"}}]}}]}\n',
    'data: [DONE]\n',
  ]);
  const completion = await streamChatCompletion(response, () => undefined);
  assert.equal(completion.text, '');
  assert.deepEqual(completion.toolCalls, [
    { id: 'call_1', name: 'hi_command', arguments: '{"command":"sheet.setCell"}' },
  ]);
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

test('providerModelsUrl trims trailing slashes and targets /v1/models', () => {
  assert.equal(providerModelsUrl({ endpoint: 'http://localhost:11434/' }), 'http://localhost:11434/v1/models');
  assert.equal(providerModelsUrl({ endpoint: 'http://127.0.0.1:8080' }), 'http://127.0.0.1:8080/v1/models');
});

test('parseModelList reads OpenAI data[].id and Ollama models[].name, deduplicated and sorted', () => {
  assert.deepEqual(
    parseModelList({ object: 'list', data: [{ id: 'qwen2.5:7b' }, { id: 'llama3.2:3b' }, { id: 'qwen2.5:7b' }, { id: 3 }] }),
    ['llama3.2:3b', 'qwen2.5:7b'],
  );
  assert.deepEqual(parseModelList({ models: [{ name: 'phi4' }] }), ['phi4']);
  assert.deepEqual(parseModelList({}), []);
  assert.deepEqual(parseModelList(null), []);
});
