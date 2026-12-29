/** Presentation helpers: native HI slide deck JSON, PPTX export and PPTX text import. */
import JSZip from 'jszip';
import type { LinkedImageRef } from './assetLinks';

export type SlideTransitionKind =
  | 'none'
  | 'fade'
  | 'push-left'
  | 'push-right'
  | 'push-up'
  | 'push-down'
  | 'wipe-left'
  | 'wipe-right'
  | 'wipe-up'
  | 'wipe-down'
  | 'split'
  | 'cover'
  | 'uncover'
  | 'zoom'
  | 'dissolve'
  | 'random';

export interface SlideTransition {
  kind: SlideTransitionKind;
  duration: number;
  trigger: 'on-click' | 'after';
  after: number;
}

export const SLIDE_TRANSITIONS: { id: SlideTransitionKind; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'fade', label: 'Fade' },
  { id: 'push-left', label: 'Push left' },
  { id: 'push-right', label: 'Push right' },
  { id: 'push-up', label: 'Push up' },
  { id: 'push-down', label: 'Push down' },
  { id: 'wipe-left', label: 'Wipe left' },
  { id: 'wipe-right', label: 'Wipe right' },
  { id: 'wipe-up', label: 'Wipe up' },
  { id: 'wipe-down', label: 'Wipe down' },
  { id: 'split', label: 'Split' },
  { id: 'cover', label: 'Cover' },
  { id: 'uncover', label: 'Uncover' },
  { id: 'zoom', label: 'Zoom' },
  { id: 'dissolve', label: 'Dissolve' },
  { id: 'random', label: 'Random' },
];

export type SlideAnimationTarget = 'title' | 'body' | 'image' | 'caption';

export const SLIDE_ANIMATION_TARGETS: { id: SlideAnimationTarget; label: string }[] = [
  { id: 'title', label: 'Title' },
  { id: 'body', label: 'Content' },
  { id: 'image', label: 'Image' },
  { id: 'caption', label: 'Caption' },
];

export type SlideAnimationEffect =
  | 'appear'
  | 'fade-in'
  | 'fly-in'
  | 'zoom-in'
  | 'bounce'
  | 'float-in'
  | 'disappear'
  | 'fade-out'
  | 'fly-out'
  | 'zoom-out'
  | 'pulse'
  | 'color-change'
  | 'spin'
  | 'grow-shrink';

export type SlideAnimationPhase = 'entrance' | 'exit' | 'emphasis';

export const SLIDE_ANIMATION_EFFECTS: { id: SlideAnimationEffect; label: string; phase: SlideAnimationPhase }[] = [
  { id: 'appear', label: 'Appear', phase: 'entrance' },
  { id: 'fade-in', label: 'Fade in', phase: 'entrance' },
  { id: 'fly-in', label: 'Fly in', phase: 'entrance' },
  { id: 'zoom-in', label: 'Zoom in', phase: 'entrance' },
  { id: 'bounce', label: 'Bounce', phase: 'entrance' },
  { id: 'float-in', label: 'Float in', phase: 'entrance' },
  { id: 'disappear', label: 'Disappear', phase: 'exit' },
  { id: 'fade-out', label: 'Fade out', phase: 'exit' },
  { id: 'fly-out', label: 'Fly out', phase: 'exit' },
  { id: 'zoom-out', label: 'Zoom out', phase: 'exit' },
  { id: 'pulse', label: 'Pulse', phase: 'emphasis' },
  { id: 'color-change', label: 'Colour change', phase: 'emphasis' },
  { id: 'spin', label: 'Spin', phase: 'emphasis' },
  { id: 'grow-shrink', label: 'Grow / shrink', phase: 'emphasis' },
];

export type SlideAnimationTrigger = 'on-click' | 'with-previous' | 'after-previous';
export type SlideAnimationDirection =
  | 'left'
  | 'right'
  | 'top'
  | 'bottom'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

export const SLIDE_ANIMATION_TRIGGERS: { id: SlideAnimationTrigger; label: string }[] = [
  { id: 'on-click', label: 'On click' },
  { id: 'with-previous', label: 'With previous' },
  { id: 'after-previous', label: 'After previous' },
];

export const SLIDE_ANIMATION_DIRECTIONS: { id: SlideAnimationDirection; label: string }[] = [
  { id: 'left', label: 'From left' },
  { id: 'right', label: 'From right' },
  { id: 'top', label: 'From top' },
  { id: 'bottom', label: 'From bottom' },
  { id: 'top-left', label: 'From top left' },
  { id: 'top-right', label: 'From top right' },
  { id: 'bottom-left', label: 'From bottom left' },
  { id: 'bottom-right', label: 'From bottom right' },
];

export interface SlideAnimation {
  id: string;
  target: SlideAnimationTarget;
  effect: SlideAnimationEffect;
  trigger: SlideAnimationTrigger;
  duration: number;
  delay: number;
  direction?: SlideAnimationDirection;
}

export interface SlideAnimationCue {
  animation: SlideAnimation;
  startDelay: number;
}

export interface SlideAnimationStep {
  cues: SlideAnimationCue[];
  duration: number;
}

export interface SlideAnimationPlayback {
  hidden: SlideAnimationTarget[];
  active: Partial<Record<SlideAnimationTarget, SlideAnimationCue>>;
}

