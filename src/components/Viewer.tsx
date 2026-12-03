/// <reference types="react" />

import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type PointerEvent as RPointerEvent } from 'react';
import { annTitle, icons, type Annotation, type Region, type Slide } from '../../../../TLS Results Explorer/src/data';
import {
  cameraTransform,
  clamp,
  clampCamera,
  clampPoint,
  fitScale,
  fitToRect,
  inEllipse,
  inPolygon,
  inRect,
  isFit,
  normRect,
  overlapArea,
  toScreen,
  zoomAround,
  zoomAtAnchor,
  type Camera,
  type Point,
  type Rect,
  type Size,
} from '../../../../TLS Results Explorer/src/lib/geometry';
import type { Guidance, RegionRequest, RegionView, Tool } from '../../../../TLS Results Explorer/src/types';

type CamUpdate = Camera | ((c: Camera) => Camera);

type IconProps = {
  size?: number;
  strokeWidth?: number;
  className?: string;
  'aria-hidden'?: boolean;
};

function ChevronDown({ size = 24, strokeWidth = 2, ...props }: IconProps) {
  return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...props}><path d="m6 9 6 6 6-6" /></svg>;
}

function MapIcon({ size = 24, strokeWidth = 2, ...props }: IconProps) {
  return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...props}><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z" /><path d="M9 3v15M15 6v15" /></svg>;
}

function Minimize2({ size = 24, strokeWidth = 2, ...props }: IconProps) {
  return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...props}><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" /></svg>;
}

function Move({ size = 24, strokeWidth = 2, ...props }: IconProps) {
  return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...props}><path d="m5 9-3 3 3 3M9 5l3-3 3 3m-6 14 3 3 3-3m4-10 3 3-3 3M2 12h20M12 2v20" /></svg>;
}

interface ViewerProps {
  slide: Slide;
  annotations: Annotation[];
  loaded: Region[];
  selection: Rect | null;
  nextLetter: string;
  request: RegionRequest | null;
  camera: Camera;
  onCamera: (u: CamUpdate) => void;
  view: Size;
  onView: (s: Size) => void;
  tool: Tool;
  onTool: (t: Tool) => void;
  selectedAnnId: string | null;
  onSelectAnnotation: (id: string) => void;
  onClearSelection: () => void;
  /** Region id for a loaded region, or null for the pending selection / request. */
  onSelectRegion: (id: string | null) => void;
  focusRegionId: string | null;
  showOutlines: boolean;
  showLabels: boolean;
  opacity: number;
  regionView: RegionView;
  fullscreen: boolean;
  onFullscreen: (v: boolean) => void;
  actions?: ReactNode;
  onSelection: (r: Rect) => void;
  onCreateAnnotation: (r: Rect) => void;
  onUpdateAnnotation: (id: string, rect: Rect) => void;
  onDeleteAnnotation: (id: string) => void;
  onWholeSlide: () => void;
  onZoomToRegion: (r: Region) => void;
  /** Loaded region the view is locked to (only it is shown; zoom-out stops at its fit). */
  zoomRegion: Region | null;
  onReset: () => void;
  notify: (msg: string) => void;
  guidance: Guidance;
}

type Drag =
  | { kind: 'pan'; id: number; sx: number; sy: number; cam: Camera; moved: boolean }
  | { kind: 'draw'; id: number; sx: number; sy: number; tool: 'region' | 'annotate'; start: Point; moved: boolean }
  | { kind: 'resize'; id: number; sx: number; sy: number; anchor: Point; moved: boolean }
  | { kind: 'move'; id: number; sx: number; sy: number; annId: string; orig: Rect; moved: boolean }
  | { kind: 'annResize'; id: number; sx: number; sy: number; annId: string; anchor: Point; moved: boolean }
  | { kind: 'locked'; id: number; sx: number; sy: number; moved: boolean };

const MIN_RECT = 8; // minimum selection size in image units

function isTyping(el: EventTarget | null) {
  const t = el as HTMLElement | null;
  if (!t) return false;
  return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable;
}

const TLS_GREEN = '#1eff1e';

