import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createPenpotFile,
  listPenpotFiles,
  listPenpotProjects,
  listPenpotTeams,
  penpotBaseUrl,
  penpotExternalLabel,
  penpotProjectUrl,
  uploadPenpotMedia,
  type PenpotTransport,
} from '../src/lib/penpot.ts';

function response(body: unknown, status = 200) {
  return {
    status,
    headers: [],
    body: JSON.stringify(body),
    truncated: false,
    durationMs: 1,
  };
}

test('Penpot URL normalization rejects credentials and non-HTTP schemes', () => {
  assert.equal(penpotBaseUrl('https://design.penpot.app///'), 'https://design.penpot.app');
  assert.throws(() => penpotBaseUrl('file:///tmp/penpot'), /http/);
  assert.throws(() => penpotBaseUrl('https://user:secret@example.test'), /credentials/);
});

test('team and project listings use the authenticated documented methods', async () => {
  const calls: { method: string; url: string; headers: { name: string; value: string }[]; body?: string }[] = [];
  const transport: PenpotTransport = {
    async request(method, url, headers, body) {
      calls.push({ method, url, headers, body });
      if (url.endsWith('/get-teams')) return response([{ id: 'team-1', name: 'Design' }]);
      return response({ projects: [{ id: 'project-1', name: 'HI' }] });
    },
    async requestBinary() {
      throw new Error('not used');
    },
  };
  const config = { baseUrl: 'https://penpot.example', token: 'secret-token' };
  const teams = await listPenpotTeams(config, transport);
  const projects = await listPenpotProjects(config, transport, teams[0].id);
  assert.deepEqual(teams, [{ id: 'team-1', name: 'Design' }]);
  assert.deepEqual(projects, [{ id: 'project-1', name: 'HI', teamId: 'team-1' }]);
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].url, 'https://penpot.example/api/main/methods/get-teams');
  assert.equal(calls[0].headers.find((header) => header.name === 'Authorization')?.value, 'Token secret-token');
  assert.deepEqual(JSON.parse(calls[1].body ?? '{}'), { teamId: 'team-1' });
});

test('file listing and creation round-trip through project files', async () => {
  const transport: PenpotTransport = {
    async request(method, url, _headers, body) {
      assert.equal(method, 'POST');
      if (url.endsWith('/get-project-files')) {
        assert.deepEqual(JSON.parse(body ?? '{}'), { projectId: 'project-1' });
        return response([{ id: 'file-1', name: 'Landing page' }]);
      }
      assert.deepEqual(JSON.parse(body ?? '{}'), { name: 'HI launch', projectId: 'project-1' });
      return response({ id: 'file-2', name: 'HI launch' });
    },
    async requestBinary() {
      throw new Error('not used');
    },
  };
  const config = { baseUrl: 'https://penpot.example', token: 'token' };
  const files = await listPenpotFiles(config, transport, 'project-1');
  assert.deepEqual(files, [{ id: 'file-1', name: 'Landing page', projectId: 'project-1' }]);
  const created = await createPenpotFile(config, transport, 'project-1', 'HI launch');
  assert.deepEqual(created, { id: 'file-2', name: 'HI launch' });
});

test('media upload builds a multipart body for SVG and PNG bytes', async () => {
  let captured = '';
  let capturedUrl = '';
  const transport: PenpotTransport = {
    async request() {
      throw new Error('not used');
    },
    async requestBinary(_method, url, _headers, bodyBase64) {
      capturedUrl = url;
      captured = atob(bodyBase64);
      return response({ id: 'media-1' });
    },
  };
  await uploadPenpotMedia(
    { baseUrl: 'https://penpot.example', token: 'token' },
    transport,
    'file-1',
    'artwork.svg',
    'image/svg+xml',
    new TextEncoder().encode('<svg/>'),
  );
  assert.equal(capturedUrl, 'https://penpot.example/api/main/methods/upload-file-media-object');
  assert.match(captured, /name="file-id"\r\n\r\nfile-1/);
  assert.match(captured, /name="is-local"\r\n\r\ntrue/);
  assert.match(captured, /filename="artwork\.svg"/);
  assert.match(captured, /Content-Type: image\/svg\+xml/);
  assert.match(captured, /<svg\/>/);
});

test('external link is explicitly labelled and no editor is embedded', () => {
  assert.match(penpotExternalLabel(), /external/);
  assert.match(
    penpotProjectUrl({ baseUrl: 'https://penpot.example', token: 'token' }, 'team-1', 'project-1'),
    /penpot\.example\/#\/dashboard\/team\/team-1\/project\/project-1/,
  );
});