export interface Slide {
  id: string;
  layout: 'title' | 'title-body' | 'section' | 'blank';
  title: string;
  body: string;
  notes: string;
  background: string;
  accent: string;
  image?: string;
  /** Versioned reference to an image kept in the Design workspace; no embedded bytes. */
  linkedImage?: LinkedImageRef;
  imageCaption?: string;
  transition?: SlideTransition;
  animations?: SlideAnimation[];
  shapes?: SlideShape[];
}

export interface SlideDeck {
  title: string;
  theme: 'folio' | 'dawn' | 'dusk' | 'slate';
  slides: Slide[];
}

export const SLIDE_THEMES: Record<SlideDeck['theme'], { label: string; background: string; accent: string; ink: string }> = {
  folio: { label: 'Folio Morning', background: '#fbf8f2', accent: '#9a6b2f', ink: '#2a251e' },
  dawn: { label: 'Dawn Bronze', background: '#f5ebd8', accent: '#b0722a', ink: '#3a2c1c' },
  dusk: { label: 'Dusk Copper', background: '#2b2420', accent: '#d28b5e', ink: '#f0e3d2' },
  slate: { label: 'Night Slate', background: '#15181d', accent: '#8fb0d8', ink: '#e6e3dc' },
};

export const SLIDE_LAYOUTS: { id: Slide['layout']; label: string; hint: string }[] = [
  { id: 'title', label: 'Title slide', hint: 'Large centred title and subtitle' },
  { id: 'title-body', label: 'Title and content', hint: 'Heading with body text or bullets' },
  { id: 'section', label: 'Section break', hint: 'Big section marker' },
  { id: 'blank', label: 'Blank', hint: 'Empty canvas for one text box' },
];

export type SlideShapeKind =
  | 'rect'
  | 'roundRect'
  | 'ellipse'
  | 'triangle'
  | 'diamond'
  | 'parallelogram'
  | 'trapezoid'
  | 'pentagon'
  | 'hexagon'
  | 'star5'
  | 'line'
  | 'arrow'
  | 'elbowConnector';

/** Kinds that have no interior, so fill and gradient controls do not apply. */
export function isOpenShapeKind(kind: SlideShapeKind): boolean {
  return kind === 'line' || kind === 'arrow' || kind === 'elbowConnector';
}

export const SLIDE_SHAPES: { id: SlideShapeKind; label: string }[] = [
  { id: 'rect', label: 'Rectangle' },
  { id: 'roundRect', label: 'Rounded rectangle' },
  { id: 'ellipse', label: 'Ellipse' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'parallelogram', label: 'Parallelogram' },
  { id: 'trapezoid', label: 'Trapezoid' },
  { id: 'pentagon', label: 'Pentagon' },
  { id: 'hexagon', label: 'Hexagon' },
  { id: 'star5', label: 'Star' },
  { id: 'line', label: 'Line' },
  { id: 'arrow', label: 'Arrow' },
  { id: 'elbowConnector', label: 'Elbow connector' },
];

/** A shape is positioned in slide percentages so the canvas stays responsive. */
export interface SlideShape {
  id: string;
  kind: SlideShapeKind;
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  /** Second stop of a linear gradient; empty or missing means a solid fill. */
  gradient?: string;
  /** Draw an outer drop shadow in the editor and in exported PPTX. */
  shadow?: boolean;
  outline: string;
  outlineWidth: number;
}

export type SpeakerNoteFormat = 'bold' | 'italic' | 'underline' | 'bullet';

export interface SpeakerNoteRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export interface SpeakerNoteBlock {
  type: 'paragraph' | 'bullet';
  runs: SpeakerNoteRun[];
}

export interface SpeakerNoteEdit {
  text: string;
  selectionStart: number;
  selectionEnd: number;
}

type SpeakerNoteStyle = 'bold' | 'italic' | 'underline';

const SPEAKER_NOTE_MARKERS: { marker: string; style: SpeakerNoteStyle }[] = [
  { marker: '**', style: 'bold' },
  { marker: '__', style: 'underline' },
  { marker: '*', style: 'italic' },
];

function findSpeakerNoteClose(text: string, from: number, marker: string): number {
  if (marker !== '*') return text.indexOf(marker, from);
  for (let index = from; index < text.length; index += 1) {
    if (text[index] !== '*') continue;
    if (text[index - 1] === '*' || text[index + 1] === '*') continue;
    return index;
  }
  return -1;
}

function parseSpeakerNoteRuns(
  text: string,
  styles: Partial<Record<SpeakerNoteStyle, boolean>> = {},
): SpeakerNoteRun[] {
  const runs: SpeakerNoteRun[] = [];
  let buffer = '';
  const pushBuffer = () => {
    if (!buffer) return;
    runs.push({ text: buffer, ...styles });
    buffer = '';
  };
  let index = 0;
  while (index < text.length) {
    const candidate = SPEAKER_NOTE_MARKERS.find(({ marker }) => text.startsWith(marker, index));
    if (candidate) {
      const contentStart = index + candidate.marker.length;
      const closeIndex = findSpeakerNoteClose(text, contentStart, candidate.marker);
      if (closeIndex !== -1) {
        pushBuffer();
        const inner = text.slice(contentStart, closeIndex);
        runs.push(...parseSpeakerNoteRuns(inner, { ...styles, [candidate.style]: true }));
        index = closeIndex + candidate.marker.length;
        continue;
      }
    }
    buffer += text.charAt(index);
    index += 1;
  }
  pushBuffer();
  return runs;
}

