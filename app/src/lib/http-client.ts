/** Saved HTTP request model for the HI REST client (S8 CD-12). */

export interface HttpHeader {
  name: string;
  value: string;
}

export interface SavedHttpRequest {
  id: string;
  name: string;
  method: string;
  url: string;
  headers: HttpHeader[];
  body: string;
}

export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'] as const;

const MAX_SAVED = 200;

/** Reject anything that is not an absolute http(s) URL before it reaches the backend. */
export function validateHttpUrl(url: string): string | null {
  const value = url.trim();
  if (!value) return 'Enter a request URL.';
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return 'Enter a full URL such as https://example.test/api.';
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return 'Only http:// and https:// URLs can be requested.';
  }
  return null;
}

export function normaliseHeaders(headers: HttpHeader[]): HttpHeader[] {
  const seen = new Set<string>();
  const result: HttpHeader[] = [];
  for (const header of headers) {
    const name = header.name.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ name, value: header.value.trim() });
  }
  return result;
}

export function parseSavedRequests(json: string): SavedHttpRequest[] {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return [];
  }
  const list = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as { requests?: unknown }).requests)
      ? (data as { requests: unknown[] }).requests
      : [];
  const requests: SavedHttpRequest[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const id = typeof record.id === 'string' && record.id ? record.id : '';
    const name = typeof record.name === 'string' ? record.name : '';
    const method = typeof record.method === 'string' && record.method ? record.method.toUpperCase() : 'GET';
    const url = typeof record.url === 'string' ? record.url : '';
    if (!id || !name || validateHttpUrl(url)) continue;
    const headers: HttpHeader[] = Array.isArray(record.headers)
      ? (record.headers as unknown[])
          .filter((entry): entry is Record<string, unknown> => !!entry && typeof entry === 'object')
          .map((entry) => ({
            name: typeof entry.name === 'string' ? entry.name : '',
            value: typeof entry.value === 'string' ? entry.value : '',
          }))
          .filter((entry) => entry.name.trim() !== '')
      : [];
    const body = typeof record.body === 'string' ? record.body : '';
    requests.push({ id, name, method, url, headers, body });
    if (requests.length >= MAX_SAVED) break;
  }
  return requests;
}

export function serialiseSavedRequests(requests: SavedHttpRequest[]): string {
  return JSON.stringify({ version: 1, requests }, null, 2);
}

/** Pretty-print a JSON response body when it parses; otherwise return it unchanged. */
export function prettyResponseBody(body: string): { text: string; isJson: boolean } {
  const trimmed = body.trim();
  if (!trimmed) return { text: '', isJson: false };
  if (!/^[[{]/.test(trimmed)) return { text: body, isJson: false };
  try {
    return { text: JSON.stringify(JSON.parse(trimmed), null, 2), isJson: true };
  } catch {
    return { text: body, isJson: false };
  }
}

export function statusTone(status: number): 'ok' | 'warn' | 'error' {
  if (status >= 200 && status < 300) return 'ok';
  if (status >= 300 && status < 400) return 'warn';
  if (status === 0) return 'error';
  return 'error';
}
