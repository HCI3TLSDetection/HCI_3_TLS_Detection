import { useCallback, useEffect, useRef, useState } from 'react';
import { CloudUpload, PanelRightOpen } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { Viewer } from './components/Viewer';
import { Inspector } from './components/Inspector';
import { UploadPage } from './components/UploadPage';
import { annTitle, icons, pad2, slides, type Annotation, type Region, type Slide } from './data';
import {
  centerOnRect,
  clampToRect,
  containsRect,
  fitCamera,
  fitToRect,
  type Camera,
  type Rect,
  type Size,
} from './lib/geometry';
import type { Guidance, InspectorTab, RegionRequest, RegionView, Tool } from './types';

export default function App() {
  const [slideId, setSlideId] = useState('R001');
  const slide = slides.find((s) => s.id === slideId)!;
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [loadedBySlide, setLoadedBySlide] = useState<Record<string, Region[]>>(() =>
    Object.fromEntries(slides.map((s) => [s.id, s.preloaded])),
  );
  const [manualBySlide, setManualBySlide] = useState<Record<string, Annotation[]>>({});
  const [camera, setCameraRaw] = useState<Camera>(() => fitCamera(slide.world));
  const [view, setView] = useState<Size>({ w: 942, h: 650 });
  const [tool, setTool] = useState<Tool>('pan');
  const [tab, setTab] = useState<InspectorTab>('annotations');
  const [selectedAnnId, setSelectedAnnId] = useState<string | null>('TLS-03');
  const [showOutlines, setShowOutlines] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [opacity, setOpacity] = useState(70);
  const [regionView, setRegionView] = useState<RegionView>('detail');
  const [selection, setSelection] = useState<Rect | null>(null);
  const [request, setRequest] = useState<RegionRequest | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [focusRegionId, setFocusRegionId] = useState<string | null>(null);
  // Region the viewer is locked to after a double-click; cleared by Whole-slide preview.
  const [zoomRegionId, setZoomRegionId] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [toast, setToast] = useState<{ id: number; msg: string } | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 1280);
  const [inspectorOpen, setInspectorOpen] = useState(() => window.innerWidth >= 1040);
  const [uploadOpen, setUploadOpen] = useState(false);
  const tokenRef = useRef(0);
  const toastTimer = useRef<number | undefined>(undefined);
  // Per-slide counters so manual ids stay unique after deletions.
  const manualSeq = useRef<Record<string, number>>({});
  // Asks the inspector to focus the label field of a newly drawn annotation.
  const [focusRequest, setFocusRequest] = useState<{ id: string; n: number } | null>(null);

  const loaded = loadedBySlide[slideId] ?? [];
  const annotations = [...slide.annotations, ...(manualBySlide[slideId] ?? [])];
  const nextLetter = String.fromCharCode(65 + loaded.length);
  const coveredBy = selection ? (loaded.find((r) => containsRect(r, selection)) ?? null) : null;
  const focusRegion = loaded.find((r) => r.id === focusRegionId) ?? null;
  const zoomRegion = loaded.find((r) => r.id === zoomRegionId) ?? null;
  const selectedAnn = annotations.find((a) => a.id === selectedAnnId) ?? null;

  // All camera changes respect the region lock while one is active.
  const setCamera = (u: Camera | ((c: Camera) => Camera)) =>
    setCameraRaw((c) => {
      const next = typeof u === 'function' ? u(c) : u;
      return zoomRegion ? clampToRect(next, view, slide.world, zoomRegion) : next;
    });

  // Re-apply the lock when the canvas resizes (e.g. fullscreen, panels toggling).
  useEffect(() => {
    if (zoomRegion) setCameraRaw((c) => clampToRect(c, view, slide.world, zoomRegion));
  }, [view, zoomRegion, slide.world]);

  const notify = useCallback((msg: string) => {
    window.clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), msg });
    toastTimer.current = window.setTimeout(() => setToast(null), 3800);
  }, []);

  // Collapse side panels when the window narrows, rather than shrinking text or clipping controls.
  useEffect(() => {
    let last = window.innerWidth;
    const onResize = () => {
      const w = window.innerWidth;
      if (w < last) {
        if (w < 1280) setSidebarOpen(false);
        if (w < 1040) setInspectorOpen(false);
      }
      last = w;
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Simulated progress: one shared value drives status text, region overlay and inspector.
  useEffect(() => {
    if (!request) return;
    const token = request.token;
    const id = window.setInterval(() => {
      setRequest((r) => {
        if (!r || r.token !== token || tokenRef.current !== token) return r;
        const step = r.progress < 60 ? 2.4 : r.progress < 85 ? 1.6 : 1.1;
        return { ...r, progress: Math.min(100, r.progress + step) };
      });
    }, 140);
    return () => window.clearInterval(id);
  }, [request?.token]);

  // Completion: only the current, non-superseded request for the open slide may land.
  useEffect(() => {
    if (!request || request.progress < 100) return;
    if (request.token !== tokenRef.current || request.slideId !== slideId) {
      setRequest(null);
      return;
    }
    const region: Region = { id: `${request.slideId}-${request.letter}`, letter: request.letter, ...request.rect };
    setLoadedBySlide((m) => ({ ...m, [request.slideId]: [...(m[request.slideId] ?? []), region] }));
    setRequest(null);
    setSelection(null);
    setFocusRegionId(region.id);
    notify(`Region ${region.letter} full detail loaded (simulated). Select another area to add more detail.`);
  }, [request?.progress]);

  // Escape: exit fullscreen first; otherwise clear a pending (not loading) selection.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (fullscreen) {
        setFullscreen(false);
        return;
      }
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (selection && !request) {
        setSelection(null);
        setCancelled(false);
        notify('Selection cleared.');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen, selection, request, notify]);

  useEffect(() => {
    document.body.style.overflow = fullscreen ? 'hidden' : '';
  }, [fullscreen]);

  const selectSlide = (s: Slide) => {
    if (s.status !== 'ready') return;
    setNotice(null);
    if (s.id === slideId) return;
    tokenRef.current += 1; // supersede any pending request
    setRequest(null);
    setSelection(null);
    setCancelled(false);
    setSelectedAnnId(null);
    setFocusRegionId(null);
    setZoomRegionId(null);
    setCameraRaw(fitCamera(s.world));
    setSlideId(s.id);
  };

  const selectAnnotation = (id: string) => {
    setSelectedAnnId(id);
    setFocusRegionId(null);
    setTab('annotations');
    setInspectorOpen(true);
  };

  const centerAnnotation = (id: string | null = selectedAnnId) => {
    const a = annotations.find((x) => x.id === id);
    if (a) setCamera((c) => centerOnRect(c, view, slide.world, a, 'annotation'));
  };

  const centerRegion = (r: Rect) => setCamera((c) => centerOnRect(c, view, slide.world, r, 'region'));

  const onSelection = (r: Rect) => {
    setSelection(r);
    setCancelled(false);
    setFocusRegionId(null);
    setTab('region');
  };

  const onCreateAnnotation = (r: Rect) => {
    const n = (manualSeq.current[slideId] ?? 0) + 1;
    manualSeq.current[slideId] = n;
    const a: Annotation = { id: `MAN-${pad2(n)}`, label: `Manual ${n}`, details: '', manual: true, ...r };
    setManualBySlide((m) => ({ ...m, [slideId]: [...(m[slideId] ?? []), a] }));
    setSelectedAnnId(a.id);
    setTab('annotations');
    setInspectorOpen(true);
    setFocusRequest({ id: a.id, n: Date.now() });
    notify(`${a.id} added. Name it and add details in the inspector (demo session only).`);
  };

  // Click on a loaded region (id) or the pending selection (null): show it in the inspector.
  const selectRegion = (id: string | null) => {
    setSelectedAnnId(null);
    if (id) {
      if (!request) setSelection(null);
      setFocusRegionId(id);
    }
    setTab('region');
    setInspectorOpen(true);
  };

  const updateAnnotation = (id: string, patch: Partial<Annotation>) =>
    setManualBySlide((m) => ({
      ...m,
      [slideId]: (m[slideId] ?? []).map((a) => (a.id === id ? { ...a, ...patch } : a)),
    }));

  const deleteAnnotation = (id: string) => {
    const a = annotations.find((x) => x.id === id);
    if (!a?.manual) return;
    setManualBySlide((m) => ({ ...m, [slideId]: (m[slideId] ?? []).filter((x) => x.id !== id) }));
    if (selectedAnnId === id) setSelectedAnnId(null);
    notify(`${annTitle(a)} deleted.`);
  };

  // While zoomed into a loaded region, its detail is already available: no new region selection.
  useEffect(() => {
    if (zoomRegion && tool === 'region') setTool('pan');
  }, [zoomRegion, tool]);

  const startSelect = () => {
    if (zoomRegion) return;
    setTool('region');
    if (!selection && !request) notify('Drag a rectangle on the slide to choose a region.');
  };

  const startLoad = () => {
    if (!selection || request || coveredBy) return;
    tokenRef.current += 1;
    setRegionView('detail');
    setCancelled(false);
    setTab('region');
    setRequest({ token: tokenRef.current, slideId, rect: selection, letter: nextLetter, progress: 0 });
  };

  const cancelLoad = () => {
    if (!request) return;
    tokenRef.current += 1;
    setRequest(null);
    setCancelled(true);
    notify(`Region ${request.letter} request cancelled. Selection kept for retry.`);
  };

  const fit = () => setCameraRaw(fitCamera(slide.world));
  const wholeSlide = () => {
    setZoomRegionId(null);
    fit();
    setRegionView('preview');
  };

  /** Lock the viewer to a loaded region at full detail. */
  const zoomToRegion = (r: Region) => {
    setZoomRegionId(r.id);
    setCameraRaw(fitToRect(view, slide.world, r));
    setRegionView('detail');
    setFocusRegionId(r.id);
  };

  const reset = () => (zoomRegion ? setCameraRaw(fitToRect(view, slide.world, zoomRegion)) : fit());

  const guidance: Guidance = request
    ? {
        icon: icons.scanSmall,
        text: `Region ${request.letter} · Loading selected region detail`,
        right: `${Math.round(request.progress)}%`,
      }
    : selection
      ? {
          icon: icons.scanSmall,
          text: coveredBy
            ? `Region ${nextLetter} · Already inside region ${coveredBy.letter} — select an area outside it`
            : cancelled
              ? `Region ${nextLetter} · Request cancelled · Selection kept for retry`
              : `Region ${nextLetter} · Selected · Ready to load full slide detail for this area`,
          right: 'Preview only',
        }
      : tool === 'region'
        ? { icon: icons.scanSmall, text: 'Select region · Drag a rectangle on the overview', right: 'Overview loaded' }
        : selectedAnn?.manual && showOutlines
          ? {
              icon: icons.info,
              text: `${annTitle(selectedAnn)} · Drag the Move handle to reposition, drag a corner to resize, Delete to remove`,
              right: 'Editing',
            }
          : tool === 'annotate'
            ? {
                icon: icons.info,
                text: 'Annotate · Drag to draw a manual annotation · Click one to select and edit it',
                right: 'Overview loaded',
              }
            : { icon: icons.info, text: 'Overview · Load source-resolution detail for a selected region', right: 'Overview loaded' };

  const regionMode = tool === 'region' || !!selection || !!request;
  const loadedLetters = loaded.map((r) => r.letter);

  if (uploadOpen) return <UploadPage onBack={() => setUploadOpen(false)} />;

  return (
    <div className="flex h-dvh overflow-hidden bg-page text-ink">
      <Sidebar
        slides={slides}
        selectedId={slideId}
        query={query}
        onQuery={setQuery}
        onSelect={selectSlide}
        notice={notice}
        onNotice={setNotice}
        open={sidebarOpen}
        onToggle={() => setSidebarOpen((v) => !v)}
        onUnavailable={notify}
        onNewUpload={() => setUploadOpen(true)}
      />

      <main className="flex h-dvh min-w-0 flex-1 flex-col">
        <header className="flex h-[64px] shrink-0 items-center justify-between gap-4 border-b border-line bg-white px-[24px]">
          <div className="flex min-w-0 items-center gap-[9px]">
            <img src={icons.scanLine} alt="" className="size-[18px]" />
            <p className="font-ui-sb text-[14px] font-semibold leading-[1.5] whitespace-nowrap text-ink">Slide results</p>
            <p className="truncate font-ui text-[12px] leading-[1.5] text-muted">/ Lung TLS · Pilot A</p>
          </div>
          <div className="flex shrink-0 items-center gap-[16px]">
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="flex h-[34px] items-center gap-2 rounded-[6px] border border-line-strong bg-white px-3 font-ui-sb text-[11px] font-semibold whitespace-nowrap text-teal hover:bg-mint"
            >
              <CloudUpload size={15} aria-hidden />
              New upload
            </button>
            <p className="font-ui text-[11px] leading-[1.5] whitespace-nowrap text-muted">For research use only</p>
            <div className="h-[16px] w-px bg-line" />
            <button
              type="button"
              aria-disabled="true"
              onClick={() => notify('Help & support is outside this results-only demo.')}
              title="Outside this demo"
              className="flex items-center gap-[6px] rounded"
            >
              <span className="font-ui text-[11px] leading-[1.5] whitespace-nowrap text-ink">Help &amp; support</span>
              <img src={icons.external} alt="" className="size-[13px]" />
            </button>
            {!inspectorOpen && (
              <>
                <div className="h-[16px] w-px bg-line" />
                <button
                  type="button"
                  onClick={() => setInspectorOpen(true)}
                  className="flex items-center gap-1.5 rounded-md border border-line-strong bg-mint px-2.5 py-1.5 font-ui-sb text-[11px] font-semibold text-teal hover:bg-[#d3e7e0]"
                >
                  <PanelRightOpen size={14} strokeWidth={1.7} aria-hidden />
                  Show inspector
                </button>
              </>
            )}
          </div>
        </header>

        <div className="flex min-h-[116px] shrink-0 items-center justify-between gap-6 px-[24px] py-3 [@media(max-height:900px)]:min-h-0 [@media(max-height:900px)]:py-2">
          <div className="flex min-w-0 flex-col gap-[5px]">
            <nav aria-label="Breadcrumb" className="flex items-start gap-[7px] font-ui text-[11px] leading-[1.5]">
              <button
                type="button"
                aria-disabled="true"
                onClick={() => notify('Batch results are outside this results-only demo.')}
                className="rounded text-muted hover:text-ink"
              >
                Batch results
              </button>
              <span className="text-muted" aria-hidden>
                /
              </span>
              <span className="text-teal" aria-current="page">
                {regionMode ? 'Select region' : 'Whole-slide explorer'}
              </span>
            </nav>
            <div className="flex min-w-0 items-center gap-[12px]">
              <h1 className="truncate font-ui-sb text-[26px] font-semibold leading-[1.5] text-ink" aria-live="polite">
                {slide.file}
              </h1>
              <span className="flex shrink-0 items-center gap-[5px] rounded-[4px] bg-mint px-[7px] py-[3px]">
                <img src={icons.dotTeal} alt="" className="size-[4px]" />
                <span className="font-ui-sb text-[10px] font-semibold leading-[1.5] whitespace-nowrap text-teal">
                  Results ready
                </span>
              </span>
            </div>
            <p className="font-ui text-[12px] leading-[1.5] text-muted">{slide.sample} · H&amp;E · Example slide</p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-[9px]">
            <button
              type="button"
              aria-disabled="true"
              onClick={() => notify('Export annotations is unavailable in this demo.')}
              title="Unavailable in this demo"
              className="flex h-[36px] cursor-not-allowed items-center justify-center gap-[8px] rounded-[6px] border border-line bg-white px-[12px] opacity-45"
            >
              <img src={icons.download} alt="" className="size-[16px]" />
              <span className="font-ui-sb text-[12px] font-semibold leading-[1.5] whitespace-nowrap text-teal">
                Export annotations
              </span>
              <span className="sr-only">(unavailable in this demo)</span>
            </button>
            <p className="font-ui text-[11px] leading-[1.5] whitespace-nowrap text-muted">
              Example dataset · {slide.sample}
            </p>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-[12px] px-[20px] pb-[24px] [@media(max-height:900px)]:pb-[12px]">
          <div className="flex min-h-0 flex-1 items-stretch gap-[16px]">
            <Viewer
              slide={slide}
              annotations={annotations}
              loaded={loaded}
              selection={selection}
              nextLetter={nextLetter}
              request={request}
              camera={camera}
              onCamera={setCamera}
              view={view}
              onView={setView}
              tool={tool}
              onTool={setTool}
              selectedAnnId={selectedAnnId}
              onSelectAnnotation={selectAnnotation}
              onClearSelection={() => {
                setSelectedAnnId(null);
                setFocusRegionId(null);
              }}
              focusRegionId={focusRegionId}
              onSelectRegion={selectRegion}
              showOutlines={showOutlines}
              showLabels={showLabels}
              opacity={opacity}
              regionView={regionView}
              fullscreen={fullscreen}
              onFullscreen={setFullscreen}
              onSelection={onSelection}
              onCreateAnnotation={onCreateAnnotation}
              onUpdateAnnotation={updateAnnotation}
              onDeleteAnnotation={deleteAnnotation}
              onWholeSlide={wholeSlide}
              onZoomToRegion={zoomToRegion}
              zoomRegion={zoomRegion}
              onReset={reset}
              notify={notify}
              guidance={guidance}
              actions={
    <div className="flex min-h-[52px] shrink-0 items-center justify-between gap-4 border-b border-line-strong bg-white px-[16px] py-2">
      <div className="flex min-w-0 items-center gap-[10px]">
        <img src={icons.layers} alt="" className="size-[16px] shrink-0" />
        <p className="font-ui text-[11px] leading-[1.5] text-muted" aria-live="polite">
          {request
            ? `${
                loadedLetters.length
                  ? `Region ${loadedLetters.join(', ')} ${loadedLetters.length > 1 ? 'remain' : 'remains'} cached. `
                  : ''
              }Region ${request.letter} will be added without reloading the slide.`
            : selection
              ? coveredBy
                ? `This area is already inside region ${coveredBy.letter}. Drag a new rectangle outside it.`
                : `Region ${nextLetter} selected. Full detail loads for this area only — the rest stays an image preview.`
              : focusRegion
                ? `Region ${focusRegion.letter} loaded. Double-click it to zoom in, or select another area to add more detail.`
                : tool === 'region'
                  ? 'Drag on the slide to select an area. Esc clears a selection.'
                  : 'Need more detail? Select any area of the overview, then load only that region.'}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {request ? (
          <>
            <button
              type="button"
              onClick={cancelLoad}
              className="flex h-[36px] items-center rounded-[6px] border border-line-strong bg-white px-[12px] font-ui-sb text-[12px] font-semibold text-teal hover:bg-mint"
            >
              Cancel request
            </button>
            <button
              type="button"
              disabled
              className="flex h-[36px] cursor-not-allowed items-center justify-center gap-[8px] rounded-[6px] border border-teal bg-teal px-[12px] opacity-60"
            >
              <img src={icons.loaderWhite} alt="" className="size-[16px] animate-spin" />
              <span className="font-ui-sb text-[12px] font-semibold leading-[1.5] whitespace-nowrap text-white">
                Loading selected region…
              </span>
            </button>
          </>
        ) : selection ? (
          <>
            <button
              type="button"
              onClick={() => {
                setSelection(null);
                setCancelled(false);
              }}
              className="flex h-[36px] items-center rounded-[6px] border border-line-strong bg-white px-[12px] font-ui-sb text-[12px] font-semibold text-teal hover:bg-mint"
            >
              Clear selection
            </button>
            <button
              type="button"
              onClick={startLoad}
              disabled={!!coveredBy}
              className="flex h-[36px] items-center justify-center gap-[8px] rounded-[6px] border border-teal bg-teal px-[12px] hover:bg-teal-dark disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-teal"
            >
              <img src={icons.scanWhite} alt="" className="size-[16px]" />
              <span className="font-ui-sb text-[12px] font-semibold leading-[1.5] whitespace-nowrap text-white">
                {cancelled ? `Retry · Region ${nextLetter}` : `Load full detail · Region ${nextLetter}`}
              </span>
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={startSelect}
            disabled={!!zoomRegion}
            title={zoomRegion ? `Already viewing region ${zoomRegion.letter} in full detail. Return to the whole-slide preview to select another area.` : undefined}
            aria-pressed={tool === 'region'}
            className="flex h-[36px] items-center justify-center gap-[8px] rounded-[6px] border border-teal bg-teal px-[12px] hover:bg-teal-dark disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-teal"
          >
            <img src={icons.scanWhite} alt="" className="size-[16px]" />
            <span className="font-ui-sb text-[12px] font-semibold leading-[1.5] whitespace-nowrap text-white">
              Select region
            </span>
          </button>
        )}
      </div>
    </div>
              }
            />
            {inspectorOpen && (
              <Inspector
                tab={tab}
                onTab={setTab}
                onClose={() => setInspectorOpen(false)}
                world={slide.world}
                annotations={annotations}
                selectedAnnId={selectedAnnId}
                onSelectAnnotation={(id) => {
                  selectAnnotation(id);
                  centerAnnotation(id);
                }}
                onCenterAnnotation={() => centerAnnotation()}
                onUpdateAnnotation={updateAnnotation}
                onDeleteAnnotation={deleteAnnotation}
                focusRequest={focusRequest}
                showOutlines={showOutlines}
                onShowOutlines={setShowOutlines}
                showLabels={showLabels}
                onShowLabels={setShowLabels}
                opacity={opacity}
                onOpacity={setOpacity}
                selection={selection}
                nextLetter={nextLetter}
                request={request}
                loaded={loaded}
                focusRegion={focusRegion}
                coveredBy={coveredBy}
                cancelled={cancelled}
                regionView={regionView}
                onRegionView={setRegionView}
                onLoad={startLoad}
                onCancel={cancelLoad}
                onCenterRegion={centerRegion}
                onWholeSlide={wholeSlide}
                onSelectRegion={(r) => {
                  selectRegion(r.id);
                  centerRegion(r);
                }}
                onZoomRegion={(r) => {
                  selectRegion(r.id);
                  zoomToRegion(r);
                }}
                onStartSelect={startSelect}
              />
            )}
          </div>
        </div>
      </main>

      <div aria-live="polite" className="pointer-events-none fixed bottom-6 left-1/2 z-[60] -translate-x-1/2">
        {toast && (
          <p
            key={toast.id}
            className="max-w-[520px] rounded-[6px] bg-ink px-4 py-2.5 font-ui text-[12px] leading-[1.45] text-white shadow-[0_6px_24px_rgba(32,53,50,0.25)]"
          >
            {toast.msg}
          </p>
        )}
      </div>
    </div>
  );
}
