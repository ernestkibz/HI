/**
 * Ghost Co-Sketching: prompt construction and tolerant parsing for one quiet,
 * inline suggestion at a time. The model only proposes plain data; every
 * workspace applies it through its own document commands so undo, history and
 * the audit trail stay authoritative.
 */
import type { AppModuleId } from '../types/workspace';

export const GHOST_WORKSPACES: readonly AppModuleId[] = [
  'cad',
  'vector',
  'raster',
  'arch',
  'struct',
  'render',
  'code',
  'writer',
  'sheets',
  'slides',
  'clinical',
];

export type GhostWorkspace = (typeof GHOST_WORKSPACES)[number];

export interface GhostRequest {
  workspace: GhostWorkspace;
  prompt: string;
  context: Record<string, unknown>;
}

export interface GhostSuggestion {
  workspace: GhostWorkspace;
  kind: string;
  summary: string;
  data: Record<string, unknown>;
}

export interface GhostPrompt {
  system: string;
  user: string;
  expectJson: true;
}

const HEX = /^#[0-9a-f]{3,8}$/i;

function clamp(value: unknown, fallback: number, min: number, max: number): number {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function text(value: unknown, maxLength: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, maxLength);
}

function color(value: unknown, fallback: string, allowNone = false): string {
  const candidate = text(value, 12, fallback);
  if (allowNone && candidate.toLowerCase() === 'none') return 'none';
  return HEX.test(candidate) ? candidate : fallback;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function list(value: unknown, max: number): unknown[] {
  return Array.isArray(value) ? value.slice(0, max) : [];
}

/** Normalise an arbitrary payload into a safe suggestion for one workspace. */
export function normalizeGhostSuggestion(
  workspace: GhostWorkspace,
  input: unknown,
): GhostSuggestion {
  const raw = record(input);
  const summary = text(raw.summary, 220, 'Suggested next step');

  if (workspace === 'cad') {
    const entities = list(raw.entities, 24)
      .map((item) => {
        const entity = record(item);
        const kind = text(entity.kind, 12).toLowerCase();
        const layer = text(entity.layer, 24, '0') || '0';
        if (kind === 'circle') {
          const center = record(entity.center);
          return {
            kind,
            layer,
            center: {
              x: clamp(center.x, 0, -100000, 100000),
              y: clamp(center.y, 0, -100000, 100000),
            },
            radius: clamp(entity.radius, 100, 1, 100000),
          };
        }
        if (kind === 'arc') {
          const center = record(entity.center);
          return {
            kind,
            layer,
            center: {
              x: clamp(center.x, 0, -100000, 100000),
              y: clamp(center.y, 0, -100000, 100000),
            },
            radius: clamp(entity.radius, 100, 1, 100000),
            startAngle: clamp(entity.startAngle, 0, -360, 720),
            endAngle: clamp(entity.endAngle, 90, -360, 720),
          };
        }
        if (kind === 'polyline') {
          const points = list(entity.points, 32)
            .map((point) => {
              const p = record(point);
              return {
                x: clamp(p.x, 0, -100000, 100000),
                y: clamp(p.y, 0, -100000, 100000),
              };
            });
          return { kind, layer, points, closed: Boolean(entity.closed) };
        }
        const start = record(entity.start);
        const end = record(entity.end);
        return {
          kind: 'line',
          layer,
          start: {
            x: clamp(start.x, 0, -100000, 100000),
            y: clamp(start.y, 0, -100000, 100000),
          },
          end: {
            x: clamp(end.x, 400, -100000, 100000),
            y: clamp(end.y, 100, -100000, 100000),
          },
        };
      })
      .filter((entity) => entity.kind !== 'polyline' || (entity as { points: unknown[] }).points.length >= 2);
    return {
      workspace,
      kind: 'cad',
      summary,
      data: { entities },
    };
  }

  if (workspace === 'vector') {
    const shapes = list(raw.shapes, 12).map((item) => {
      const shape = record(item);
      const requestedKind = text(shape.kind, 12).toLowerCase();
      const kind = ['rect', 'ellipse', 'line', 'text'].includes(requestedKind) ? requestedKind : 'rect';
      const base = {
        kind,
        x: clamp(shape.x, 160, 0, 4000),
        y: clamp(shape.y, 160, 0, 4000),
        w: clamp(shape.w, kind === 'line' ? 180 : 200, kind === 'line' ? 1 : 1, 4000),
        h: clamp(shape.h, kind === 'line' ? 0 : 120, 0, 4000),
        fill: color(shape.fill, kind === 'line' ? 'none' : '#1d4ed8', true),
        stroke: color(shape.stroke, '#0b1a33', true),
        strokeWidth: clamp(shape.strokeWidth, 2, 0, 40),
      };
      if (kind === 'text') {
        return { ...base, fill: color(shape.fill, '#081224'), text: text(shape.text, 120, 'Text') };
      }
      return base;
    });
    return { workspace, kind: 'vector', summary, data: { shapes } };
  }

  if (workspace === 'raster') {
    const adjustments = record(raw.adjustments);
    const grade = {
      exposure: clamp(adjustments.exposure, 0, -100, 100),
      contrast: clamp(adjustments.contrast, 0, -100, 100),
      saturation: clamp(adjustments.saturation, 0, -100, 100),
      temperature: clamp(adjustments.temperature, 0, -100, 100),
      highlights: clamp(adjustments.highlights, 0, -100, 100),
      shadows: clamp(adjustments.shadows, 0, -100, 100),
    };
    return { workspace, kind: 'raster', summary, data: { adjustments: grade } };
  }

  if (workspace === 'arch') {
    const room = record(raw.room);
    return {
      workspace,
      kind: 'arch',
      summary,
      data: {
        room: {
          name: text(room.name, 40, 'Studio'),
          x: clamp(room.x, 0, 0, 400),
          y: clamp(room.y, 0, 0, 400),
          w: clamp(room.w, 4, 0.6, 80),
          h: clamp(room.h, 3.5, 0.6, 80),
        },
      },
    };
  }

  if (workspace === 'struct') {
    return {
      workspace,
      kind: 'struct',
      summary,
      data: { note: text(raw.note, 600, summary) },
    };
  }

  if (workspace === 'render') {
    const material = record(raw.material);
    const lighting = record(raw.lighting);
    return {
      workspace,
      kind: 'render',
      summary,
      data: {
        material: {
          color: color(material.color, '#38bdf8'),
          roughness: clamp(material.roughness, 0.35, 0, 1),
          metalness: clamp(material.metalness, 0.1, 0, 1),
        },
        lighting: {
          azimuth: clamp(lighting.azimuth, 315, 0, 360),
          elevation: clamp(lighting.elevation, 38, 0, 90),
          intensity: clamp(lighting.intensity, 1, 0.2, 3),
          mood: text(lighting.mood, 28, 'Blue hour'),
        },
      },
    };
  }

  if (workspace === 'code') {
    return {
      workspace,
      kind: 'code',
      summary,
      data: {
        code: text(raw.code, 8000, '// Your next block\n'),
        note: text(raw.note, 280, summary),
      },
    };
  }

  if (workspace === 'writer') {
    return {
      workspace,
      kind: 'writer',
      summary,
      data: { text: text(raw.text, 5000, summary) },
    };
  }

  if (workspace === 'sheets') {
    return {
      workspace,
      kind: 'sheets',
      summary,
      data: {
        formula: text(raw.formula, 200),
        note: text(raw.note, 400, summary),
      },
    };
  }

  if (workspace === 'slides') {
    return {
      workspace,
      kind: 'slides',
      summary,
      data: {
        title: text(raw.title, 140),
        bullets: list(raw.bullets, 5).map((item) => text(item, 220)).filter(Boolean),
        note: text(raw.note, 240),
      },
    };
  }

  if (workspace === 'clinical') {
    const citation = record(raw.citation);
    return {
      workspace,
      kind: 'clinical',
      summary,
      data: {
        text: text(raw.text, 4000, summary),
        citation: {
          title: text(citation.title, 180),
          authors: text(citation.authors, 160),
          year: text(citation.year, 8),
          doi: text(citation.doi, 120),
        },
      },
    };
  }

  return { workspace, kind: 'text', summary, data: {} };
}

/** Remove markdown fences and recover the first JSON object in a model reply. */
export function extractJsonObject(input: string): unknown {
  const cleaned = input
    .replace(/```(?:json)?/gi, '')
    .replace(/```/g, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start === -1 || end <= start) return null;
    try {
      return JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      return null;
    }
  }
}