/**
 * Speaker notes are stored in the existing notes string using a deliberately
 * small Markdown subset: **bold**, *italic*, __underline__ and "- " bullets.
 * Unclosed markers stay literal text, and nothing is ever interpreted as HTML.
 */
export function parseSpeakerNotes(notes: string): SpeakerNoteBlock[] {
  if (!notes) return [];
  return notes
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => {
      const bullet = /^\s*[-*•]\s+/.exec(line);
      const content = bullet ? line.slice(bullet[0].length) : line;
      return {
        type: bullet ? 'bullet' : 'paragraph',
        runs: parseSpeakerNoteRuns(content),
      } as SpeakerNoteBlock;
    });
}

export function plainSpeakerNotes(notes: string): string {
  return parseSpeakerNotes(notes)
    .map((block) => `${block.type === 'bullet' ? '• ' : ''}${block.runs.map((run) => run.text).join('')}`)
    .join('\n');
}

function toggleSpeakerNoteBullets(text: string, start: number, end: number): SpeakerNoteEdit {
  const lineStart = text.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const lineEndSearch = end > start ? end - 1 : end;
  const nextBreak = text.indexOf('\n', lineEndSearch);
  const lineEnd = nextBreak === -1 ? text.length : nextBreak;
  const bulletPattern = /^(\s*)([-*•]\s+)/;
  const lines = text.slice(lineStart, lineEnd).split('\n');
  const nonEmpty = lines.filter((line) => line.trim() !== '');
  const allBulleted = nonEmpty.length > 0 && nonEmpty.every((line) => bulletPattern.test(line));
  const updated = lines
    .map((line) => {
      if (line.trim() === '') return line;
      if (allBulleted) return line.replace(bulletPattern, '$1');
      return bulletPattern.test(line) ? line : `- ${line}`;
    })
    .join('\n');
  return {
    text: text.slice(0, lineStart) + updated + text.slice(lineEnd),
    selectionStart: lineStart,
    selectionEnd: lineStart + updated.length,
  };
}

export function applySpeakerNoteFormat(
  text: string,
  selectionStart: number,
  selectionEnd: number,
  format: SpeakerNoteFormat,
): SpeakerNoteEdit {
  const from = Math.max(0, Math.min(selectionStart, selectionEnd, text.length));
  const to = Math.max(from, Math.min(Math.max(selectionStart, selectionEnd), text.length));
  if (format === 'bullet') return toggleSpeakerNoteBullets(text, from, to);

  const marker = format === 'bold' ? '**' : format === 'underline' ? '__' : '*';
  if (from === to) {
    const before = text.slice(from - marker.length, from);
    const after = text.slice(to, to + marker.length);
    if (before === marker && after === marker) {
      return {
        text: text.slice(0, from - marker.length) + text.slice(to + marker.length),
        selectionStart: from - marker.length,
        selectionEnd: from - marker.length,
      };
    }
    return {
      text: text.slice(0, from) + marker + marker + text.slice(from),
      selectionStart: from + marker.length,
      selectionEnd: from + marker.length,
    };
  }

  const selected = text.slice(from, to);
  if (selected.length >= marker.length * 2 && selected.startsWith(marker) && selected.endsWith(marker)) {
    const stripped = selected.slice(marker.length, selected.length - marker.length);
    return {
      text: text.slice(0, from) + stripped + text.slice(to),
      selectionStart: from,
      selectionEnd: from + stripped.length,
    };
  }
  if (text.slice(from - marker.length, from) === marker && text.slice(to, to + marker.length) === marker) {
    return {
      text: text.slice(0, from - marker.length) + selected + text.slice(to + marker.length),
      selectionStart: from - marker.length,
      selectionEnd: to - marker.length,
    };
  }
  return {
    text: text.slice(0, from) + marker + selected + marker + text.slice(to),
    selectionStart: from + marker.length,
    selectionEnd: to + marker.length,
  };
}

function defaultSlideTransition(): SlideTransition {
  return { kind: 'none', duration: 500, trigger: 'on-click', after: 3000 };
}

let animationSeq = 0;
export function newSlideAnimation(
  target: SlideAnimationTarget = 'title',
  effect: SlideAnimationEffect = 'fade-in',
  trigger: SlideAnimationTrigger = 'on-click',
): SlideAnimation {
  animationSeq += 1;
  return {
    id: `a-${Date.now()}-${animationSeq}`,
    target,
    effect,
    trigger,
    duration: 500,
    delay: 0,
    ...(effect === 'fly-in' || effect === 'fly-out' ? { direction: 'left' as const } : {}),
  };
}

let slideSeq = 0;
let slideShapeSeq = 0;
export function newSlide(layout: Slide['layout'] = 'title-body', deck?: SlideDeck): Slide {
  const theme = SLIDE_THEMES[deck?.theme || 'folio'];
  slideSeq += 1;
  return {
    id: `s-${Date.now()}-${slideSeq}`,
    layout,
    title: layout === 'title' ? 'Presentation title' : layout === 'section' ? 'Section' : '',
    body: layout === 'title' ? 'Subtitle or presenter' : '',
    notes: '',
    background: theme.background,
    accent: theme.accent,
    transition: defaultSlideTransition(),
    animations: [],
    shapes: [],
  };
}

