/**
 * Hi Slides document model.
 * A deck is an ordered list of slides with a title and a body. Slides may also
 * carry a layout, a background color and positioned shapes (rect, ellipse or
 * text) stored in percent of the slide.
 */

import type { CommandDefinition } from './documentHost';
import type { DocumentSpec } from './projectSession';

export type SlideLayout = 'title-body' | 'title-only' | 'section' | 'blank';
export type SlideShapeKind = 'rect' | 'ellipse' | 'text';

export const SLIDE_LAYOUTS: readonly SlideLayout[] = [
  'title-body',
  'title-only',
  'section',
  'blank',
];
export const SLIDE_SHAPE_KINDS: readonly SlideShapeKind[] = ['rect', 'ellipse', 'text'];

export interface SlideShape {
  id: string;
  kind: SlideShapeKind;
  /** Position and size in percent of the slide (0-100). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Hex color: fill for rect/ellipse, text color for text shapes. */
  fill: string;
  text: string;
}

export interface Slide {
  id: string;
  title: string;
  body: string;
  /** Absent in decks saved before layouts; reads as 'title-body'. */
  layout?: SlideLayout;
  /** Hex color; absent means the default white. */
  background?: string;
  /** Absent or empty means no shapes. */
  shapes?: SlideShape[];
}

export interface SlidesDocumentState {
  title: string;
  slides: Slide[];
}

export const initialSlidesState: SlidesDocumentState = {
  title: 'Untitled deck',
  slides: [
    { id: 'slide-1', title: 'Untitled deck', body: 'Add your point here' },
    { id: 'slide-2', title: 'Next slide', body: '' },
  ],
};

const HEX = /^#[0-9a-fA-F]{6}$/;

function findSlide(state: SlidesDocumentState, id: string): Slide {
  const slide = state.slides.find((item) => item.id === id);
  if (!slide) throw new Error(`Unknown slide: ${id}`);
  return slide;
}

function validateBackground(background: unknown): void {
  if (background === undefined || background === '') return;
  if (typeof background !== 'string' || !HEX.test(background)) {
    throw new Error(`Background must be a hex color like #1d4ed8: ${String(background)}`);
  }
}

function validateShape(shape: unknown): asserts shape is SlideShape {
  if (!shape || typeof shape !== 'object') throw new Error('A shape object is required');
  const value = shape as Partial<SlideShape>;
  if (typeof value.id !== 'string' || !value.id.trim()) throw new Error('A shape needs an id');
  if (!SLIDE_SHAPE_KINDS.includes(value.kind as SlideShapeKind)) {
    throw new Error(`Unknown shape kind: ${String(value.kind)}`);
  }
  for (const key of ['x', 'y', 'w', 'h'] as const) {
    const number = value[key];
    if (typeof number !== 'number' || !Number.isFinite(number)) {
      throw new Error(`Shape ${key} must be a number`);
    }
  }
  const { x, y, w, h } = value as SlideShape;
  if (w <= 0 || h <= 0) throw new Error('Shape width and height must be positive');
  if (x < 0 || y < 0 || x + w > 100.0001 || y + h > 100.0001) {
    throw new Error('Shape must stay inside the slide (0-100 percent)');
  }
  if (typeof value.fill !== 'string' || !HEX.test(value.fill)) {
    throw new Error(`Shape color must be a hex color like #1d4ed8: ${String(value.fill)}`);
  }
  if (typeof value.text !== 'string') throw new Error('Shape text must be text');
}

function validateShapes(shapes: unknown): asserts shapes is SlideShape[] {
  if (!Array.isArray(shapes)) throw new Error('Slide shapes must be a list');
  const ids = new Set<string>();
  for (const shape of shapes) {
    validateShape(shape);
    if (ids.has(shape.id)) throw new Error(`Duplicate shape id: ${shape.id}`);
    ids.add(shape.id);
  }
}