export function parseGhostSuggestion(
  workspace: GhostWorkspace,
  input: string | unknown,
): GhostSuggestion | null {
  const value = typeof input === 'string' ? extractJsonObject(input) : input;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const suggestion = normalizeGhostSuggestion(workspace, value);
  return suggestion.summary ? suggestion : null;
}

const OUTPUT_SHAPES: Record<GhostWorkspace, string> = {
  cad: '{"summary":"short note","entities":[{"kind":"line|circle|arc|polyline","layer":"A-WALL","start":{"x":0,"y":0},"end":{"x":4000,"y":0},"center":{"x":0,"y":0},"radius":600,"startAngle":0,"endAngle":120,"points":[{"x":0,"y":0}],"closed":false}]}',
  vector: '{"summary":"short note","shapes":[{"kind":"rect|ellipse|line|text","x":120,"y":160,"w":260,"h":160,"fill":"#1d4ed8","stroke":"#0b1a33","strokeWidth":2,"text":""}]}',
  raster: '{"summary":"short note","adjustments":{"exposure":0,"contrast":0,"saturation":0,"temperature":0,"highlights":0,"shadows":0}}',
  arch: '{"summary":"short note","room":{"name":"Studio","x":0,"y":0,"w":4,"h":3.5}}',
  struct: '{"summary":"short note","note":"specific framing or member recommendation"}',
  render: '{"summary":"short note","material":{"color":"#38bdf8","roughness":0.35,"metalness":0.1},"lighting":{"azimuth":315,"elevation":38,"intensity":1,"mood":"Blue hour"}}',
  code: '{"summary":"short note","code":"exact code to insert","note":"why"}',
  writer: '{"summary":"short note","text":"exact paragraph to insert"}',
  sheets: '{"summary":"short note","formula":"=SUM(A1:A8)","note":"expression intent"}',
  slides: '{"summary":"short note","title":"optional headline","bullets":["one","two","three"],"note":"layout hint"}',
  clinical: '{"summary":"short note","text":"de-identified research note","citation":{"title":"","authors":"","year":"","doi":""}}',
  overview: '{"summary":"short note"}',
};