export function newSlideShape(kind: SlideShapeKind, accent: string, ink = '#2a251e'): SlideShape {
  slideShapeSeq += 1;
  const line = isOpenShapeKind(kind);
  const connector = kind === 'elbowConnector';
  return {
    id: `sh-${Date.now()}-${slideShapeSeq}`,
    kind,
    x: connector ? 30 : line ? 22 : 34,
    y: connector ? 30 : line ? 48 : 30,
    w: line ? 42 : 32,
    h: connector ? 30 : line ? 3 : 32,
    fill: line ? 'none' : accent,
    gradient: '',
    shadow: false,
    outline: ink,
    outlineWidth: line ? 3 : 1.5,
  };
}

export function createDeck(title = 'Untitled presentation'): SlideDeck {
  const deck: SlideDeck = { title, theme: 'folio', slides: [] };
  deck.slides = [
    newSlide('title', deck),
    { ...newSlide('title-body', deck), title: 'Agenda', body: '• First topic\n• Second topic\n• Third topic' },
  ];
  return deck;
}

function boundedNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function boundedFraction(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function normaliseShapes(raw: unknown, accent: string): SlideShape[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 120).flatMap((item) => {
    const source = item && typeof item === 'object' ? (item as Partial<SlideShape>) : {};
    const shape = SLIDE_SHAPES.find((entry) => entry.id === source.kind);
    if (!shape) return [];
    const base = newSlideShape(shape.id, accent);
    const w = boundedFraction(source.w, base.w, 1, 100);
    const h = boundedFraction(source.h, base.h, 1, 100);
    return [
      {
        id: typeof source.id === 'string' && source.id ? source.id.slice(0, 80) : base.id,
        kind: shape.id,
        w,
        h,
        x: boundedFraction(source.x, base.x, 0, Math.max(0, 100 - w)),
        y: boundedFraction(source.y, base.y, 0, Math.max(0, 100 - h)),
        fill: safeShapeColor(source.fill, base.fill),
        gradient: source.gradient ? safeShapeColor(source.gradient, '') : '',
        shadow: source.shadow === true,
        outline: safeShapeColor(source.outline, base.outline),
        outlineWidth: boundedFraction(source.outlineWidth, base.outlineWidth, 0, 20),
      },
    ];
  });
}

function normaliseTransition(raw: unknown): SlideTransition {
  const source = raw && typeof raw === 'object' ? (raw as Partial<SlideTransition>) : {};
  const kind =
    typeof source.kind === 'string' && SLIDE_TRANSITIONS.some((entry) => entry.id === source.kind)
      ? (source.kind as SlideTransitionKind)
      : 'none';
  return {
    kind,
    duration: boundedNumber(source.duration, 500, 0, 10000),
    trigger: source.trigger === 'after' ? 'after' : 'on-click',
    after: boundedNumber(source.after, 3000, 0, 120000),
  };
}

function normaliseAnimations(raw: unknown): SlideAnimation[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 50).flatMap((item) => {
    const source = item && typeof item === 'object' ? (item as Partial<SlideAnimation>) : {};
    const target = SLIDE_ANIMATION_TARGETS.find((entry) => entry.id === source.target);
    const effect = SLIDE_ANIMATION_EFFECTS.find((entry) => entry.id === source.effect);
    if (!target || !effect) return [];
    const trigger = SLIDE_ANIMATION_TRIGGERS.some((entry) => entry.id === source.trigger)
      ? (source.trigger as SlideAnimationTrigger)
      : 'on-click';
    const direction =
      effect.id === 'fly-in' || effect.id === 'fly-out'
        ? SLIDE_ANIMATION_DIRECTIONS.find((entry) => entry.id === source.direction)?.id ?? 'left'
        : undefined;
    const base = newSlideAnimation(target.id, effect.id, trigger);
    return [
      {
        ...base,
        id: typeof source.id === 'string' && source.id ? source.id.slice(0, 80) : base.id,
        duration: boundedNumber(source.duration, 500, 0, 10000),
        delay: boundedNumber(source.delay, 0, 0, 10000),
        direction,
      },
    ];
  });
}

export function normaliseDeck(raw: unknown): SlideDeck {
  const value = raw && typeof raw === 'object' ? (raw as Partial<SlideDeck>) : {};
  const theme =
    typeof value.theme === 'string' && value.theme in SLIDE_THEMES
      ? (value.theme as SlideDeck['theme'])
      : 'folio';
  const title = typeof value.title === 'string' && value.title.trim() ? value.title : 'Untitled presentation';
  const slides: Slide[] = Array.isArray(value.slides)
    ? value.slides.slice(0, 200).map((item) => {
        const source = item && typeof item === 'object' ? (item as Partial<Slide>) : {};
        const layout =
          typeof source.layout === 'string' && SLIDE_LAYOUTS.some((entry) => entry.id === source.layout)
            ? (source.layout as Slide['layout'])
            : 'title-body';
        const base = newSlide(layout, { title, theme, slides: [] });
        const image =
          typeof source.image === 'string' &&
          /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(source.image)
            ? source.image
            : undefined;
        const linkedImage = normaliseLinkedImage(source.linkedImage);
        const accent = safeColor(source.accent, base.accent);
        return {
          ...base,
          id: typeof source.id === 'string' && source.id ? source.id : base.id,
          layout,
          title: typeof source.title === 'string' ? source.title : '',
          body: typeof source.body === 'string' ? source.body : '',
          notes: typeof source.notes === 'string' ? source.notes : '',
          background: safeColor(source.background, base.background),
          accent,
          image,
          linkedImage,
          imageCaption:
            (image || linkedImage) && typeof source.imageCaption === 'string'
              ? source.imageCaption
              : undefined,
          transition: normaliseTransition(source.transition),
          animations: normaliseAnimations(source.animations),
          shapes: normaliseShapes(source.shapes, accent),
        };
      })
    : [];
  return {
    title,
    theme,
    slides: slides.length ? slides : [newSlide('title', { title, theme, slides: [] })],
  };
}