/** Closed, smoothed path through the outline points (midpoint quadratic curves). */
function smoothPath(pts: [number, number][]) {
  if (pts.length < 3) return '';
  const mid = (a: [number, number], b: [number, number]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const n = pts.length;
  const [sx, sy] = mid(pts[n - 1], pts[0]);
  let d = `M${sx.toFixed(2)} ${sy.toFixed(2)}`;
  for (let i = 0; i < n; i++) {
    const [mx, my] = mid(pts[i], pts[(i + 1) % n]);
    d += `Q${pts[i][0]} ${pts[i][1]} ${mx.toFixed(2)} ${my.toFixed(2)}`;
  }
  return d + 'Z';
}

const box = (r: Rect): CSSProperties => ({ left: r.x, top: r.y, width: r.w, height: r.h });

export function Viewer(p: ViewerProps) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const hoverRef = useRef(false);
  const labelHitRef = useRef<string | null>(null);
  const propsRef = useRef(p);
  propsRef.current = p;
  const [draft, setDraft] = useState<{ rect: Rect; tool: 'region' | 'annotate' } | null>(null);
  // Live geometry while moving/resizing a manual annotation.
  const [annDraft, setAnnDraft] = useState<{ id: string; rect: Rect } | null>(null);
  const [space, setSpace] = useState(false);
  const [panning, setPanning] = useState(false);
  const [navOpen, setNavOpen] = useState(true);

  const { slide, view, camera, onCamera } = p;
  const world = slide.world;
  const t = cameraTransform(camera, view, world);
  const loading = p.request !== null;
  const activeRect = p.request?.rect ?? p.selection;
  const activeLetter = p.request?.letter ?? p.nextLetter;
  const selectedAnn = p.annotations.find((a) => a.id === p.selectedAnnId) ?? null;
  const rectOf = (a: Annotation): Rect => (annDraft?.id === a.id ? annDraft.rect : a);
  // A selected manual annotation is editable on the canvas outside the region tool.
  const editable = !!selectedAnn?.manual && p.showOutlines && p.tool !== 'region' && !space && !draft;

  // Track canvas size.
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      propsRef.current.onView({ w: width, h: height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Wheel zoom around the pointer (non-passive so the page does not scroll).
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const { view: v, slide: s } = propsRef.current;
      const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015));
      propsRef.current.onCamera((c: Camera) => zoomAround(c, v, s.world, c.zoom * factor, e.clientX - r.left, e.clientY - r.top));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Temporary Space + drag panning, and Escape to cancel an in-progress drag.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dragRef.current && dragRef.current.kind !== 'pan') {
        dragRef.current = null;
        setDraft(null);
        e.stopImmediatePropagation();
        return;
      }
      if (e.code !== 'Space' || isTyping(e.target)) return;
      const focusedCanvas = document.activeElement === canvasRef.current;
      if (!hoverRef.current && !focusedCanvas) return;
      e.preventDefault();
      if (!e.repeat) setSpace(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpace(false);
    };
    const blur = () => setSpace(false);
    window.addEventListener('keydown', down, { capture: true });
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down, { capture: true });
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  // Abort any in-progress drawing when the slide changes.
  useEffect(() => {
    dragRef.current = null;
    setDraft(null);
    setAnnDraft(null);
  }, [slide.id]);

  const local = (e: { clientX: number; clientY: number }) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toWorld = (pt: Point): Point => ({ x: (pt.x - t.ox) / t.s, y: (pt.y - t.oy) / t.s });

  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    // Remember a pressed label; a click (no drag) on it selects what it belongs to.
    labelHitRef.current =
      (e.target as HTMLElement).closest<HTMLElement>('[data-hit]')?.dataset.hit ?? null;
    canvasRef.current?.focus({ preventScroll: true });
    const pt = local(e);
    const effective: Tool = space || e.button === 1 ? 'pan' : p.tool;
    canvasRef.current?.setPointerCapture(e.pointerId);
    const wpt = toWorld(pt);
    if (e.button === 0 && editable && selectedAnn && inRect(wpt, selectedAnn)) {
      dragRef.current = { kind: 'move', id: e.pointerId, sx: pt.x, sy: pt.y, annId: selectedAnn.id, orig: selectedAnn, moved: false };
    } else if (effective === 'pan') {
      dragRef.current = { kind: 'pan', id: e.pointerId, sx: pt.x, sy: pt.y, cam: camera, moved: false };
      setPanning(true);
    } else if (effective === 'region' && loading) {
      dragRef.current = { kind: 'locked', id: e.pointerId, sx: pt.x, sy: pt.y, moved: false };
    } else {
      const start = clampPoint(toWorld(pt), world);
      dragRef.current = { kind: 'draw', id: e.pointerId, sx: pt.x, sy: pt.y, tool: effective, start, moved: false };
    }
  };

  const startResize = (e: RPointerEvent<HTMLElement>, anchor: Point) => {
    if (e.button !== 0 || loading || space) return;
    e.stopPropagation();
    const pt = local(e);
    canvasRef.current?.setPointerCapture(e.pointerId);
    dragRef.current = { kind: 'resize', id: e.pointerId, sx: pt.x, sy: pt.y, anchor, moved: false };
  };

  const startAnnResize = (e: RPointerEvent<HTMLElement>, a: Annotation, corner: string) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    canvasRef.current?.focus({ preventScroll: true });
    const pt = local(e);
    canvasRef.current?.setPointerCapture(e.pointerId);
    const anchor = { x: corner.includes('l') ? a.x + a.w : a.x, y: corner.includes('t') ? a.y + a.h : a.y };
    dragRef.current = { kind: 'annResize', id: e.pointerId, sx: pt.x, sy: pt.y, annId: a.id, anchor, moved: false };
  };

  // Dedicated grip: always moves the whole annotation, never resizes it.
  const startAnnMove = (e: RPointerEvent<HTMLElement>, a: Annotation) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    canvasRef.current?.focus({ preventScroll: true });
    const pt = local(e);
    canvasRef.current?.setPointerCapture(e.pointerId);
    dragRef.current = { kind: 'move', id: e.pointerId, sx: pt.x, sy: pt.y, annId: a.id, orig: a, moved: false };
  };

  const onPointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const pt = local(e);
    if (!d.moved && Math.hypot(pt.x - d.sx, pt.y - d.sy) > 3) d.moved = true;
    if (!d.moved) return;
    if (d.kind === 'pan') {
      const s = fitScale(view, world) * d.cam.zoom;
      onCamera(clampCamera({ ...d.cam, cx: d.cam.cx - (pt.x - d.sx) / s, cy: d.cam.cy - (pt.y - d.sy) / s }, world));
    } else if (d.kind === 'draw') {
      setDraft({ rect: normRect(d.start, clampPoint(toWorld(pt), world)), tool: d.tool });
    } else if (d.kind === 'resize') {
      setDraft({ rect: normRect(d.anchor, clampPoint(toWorld(pt), world)), tool: 'region' });
    } else if (d.kind === 'move') {
      const o = d.orig;
      const x = clamp(o.x + (pt.x - d.sx) / t.s, 0, world.w - o.w);
      const y = clamp(o.y + (pt.y - d.sy) / t.s, 0, world.h - o.h);
      setAnnDraft({ id: d.annId, rect: { x, y, w: o.w, h: o.h } });
    } else if (d.kind === 'annResize') {
      setAnnDraft({ id: d.annId, rect: normRect(d.anchor, clampPoint(toWorld(pt), world)) });
    }
  };

  const finish = (e: RPointerEvent<HTMLDivElement>, cancelled = false) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    dragRef.current = null;
    setPanning(false);
    const current = draft;
    const annCurrent = annDraft;
    setDraft(null);
    setAnnDraft(null);
    if (cancelled) return;
    if (!d.moved) {
      // Clicks on the selected annotation's handles/body keep the selection.
      if (d.kind === 'move' || d.kind === 'annResize') return;
      if (labelHitRef.current) {
        const [kind, id] = labelHitRef.current.split(':');
        if (kind === 'ann') p.onSelectAnnotation(id);
        else if (kind === 'region') p.onSelectRegion(id);
        else p.onSelectRegion(null);
        return;
      }
      const wpt = toWorld(local(e));
      // A click (no drag) on an outline selects that annotation; annotations win over regions.
      const tol = 6 / t.s;
      const hits =
        !p.showOutlines && !p.showLabels
          ? []
          : p.annotations.filter((a) =>
              a.manual
                ? inRect(wpt, a, tol)
                : a.points && a.points.length > 2
                  ? inPolygon(wpt, a.points, a.x, a.y, tol)
                  : inEllipse(wpt, a),
            );
      // Prefer the smallest shape so a TLS inside a manual box stays clickable.
      const hit = hits.length ? hits.reduce((m, a) => (a.w * a.h < m.w * m.h ? a : m)) : null;
      if (hit) {
        p.onSelectAnnotation(hit.id);
        return;
      }
      // Then a loaded region (smallest wins when they overlap), or the pending selection.
      const regions = p.loaded.filter((r) => inRect(wpt, r));
      if (regions.length) {
        p.onSelectRegion(regions.reduce((m, r) => (r.w * r.h < m.w * m.h ? r : m)).id);
      } else if (activeRect && inRect(wpt, activeRect)) {
        p.onSelectRegion(null);
      } else {
        p.onClearSelection();
      }
      return;
    }
    if (d.kind === 'move' || d.kind === 'annResize') {
      if (!annCurrent) return;
      if (annCurrent.rect.w < MIN_RECT || annCurrent.rect.h < MIN_RECT) {
        p.notify('That annotation would be too small. Drag a larger rectangle.');
        return;
      }
      p.onUpdateAnnotation(annCurrent.id, annCurrent.rect);
      return;
    }
    if (d.kind === 'locked') {
      p.notify(`Region ${activeLetter} is loading. Cancel the request to change the selection.`);
      return;
    }
    if ((d.kind === 'draw' || d.kind === 'resize') && current) {
      if (current.rect.w < MIN_RECT || current.rect.h < MIN_RECT) {
        p.notify('That area is too small. Drag a larger rectangle on the slide.');
        return;
      }
      if (current.tool === 'region') p.onSelection(current.rect);
      else p.onCreateAnnotation(current.rect);
    }
  };

  // Double-click inside a loaded region zooms to fit that region.
  const onDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (space) return;
    const wpt = toWorld(local(e));
    const hits = p.loaded.filter((r) => wpt.x >= r.x && wpt.x <= r.x + r.w && wpt.y >= r.y && wpt.y <= r.y + r.h);
    if (!hits.length) return;
    // Prefer the smallest region when loaded regions overlap.
    const hit = hits.reduce((a, b) => (b.w * b.h < a.w * a.h ? b : a));
    p.onZoomToRegion(hit);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = 60 / t.s;
    const map: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (map[e.key]) {
      e.preventDefault();
      const [dx, dy] = map[e.key];
      onCamera((c) => clampCamera({ ...c, cx: c.cx + dx, cy: c.cy + dy }, world));
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      onCamera((c) => zoomAtAnchor(c, view, world, c.zoom * 1.25));
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      onCamera((c) => zoomAtAnchor(c, view, world, c.zoom / 1.25));
    } else if (e.key === '0') {
      e.preventDefault();
      p.onReset();
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedAnn?.manual) {
      e.preventDefault();
      p.onDeleteAnnotation(selectedAnn.id);
    }
  };

  // Preview resolution is limited: soften the overview as the camera zooms past it.
  const blur = Math.min(1.4, Math.max(0, (camera.zoom - 1.5) * 0.45));
  const imgBox = toScreen(t, { x: 0, y: 0, w: world.w, h: world.h });
  const zoomPct = Math.round(camera.zoom * 100);
  const minZoom = p.zoomRegion ? fitToRect(view, world, p.zoomRegion).zoom : 0.5;
  const lockBox = p.zoomRegion ? toScreen(t, p.zoomRegion) : null;
  // Hide everything outside the locked region.
  const lockClip: CSSProperties | undefined = lockBox
    ? {
        clipPath: `inset(${lockBox.y}px ${view.w - lockBox.x - lockBox.w}px ${view.h - lockBox.y - lockBox.h}px ${lockBox.x}px)`,
      }
    : undefined;
  const effectiveTool: Tool = space || panning ? 'pan' : p.tool;
  const cursor =
    effectiveTool === 'pan' ? (panning ? 'grabbing' : 'grab') : p.tool === 'region' && loading ? 'not-allowed' : 'crosshair';

  // Labels track the slide scale (like the reference viewer) within a legible range.
  const labelScale = Math.min(1.25, Math.max(0.68, t.s * 1.45));
  const displayRect = draft?.tool === 'region' ? draft.rect : activeRect;

  const toolBtn = (active: boolean) =>
    `flex size-[32px] items-center justify-center rounded-[4px] transition-colors ${
      active ? 'bg-teal' : 'bg-mint hover:bg-[#d3e7e0]'
    }`;

  return (
    <section
      aria-label="Annotated slide viewer"
      className={`@container flex min-w-0 flex-col overflow-hidden bg-white ${
        p.fullscreen
          ? 'fixed inset-0 z-50 border-0'
          : 'flex-1 rounded-[8px] border-2 border-line-strong'
      }`}
    >
      {/* Toolbar */}
      <div
        role="toolbar"
        aria-label="Viewer tools"
        className="flex h-[52px] shrink-0 items-center justify-between gap-3 border-b border-line-strong bg-panel px-[16px]"
      >
        <div className="flex min-w-0 items-center gap-[8px]">
          <button
            type="button"
            onClick={p.onWholeSlide}
            title="Whole-slide preview: fit the entire slide and show the image preview"
            aria-label="Whole-slide preview: fit the entire slide and show the image preview"
            className={`flex h-[40px] items-center justify-center gap-[8px] rounded-[6px] border bg-mint px-[12px] transition-colors hover:bg-[#d3e7e0] ${
              !p.zoomRegion && isFit(camera, world) && p.regionView === 'preview'
                ? 'border-teal'
                : 'border-line-strong'
            }`}
          >
            <img src={icons.maximize} alt="" className="size-[16px]" />
            <span className="hidden font-ui-sb text-[12px] font-semibold leading-[1.5] text-teal @[620px]:inline">
              Whole-slide preview
            </span>
          </button>
        </div>
        <div className="flex shrink-0 items-center gap-[4px]">
          <button
            type="button"
            onClick={() => p.onTool('pan')}
            aria-pressed={p.tool === 'pan'}
            aria-label="Pan tool (drag to move; hold Space to pan temporarily)"
            title="Pan (drag to move · hold Space to pan temporarily)"
            className={toolBtn(p.tool === 'pan')}
          >
            <img src={p.tool === 'pan' ? icons.handActive : icons.handTeal} alt="" className="size-[17px]" />
          </button>
          <button
            type="button"
            onClick={() => p.onTool(p.tool === 'annotate' ? 'pan' : 'annotate')}
            aria-pressed={p.tool === 'annotate'}
            aria-label="Annotate tool (drag to draw a manual rectangle annotation)"
            title="Annotate (drag to draw a manual rectangle annotation)"
            className={toolBtn(p.tool === 'annotate')}
          >
            <span className="relative size-[17px]">
              <img
                src={icons.edit}
                alt=""
                className={`absolute inset-[12.5%] size-[75%] ${p.tool === 'annotate' ? 'brightness-0 invert' : ''}`}
              />
            </span>
          </button>
          <div className="mx-[2px] h-[20px] w-px bg-line" />
          <button
            type="button"
            onClick={() => onCamera((c) => zoomAtAnchor(c, view, world, c.zoom / 1.25))}
            disabled={camera.zoom <= minZoom + 1e-6}
            aria-label="Zoom out"
            title={
              p.zoomRegion
                ? `Zoom out (limited to region ${p.zoomRegion.letter} — use Whole-slide preview to return)`
                : 'Zoom out'
            }
            className={`${toolBtn(false)} disabled:cursor-not-allowed disabled:opacity-40`}
          >
            <img src={icons.minus} alt="" className="size-[17px]" />
          </button>
          <p
            className="w-[44px] text-center font-ui-sb text-[12px] font-semibold leading-[1.5] text-ink tabular-nums"
            aria-live="polite"
            title="Viewport scale relative to fit-to-view (100% = whole slide fits)"
          >
            <span className="sr-only">Zoom relative to fit: </span>
            {zoomPct}%
          </p>
          <button
            type="button"
            onClick={() => onCamera((c) => zoomAtAnchor(c, view, world, c.zoom * 1.25))}
            disabled={camera.zoom >= 8 - 1e-6}
            aria-label="Zoom in"
            title="Zoom in"
            className={`${toolBtn(false)} disabled:cursor-not-allowed disabled:opacity-40`}
          >
            <img src={icons.plus} alt="" className="size-[17px]" />
          </button>
          <button
            type="button"
            onClick={p.onReset}
            aria-label={p.zoomRegion ? `Reset view to fit region ${p.zoomRegion.letter}` : 'Reset view to fit'}
            title={
              p.zoomRegion
                ? `Reset view (fit region ${p.zoomRegion.letter})`
                : 'Reset view (fit to view; keeps annotations and loaded regions)'
            }
            className={toolBtn(false)}
          >
            <img src={icons.rotate} alt="" className="size-[17px]" />
          </button>
          {p.fullscreen ? (
            <button
              type="button"
              onClick={() => p.onFullscreen(false)}
              aria-label="Exit fullscreen (Esc)"
              title="Exit fullscreen (Esc)"
              className="ml-1 flex h-[32px] items-center gap-1.5 rounded-[4px] bg-teal px-2.5 font-ui-sb text-[12px] font-semibold text-white hover:bg-teal-dark"
            >
              <Minimize2 size={15} strokeWidth={1.8} aria-hidden />
              Exit fullscreen
            </button>
          ) : (
            <button
              type="button"
              onClick={() => p.onFullscreen(true)}
              aria-label="Fullscreen viewer"
              title="Fullscreen viewer"
              className={toolBtn(false)}
            >
              <img src={icons.expand} alt="" className="size-[17px]" />
            </button>
          )}
        </div>
      </div>

      {/* Canvas */}
      <div
        ref={canvasRef}
        tabIndex={0}
        role="application"
        aria-roledescription="slide canvas"
        aria-label={`${slide.file} canvas. Arrow keys pan, plus and minus zoom, 0 resets. Current tool: ${
          p.tool === 'pan' ? 'pan' : p.tool === 'region' ? 'select region' : 'annotate'
        }.`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e: any) => finish(e)}
        onPointerCancel={(e) => finish(e, true)}
        onDoubleClick={onDoubleClick}
        onPointerEnter={() => (hoverRef.current = true)}
        onPointerLeave={() => (hoverRef.current = false)}
        onKeyDown={onKeyDown}
        className="relative min-h-0 flex-1 touch-none overflow-hidden border-b border-line-strong bg-canvas outline-offset-[-3px] select-none"
        style={{ cursor }}
      >
        <div className="pointer-events-none absolute inset-0" style={lockClip}>
        {slide.image && (
          <img
            src={slide.image}
            alt={`Illustrative H&E preview of ${slide.file}`}
            draggable={false}
            className="pointer-events-none absolute max-w-none object-cover"
            style={{ ...box(imgBox), filter: blur > 0.01 ? `blur(${blur.toFixed(2)}px)` : undefined }}
          />
        )}

        {/* Simulated full detail inside loaded regions (same illustrative asset, rendered unsoftened). */}
        {p.regionView === 'detail' &&
          slide.image &&
          p.loaded.map((r) => {
            const s = toScreen(t, r);
            return (
              <div key={`detail-${r.id}`} className="pointer-events-none absolute overflow-hidden" style={box(s)}>
                <img
                  src={slide.image}
                  alt=""
                  draggable={false}
                  className="absolute max-w-none object-cover"
                  style={{
                    left: imgBox.x - s.x,
                    top: imgBox.y - s.y,
                    width: imgBox.w,
                    height: imgBox.h,
                    filter: 'contrast(1.05) saturate(1.06)',
                  }}
                />
              </div>
            );
          })}

        {/* Loaded regions */}
        {p.loaded.map((r) => {
          const s = toScreen(t, r);
          const detail = p.regionView === 'detail';
          const focused = r.id === p.focusRegionId;
          return (
            <div key={r.id} className="pointer-events-none">
              <div
                className={`absolute border-solid border-teal ${
                  detail ? 'border-[1.413px] bg-transparent' : 'border-[2.825px] bg-[rgba(20,102,94,0.07)]'
                } ${focused ? 'shadow-[0_0_0_2px_rgba(255,255,255,0.9),0_0_0_4px_var(--color-teal)]' : ''}`}
                style={box(s)}
              />
              <div
                data-hit={space || panning ? undefined : `region:${r.id}`}
                className={`absolute flex h-[22.6px] items-center rounded-t-[3.767px] px-[7.533px] ${
                  focused ? 'bg-teal' : 'bg-white'
                } ${space || panning ? '' : 'pointer-events-auto cursor-pointer hover:brightness-95'}`}
                style={{ left: s.x, top: s.y - 22.6 }}
              >
                <p
                  className={`font-ui-sb text-[9.417px] font-semibold leading-[1.5] whitespace-nowrap ${
                    focused ? 'text-white' : 'text-teal'
                  }`}
                >
                  {r.letter}
                </p>
              </div>
            </div>
          );
        })}

        {/* Annotation outlines */}
        {p.showOutlines && (
          <div className="pointer-events-none absolute inset-0">
            {p.annotations.map((a) => {
              const s = toScreen(t, rectOf(a));
              const sel = a.id === p.selectedAnnId;
              if (a.manual) {
                const canEdit = sel && editable;
                const handle = (corner: 'tl' | 'tr' | 'bl' | 'br', pos: string, c: string) => (
                  <div
                    key={corner}
                    onPointerDown={(e) => startAnnResize(e, a, corner)}
                    className={`pointer-events-auto absolute size-[9px] rounded-[2px] border-[1.8px] border-teal bg-white ${pos}`}
                    style={{ cursor: c }}
                    aria-hidden
                  />
                );
                return (
                  <div
                    key={a.id}
                    className={`absolute rounded-[5px] border-2 border-teal bg-[rgba(20,102,94,0.08)] ${
                      sel ? 'shadow-[0_0_0_2px_rgba(255,255,255,0.9),0_0_0_4px_var(--color-teal)]' : ''
                    } ${canEdit ? 'pointer-events-auto' : ''}`}
                    style={{ ...box(s), opacity: sel ? 1 : p.opacity / 100, cursor: canEdit ? 'move' : undefined }}
                  >
                    {canEdit && (
                      <>
                        {handle('tl', '-top-[6px] -left-[6px]', 'nwse-resize')}
                        {handle('tr', '-top-[6px] -right-[6px]', 'nesw-resize')}
                        {handle('bl', '-bottom-[6px] -left-[6px]', 'nesw-resize')}
                        {handle('br', '-right-[6px] -bottom-[6px]', 'nwse-resize')}
                        <div
                          onPointerDown={(e) => startAnnMove(e, a)}
                          title="Drag to move"
                          className="pointer-events-auto absolute top-full left-1/2 mt-[7px] flex size-[22px] -translate-x-1/2 items-center justify-center rounded-full bg-teal text-white shadow-[0_0_0_2px_rgba(255,255,255,0.9),0_2px_6px_rgba(32,53,50,0.3)] cursor-grab transition-colors hover:bg-teal-dark active:cursor-grabbing"
                          aria-hidden
                        >
                          <Move size={13} strokeWidth={2.2} />
                        </div>
                      </>
                    )}
                  </div>
                );
              }
              const op = sel ? Math.max(0.9, p.opacity / 100) : p.opacity / 100;
              const d = smoothPath(a.points ?? []);
              const sw = Math.min(3.2, 1.6 + camera.zoom * 0.35) + (sel ? 1 : 0);
              return (
                <svg
                  key={a.id}
                  className="absolute overflow-visible"
                  style={{ ...box(s), opacity: op }}
                  viewBox={`0 0 ${a.w} ${a.h}`}
                  preserveAspectRatio="none"
                  aria-hidden
                >
                  {sel && (
                    <path d={d} fill="none" stroke="white" strokeOpacity={0.9} strokeWidth={sw + 3} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
                  )}
                  <path
                    d={d}
                    fill={sel ? 'rgba(0,255,0,0.14)' : 'none'}
                    stroke={TLS_GREEN}
                    strokeWidth={sw}
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
              );
            })}
          </div>
        )}

        {/* Annotation labels (screen-space; list in the inspector is the accessible equivalent) */}
        {p.showLabels && (
          <div className="pointer-events-none absolute inset-0" aria-hidden>
            {p.annotations.map((a) => {
              const s = toScreen(t, rectOf(a));
              const sel = a.id === p.selectedAnnId;
              return (
                <div
                  key={a.id}
                  data-hit={`ann:${a.id}`}
                  className={`absolute flex h-[13px] origin-bottom-left items-center rounded-[1.5px] border px-[3.5px] ${
                    space || panning ? '' : 'pointer-events-auto cursor-pointer hover:brightness-110'
                  } ${
                    sel
                      ? 'z-10 border-white bg-[#16a34a] shadow-[0_0_0_1px_#0b7a2e]'
                      : a.manual
                        ? 'border-teal bg-white/90'
                        : 'border-[#3df23d] bg-[rgba(34,150,52,0.72)]'
                  }`}
                  style={{ left: s.x - 4, top: s.y - 15, transform: `scale(${labelScale})` }}
                >
                  <p
                    className={`max-w-[160px] truncate font-ui-sb text-[7.5px] font-semibold leading-none whitespace-nowrap ${
                      a.manual && !sel ? 'text-teal' : 'text-white'
                    }`}
                  >
                    {a.manual ? annTitle(a) : `TLS ${a.label}`}
                  </p>
                </div>
              );
            })}
            {selectedAnn &&
              (() => {
                const s = toScreen(t, rectOf(selectedAnn));
                return (
                  <div
                    className="absolute flex max-w-[220px] flex-col gap-[2px] rounded-[4.708px] border-[0.942px] border-line-strong bg-white px-[9.417px] py-[6.592px]"
                    style={{ left: s.x + s.w + 8, top: s.y - 8 }}
                  >
                    <div className="flex items-center gap-[6.592px]">
                      <img src={icons.selectedMarker} alt="" className="size-[4.708px] shrink-0" />
                      <p className="truncate font-ui-sb text-[10.358px] font-semibold leading-[1.5] whitespace-nowrap text-ink">
                        {annTitle(selectedAnn)}
                      </p>
                    </div>
                    {selectedAnn.manual && selectedAnn.details?.trim() && (
                      <p className="line-clamp-3 pl-[11.3px] font-ui text-[9.5px] leading-[1.4] text-muted">
                        {selectedAnn.details}
                      </p>
                    )}
                  </div>
                );
              })()}
          </div>
        )}

        {/* Selected / requested region */}
        {displayRect && (
          <SelectionOverlay
            s={toScreen(t, displayRect)}
            letter={activeLetter}
            loading={loading && !draft}
            progress={p.request?.progress ?? 0}
            interactive={!loading && !draft && !space}
            onResize={(e, corner) => {
              const r = displayRect;
              const anchor = {
                x: corner.includes('l') ? r.x + r.w : r.x,
                y: corner.includes('t') ? r.y + r.h : r.y,
              };
              startResize(e, anchor);
            }}
          />
        )}

        {/* Draft manual annotation */}
        {draft?.tool === 'annotate' && (
          <div
            className="pointer-events-none absolute rounded-[5px] border-2 border-teal bg-[rgba(20,102,94,0.08)]"
            style={box(toScreen(t, draft.rect))}
          >
            <span className="absolute -top-[20px] left-0 rounded-[3px] bg-white px-1.5 font-ui-sb text-[9.417px] font-semibold leading-[18px] whitespace-nowrap text-teal">
              Manual annotation
            </span>
          </div>
        )}
        </div>

        <div className="pointer-events-none absolute top-[16px] left-[16px] flex flex-col items-start gap-[6px]">
          <div className="flex rounded-[4px] bg-white px-[9px] py-[4px]">
            <p className="font-ui text-[10px] leading-[1.5] whitespace-nowrap text-muted">
              Illustrative H&amp;E · Not patient evidence
            </p>
          </div>
          {p.zoomRegion && (
            <div className="flex items-center gap-[6px] rounded-[4px] bg-teal px-[9px] py-[4px]" aria-live="polite">
              <p className="font-ui-sb text-[10px] font-semibold leading-[1.5] whitespace-nowrap text-white">
                Region {p.zoomRegion.letter} only
              </p>
              <span className="h-[10px] w-px bg-white/40" />
              <p className="font-ui text-[10px] leading-[1.5] whitespace-nowrap text-white/85">
                Whole-slide preview to return
              </p>
            </div>
          )}
        </div>

        {navOpen && (
        <Navigator
          onCollapse={() => setNavOpen(false)}
          slide={slide}
          t={t}
          view={view}
          loaded={p.loaded}
          requested={activeRect}
          requestedLabelRect={displayRect ? toScreen(t, displayRect) : null}
          onCamera={onCamera}
        />
        )}
      </div>

      {/* Next action (load / clear / cancel) — inside the viewer so it stays reachable in fullscreen */}
      {p.actions}

      {/* Legend */}
      <div className="flex h-[40px] shrink-0 items-center gap-[20px] overflow-x-auto bg-panel px-[16px]">
        <div className="flex shrink-0 items-center gap-[6px]">
          <svg viewBox="0 0 14 11" className="h-[11px] w-[14px]" aria-hidden>
            <path d="M3 1.5Q7 0 11 2Q13.5 5 11 8.5Q7 10.5 3 9Q0.5 5.5 3 1.5Z" fill="none" stroke={TLS_GREEN} strokeWidth="1.6" />
          </svg>
          <p className="font-ui text-[10px] leading-[1.5] whitespace-nowrap text-muted">TLS annotation</p>
        </div>
        <div className="flex shrink-0 items-center gap-[6px]">
          <div className="h-[10px] w-[12px] border border-teal bg-[rgba(20,102,94,0.09)]" />
          <p className="font-ui text-[10px] leading-[1.5] whitespace-nowrap text-muted">Full detail loaded</p>
        </div>
        <div className="flex shrink-0 items-center gap-[6px]">
          <div className="h-[10px] w-[12px] border border-dashed border-teal" />
          <p className="font-ui text-[10px] leading-[1.5] whitespace-nowrap text-muted">Selected / requested</p>
        </div>
        <div className="flex shrink-0 items-center gap-[6px]">
          <div className="h-[10px] w-[12px] rounded-[2px] border-2 border-teal" />
          <p className="font-ui text-[10px] leading-[1.5] whitespace-nowrap text-muted">Manual annotation</p>
        </div>
        <button
            type="button"
            onClick={() => setNavOpen((v) => !v)}
            aria-pressed={navOpen}
            title={navOpen ? 'Collapse slide navigator' : 'Show slide navigator'}
            className={`ml-auto flex h-[26px] shrink-0 items-center gap-1.5 rounded-[4px] border px-2 font-ui-sb text-[10px] font-semibold transition-colors ${
              navOpen
                ? 'border-transparent text-ink hover:bg-mint'
                : 'border-teal bg-white text-teal hover:bg-mint'
            }`}
          >
            <MapIcon aria-hidden className="size-[13px]" strokeWidth={2.25} />
            Slide navigator
          </button>
      </div>

    </section>
  );
}

