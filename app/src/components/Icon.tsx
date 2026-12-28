import type { SVGProps } from 'react';

export type IconName =
  | 'home'
  | 'office'
  | 'code'
  | 'design'
  | 'architecture'
  | 'research'
  | 'clinical'
  | 'infra'
  | 'search'
  | 'help'
  | 'settings'
  | 'bell'
  | 'sun'
  | 'plus'
  | 'minus'
  | 'folder'
  | 'folder-open'
  | 'file'
  | 'save'
  | 'trash'
  | 'history'
  | 'refresh'
  | 'play'
  | 'terminal'
  | 'git'
  | 'panel-left'
  | 'download'
  | 'upload'
  | 'chevron-left'
  | 'chevron-right'
  | 'chevron-down'
  | 'external'
  | 'cpu'
  | 'book'
  | 'check'
  | 'calendar'
  | 'close'
  | 'lock'
  | 'eye'
  | 'table'
  | 'slides'
  | 'image'
  | 'pdf'
  | 'diagram'
  | 'edit'
  | 'database'
  | 'globe'
  | 'palette'
  | 'cube'
  | 'shield'
  | 'presentation'
  | 'calendar'
  | 'tasks'
  | 'bug'
  | 'flask'
  | 'layout'
  | 'brush'
  | 'vector'
  | 'notebook';