const WORKSPACE_DIRECTION: Record<GhostWorkspace, string> = {
  cad: 'Propose drawing entities in millimetres, y up, consistent with the current layers and scale. Give complete geometry, not a plan.',
  vector: 'Propose flat shapes that fit the artboard and current palette. Use valid hex colors; stroke may be "none".',
  raster: 'Propose a tonal grade only. Keep all six adjustments between -100 and 100.',
  arch: 'Propose one axis-aligned room in metres with a plausible name and footprint. Remove no existing rooms.',
  struct: 'Give a concise preliminary framing recommendation. Never claim certification or code compliance.',
  render: 'Propose a material and lighting direction. Keep the color valid and the lighting physical.',
  code: 'Return one useful, self-contained code insertion for the stated file and language. Never emit secrets or external endpoints.',
  writer: 'Return one polished paragraph that continues or revises the current passage. Keep the author’s voice.',
  sheets: 'Return one spreadsheet formula that begins with = and uses existing sheet names and cell references. No prose in the formula.',
  slides: 'Propose between 1 and 5 short, decision-grade bullets and an optional headline.',
  clinical: 'Work with de-identified research notes only. Do not diagnose, prescribe, identify a patient, or invent citations. Leave citation fields blank if unknown.',
  overview: 'Give a short, useful suggestion.',
};