function normaliseLinkedImage(value: unknown): LinkedImageRef | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const ref = value as Partial<LinkedImageRef>;
  if (ref.workspace !== 'design' || typeof ref.path !== 'string' || typeof ref.version !== 'string') {
    return undefined;
  }
  if (!ref.path || ref.path.startsWith('/') || ref.path.split(/[\\/]/).includes('..')) return undefined;
  if (!/^\d+:\d+$/.test(ref.version)) return undefined;
  return { workspace: 'design', id: ref.path, path: ref.path, version: ref.version };
}

function safeColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

function safeShapeColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && (value === 'none' || /^#[0-9a-fA-F]{6}$/.test(value))
    ? value
    : fallback;
}

function animationPhase(effect: SlideAnimationEffect): SlideAnimationPhase {
  return SLIDE_ANIMATION_EFFECTS.find((entry) => entry.id === effect)?.phase ?? 'entrance';
}

/** Group animations into click steps and resolve with/after-previous start offsets. */
export function animationSteps(slide: Slide): SlideAnimationStep[] {
  const groups: SlideAnimation[][] = [];
  for (const animation of slide.animations ?? []) {
    if (groups.length === 0 || animation.trigger === 'on-click') groups.push([animation]);
    else groups[groups.length - 1].push(animation);
  }
  return groups.map((group) => {
    let previousStart = 0;
    let previousEnd = 0;
    const cues = group.map((animation, index) => {
      const base = index === 0 ? 0 : animation.trigger === 'with-previous' ? previousStart : previousEnd;
      const startDelay = base + Math.max(0, animation.delay);
      previousStart = startDelay;
      previousEnd = startDelay + Math.max(0, animation.duration);
      return { animation, startDelay };
    });
    return { cues, duration: previousEnd };
  });
}

/** Resolve which slide targets are visible and which animation should play at a step. */
export function slideAnimationView(slide: Slide, playedSteps: number): SlideAnimationPlayback {
  const steps = animationSteps(slide);
  const safeSteps = Math.max(0, Math.min(steps.length, Math.floor(playedSteps)));
  const played = steps.slice(0, safeSteps).flatMap((step) => step.cues);
  const active: Partial<Record<SlideAnimationTarget, SlideAnimationCue>> = {};
  for (const cue of played) active[cue.animation.target] = cue;
  const hidden: SlideAnimationTarget[] = [];
  const seen = new Set<SlideAnimationTarget>();
  for (const cue of steps.flatMap((step) => step.cues)) {
    const target = cue.animation.target;
    if (seen.has(target)) continue;
    seen.add(target);
    if (animationPhase(cue.animation.effect) === 'entrance' && !active[target]) hidden.push(target);
  }
  return { hidden, active };
}

export function appendSlide(deck: SlideDeck, layout: Slide['layout'] = 'title-body'): SlideDeck {
  return { ...deck, slides: [...deck.slides, newSlide(layout, deck)] };
}

export function duplicateSlide(deck: SlideDeck, index: number): SlideDeck {
  const source = deck.slides[index];
  if (!source) return deck;
  const copy = newSlide(source.layout, deck);
  Object.assign(copy, source, { id: copy.id });
  copy.title = source.title ? `${source.title} (copy)` : 'Untitled slide';
  copy.transition = { ...(source.transition ?? defaultSlideTransition()) };
  copy.animations = (source.animations ?? []).map((animation) => ({
    ...animation,
    id: newSlideAnimation(animation.target, animation.effect, animation.trigger).id,
  }));
  const slides = [...deck.slides];
  slides.splice(index + 1, 0, copy);
  return { ...deck, slides };
}

export function removeSlide(deck: SlideDeck, index: number): SlideDeck {
  if (index < 0 || index >= deck.slides.length || deck.slides.length <= 1) return deck;
  return { ...deck, slides: deck.slides.filter((_, i) => i !== index) };
}

export function moveSlide(deck: SlideDeck, index: number, delta: number): SlideDeck {
  const target = index + delta;
  if (index < 0 || index >= deck.slides.length || target < 0 || target >= deck.slides.length) return deck;
  const slides = [...deck.slides];
  [slides[index], slides[target]] = [slides[target], slides[index]];
  return { ...deck, slides };
}

/**
 * Switch the deck theme while keeping deliberate per-slide colour overrides.
 * A slide keeps its colour unless it still has the previous theme's value.
 */
export function applyDeckTheme(deck: SlideDeck, theme: SlideDeck['theme']): SlideDeck {
  const previous = SLIDE_THEMES[deck.theme] || SLIDE_THEMES.folio;
  const next = SLIDE_THEMES[theme] || SLIDE_THEMES.folio;
  return {
    ...deck,
    theme,
    slides: deck.slides.map((slide) => ({
      ...slide,
      background: !slide.background || slide.background.toLowerCase() === previous.background.toLowerCase() ? next.background : slide.background,
      accent: !slide.accent || slide.accent.toLowerCase() === previous.accent.toLowerCase() ? next.accent : slide.accent,
    })),
  };
}