function SelectionOverlay({
  s,
  letter,
  loading,
  progress,
  interactive,
  onResize,
}: {
  s: Rect;
  letter: string;
  loading: boolean;
  progress: number;
  interactive: boolean;
  onResize: (e: RPointerEvent<HTMLElement>, corner: 'tl' | 'tr' | 'bl' | 'br') => void;
}) {
  const pct = Math.round(progress);
  const handle = (corner: 'tl' | 'tr' | 'bl' | 'br', pos: string, cursor: string) => (
    <div
      key={corner}
      onPointerDown={interactive ? (e) => onResize(e, corner) : undefined}
      className={`absolute size-[7.533px] border-[1.883px] border-solid border-teal bg-white ${pos} ${
        interactive ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
      style={{ cursor: interactive ? cursor : undefined }}
      aria-hidden
    />
  );
  return (
    <div className="pointer-events-none">
      <div
        className="absolute border-[1.883px] border-dashed border-teal bg-[rgba(20,102,94,0.09)]"
        style={box(s)}
      >
        {handle('tl', '-top-[5.65px] -left-[5.65px]', 'nwse-resize')}
        {handle('tr', '-top-[5.65px] -right-[5.65px]', 'nesw-resize')}
        {handle('bl', '-bottom-[5.65px] -left-[5.65px]', 'nesw-resize')}
        {handle('br', '-right-[5.65px] -bottom-[5.65px]', 'nwse-resize')}
        {loading && (
          <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/60">
            <div className="h-full bg-teal transition-[width] duration-150" style={{ width: `${pct}%` }} />
          </div>
        )}
        {loading && s.w > 150 && s.h > 70 && (
          <div className="absolute top-1/2 left-1/2 flex w-[min(209.05px,calc(100%-16px))] -translate-x-1/2 -translate-y-1/2 items-center gap-[8.475px] overflow-hidden rounded-[5.65px] bg-white p-[11.3px]">
            <img src={icons.loaderTeal} alt="" className="size-[16.95px] shrink-0 animate-spin" />
            <div className="flex min-w-0 flex-col gap-[2.825px] leading-[1.5] whitespace-nowrap">
              <p className="font-ui-sb text-[11.3px] font-semibold text-ink">Loading selected region…</p>
              <p className="font-ui text-[9.417px] text-muted">{pct}% · Preview stays available</p>
            </div>
          </div>
        )}
      </div>
      <div
        data-hit="selection"
        className="pointer-events-auto absolute flex h-[22.6px] cursor-pointer items-center rounded-t-[3.767px] bg-teal px-[7.533px]"
        style={{ left: s.x, top: s.y - 22.6 }}
      >
        <p className="font-ui-sb text-[9.417px] font-semibold leading-[1.5] whitespace-nowrap text-white">
          {letter} · {loading ? `Loading ${pct}%` : 'Selected region'}
        </p>
      </div>
    </div>
  );
}

const NAV_W = 261.9;
const MAP_W = 240.3;

function Navigator({
  onCollapse,
  slide,
  t,
  view,
  loaded,
  requested,
  requestedLabelRect,
  onCamera,
}: {
  onCollapse: () => void;
  slide: Slide;
  t: { s: number; ox: number; oy: number };
  view: Size;
  loaded: Region[];
  requested: Rect | null;
  requestedLabelRect: Rect | null;
  onCamera: (u: CamUpdate) => void;
}) {
  const world = slide.world;
  const mapH = (MAP_W * world.h) / world.w;
  const ms = MAP_W / world.w;
  const navHOpen = 13.5 * 2 + 2.7 * 2 + 22 + 8.1 + mapH + 2.7;
  // Shrink the navigator on short canvases so it doesn't cover the slide.
  const k = Math.min(1, Math.max(0.62, (view.h - 70) / (navHOpen * 2.2)));
  const navW = NAV_W * k;
  const navH = navHOpen * k;
  const dragRef = useRef<{ id: number; mx: number; my: number; cx: number; cy: number } | null>(null);
  const mapRef = useRef<HTMLDivElement>(null);

  // Visible world rect, clipped to the slide.
  const vx0 = Math.max(0, -t.ox / t.s);
  const vy0 = Math.max(0, -t.oy / t.s);
  const vx1 = Math.min(world.w, (view.w - t.ox) / t.s);
  const vy1 = Math.min(world.h, (view.h - t.oy) / t.s);
  const vis = { x: vx0, y: vy0, w: Math.max(0, vx1 - vx0), h: Math.max(0, vy1 - vy0) };

  // Keep the navigator clear of selected-region feedback.
  const candidates = [
    { x: view.w - 16 - navW, y: 54 },
    { x: 16, y: 54 },
    { x: view.w - 16 - navW, y: view.h - 16 - navH },
  ];
  let pos = candidates[0];
  if (requestedLabelRect) {
    const fb = { ...requestedLabelRect, y: requestedLabelRect.y - 24, h: requestedLabelRect.h + 24 };
    let best = Infinity;
    for (const c of candidates) {
      const a = overlapArea(fb, { x: c.x, y: c.y, w: navW, h: navH });
      if (a < best - 1) {
        best = a;
        pos = c;
      }
    }
  }

  const mapPoint = (e: { clientX: number; clientY: number }) => {
    const r = mapRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / k - 1.35, y: (e.clientY - r.top) / k - 1.35 };
  };

  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    mapRef.current?.setPointerCapture(e.pointerId);
    const m = mapPoint(e);
    const inside =
      m.x >= vis.x * ms && m.x <= (vis.x + vis.w) * ms && m.y >= vis.y * ms && m.y <= (vis.y + vis.h) * ms;
    let cx: number;
    let cy: number;
    onCamera((c) => {
      cx = inside ? c.cx : m.x / ms;
      cy = inside ? c.cy : m.y / ms;
      const next = clampCamera({ ...c, cx, cy }, world);
      dragRef.current = { id: e.pointerId, mx: m.x, my: m.y, cx: next.cx, cy: next.cy };
      return next;
    });
  };
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const m = mapPoint(e);
    onCamera((c) => clampCamera({ ...c, cx: d.cx + (m.x - d.mx) / ms, cy: d.cy + (m.y - d.my) / ms }, world));
  };
  const onUp = (e: RPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.id === e.pointerId) dragRef.current = null;
  };
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const st = world.w * 0.05;
    const map: Record<string, [number, number]> = {
      ArrowLeft: [-st, 0],
      ArrowRight: [st, 0],
      ArrowUp: [0, -st],
      ArrowDown: [0, st],
    };
    if (!map[e.key]) return;
    e.preventDefault();
    e.stopPropagation();
    const [dx, dy] = map[e.key];
    onCamera((c) => clampCamera({ ...c, cx: c.cx + dx, cy: c.cy + dy }, world));
  };

  const mbox = (r: Rect): CSSProperties => ({ left: r.x * ms, top: r.y * ms, width: r.w * ms, height: r.h * ms });

  return (
    <div
      className="absolute flex animate-[nav-in_180ms_ease-out] flex-col gap-[8.1px] overflow-hidden rounded-[8.1px] border-[2.7px] border-line-strong bg-white p-[13.5px] transition-[left,top] duration-200"
      style={{ left: pos.x, top: pos.y, width: NAV_W, transform: `scale(${k})`, transformOrigin: 'top left' }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex h-[22px] items-center justify-between gap-2">
        <p className="font-ui-sb text-[13.5px] font-semibold leading-[1.5] whitespace-nowrap text-ink">SLIDE NAVIGATOR</p>
        <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => onCamera((c) => clampCamera({ ...c, cx: world.w / 2, cy: world.h / 2 }, world))}
          aria-label="Recenter view on the slide (keeps zoom)"
          title="Recenter view on the slide (keeps zoom)"
          className="flex size-[22px] shrink-0 items-center justify-center rounded hover:bg-mint"
        >
          <img src={icons.locate} alt="" className="size-[16.2px]" />
        </button>
        <button
          type="button"
          onClick={onCollapse}
          aria-label="Collapse slide navigator"
          title="Collapse slide navigator"
          className="flex size-[22px] shrink-0 items-center justify-center rounded hover:bg-mint"
        >
          <ChevronDown aria-hidden className="size-[18px] text-ink" strokeWidth={2.25} />
        </button>
        </div>
      </div>
      <div
        ref={mapRef}
        tabIndex={0}
        role="slider"
        aria-label="Slide navigator. Click or drag to move the viewport; arrow keys pan."
        aria-valuetext={`Viewport centered at ${Math.round(((vis.x + vis.w / 2) / world.w) * 100)}% across, ${Math.round(
          ((vis.y + vis.h / 2) / world.h) * 100,
        )}% down`}
        aria-valuenow={Math.round(((vis.x + vis.w / 2) / world.w) * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={onKey}
        className="relative shrink-0 cursor-pointer touch-none overflow-hidden border-[1.35px] border-line-strong bg-canvas"
        style={{ width: MAP_W + 2.7, height: mapH + 2.7 }}
      >
        {slide.image && (
          <img
            src={slide.image}
            alt=""
            draggable={false}
            className="pointer-events-none absolute top-0 left-0 max-w-none object-cover"
            style={{ width: MAP_W, height: mapH }}
          />
        )}
        {loaded.map((r) => (
          <div
            key={r.id}
            className="pointer-events-none absolute border-[2px] border-solid border-teal bg-[rgba(20,102,94,0.09)]"
            style={mbox(r)}
          />
        ))}
        {requested && (
          <div
            className="pointer-events-none absolute border-[2px] border-dashed border-teal bg-[rgba(20,102,94,0.09)]"
            style={mbox(requested)}
          />
        )}
        <div
          className="pointer-events-none absolute border-[2.7px] border-solid border-teal bg-[rgba(20,102,94,0.07)] shadow-[0_0_0_1px_rgba(255,255,255,0.7)]"
          style={mbox(vis)}
        />
      </div>
    </div>
  );
}
