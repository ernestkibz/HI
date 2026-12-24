/** Presentation helpers: native HI slide deck JSON, PPTX export and PPTX text import. */
import JSZip from 'jszip';

export interface Slide {
  id: string;
  layout: 'title' | 'title-body' | 'section' | 'blank';
  title: string;
  body: string;
  notes: string;
  background: string;
  accent: string;
  image?: string;
  imageCaption?: string;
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

let slideSeq = 0;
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

export function normaliseDeck(raw: unknown): SlideDeck {
  const value = raw as Partial<SlideDeck> | null;
  const theme = value?.theme && value.theme in SLIDE_THEMES ? value.theme : 'folio';
  const slides: Slide[] = Array.isArray(value?.slides)
    ? value!.slides.map((item) => {
        const s = item as Partial<Slide>;
        const base = newSlide((s.layout as Slide['layout']) || 'title-body');
        return {
          ...base,
          ...s,
          id: s.id || base.id,
          layout: s.layout && ['title', 'title-body', 'section', 'blank'].includes(s.layout) ? s.layout : 'title-body',
          title: s.title || '',
          body: s.body || '',
          notes: s.notes || '',
          background: s.background || SLIDE_THEMES[theme].background,
          accent: s.accent || SLIDE_THEMES[theme].accent,
        } as Slide;
      })
    : [];
  return {
    title: value?.title || 'Untitled presentation',
    theme,
    slides: slides.length ? slides : [newSlide('title', { title: value?.title || 'Untitled presentation', theme, slides: [] })],
  };
}

function hex(color: string, fallback: string): string {
  const clean = (color || '').replace('#', '').trim();
  return /^[0-9a-fA-F]{6}$/.test(clean) ? clean : fallback;
}

function pptxSafeText(value: string): string {
  return (value || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ');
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
  for (const source of deck.slides) {
    const slide = pptx.addSlide();
    const bg = hex(source.background, hex(theme.background, 'FBF8F2'));
    const accent = hex(source.accent, hex(theme.accent, '9A6B2F'));
    const ink = ['2b2420', '15181d'].includes(bg.toLowerCase()) ? 'F0E3D2' : '2A251E';
    slide.background = { color: bg };
    const title = pptxSafeText(source.title);
    const body = pptxSafeText(source.body);
    if (source.layout === 'title') {
      slide.addText(title || 'Presentation title', {
        x: 0.7, y: 2.1, w: 11.9, h: 1.5, fontSize: 40, bold: true, color: ink, fontFace: 'Georgia', align: 'left', valign: 'middle',
      });
      slide.addText(body || '', {
        x: 0.72, y: 3.75, w: 10.8, h: 1.1, fontSize: 18, color: '6B6355', fontFace: 'Calibri', align: 'left',
      });
      slide.addShape('rect', { x: 0.72, y: 2.0, w: 1.1, h: 0.08, fill: { color: accent }, line: { color: accent } });
    } else if (source.layout === 'section') {
      slide.addText(title || 'Section', {
        x: 0.8, y: 2.2, w: 11.7, h: 1.8, fontSize: 42, bold: true, color: ink, fontFace: 'Georgia', align: 'left',
      });
      slide.addText(body || '', { x: 0.85, y: 4.1, w: 10.5, h: 1.0, fontSize: 16, color: '6B6355', fontFace: 'Calibri' });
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
        x: 0.72, y: 1.68, w: source.image ? 5.6 : 11.8, h: imageStart + 1.3, fontSize: 18, color: ink, fontFace: 'Calibri', valign: 'top', bullet: false, breakLine: false,
      });
      if (source.image && source.image.startsWith('data:image/')) {
        slide.addImage({ data: source.image, x: 6.6, y: 1.8, w: 5.8, h: 4.2, sizing: { type: 'contain', w: 5.8, h: 4.2 } });
      }
    }
    if (source.notes) slide.addNotes(source.notes);
  }
  const data = await pptx.write({ outputType: 'arraybuffer' });
  return data instanceof Uint8Array ? data : new Uint8Array(data);
}

export async function importPptx(bytes: Uint8Array): Promise<SlideDeck> {
  const zip = await JSZip.loadAsync(bytes);
  const slidePaths = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => Number(a.match(/\d+/)?.[0] || 0) - Number(b.match(/\d+/)?.[0] || 0));
  if (!slidePaths.length) throw new Error('No slides were found in this PPTX file.');
  const deck: SlideDeck = { title: 'Imported presentation', theme: 'folio', slides: [] };
  for (let i = 0; i < slidePaths.length; i += 1) {
    const xml = await zip.file(slidePaths[i])!.async('string');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const paragraphs = Array.from(doc.getElementsByTagName('a:p'))
      .map((p) =>
        Array.from(p.getElementsByTagName('a:t'))
          .map((t) => t.textContent || '')
          .join('')
          .trim(),
      )
      .filter(Boolean);
    let title = paragraphs[0] || `Slide ${i + 1}`;
    let body = paragraphs.slice(1).join('\n');
    let notes = '';
    const notesFile = zip.file(`ppt/notesSlides/notesSlide${i + 1}.xml`);
    if (notesFile) {
      const noteXml = await notesFile.async('string');
      const noteDoc = new DOMParser().parseFromString(noteXml, 'application/xml');
      notes = Array.from(noteDoc.getElementsByTagName('a:p'))
        .map((p) => Array.from(p.getElementsByTagName('a:t')).map((t) => t.textContent || '').join('').trim())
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
    deck.slides.push(slide);
  }
  return deck;
}