const PATHS: Record<IconName, string> = {
  home: 'M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10M9.5 19.5V14h5v5.5',
  office: 'M5 3.5h9l5 5v12H5zM14 3.5v5h5M8 12h8M8 15.5h8M8 19h5',
  code: 'm8.5 7-5 5 5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15',
  design: 'M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 2-.9 2-1.8 0-1.7-1.3-1.9-1.3-3.1 0-.8.7-1.4 1.6-1.4h1.9a4.3 4.3 0 0 0 4.3-4.3c0-3.6-3.7-6.4-8.5-6.4ZM7.5 11.5h.01M10 8h.01M14.5 8h.01M17 11h.01',
  architecture: 'M4 20.5h16M6 20.5V9l6-5.5L18 9v11.5M9 20.5v-6h6v6M9 11h6',
  research: 'M5 4.5h10a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3zM5 16.5a3 3 0 0 1 3-3h10M9 8.5h5M9 11.5h3',
  clinical: 'M12 4v16M4 12h16M7 4.5h10a2.5 2.5 0 0 1 2.5 2.5v10a2.5 2.5 0 0 1-2.5 2.5H7A2.5 2.5 0 0 1 4.5 17V7A2.5 2.5 0 0 1 7 4.5Z',
  infra: 'M4 5h6v6H4zM14 5h6v6h-6zM9 15h6v5H9zM7 11v2h10v-2M12 13v2',
  search: 'M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12ZM15 15l5 5',
  help: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17ZM9.5 9.2a2.6 2.6 0 1 1 3.7 2.4c-.8.4-1.2 1-1.2 1.9M12 17h.01',
  settings: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM19.4 13.5l1.6 1-1.7 3-1.9-.5a7 7 0 0 1-1.5.9l-.3 2h-3.4l-.3-2a7 7 0 0 1-1.5-.9l-1.9.5-1.7-3 1.6-1a7 7 0 0 1 0-2l-1.6-1 1.7-3 1.9.5a7 7 0 0 1 1.5-.9l.3-2h3.4l.3 2a7 7 0 0 1 1.5.9l1.9-.5 1.7 3-1.6 1a7 7 0 0 1 0 2Z',
  bell: 'M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 1.5h-15zM10 20.5h4',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  folder: 'M3.5 6.5h6l2 2h9v10.5h-17z',
  'folder-open': 'M3.5 6.5h6l2 2h9M3.5 19V6.5M4 19l2-7.5h15L19 19z',
  file: 'M6 3.5h8l4 4v13H6zM14 3.5v4h4M9 12h6M9 15.5h6',
  save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 14.5h8V20H8z',
  trash: 'M4 6.5h16M9 6.5V4h6v2.5M6.5 6.5l1 13h9l1-13M10 10.5v6M14 10.5v6',
  history: 'M4 12a8 8 0 1 0 2.4-5.7M4 5v4h4M12 8v4.5l3 2',
  refresh: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4v4.5H15',
  play: 'M7 4.5 19 12 7 19.5z',
  terminal: 'M4 5.5h16v13H4zM7 9.5l3 2.7-3 2.7M12.5 15h4',
  git: 'M6 4v9.5a3.5 3.5 0 0 0 3.5 3.5H18M18 17a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM6 6.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  'panel-left': 'M4 4.5h16v15H4zM9.5 4.5v15',
  download: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14',
  upload: 'M12 15.5V4.5M7.5 9 12 4.5 16.5 9M5 19.5h14',
  'chevron-left': 'm15 5-7 7 7 7',
  'chevron-right': 'm9 5 7 7-7 7',
  'chevron-down': 'm5 9 7 7 7-7',
  external: 'M13 5h6v6M19 5l-8.5 8.5M10 6H5v13h13v-5',
  cpu: 'M7 7h10v10H7zM9.5 3.5V7M14.5 3.5V7M9.5 17v3.5M14.5 17v3.5M3.5 9.5H7M3.5 14.5H7M17 9.5h3.5M17 14.5h3.5',
  book: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H12v16H6.5A2.5 2.5 0 0 0 4 21.5zM20 5.5A2.5 2.5 0 0 0 17.5 3H12v16h5.5a2.5 2.5 0 0 1 2.5 2.5z',
  check: 'm5 12.5 4.5 4.5L19 7',
  calendar: 'M4.5 6.5h15v13h-15zM4.5 10.5h15M8 4v5M16 4v5M8.5 14h2M13.5 14h2M8.5 17h2',
  close: 'M6 6l12 12M18 6 6 18',
  lock: 'M6.5 10.5h11v9h-11zM8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3M12 14v2.5',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  table: 'M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14M15 5v14',
  slides: 'M3.5 4.5h17v11h-17zM8 20h8M12 15.5V20M7.5 8.5h9M7.5 11.5h5',
  image: 'M4 5h16v14H4zM4 16l4.5-4.5 3 3L15 11l5 5M8.5 9h.01',
  pdf: 'M6 3.5h8l4 4v13H6zM14 3.5v4h4M8.5 16.5c2-3 3.5-5 4-7 .4 1.6 1.2 4.5 2.5 7M9 15h6',
  diagram: 'M3.5 5h6v4h-6zM14.5 5h6v4h-6zM9 15h6v4H9zM6.5 9v3h11V9M12 12v3',
  edit: 'M5 19l1-4L16.5 4.5l3 3L9 18zM14.5 6.5l3 3',
  database: 'M12 4c4 0 7 1 7 2.5S16 9 12 9 5 8 5 6.5 8 4 12 4ZM5 6.5v11C5 19 8 20 12 20s7-1 7-2.5v-11M5 12c0 1.5 3 2.5 7 2.5s7-1 7-2.5',
  globe: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17ZM3.5 12h17M12 3.5c3 3 3 14 0 17M12 3.5c-3 3-3 14 0 17',
  palette: 'M12 3.5a8.5 8.5 0 1 0 0 17c1.3 0 1.9-.8 1.9-1.7 0-1.6-1.2-1.8-1.2-3 0-.8.7-1.4 1.6-1.4h1.8a4.4 4.4 0 0 0 4.4-4.4c0-3.6-3.8-6.5-8.5-6.5ZM7.5 11.5h.01M10 8h.01M14.5 8h.01M17 11h.01',
  cube: 'm12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  shield: 'M12 3.5 19 6v5.5c0 4.2-3 7.3-7 9-4-1.7-7-4.8-7-9V6zM9 12l2.2 2.2L15 10.5',
  presentation: 'M4 4.5h16v11H4zM12 15.5v4M8 19.5h8M8 8h8M8 11h5',
  tasks: 'M5 6.5h14M5 12h14M5 17.5h9M3 6.5h.01M3 12h.01M3 17.5h.01',
  bug: 'M8.5 8.5h7v6a3.5 3.5 0 0 1-7 0zM12 8.5V6M9 4.5 10.5 6M15 4.5 13.5 6M6.5 11H4M20 11h-2.5M6.5 15 4 16M20 15l-2.5 1M8.5 18.5 7 20M15.5 18.5 17 20',
  flask: 'M9 3.5h6M10.5 3.5v5L5 18.5a1.5 1.5 0 0 0 1.3 2.2h11.4a1.5 1.5 0 0 0 1.3-2.2L13.5 8.5v-5M7.5 15h9',
  layout: 'M4 4.5h16v15H4zM4 9h16M10 9v10.5',
  brush: 'M14.5 4.5 19.5 9.5 10 19H5v-5zM12 7l5 5',
  vector: 'M5 5h4v4H5zM15 15h4v4h-4zM9 7h4a4 4 0 0 1 4 4v4M7 9v4a4 4 0 0 0 4 4h4',
  notebook: 'M5.5 4h13v16h-13zM8.5 4v16M11 9h5M11 12.5h5M11 16h3',
};

interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName;
  size?: number;
}

export function Icon({ name, size = 18, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

export const WORKSPACE_ICONS: Record<string, IconName> = {
  home: 'home',
  office: 'office',
  code: 'code',
  design: 'design',
  'architecture-drawing': 'architecture',
  research: 'research',
  clinical: 'clinical',
  'shared-infrastructure': 'infra',
};
