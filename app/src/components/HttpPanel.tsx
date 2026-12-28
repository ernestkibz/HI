import { useEffect, useState } from 'react';
import { backend } from '../lib/backend';
import {
  HTTP_METHODS,
  normaliseHeaders,
  parseSavedRequests,
  prettyResponseBody,
  serialiseSavedRequests,
  statusTone,
  validateHttpUrl,
  type HttpHeader,
  type SavedHttpRequest,
} from '../lib/http-client';
import { useApp } from '../lib/context';
import type { HttpResult } from '../lib/types';

const REQUESTS_FILE = 'http/requests.json';

function newRequestId(): string {
  return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** REST/HTTP client (S8 CD-12): saved requests sent through HI's own HTTP bridge. */
export function HttpPanel() {
  const { notify } = useApp();
  const [method, setMethod] = useState('GET');
  const [url, setUrl] = useState('');
  const [headers, setHeaders] = useState<HttpHeader[]>([{ name: 'Accept', value: 'application/json' }]);
  const [body, setBody] = useState('');
  const [name, setName] = useState('');
  const [saved, setSaved] = useState<SavedHttpRequest[]>([]);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<HttpResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const json = await backend.readWorkspaceText('code', REQUESTS_FILE);
        if (!cancelled) setSaved(parseSavedRequests(json));
      } catch {
        // A missing request store is the normal first-run state.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persist = async (next: SavedHttpRequest[]) => {
    setSaved(next);
    try {
      await backend.writeWorkspaceText('code', REQUESTS_FILE, serialiseSavedRequests(next), true);
    } catch (err) {
      notify('error', 'Could not save requests', err instanceof Error ? err.message : String(err));
    }
  };

  const send = async () => {
    const problem = validateHttpUrl(url);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setSending(true);
    setResult(null);
    try {
      const response = await backend.httpRequest(
        method,
        url.trim(),
        normaliseHeaders(headers),
        method === 'GET' || method === 'HEAD' ? undefined : body,
      );
      setResult(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  const saveRequest = async () => {
    const label = name.trim();
    const problem = validateHttpUrl(url);
    if (!label) {
      setError('Give the request a name before saving it.');
      return;
    }
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    const request: SavedHttpRequest = {
      id: newRequestId(),
      name: label,
      method,
      url: url.trim(),
      headers: normaliseHeaders(headers),
      body,
    };
    await persist([...saved.filter((item) => item.name !== label), request]);
    setName('');
    notify('success', 'Request saved', `${label} is stored in the Code workspace.`);
  };

  const loadRequest = (request: SavedHttpRequest) => {
    setMethod(request.method);
    setUrl(request.url);
    setHeaders(request.headers.length ? request.headers : [{ name: '', value: '' }]);
    setBody(request.body);
    setName(request.name);
    setResult(null);
    setError(null);
  };

  const deleteRequest = async (request: SavedHttpRequest) => {
    await persist(saved.filter((item) => item.id !== request.id));
  };

  const updateHeader = (index: number, patch: Partial<HttpHeader>) => {
    setHeaders((current) => current.map((header, at) => (at === index ? { ...header, ...patch } : header)));
  };

  const pretty = result ? prettyResponseBody(result.body) : null;

  return (
    <div className="http-client">
      <div className="http-send-row">
        <label className="eyebrow" htmlFor="hi-http-method">Method</label>
        <select id="hi-http-method" value={method} onChange={(event) => setMethod(event.target.value)}>
          {HTTP_METHODS.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <label className="eyebrow" htmlFor="hi-http-url">URL</label>
        <input
          id="hi-http-url"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void send();
          }}
          placeholder="https://example.test/api/items"
          spellCheck={false}
        />
        <button className="btn primary small" onClick={() => void send()} disabled={sending}>
          {sending ? 'Sending…' : 'Send'}
        </button>
      </div>

      <div className="http-grid">
        <section className="http-request">
          <div className="http-section-head">
            <strong>Headers</strong>
            <button
              className="btn ghost small"
              onClick={() => setHeaders((current) => [...current, { name: '', value: '' }])}
            >
              Add header
            </button>
          </div>
          {headers.map((header, index) => (
            <div className="http-header-row" key={index}>
              <input
                aria-label={`Header ${index + 1} name`}
                value={header.name}
                onChange={(event) => updateHeader(index, { name: event.target.value })}
                placeholder="Header"
                spellCheck={false}
              />
              <input
                aria-label={`Header ${index + 1} value`}
                value={header.value}
                onChange={(event) => updateHeader(index, { value: event.target.value })}
                placeholder="Value"
                spellCheck={false}
              />
              <button
                className="btn ghost small"
                aria-label={`Remove header ${index + 1}`}
                onClick={() => setHeaders((current) => current.filter((_, at) => at !== index))}
              >
                Remove
              </button>
            </div>
          ))}

          <div className="http-section-head">
            <strong>Body</strong>
            <span className="muted small-text">
              {method === 'GET' || method === 'HEAD' ? 'Not sent for this method' : 'Sent as the request body'}
            </span>
          </div>
          <textarea
            className="http-body"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder={'{\n  "name": "value"\n}'}
            spellCheck={false}
            disabled={method === 'GET' || method === 'HEAD'}
          />

          <div className="http-save-row">
            <label className="eyebrow" htmlFor="hi-http-name">Save as</label>
            <input
              id="hi-http-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Request name"
              spellCheck={false}
            />
            <button className="btn ghost small" onClick={() => void saveRequest()}>
              Save request
            </button>
          </div>
        </section>

        <section className="http-saved">
          <div className="http-section-head">
            <strong>Saved requests</strong>
            <span className="muted small-text">{saved.length}</span>
          </div>
          {saved.length === 0 && (
            <p className="muted small-text">No saved requests yet. Send one, then save it by name.</p>
          )}
          {saved.map((request) => (
            <div className="http-saved-row" key={request.id}>
              <button className="http-saved-open" onClick={() => loadRequest(request)}>
                <span className="chip static">{request.method}</span>
                <span>{request.name}</span>
              </button>
              <button
                className="btn ghost small"
                aria-label={`Delete ${request.name}`}
                onClick={() => void deleteRequest(request)}
              >
                Delete
              </button>
            </div>
          ))}
        </section>
      </div>

      {error && (
        <div className="error-card" role="alert">
          <strong>Request problem</strong>
          <p>{error}</p>
        </div>
      )}

      {result && (
        <section className="http-response">
          <div className="http-section-head">
            <strong>Response</strong>
            <span className={`chip status-${statusTone(result.status)}`}>{result.status}</span>
            <span className="muted small-text">{result.durationMs} ms</span>
            {result.truncated && <span className="muted small-text">Body was truncated by HI</span>}
          </div>
          {result.headers.length > 0 && (
            <details className="http-response-headers">
              <summary>{result.headers.length} response headers</summary>
              <div className="http-response-header-list">
                {result.headers.map((header, index) => (
                  <div key={index}>
                    <code>{header.name}</code>: <span>{header.value}</span>
                  </div>
                ))}
              </div>
            </details>
          )}
          <pre className="http-response-body" aria-label="Response body">
            {pretty?.text || '(empty body)'}
          </pre>
        </section>
      )}
    </div>
  );
}
