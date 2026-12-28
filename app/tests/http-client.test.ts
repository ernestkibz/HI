import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normaliseHeaders,
  parseSavedRequests,
  prettyResponseBody,
  serialiseSavedRequests,
  statusTone,
  validateHttpUrl,
  type SavedHttpRequest,
} from '../src/lib/http-client.ts';

test('validateHttpUrl accepts only absolute http(s) URLs', () => {
  assert.equal(validateHttpUrl(''), 'Enter a request URL.');
  assert.match(validateHttpUrl('/relative/path') ?? '', /full URL/);
  assert.match(validateHttpUrl('ftp://example.test') ?? '', /http/);
  assert.equal(validateHttpUrl('https://example.test/api'), null);
  assert.equal(validateHttpUrl('  http://localhost:8080/items  '), null);
});

test('normaliseHeaders trims, drops blanks and de-duplicates by name', () => {
  const result = normaliseHeaders([
    { name: ' Accept ', value: ' application/json ' },
    { name: '', value: 'ignored' },
    { name: 'accept', value: 'text/plain' },
    { name: 'X-Trace', value: '1' },
  ]);
  assert.deepEqual(result, [
    { name: 'Accept', value: 'application/json' },
    { name: 'X-Trace', value: '1' },
  ]);
});

test('saved requests round-trip through serialise and parse', () => {
  const requests: SavedHttpRequest[] = [
    {
      id: 'req-1',
      name: 'List items',
      method: 'GET',
      url: 'https://example.test/api/items',
      headers: [{ name: 'Accept', value: 'application/json' }],
      body: '',
    },
    {
      id: 'req-2',
      name: 'Create item',
      method: 'post',
      url: 'https://example.test/api/items',
      headers: [],
      body: '{"name":"HI"}',
    },
  ];
  const parsed = parseSavedRequests(serialiseSavedRequests(requests));
  assert.equal(parsed.length, 2);
  assert.equal(parsed[1].method, 'POST');
  assert.equal(parsed[1].body, '{"name":"HI"}');
});

test('parseSavedRequests discards malformed entries', () => {
  const json = JSON.stringify({
    version: 1,
    requests: [
      { id: 'ok', name: 'Good', method: 'GET', url: 'https://example.test', headers: [], body: '' },
      { id: '', name: 'No id', method: 'GET', url: 'https://example.test' },
      { id: 'bad-url', name: 'Bad URL', method: 'GET', url: 'not a url' },
      { id: 'no-name', name: '', method: 'GET', url: 'https://example.test' },
      null,
      'text',
    ],
  });
  const parsed = parseSavedRequests(json);
  assert.deepEqual(
    parsed.map((item) => item.id),
    ['ok'],
  );
  assert.deepEqual(parseSavedRequests('not json'), []);
  assert.deepEqual(parseSavedRequests('{}'), []);
});

test('prettyResponseBody formats JSON and passes text through', () => {
  const json = prettyResponseBody('{"a":1}');
  assert.equal(json.isJson, true);
  assert.equal(json.text, '{\n  "a": 1\n}');
  const plain = prettyResponseBody('hello');
  assert.equal(plain.isJson, false);
  assert.equal(plain.text, 'hello');
  assert.equal(prettyResponseBody('{broken').isJson, false);
});

test('statusTone maps response classes', () => {
  assert.equal(statusTone(200), 'ok');
  assert.equal(statusTone(204), 'ok');
  assert.equal(statusTone(301), 'warn');
  assert.equal(statusTone(404), 'error');
  assert.equal(statusTone(0), 'error');
});
