/**
 * Hi Slides document model (M1 vertical slice).
 * A deck is an ordered list of slides with a title and a body.
 */

import type { CommandDefinition } from './documentHost';
import type { DocumentSpec } from './projectSession';

export interface Slide {
  id: string;
  title: string;
  body: string;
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

function findSlide(state: SlidesDocumentState, id: string): Slide {
  const slide = state.slides.find((item) => item.id === id);
  if (!slide) throw new Error(`Unknown slide: ${id}`);
  return slide;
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
      }
      if (args.title !== undefined && !args.title.trim()) {
        throw new Error('Deck title cannot be empty');
      }
    },
    apply: (state, args: { slides: Slide[]; title?: string }) => ({
      title: args.title?.trim() || state.title,
      slides: args.slides.map((slide) => ({ id: slide.id, title: slide.title, body: slide.body })),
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
