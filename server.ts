import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { GoogleGenAI } from '@google/genai';
import {
  GHOST_WORKSPACES,
  buildGhostPrompt,
  parseGhostSuggestion,
  type GhostWorkspace,
} from './src/core/ghostSketchEngine';

const app = express();
const PORT = Number(process.env.PORT || process.env.HI_API_PORT || 8787);
const startedAt = Date.now();
const rateWindowMs = 60_000;
const rateLimit = 30;
const requests = new Map<string, { count: number; resetAt: number }>();

app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));

function allowRequest(key: string): boolean {
  const now = Date.now();
  const current = requests.get(key);
  if (!current || current.resetAt <= now) {
    requests.set(key, { count: 1, resetAt: now + rateWindowMs });
    return true;
  }
  current.count += 1;
  return current.count <= rateLimit;
}

function firstSecret(...names: string[]): { value: string; name: string } | null {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return { value, name };
  }
  return null;
}

async function askOpenRouter(
  key: string,
  system: string,
  user: string,
  maxTokens: number,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'http://localhost',
        'X-Title': 'Human Intelligence Ghost Co-Sketching',
      },
      body: JSON.stringify({
        model: process.env.OPENROUTER_MODEL || 'google/gemini-2.5-flash-lite',
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        temperature: 0.25,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`OpenRouter returned ${response.status}`);
    }
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) throw new Error('OpenRouter returned no content');
    return content;
  } finally {
    clearTimeout(timer);
  }
}

async function askGemini(key: string, system: string, user: string, maxTokens: number): Promise<string> {
  const ai = new GoogleGenAI({ apiKey: key });
  const response = await ai.models.generateContent({
    model: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
    contents: user,
    config: {
      systemInstruction: system,
      temperature: 0.25,
      maxOutputTokens: maxTokens,
      responseMimeType: 'application/json',
    },
  });
  const content = response.text;
  if (!content) throw new Error('Gemini returned no content');
  return content;
}

app.get('/api/health', (_request, response) => {
  response.json({ ok: true, service: 'hi-ghost', uptimeSeconds: Math.round((Date.now() - startedAt) / 1000) });
});

app.post('/api/assistant/ghost', async (request, response) => {
  const body = request.body as {
    workspace?: unknown;
    prompt?: unknown;
    context?: unknown;
  };
  const workspace = typeof body.workspace === 'string' ? body.workspace : '';
  if (!GHOST_WORKSPACES.includes(workspace as GhostWorkspace)) {
    response.status(400).json({ error: 'Unknown workspace' });
    return;
  }
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 3000) : '';
  const context =
    body.context && typeof body.context === 'object' && !Array.isArray(body.context)
      ? (body.context as Record<string, unknown>)
      : {};
  let contextBytes = 0;
  try {
    contextBytes = Buffer.byteLength(JSON.stringify(context), 'utf8');
  } catch {
    response.status(400).json({ error: 'Context must be JSON serialisable' });
    return;
  }
  if (contextBytes > 40_000) {
    response.status(413).json({ error: 'Context is too large' });
    return;
  }
  if (!allowRequest(request.ip || 'local')) {
    response.status(429).json({ error: 'Too many ghost requests. Try again in a minute.' });
    return;
  }

  const built = buildGhostPrompt({
    workspace: workspace as GhostWorkspace,
    prompt,
    context,
  });
  const maxTokens = built.expectJson ? 480 : 280;

  const openRouter = firstSecret('OPENROUTER_API_KEY', 'HI_OPENROUTER_API_KEY', 'HI', 'hi');
  const gemini = firstSecret('GEMINI_API_KEY', 'GOOGLE_API_KEY');

  if (!openRouter && !gemini) {
    response.status(503).json({
      error: 'No server-side model key is configured. The workspace will use its local Ghost sketch.',
    });
    return;
  }

  try {
    let content: string | null = null;
    let source: 'openrouter' | 'gemini' | null = null;
    if (openRouter) {
      try {
        content = await askOpenRouter(openRouter.value, built.system, built.user, maxTokens);
        source = 'openrouter';
      } catch {
        // A configured OpenRouter key can expire; fall through to Gemini only
        // when it is also configured. Never report the provider error body,
        // because it can contain account or key fragments.
        content = null;
      }
    }
    if (!content && gemini) {
      content = await askGemini(gemini.value, built.system, built.user, maxTokens);
      source = 'gemini';
    }
    if (!content || !source) {
      response.status(502).json({ error: 'The model did not return a sketch. Try again.' });
      return;
    }
    const suggestion = parseGhostSuggestion(workspace as GhostWorkspace, content);
    if (!suggestion) {
      response.status(502).json({ error: 'The model returned an unusable sketch. Try again.' });
      return;
    }
    response.json({ suggestion, source });
  } catch {
    response.status(502).json({ error: 'Ghost could not reach the model. The local sketch is ready.' });
  }
});

const dist = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_request, response) => {
    response.sendFile(path.join(dist, 'index.html'));
  });
}

app.listen(PORT, '127.0.0.1', () => {
  console.log(`Hi Ghost backend listening on http://127.0.0.1:${PORT}`);
});