function cleanShape(shape: SlideShape): SlideShape {
  return {
    id: shape.id.trim(),
    kind: shape.kind,
    x: shape.x,
    y: shape.y,
    w: shape.w,
    h: shape.h,
    fill: shape.fill.toLowerCase(),
    text: shape.text,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const slidesCommands: CommandDefinition<SlidesDocumentState, any>[] = [
  {
    name: 'slides.rename',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { title: string }) => {
      if (!args.title.trim()) throw new Error('Deck title cannot be empty');
    },
    apply: (state, args: { title: string }) => ({ ...state, title: args.title.trim() }),
  },
  {
    name: 'slides.setSlideTitle',
    risk: 'write',
    reversible: true,
    validate: (state, args: { slideId: string; title: string }) => {
      findSlide(state, args.slideId);
    },
    apply: (state, args: { slideId: string; title: string }) => ({
      ...state,
      slides: state.slides.map((slide) =>
        slide.id === args.slideId ? { ...slide, title: args.title } : slide,
      ),
    }),
  },
  {
    name: 'slides.setSlideBody',
    risk: 'write',
    reversible: true,
    validate: (state, args: { slideId: string; body: string }) => {
      findSlide(state, args.slideId);
    },
    apply: (state, args: { slideId: string; body: string }) => ({
      ...state,
      slides: state.slides.map((slide) =>
        slide.id === args.slideId ? { ...slide, body: args.body } : slide,
      ),
    }),
  },
  {
    name: 'slides.setSlideLayout',
    risk: 'write',
    reversible: true,
    validate: (state, args: { slideId: string; layout: string }) => {
      findSlide(state, args.slideId);
      if (!SLIDE_LAYOUTS.includes(args.layout as SlideLayout)) {
        throw new Error(`Unknown slide layout: ${args.layout}`);
      }
    },
    apply: (state, args: { slideId: string; layout: SlideLayout }) => ({
      ...state,
      slides: state.slides.map((slide) =>
        slide.id === args.slideId ? { ...slide, layout: args.layout } : slide,
      ),
    }),
  },
  {
    name: 'slides.setSlideBackground',
    risk: 'write',
    reversible: true,
    validate: (state, args: { slideId: string; background: string }) => {
      findSlide(state, args.slideId);
      validateBackground(args.background);
    },
    apply: (state, args: { slideId: string; background: string }) => ({
      ...state,
      slides: state.slides.map((slide) => {
        if (slide.id !== args.slideId) return slide;
        if (!args.background) {
          const { background: _removed, ...rest } = slide;
          return rest;
        }
        return { ...slide, background: args.background.toLowerCase() };
      }),
    }),
  },
  {
    name: 'slides.addShape',
    risk: 'write',
    reversible: true,
    validate: (state, args: { slideId: string; shape: SlideShape }) => {
      const slide = findSlide(state, args.slideId);
      validateShape(args.shape);
      if ((slide.shapes ?? []).some((shape) => shape.id === args.shape.id)) {
        throw new Error(`Duplicate shape id: ${args.shape.id}`);
      }
    },
    apply: (state, args: { slideId: string; shape: SlideShape }) => ({
      ...state,
      slides: state.slides.map((slide) =>
        slide.id === args.slideId
          ? { ...slide, shapes: [...(slide.shapes ?? []), cleanShape(args.shape)] }
          : slide,
      ),
    }),
  },
  {
    name: 'slides.updateShape',
    risk: 'write',
    reversible: true,
    validate: (
      state,
      args: { slideId: string; shapeId: string; patch: Partial<Omit<SlideShape, 'id'>> },
    ) => {
      const slide = findSlide(state, args.slideId);
      const shape = (slide.shapes ?? []).find((item) => item.id === args.shapeId);
      if (!shape) throw new Error(`Unknown shape: ${args.shapeId}`);
      validateShape({ ...shape, ...args.patch, id: shape.id });
    },
    apply: (
      state,
      args: { slideId: string; shapeId: string; patch: Partial<Omit<SlideShape, 'id'>> },
    ) => ({
      ...state,
      slides: state.slides.map((slide) =>
        slide.id === args.slideId
          ? {
              ...slide,
              shapes: (slide.shapes ?? []).map((shape) =>
                shape.id === args.shapeId ? cleanShape({ ...shape, ...args.patch }) : shape,
              ),
            }
          : slide,
      ),
    }),
  },
  {
    name: 'slides.removeShape',
    risk: 'write',
    reversible: true,
    validate: (state, args: { slideId: string; shapeId: string }) => {
      const slide = findSlide(state, args.slideId);
      if (!(slide.shapes ?? []).some((shape) => shape.id === args.shapeId)) {
        throw new Error(`Unknown shape: ${args.shapeId}`);
      }
    },
    apply: (state, args: { slideId: string; shapeId: string }) => ({
      ...state,
      slides: state.slides.map((slide) =>
        slide.id === args.slideId
          ? { ...slide, shapes: (slide.shapes ?? []).filter((shape) => shape.id !== args.shapeId) }
          : slide,
      ),
    }),
  },
  {
    name: 'slides.addSlide',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string; afterSlideId?: string }) => {
      if (!args.id) throw new Error('A slide id is required');
      if (state.slides.some((slide) => slide.id === args.id)) {
        throw new Error(`Duplicate slide id: ${args.id}`);
      }
      if (args.afterSlideId) findSlide(state, args.afterSlideId);
    },
    apply: (state, args: { id: string; afterSlideId?: string }) => {
      const slide: Slide = { id: args.id, title: 'New slide', body: '' };
      if (!args.afterSlideId) return { ...state, slides: [...state.slides, slide] };
      const index = state.slides.findIndex((item) => item.id === args.afterSlideId);
      const slides = [...state.slides];
      slides.splice(index + 1, 0, slide);
      return { ...state, slides };
    },
  },
  {
    name: 'slides.removeSlide',
    risk: 'write',
    reversible: true,
    validate: (state, args: { slideId: string }) => {
      findSlide(state, args.slideId);
      if (state.slides.length <= 1) throw new Error('A deck keeps at least one slide');
    },
    apply: (state, args: { slideId: string }) => ({
      ...state,
      slides: state.slides.filter((slide) => slide.id !== args.slideId),
    }),
  },
  {
    name: 'slides.replaceDeck',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { slides: Slide[]; title?: string }) => {
      if (!Array.isArray(args.slides) || args.slides.length === 0) {
        throw new Error('An imported deck needs at least one slide');
      }
      const ids = new Set<string>();
      for (const slide of args.slides) {
        if (!slide || typeof slide.id !== 'string' || !slide.id) {
          throw new Error('Every imported slide needs an id');
        }
        if (ids.has(slide.id)) throw new Error(`Duplicate slide id: ${slide.id}`);
        ids.add(slide.id);
        if (typeof slide.title !== 'string' || typeof slide.body !== 'string') {
          throw new Error('Slide title and body must be strings');
        }
        if (slide.layout !== undefined && !SLIDE_LAYOUTS.includes(slide.layout)) {
          throw new Error(`Unknown slide layout: ${String(slide.layout)}`);
        }
        validateBackground(slide.background);
        validateShapes(slide.shapes ?? []);
      }
      if (args.title !== undefined && !args.title.trim()) {
        throw new Error('Deck title cannot be empty');
      }
    },
    apply: (state, args: { slides: Slide[]; title?: string }) => ({
      title: args.title?.trim() || state.title,
      slides: args.slides.map((slide) => {
        const cleaned: Slide = { id: slide.id, title: slide.title, body: slide.body };
        if (slide.layout !== undefined) cleaned.layout = slide.layout;
        if (slide.background) cleaned.background = slide.background.toLowerCase();
        if ((slide.shapes ?? []).length > 0) cleaned.shapes = (slide.shapes ?? []).map(cleanShape);
        return cleaned;
      }),
    }),
  },
  {
    name: 'slides.moveSlide',
    risk: 'write',
    reversible: true,
    validate: (state, args: { slideId: string; direction: 'up' | 'down' }) => {
      const index = state.slides.findIndex((slide) => slide.id === args.slideId);
      if (index < 0) throw new Error(`Unknown slide: ${args.slideId}`);
      const target = args.direction === 'up' ? index - 1 : index + 1;
      if (target < 0 || target >= state.slides.length) throw new Error('Slide is already at the edge');
    },
    apply: (state, args: { slideId: string; direction: 'up' | 'down' }) => {
      const index = state.slides.findIndex((slide) => slide.id === args.slideId);
      const target = args.direction === 'up' ? index - 1 : index + 1;
      const slides = [...state.slides];
      const [moved] = slides.splice(index, 1);
      slides.splice(target, 0, moved);
      return { ...state, slides };
    },
  },
];

export const slidesDocumentSpec: DocumentSpec<SlidesDocumentState> = {
  id: 'slides-1',
  app: 'slides',
  title: 'Untitled deck',
  initialState: initialSlidesState,
  commands: slidesCommands,
};

/** Plain-text outline export, one section per slide. */
export function slidesToText(state: SlidesDocumentState): string {
  return state.slides
    .map((slide, index) => `# ${index + 1}. ${slide.title}\n${slide.body}`.trimEnd())
    .join('\n\n');
}
