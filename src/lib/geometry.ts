export type Rect = { x: number; y: number; w: number; h: number };
export type Size = { w: number; h: number };
export type Point = { x: number; y: number };
/** Camera: zoom is relative to fit-to-view (1 = 100%); cx/cy is the world point at the view anchor. */
export type Camera = { zoom: number; cx: number; cy: number };
export type Transform = { s: number; ox: number; oy: number };

/** Padding around the image at fit; bottom leaves room for the scale bar. */
export const PAD = { l: 20, r: 20, t: 18, b: 56 };
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 8;

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function fitScale(view: Size, world: Size) {
  const aw = Math.max(40, view.w - PAD.l - PAD.r);
  const ah = Math.max(40, view.h - PAD.t - PAD.b);
  return Math.min(aw / world.w, ah / world.h);
}

export function anchorOf(view: Size): Point {
  return {
    x: PAD.l + (view.w - PAD.l - PAD.r) / 2,
    y: PAD.t + (view.h - PAD.t - PAD.b) / 2,
  };
}

export function cameraTransform(cam: Camera, view: Size, world: Size): Transform {
  const s = fitScale(view, world) * cam.zoom;
  const a = anchorOf(view);
  return { s, ox: a.x - cam.cx * s, oy: a.y - cam.cy * s };
}

export const fitCamera = (world: Size): Camera => ({ zoom: 1, cx: world.w / 2, cy: world.h / 2 });

export function isFit(cam: Camera, world: Size) {
  return (
    Math.abs(cam.zoom - 1) < 0.001 &&
    Math.abs(cam.cx - world.w / 2) < 0.5 &&
    Math.abs(cam.cy - world.h / 2) < 0.5
  );
}

export function clampCamera(cam: Camera, world: Size): Camera {
  return {
    zoom: clamp(cam.zoom, MIN_ZOOM, MAX_ZOOM),
    cx: clamp(cam.cx, 0, world.w),
    cy: clamp(cam.cy, 0, world.h),
  };
}

/** Zoom to `zoom`, keeping the world point under screen point (sx, sy) fixed. */
export function zoomAround(cam: Camera, view: Size, world: Size, zoom: number, sx: number, sy: number) {
  const z = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
  const t = cameraTransform(cam, view, world);
  const px = (sx - t.ox) / t.s;
  const py = (sy - t.oy) / t.s;
  const s2 = fitScale(view, world) * z;
  const a = anchorOf(view);
  return clampCamera({ zoom: z, cx: px - (sx - a.x) / s2, cy: py - (sy - a.y) / s2 }, world);
}

export function zoomAtAnchor(cam: Camera, view: Size, world: Size, zoom: number) {
  const a = anchorOf(view);
  return zoomAround(cam, view, world, zoom, a.x, a.y);
}

/** Center a world rect in the view. Annotations zoom in modestly; regions fit to ~70% of the view. */
export function centerOnRect(cam: Camera, view: Size, world: Size, r: Rect, mode: 'annotation' | 'region') {
  const fs = fitScale(view, world);
  const aw = view.w - PAD.l - PAD.r;
  const ah = view.h - PAD.t - PAD.b;
  const fill = mode === 'region' ? 0.7 : 0.5;
  const zFit = Math.min((aw * fill) / (r.w * fs), (ah * fill) / (r.h * fs));
  const zoom = mode === 'region' ? zFit : Math.min(Math.max(cam.zoom, 2.5), zFit);
  return clampCamera({ zoom, cx: r.x + r.w / 2, cy: r.y + r.h / 2 }, world);
}

/** Camera that fits a world rect exactly to the padded view (limited by MAX_ZOOM). */
export function fitToRect(view: Size, world: Size, r: Rect) {
  const fs = fitScale(view, world);
  const aw = Math.max(40, view.w - PAD.l - PAD.r);
  const ah = Math.max(40, view.h - PAD.t - PAD.b);
  const zoom = Math.min(aw / (r.w * fs), ah / (r.h * fs));
  return clampCamera({ zoom, cx: r.x + r.w / 2, cy: r.y + r.h / 2 }, world);
}

/** Keep the camera inside a locked rect: never zoom out past its fit, never pan beyond its edges. */
export function clampToRect(cam: Camera, view: Size, world: Size, r: Rect): Camera {
  const minZoom = fitToRect(view, world, r).zoom;
  const zoom = clamp(cam.zoom, minZoom, MAX_ZOOM);
  const s = fitScale(view, world) * zoom;
  const hw = Math.max(40, view.w - PAD.l - PAD.r) / 2 / s;
  const hh = Math.max(40, view.h - PAD.t - PAD.b) / 2 / s;
  const axis = (c: number, start: number, len: number, half: number) =>
    len <= half * 2 ? start + len / 2 : clamp(c, start + half, start + len - half);
  return { zoom, cx: axis(cam.cx, r.x, r.w, hw), cy: axis(cam.cy, r.y, r.h, hh) };
}

export function normRect(a: Point, b: Point): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

export const clampPoint = (p: Point, world: Size): Point => ({
  x: clamp(p.x, 0, world.w),
  y: clamp(p.y, 0, world.h),
});

export const containsRect = (o: Rect, i: Rect) =>
  i.x >= o.x && i.y >= o.y && i.x + i.w <= o.x + o.w && i.y + i.h <= o.y + o.h;

export const inRect = (p: Point, r: Rect, tol = 0) =>
  p.x >= r.x - tol && p.x <= r.x + r.w + tol && p.y >= r.y - tol && p.y <= r.y + r.h + tol;

export function overlapArea(a: Rect, b: Rect) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

export const toScreen = (t: Transform, r: Rect): Rect => ({
  x: t.ox + r.x * t.s,
  y: t.oy + r.y * t.s,
  w: r.w * t.s,
  h: r.h * t.s,
});

/** Point-in-ellipse test against the ellipse inscribed in a bounding box. */
export function inEllipse(p: Point, r: Rect) {
  const rx = r.w / 2;
  const ry = r.h / 2;
  const dx = (p.x - (r.x + rx)) / rx;
  const dy = (p.y - (r.y + ry)) / ry;
  return dx * dx + dy * dy <= 1.15;
}

/**
 * Hit test against an outline polygon given relative to (ox, oy): inside the shape,
 * or within `tol` of its boundary.
 */
export function inPolygon(p: Point, pts: [number, number][], ox: number, oy: number, tol = 0) {
  const x = p.x - ox;
  const y = p.y - oy;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    if (tol > 0) {
      const dx = xj - xi;
      const dy = yj - yi;
      const len2 = dx * dx + dy * dy || 1;
      const k = clamp(((x - xi) * dx + (y - yi) * dy) / len2, 0, 1);
      if (Math.hypot(x - (xi + k * dx), y - (yi + k * dy)) <= tol) return true;
    }
  }
  return inside;
}

/** Shoelace area of a polygon. */
export function polygonArea(pts: [number, number][]) {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  return Math.abs(a) / 2;
}