export function buildGhostPrompt(request: GhostRequest): GhostPrompt {
  const context = JSON.stringify(request.context ?? {});
  const clippedContext = context.length > 9000 ? `${context.slice(0, 9000)}…` : context;
  const userPrompt = text(request.prompt, 3000, 'Suggest the next useful step.');
  const shape = OUTPUT_SHAPES[request.workspace] ?? OUTPUT_SHAPES.overview;
  return {
    system: [
      'You are Hi Ghost, an inline co-sketching engine inside a precision desktop workspace.',
      'You work quietly: return only one JSON object, no markdown, no preamble.',
      'The human remains the author. Propose one useful increment that fits the current selection and context.',
      'Never invent compliance, certification, clinical truth, or citations. Keep values physically plausible.',
      WORKSPACE_DIRECTION[request.workspace] ?? WORKSPACE_DIRECTION.overview,
      `Return exactly this shape: ${shape}`,
      'The "summary" field is at most 140 characters and appears in a one-line hint bar.',
    ].join('\n'),
    user: `Intent: ${userPrompt}\nCurrent workspace context (JSON): ${clippedContext}`,
    expectJson: true,
  };
}

function firstNumber(source: string, fallback: number): number {
  const match = source.match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : fallback;
}

/**
 * Offline suggestion used only when the live backend is unavailable. It is a
 * deterministic, small next step based on the user's intent and existing data.
 */
