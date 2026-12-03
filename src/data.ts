import type { Rect, Size } from './lib/geometry';
import { r001Tls } from './r001-tls';

export const asset = (file: string) => `/assets/${file}`;

export const icons = {
  arrowLeft: asset('67bdc.svg'),
  search: asset('2c2d7.svg'),
  dotTeal: asset('21c98.svg'),
  dotGray: asset('73bf6.svg'),
  dotAmber: asset('76b5d.svg'),
  help: asset('5d10f.svg'),
  scanLine: asset('1ea0d.svg'),
  external: asset('c4b7c.svg'),
  download: asset('895b8.svg'),
  maximize: asset('5357a.svg'),
  scanWhite: asset('5b15a.svg'),
  handActive: asset('d359a.svg'),
  handTeal: asset('e3ad2.svg'),
  edit: asset('6a41e.svg'),
  minus: asset('d9324.svg'),
  plus: asset('7a25c.svg'),
  rotate: asset('75e10.svg'),
  expand: asset('dc905.svg'),
  info: asset('e4e59.svg'),
  scanSmall: asset('5df69.svg'),
  selectedMarker: asset('f3bed.svg'),
  locate: asset('53123.svg'),
  crosshair: asset('4ec4b.svg'),
  layers: asset('07484.svg'),
  loaderTeal: asset('a109c.svg'),
  loaderWhite: asset('02bba.svg'),
};

const images = {
  r001: asset('r001-tls.png'),
  r002: asset('d9064.png'),
  r003: asset('fed78.png'),
};

export type SlideStatus = 'ready' | 'processing' | 'queued' | 'attention';

export interface Annotation extends Rect {
  id: string;
  label: string;
  /** Outline polygon relative to (x, y), in image units. */
  points?: [number, number][];
  manual?: boolean;
  /** User-entered notes for manual annotations. */
  details?: string;
}

/** Display name: custom label for manual annotations (falls back to id), id for detected TLS. */
export const annTitle = (a: Annotation) => (a.manual ? a.label.trim() || a.id : a.id);

export interface Region extends Rect {
  id: string;
  letter: string;
}

export interface Slide {
  id: string;
  file: string;
  sample: string;
  size: string;
  status: SlideStatus;
  thumb: string;
  image?: string;
  /** Image coordinate space; the preview image covers this box. */
  world: Size;
  annotations: Annotation[];
  preloaded: Region[];
}

/** Zero-pad to two digits for ids and labels. */
export const pad2 = (n: number) => String(n).padStart(2, '0');

function fromPoints(i: number, x: number, y: number, flat: number[]): Annotation {
  const points: [number, number][] = [];
  for (let j = 0; j < flat.length; j += 2) points.push([flat[j], flat[j + 1]]);
  const w = Math.max(...points.map((pt) => pt[0]));
  const h = Math.max(...points.map((pt) => pt[1]));
  return { id: `TLS-${pad2(i + 1)}`, label: pad2(i + 1), x, y, w, h, points };
}

/** R001 outlines are traced from the reference slide. */
const r001Annotations: Annotation[] = r001Tls.map(([x, y, pts], i) => fromPoints(i, x, y, pts));

/** Seeded irregular blob, shaped like a hand-drawn TLS boundary. */
function blob(seed: number, rx: number, ry: number): number[] {
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const n = 18;
  const phase = rnd() * Math.PI * 2;
  const wob = Array.from({ length: n }, () => 0.82 + rnd() * 0.3);
  const flat: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = (wob[i] + wob[(i + 1) % n]) / 2 + 0.08 * Math.sin(2 * a + phase);
    flat.push(rx * (1 + Math.cos(a) * r), ry * (1 + Math.sin(a) * r));
  }
  const minX = Math.min(...flat.filter((_, j) => j % 2 === 0));
  const minY = Math.min(...flat.filter((_, j) => j % 2 === 1));
  return flat.map((v, j) => +(v - (j % 2 === 0 ? minX : minY)).toFixed(1));
}

function placeAnnotations(centers: [number, number][], k: number): Annotation[] {
  return centers.map(([px, py], i) => {
    const rx = 7 + ((i * 7) % 5) * 1.6;
    const ry = 6 + ((i * 5) % 4) * 1.8;
    return fromPoints(i, +(px * k - rx).toFixed(2), +(py * k - ry).toFixed(2), blob(i + 3, rx, ry));
  });
}

const K = 904 / 600; // preview sketch coordinates → image units

const r002Annotations = placeAnnotations(
  [
    [110, 210],
    [170, 250],
    [230, 170],
    [300, 215],
    [360, 150],
    [420, 190],
    [480, 120],
    [530, 150],
  ],
  K,
);

const r003Annotations = placeAnnotations(
  [
    [120, 200],
    [170, 160],
    [150, 262],
    [220, 228],
    [258, 305],
    [300, 120],
    [330, 200],
    [380, 90],
    [400, 170],
    [420, 250],
    [470, 205],
    [478, 135],
    [305, 262],
    [232, 380],
    [355, 305],
  ],
  K,
);

export const slides: Slide[] = [
  {
    id: 'R001',
    file: 'LUNG_R001_HE.svs',
    sample: 'Sample R001',
    size: '2.4 GB',
    status: 'ready',
    thumb: images.r001,
    image: images.r001,
    world: { w: 904, h: 635 },
    annotations: r001Annotations,
    preloaded: [{ id: 'R001-A', letter: 'A', x: 72, y: 88, w: 150, h: 252 }],
  },
  {
    id: 'R002',
    file: 'LUNG_R002_HE.svs',
    sample: 'Sample R002',
    size: '1.8 GB',
    status: 'ready',
    thumb: images.r002,
    image: images.r002,
    world: { w: 904, h: 516.6 },
    annotations: r002Annotations,
    preloaded: [],
  },
  {
    id: 'R003',
    file: 'LUNG_R003_HE.svs',
    sample: 'Sample R003',
    size: '2.1 GB',
    status: 'ready',
    thumb: images.r003,
    image: images.r003,
    world: { w: 904, h: 703.1 },
    annotations: r003Annotations,
    preloaded: [],
  },
  {
    id: 'R004',
    file: 'LUNG_R004_HE.svs',
    sample: 'Sample R004',
    size: '1.7 GB',
    status: 'processing',
    thumb: images.r003,
    world: { w: 904, h: 576.3 },
    annotations: [],
    preloaded: [],
  },
  {
    id: 'R005',
    file: 'LUNG_R005_HE.svs',
    sample: 'Sample R005',
    size: '1.2 GB',
    status: 'queued',
    thumb: images.r003,
    world: { w: 904, h: 576.3 },
    annotations: [],
    preloaded: [],
  },
  {
    id: 'R006',
    file: 'LUNG_R006_HE.svs',
    sample: 'Sample R006',
    size: '0.8 GB',
    status: 'attention',
    thumb: images.r003,
    world: { w: 904, h: 576.3 },
    annotations: [],
    preloaded: [],
  },
];

export const statusText: Record<SlideStatus, { label: string; explain: string }> = {
  ready: { label: 'Ready', explain: 'Results ready to open.' },
  processing: {
    label: 'Processing',
    explain: 'Example status: analysis is still processing, so there are no results to open in this demo.',
  },
  queued: {
    label: 'Queued',
    explain: 'Example status: waiting in the queue, so there are no results to open in this demo.',
  },
  attention: {
    label: 'Needs attention',
    explain: 'Example status: flagged for review before results can be shown. Nothing opens in this demo.',
  },
};