/** Pick a readable ink colour for an arbitrary slide background. */
export function slideInk(background: string): string {
  const value = (background || '').replace('#', '').trim();
  const clean = /^[0-9a-fA-F]{6}$/.test(value) ? value : 'fbf8f2';
  const channel = (offset: number) => {
    const value = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
  return luminance < 0.36 ? '#f5efe3' : '#25221c';
}

function hex(color: string, fallback: string): string {
  const clean = (color || '').replace('#', '').trim();
  return /^[0-9a-fA-F]{6}$/.test(clean) ? clean : fallback;
}

function pptxSafeText(value: string): string {
  return (value || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ');
}

const PPTX_SHAPE_KINDS: Record<SlideShapeKind, string> = {
  rect: 'rect',
  roundRect: 'roundRect',
  ellipse: 'ellipse',
  triangle: 'triangle',
  diamond: 'diamond',
  parallelogram: 'parallelogram',
  trapezoid: 'trapezoid',
  pentagon: 'pentagon',
  hexagon: 'hexagon',
  star5: 'star5',
  line: 'line',
  arrow: 'line',
  elbowConnector: 'bentConnector3',
};

const PPTX_SLIDE_WIDTH = 13.333;
const PPTX_SLIDE_HEIGHT = 7.5;

interface PptxGradientTarget {
  slide: number;
  name: string;
  from: string;
  to: string;
}

/**
 * pptxgenjs writes solid fills only, so a linear gradient is injected into the
 * generated slide XML after the write by replacing the named shape's fill.
 */
interface PptxZip {
  file(path: string): { async(kind: string): Promise<string> } | null;
  file(path: string, data: string): void;
  generateAsync(options: { type: string }): Promise<unknown>;
}

async function applySlideGradients(bytes: Uint8Array, targets: PptxGradientTarget[]): Promise<Uint8Array> {
  const mod = await import('jszip');
  const JSZip = ((mod as unknown as { default?: unknown }).default || mod) as {
    loadAsync: (data: Uint8Array) => Promise<PptxZip>;
  };
  const zip = await JSZip.loadAsync(bytes);
  const bySlide = new Map<number, PptxGradientTarget[]>();
  for (const target of targets) {
    bySlide.set(target.slide, [...(bySlide.get(target.slide) ?? []), target]);
  }
  for (const [slideIndex, slideTargets] of bySlide) {
    const path = `ppt/slides/slide${slideIndex + 1}.xml`;
    const entry = zip.file(path);
    if (!entry) continue;
    let xml = await entry.async('string');
    for (const target of slideTargets) {
      const nameAt = xml.indexOf(`name="${target.name}"`);
      if (nameAt === -1) continue;
      const spAt = xml.indexOf('<p:spPr>', nameAt);
      if (spAt === -1) continue;
      const rest = xml.slice(spAt);
      const match = /<a:solidFill>[\s\S]*?<\/a:solidFill>/.exec(rest);
      if (!match || match.index === undefined) continue;
      const gradient =
        `<a:gradFill rotWithShape="1"><a:gsLst>` +
        `<a:gs pos="0"><a:srgbClr val="${target.from}"/></a:gs>` +
        `<a:gs pos="100000"><a:srgbClr val="${target.to}"/></a:gs>` +
        `</a:gsLst><a:lin ang="5400000" scaled="0"/></a:gradFill>`;
      xml = xml.slice(0, spAt + match.index) + gradient + rest.slice(match.index + match[0].length);
    }
    zip.file(path, xml);
  }
  const out = await zip.generateAsync({ type: 'uint8array' });
  return out as Uint8Array;
}

export async function exportPptx(deck: SlideDeck): Promise<Uint8Array> {
  const mod = await import('pptxgenjs');
  const PptxGenJS = ((mod as unknown as { default?: unknown }).default || mod) as new () => {
    layout: string;
    title: string;
    author: string;
    subject: string;
    company: string;
    theme: unknown;
    addSlide: () => {
      background: { color: string };
      addText: (text: string, options: Record<string, unknown>) => void;
      addNotes: (notes: string) => void;
      addImage: (options: Record<string, unknown>) => void;
      addShape: (shape: string, options: Record<string, unknown>) => void;
    };
    write: (options: { outputType: string }) => Promise<ArrayBuffer | Uint8Array>;
  };
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = deck.title;
  pptx.author = 'HI Office';
  pptx.company = 'HI';
  const theme = SLIDE_THEMES[deck.theme] || SLIDE_THEMES.folio;
  const gradientTargets: PptxGradientTarget[] = [];
  for (let slideNumber = 0; slideNumber < deck.slides.length; slideNumber += 1) {
    const source = deck.slides[slideNumber];
    const slide = pptx.addSlide();
    const bg = hex(source.background, hex(theme.background, 'FBF8F2'));
    const accent = hex(source.accent, hex(theme.accent, '9A6B2F'));
    const ink = slideInk(bg).slice(1);
    const secondary = ink === 'F5EFE3' ? 'C6B8A5' : '6B6355';
    slide.background = { color: bg };
    const title = pptxSafeText(source.title);
    const body = pptxSafeText(source.body);
    if (source.layout === 'title') {
      slide.addText(title || 'Presentation title', {
        x: 0.7, y: 2.1, w: 11.9, h: 1.5, fontSize: 40, bold: true, color: ink, fontFace: 'Georgia', align: 'left', valign: 'middle',
      });
      slide.addText(body || '', {
        x: 0.72, y: 3.75, w: 10.8, h: 1.1, fontSize: 18, color: secondary, fontFace: 'Calibri', align: 'left',
      });
      slide.addShape('rect', { x: 0.72, y: 2.0, w: 1.1, h: 0.08, fill: { color: accent }, line: { color: accent } });
    } else if (source.layout === 'section') {
      slide.addText(title || 'Section', {
        x: 0.8, y: 2.2, w: 11.7, h: 1.8, fontSize: 42, bold: true, color: ink, fontFace: 'Georgia', align: 'left',
      });
      slide.addText(body || '', { x: 0.85, y: 4.1, w: 10.5, h: 1.0, fontSize: 16, color: secondary, fontFace: 'Calibri' });
    } else if (source.layout === 'blank') {
      if (title || body) {
        slide.addText([title, body].filter(Boolean).join('\n'), {
          x: 0.8, y: 0.9, w: 11.7, h: 5.2, fontSize: 22, color: ink, fontFace: 'Calibri', valign: 'top', margin: 0,
        });
      }
    } else {
      slide.addText(title || 'Slide title', {
        x: 0.7, y: 0.45, w: 11.9, h: 0.95, fontSize: 30, bold: true, color: ink, fontFace: 'Georgia', align: 'left',
      });
      slide.addShape('rect', { x: 0.72, y: 1.38, w: 1.4, h: 0.06, fill: { color: accent }, line: { color: accent } });
      const imageStart = source.image ? 4.0 : 1.7;
      slide.addText(body || '', {
        x: 0.72, y: 1.68, w: source.image ? 5.6 : 11.8, h: imageStart + 1.3, fontSize: 18, color: secondary, fontFace: 'Calibri', valign: 'top', bullet: false, breakLine: false,
      });
      if (source.image && source.image.startsWith('data:image/')) {
        slide.addImage({ data: source.image, x: 6.6, y: 1.8, w: 5.8, h: 4.2, sizing: { type: 'contain', w: 5.8, h: 4.2 } });
      }
    }
    for (const shape of source.shapes ?? []) {
      const x = (shape.x / 100) * PPTX_SLIDE_WIDTH;
      const y = (shape.y / 100) * PPTX_SLIDE_HEIGHT;
      const w = (shape.w / 100) * PPTX_SLIDE_WIDTH;
      const h = (shape.h / 100) * PPTX_SLIDE_HEIGHT;
      const line = isOpenShapeKind(shape.kind);
      const options: Record<string, unknown> = { x, y, w, h, objectName: `hi-shape-${shape.id}` };
      if (line || shape.fill === 'none') options.fill = { color: 'FFFFFF', transparency: 100 };
      else options.fill = { color: hex(shape.fill, accent) };
      if (shape.shadow) {
        options.shadow = { type: 'outer', color: '000000', opacity: 0.35, blur: 3, offset: 2, angle: 45 };
      }
      if (shape.outline !== 'none' && shape.outlineWidth > 0) {
        options.line = {
          color: hex(shape.outline, ink),
          width: shape.outlineWidth,
          ...(shape.kind === 'arrow' ? { endArrowType: 'triangle' } : {}),
        };
      } else {
        options.line = { color: 'FFFFFF', transparency: 100 };
      }
      if (!line && shape.fill !== 'none' && shape.gradient) {
        gradientTargets.push({
          slide: slideNumber,
          name: `hi-shape-${shape.id}`,
          from: hex(shape.fill, accent),
          to: hex(shape.gradient, accent),
        });
      }
      slide.addShape(PPTX_SHAPE_KINDS[shape.kind], options);
    }
    if (source.notes) slide.addNotes(plainSpeakerNotes(source.notes));
  }
  const data = await pptx.write({ outputType: 'arraybuffer' });
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  return gradientTargets.length ? applySlideGradients(bytes, gradientTargets) : bytes;
}

const EMU_PER_INCH = 914400;
const DEFAULT_SLIDE_WIDTH_EMU = 12192000; // 13.333 in
const DEFAULT_SLIDE_HEIGHT_EMU = 6858000; // 7.5 in

const PPTX_PRST_TO_KIND = new Map<string, SlideShapeKind>();
for (const [kind, prst] of Object.entries(PPTX_SHAPE_KINDS)) {
  if (!PPTX_PRST_TO_KIND.has(prst)) PPTX_PRST_TO_KIND.set(prst, kind as SlideShapeKind);
}

function decodeXmlText(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, '&');
}

/** Paragraph text of a slide or notes XML part, using regex so it also runs outside a DOM. */
function pptxParagraphs(xml: string): string[] {
  const paragraphs: string[] = [];
  for (const match of xml.matchAll(/<a:p>([\s\S]*?)<\/a:p>/g)) {
    const runs = Array.from(match[1].matchAll(/<a:t>([\s\S]*?)<\/a:t>/g))
      .map((run) => decodeXmlText(run[1]))
      .join('')
      .trim();
    if (runs) paragraphs.push(runs);
  }
  return paragraphs;
}

/** Read the non-placeholder shapes of one slide XML part back into the HI shape model. */
function pptxShapes(xml: string, slideWidth: number, slideHeight: number, accent: string, ink: string): SlideShape[] {
  const shapes: SlideShape[] = [];
  let index = 0;
  for (const match of xml.matchAll(/<p:sp>([\s\S]*?)<\/p:sp>/g)) {
    const block = match[1];
    if (/txBox="1"/.test(block) || /<p:ph\b/.test(block)) continue;
    const prst = /<a:prstGeom prst="([^"]+)"/.exec(block)?.[1];
    const kind = prst ? PPTX_PRST_TO_KIND.get(prst) : undefined;
    if (!kind) continue;
    const off = /<a:off x="(-?\d+)" y="(-?\d+)"\/>/.exec(block);
    const ext = /<a:ext cx="(\d+)" cy="(\d+)"\/>/.exec(block);
    if (!off || !ext) continue;
    const toPercent = (value: number, total: number) =>
      Math.min(100, Math.max(0, Math.round((value / total) * 10000) / 100));
    const x = toPercent(Number(off[1]), slideWidth);
    const y = toPercent(Number(off[2]), slideHeight);
    const w = Math.max(1, toPercent(Number(ext[1]), slideWidth));
    const h = Math.max(1, toPercent(Number(ext[2]), slideHeight));
    const line = isOpenShapeKind(kind);

    let fill = line ? 'none' : accent;
    let gradient = '';
    const grad = /<a:gradFill[\s\S]*?<\/a:gradFill>/.exec(block);
    if (grad) {
      const stops = Array.from(grad[0].matchAll(/<a:srgbClr val="([0-9a-fA-F]{6})"/g)).map(
        (stop) => `#${stop[1].toLowerCase()}`,
      );
      if (stops.length >= 1) fill = stops[0];
      if (stops.length >= 2) gradient = stops[1];
    } else if (/<a:noFill\/>/.test(block)) {
      fill = 'none';
    } else {
      const solid = /<a:solidFill>\s*<a:srgbClr val="([0-9a-fA-F]{6})"/.exec(block);
      if (solid && !line) fill = `#${solid[1].toLowerCase()}`;
    }

    let outline = ink;
    let outlineWidth = line ? 3 : 1.5;
    const lineEl = /<a:ln\b([^>]*)>([\s\S]*?)<\/a:ln>/.exec(block);
    if (lineEl) {
      const width = /w="(\d+)"/.exec(lineEl[1]);
      if (width) outlineWidth = Math.min(20, Math.max(0, Math.round((Number(width[1]) / 12700) * 100) / 100));
      const colour = /<a:srgbClr val="([0-9a-fA-F]{6})"/.exec(lineEl[2]);
      if (colour) outline = `#${colour[1].toLowerCase()}`;
      if (/<a:noFill\/>/.test(lineEl[2]) || outlineWidth === 0) {
        outline = 'none';
        outlineWidth = 0;
      }
    }

    shapes.push({
      id: `imp-${Date.now()}-${index}`,
      kind,
      x,
      y,
      w,
      h,
      fill,
      gradient,
      shadow: /<a:outerShdw\b/.test(block),
      outline,
      outlineWidth,
    });
    index += 1;
    if (shapes.length >= 120) break;
  }
  return shapes;
}