export function buildLocalGhostSuggestion(
  workspace: GhostWorkspace,
  context: Record<string, unknown>,
): GhostSuggestion {
  const prompt = text(context.prompt ?? context.intent, 800);
  const lower = prompt.toLowerCase();
  const summary = prompt
    ? `Local Ghost: ${prompt.slice(0, 100)}`
    : 'Local Ghost: add one measured next step';

  if (workspace === 'cad') {
    const count = Array.isArray(context.entityCount) ? context.entityCount.length : 0;
    const offset = (typeof context.offset === 'number' ? context.offset : 400) + (count % 5) * 120;
    if (lower.includes('circle') || lower.includes('hole')) {
      return normalizeGhostSuggestion(workspace, {
        summary,
        entities: [{ kind: 'circle', layer: 'A-WALL', center: { x: offset, y: 600 }, radius: 240 }],
      });
    }
    return normalizeGhostSuggestion(workspace, {
      summary,
      entities: [
        {
          kind: 'line',
          layer: 'A-WALL',
          start: { x: offset, y: 2400 },
          end: { x: offset + 1200, y: 2400 },
        },
        {
          kind: 'line',
          layer: 'A-WALL',
          start: { x: offset + 1200, y: 2400 },
          end: { x: offset + 1200, y: 3300 },
        },
      ],
    });
  }

  if (workspace === 'vector') {
    const width = typeof context.width === 'number' ? context.width : 800;
    const height = typeof context.height === 'number' ? context.height : 600;
    return normalizeGhostSuggestion(workspace, {
      summary,
      shapes: [
        {
          kind: 'rect',
          x: Math.round(width * 0.18),
          y: Math.round(height * 0.2),
          w: Math.round(width * 0.64),
          h: Math.round(height * 0.6),
          fill: 'none',
          stroke: color(context.accent, '#1d4ed8'),
          strokeWidth: 2,
        },
        {
          kind: 'text',
          x: Math.round(width * 0.23),
          y: Math.round(height * 0.26),
          w: Math.round(width * 0.5),
          h: 28,
          fill: color(context.accent, '#081224'),
          text: prompt.slice(0, 48) || 'Composition',
        },
      ],
    });
  }

  if (workspace === 'raster') {
    return normalizeGhostSuggestion(workspace, {
      summary,
      adjustments: lower.includes('mono')
        ? { saturation: -100, contrast: 18 }
        : { contrast: 12, highlights: -10, shadows: 8, temperature: 4 },
    });
  }

  if (workspace === 'arch') {
    const rooms = Array.isArray(context.rooms) ? context.rooms : [];
    const last = record(rooms[rooms.length - 1]);
    const x = clamp(last.x, 0, 0, 400) + clamp(last.w, 2, 0, 80);
    return normalizeGhostSuggestion(workspace, {
      summary,
      room: {
        name: prompt.slice(0, 34) || 'Studio',
        x: Math.round(x * 10) / 10,
        y: clamp(last.y, 0, 0, 400),
        w: 3.6,
        h: 3.2,
      },
    });
  }

  if (workspace === 'struct') {
    return normalizeGhostSuggestion(workspace, {
      summary,
      note:
        'Preliminary idea: deepen the member or reduce the loaded span, then rerun the unfactored check. This is not a design certification.',
    });
  }

  if (workspace === 'render') {
    return normalizeGhostSuggestion(workspace, {
      summary,
      material: { color: '#38bdf8', roughness: 0.32, metalness: 0.16 },
      lighting: { azimuth: 305, elevation: 34, intensity: 1.1, mood: 'Blue hour' },
    });
  }

  if (workspace === 'code') {
    const language = text(context.language, 30, 'typescript');
    const snippet =
      language === 'python'
        ? 'def next_step(value):\n    return value\n'
        : 'export function nextStep(value: string): string {\n  return value.trim();\n}\n';
    return normalizeGhostSuggestion(workspace, { summary, code: snippet, note: 'Local scaffold' });
  }

  if (workspace === 'writer') {
    return normalizeGhostSuggestion(workspace, {
      summary,
      text:
        'The next revision should shorten the lead, make the decision explicit, and leave one measurable follow-up with an owner.',
    });
  }

  if (workspace === 'sheets') {
    const cell = text(context.anchorCell, 12, 'A1');
    return normalizeGhostSuggestion(workspace, {
      summary,
      formula: `=SUM(${cell}:${cell.replace(/\d+$/, '')}${Math.max(2, firstNumber(cell.replace(/^[A-Z]+/i, ''), 1))})`,
      note: 'Local total for the current column',
    });
  }

  if (workspace === 'slides') {
    return normalizeGhostSuggestion(workspace, {
      summary,
      title: prompt.slice(0, 80) || 'Decision in one line',
      bullets: [
        'State the decision and why it matters now.',
        'Show one proof point with a clear source.',
        'Name the next action and its owner.',
      ],
      note: 'Three-beat narrative',
    });
  }

  if (workspace === 'clinical') {
    return normalizeGhostSuggestion(workspace, {
      summary,
      text:
        'Research note (de-identified): record the exposure, outcome definition, and analysis plan before inspecting associations. This notebook is not an EHR and does not provide clinical advice.',
      citation: { title: '', authors: '', year: '', doi: '' },
    });
  }

  return { workspace, kind: 'text', summary, data: {} };
}

export function ghostEnabled(
  workspace: AppModuleId,
  settings: { ghostMode: 'overlay' | 'split' | 'hidden' },
): workspace is GhostWorkspace {
  return settings.ghostMode !== 'hidden' && GHOST_WORKSPACES.includes(workspace as GhostWorkspace);
}

/** A stable, small fingerprint so identical suggestions don't flicker. */
export function ghostFingerprint(suggestion: GhostSuggestion | null): string {
  if (!suggestion) return '';
  try {
    return JSON.stringify(suggestion);
  } catch {
    return suggestion.summary;
  }
}