export async function importPptx(bytes: Uint8Array): Promise<SlideDeck> {
  const zip = await JSZip.loadAsync(bytes);
  const slidePaths = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => Number(a.match(/\d+/)?.[0] || 0) - Number(b.match(/\d+/)?.[0] || 0));
  if (!slidePaths.length) throw new Error('No slides were found in this PPTX file.');
  let slideWidth = DEFAULT_SLIDE_WIDTH_EMU;
  let slideHeight = DEFAULT_SLIDE_HEIGHT_EMU;
  const presentation = zip.file('ppt/presentation.xml');
  if (presentation) {
    const size = /<p:sldSz cx="(\d+)" cy="(\d+)"/.exec(await presentation.async('string'));
    if (size) {
      slideWidth = Number(size[1]) || slideWidth;
      slideHeight = Number(size[2]) || slideHeight;
    }
  }
  const deck: SlideDeck = { title: 'Imported presentation', theme: 'folio', slides: [] };
  for (let i = 0; i < slidePaths.length; i += 1) {
    const xml = await zip.file(slidePaths[i])!.async('string');
    const paragraphs = pptxParagraphs(xml);
    let title = paragraphs[0] || `Slide ${i + 1}`;
    let body = paragraphs.slice(1).join('\n');
    let notes = '';
    const notesFile = zip.file(`ppt/notesSlides/notesSlide${i + 1}.xml`);
    if (notesFile) {
      notes = pptxParagraphs(await notesFile.async('string'))
        .filter((line) => line && !/^\d+$/.test(line))
        .slice(0, 3)
        .join('\n');
    }
    if (!paragraphs.length) {
      title = '';
      body = '';
    } else if (paragraphs.length === 1 && i === 0) {
      body = '';
    }
    const slide = newSlide(i === 0 ? 'title' : 'title-body', deck);
    slide.title = title;
    slide.body = body;
    slide.notes = notes;
    const importedShapes = pptxShapes(xml, slideWidth, slideHeight, slide.accent, '#2a251e');
    if (importedShapes.length) slide.shapes = importedShapes;
    deck.slides.push(slide);
  }
  return deck;
}
