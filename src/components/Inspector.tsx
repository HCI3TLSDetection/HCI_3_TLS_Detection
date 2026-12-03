import { useEffect, useRef, useState } from 'react';
import { annTitle, icons, type Annotation, type Region } from '../../../../TLS Results Explorer/src/data';
import { polygonArea, type Rect, type Size } from '../../../../TLS Results Explorer/src/lib/geometry';
import type { InspectorTab, RegionRequest, RegionView } from '../../../../TLS Results Explorer/src/types';

type IconProps = React.SVGProps<SVGSVGElement> & { size?: number; strokeWidth?: number };

function PanelRightClose({ size = 24, strokeWidth = 2, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M15 3v18M8 9l-3 3 3 3" />
    </svg>
  );
}

function Trash2({ size = 24, strokeWidth = 2, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v7m6-7v7" />
    </svg>
  );
}

interface InspectorProps {
  tab: InspectorTab;
  onTab: (t: InspectorTab) => void;
  onClose: () => void;
  world: Size;
  // Annotations
  annotations: Annotation[];
  selectedAnnId: string | null;
  onSelectAnnotation: (id: string) => void;
  onCenterAnnotation: () => void;
  onUpdateAnnotation: (id: string, patch: Partial<Annotation>) => void;
  onDeleteAnnotation: (id: string) => void;
  focusRequest: { id: string; n: number } | null;
  showOutlines: boolean;
  onShowOutlines: (v: boolean) => void;
  showLabels: boolean;
  onShowLabels: (v: boolean) => void;
  opacity: number;
  onOpacity: (v: number) => void;
  // Region detail
  selection: Rect | null;
  nextLetter: string;
  request: RegionRequest | null;
  loaded: Region[];
  focusRegion: Region | null;
  coveredBy: Region | null;
  cancelled: boolean;
  regionView: RegionView;
  onRegionView: (v: RegionView) => void;
  onLoad: () => void;
  onCancel: () => void;
  onCenterRegion: (r: Rect) => void;
  onSelectRegion: (r: Region) => void;
  onZoomRegion: (r: Region) => void;
  onWholeSlide: () => void;
  onStartSelect: () => void;
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex w-full cursor-pointer items-center justify-between">
      <span className="font-ui text-[12px] leading-[1.5] text-ink">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-[16px] w-[28px] shrink-0 rounded-full transition-colors ${checked ? 'bg-teal' : 'bg-line'}`}
      >
        <span
          className={`absolute top-[2px] size-[12px] rounded-full bg-white shadow-[0_1px_1px_rgba(0,0,0,0.12)] transition-[left] ${
            checked ? 'left-[14px]' : 'left-[2px]'
          }`}
        />
      </button>
    </label>
  );
}

function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-[5px] rounded-[4px] bg-mint px-[7px] py-[3px]">
      <img src={icons.dotTeal} alt="" className="size-[4px]" />
      <span className="font-ui-sb text-[10px] font-semibold leading-[1.5] whitespace-nowrap text-teal">{children}</span>
    </span>
  );
}

const Divider = () => <div className="h-px w-full shrink-0 bg-line-strong" />;

function AnnotationInfo({ ann, world }: { ann: Annotation; world: Size }) {
  const area = ann.manual || !ann.points ? ann.w * ann.h : polygonArea(ann.points);
  const share = (area / (world.w * world.h)) * 100;
  const rows: [string, string][] = [
    ['Type', ann.manual ? 'Manual annotation' : 'Detected TLS candidate'],
    ['ID', ann.id],
    ...(!ann.manual ? ([['Label', `TLS ${ann.label}`]] as [string, string][]) : []),
    ['Shape', ann.manual ? 'Rectangle' : `Outline · ${ann.points?.length ?? 0} points`],
    [
      'Position',
      `${Math.round(((ann.x + ann.w / 2) / world.w) * 100)}% across, ${Math.round(((ann.y + ann.h / 2) / world.h) * 100)}% down`,
    ],
    ['Bounding box', `${Math.round(ann.w)} × ${Math.round(ann.h)} px`],
    ['Area', `${share < 0.1 ? share.toFixed(2) : share.toFixed(1)}% of slide`],
  ];
  return (
    <dl className="flex flex-col gap-[6px] rounded-[6px] border border-line bg-panel p-[10px]">
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-baseline justify-between gap-3 text-[11px] leading-[1.5]">
          <dt className="shrink-0 font-ui text-muted">{k}</dt>
          <dd className="min-w-0 truncate text-right font-ui-md font-medium text-ink tabular-nums">{v}</dd>
        </div>
      ))}
      <p className="mt-[2px] font-ui text-[10px] leading-[1.4] text-muted">Measured on the illustrative preview.</p>
    </dl>
  );
}

function ManualEditor({
  ann,
  focusRequest,
  onUpdate,
  onDelete,
}: {
  ann: Annotation;
  focusRequest: { id: string; n: number } | null;
  onUpdate: (id: string, patch: Partial<Annotation>) => void;
  onDelete: (id: string) => void;
}) {
  const labelRef = useRef<HTMLInputElement>(null);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => setConfirm(false), [ann.id]);
  useEffect(() => {
    if (focusRequest?.id !== ann.id) return;
    labelRef.current?.focus();
    labelRef.current?.select();
  }, [focusRequest?.n, ann.id]);

  const field =
    'w-full rounded-[6px] border border-line-strong bg-white px-[10px] font-ui text-[12px] leading-[1.5] text-ink outline-none placeholder:text-muted focus:border-teal focus:ring-2 focus:ring-teal/20';
  const details = ann.details ?? '';

  return (
    <div className="flex flex-col gap-[10px]">
      <label className="flex flex-col gap-[5px]">
        <span className="font-ui-sb text-[11px] font-semibold leading-[1.5] text-ink">Label</span>
        <input
          ref={labelRef}
          type="text"
          value={ann.label}
          maxLength={40}
          onChange={(e) => onUpdate(ann.id, { label: e.target.value })}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          placeholder={ann.id}
          className={`${field} h-[34px]`}
        />
      </label>
      <label className="flex flex-col gap-[5px]">
        <span className="flex items-baseline justify-between">
          <span className="font-ui-sb text-[11px] font-semibold leading-[1.5] text-ink">Details</span>
          <span className="font-ui text-[10px] text-muted tabular-nums">{details.length}/280</span>
        </span>
        <textarea
          value={details}
          maxLength={280}
          rows={3}
          onChange={(e) => onUpdate(ann.id, { details: e.target.value })}
          placeholder="Morphology, confidence, follow-up…"
          className={`${field} resize-y py-[7px]`}
        />
      </label>
      {confirm ? (
        <div className="flex gap-[6px]">
          <button
            type="button"
            onClick={() => setConfirm(false)}
            className="flex h-[32px] flex-1 items-center justify-center rounded-[6px] border border-line-strong bg-white font-ui-sb text-[11px] font-semibold text-teal hover:bg-mint"
          >
            Keep
          </button>
          <button
            type="button"
            onClick={() => onDelete(ann.id)}
            className="flex h-[32px] flex-1 items-center justify-center gap-[6px] rounded-[6px] border border-[#b42318] bg-[#b42318] font-ui-sb text-[11px] font-semibold text-white hover:bg-[#912018]"
          >
            <Trash2 size={13} strokeWidth={1.8} aria-hidden />
            Delete
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirm(true)}
          className="flex w-fit items-center gap-[6px] rounded font-ui-sb text-[11px] font-semibold leading-[1.5] text-[#b42318] hover:underline"
        >
          <Trash2 size={13} strokeWidth={1.8} aria-hidden />
          Delete annotation
        </button>
      )}
    </div>
  );
}

export function Inspector(p: InspectorProps) {
  const tabsRef = useRef<(HTMLButtonElement | null)[]>([]);
  const tabs: { id: InspectorTab; label: string }[] = [
    { id: 'annotations', label: 'Annotations' },
    { id: 'region', label: 'Region detail' },
  ];

  const onTabKey = (e: React.KeyboardEvent, i: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next = (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    p.onTab(tabs[next].id);
    tabsRef.current[next]?.focus();
  };

  return (
    <aside
      aria-label="Inspector"
      className="flex w-[280px] shrink-0 flex-col overflow-hidden rounded-[8px] border border-line bg-white"
    >
      <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-line bg-panel pr-[8px] pl-[16px]">
        <div role="tablist" aria-label="Inspector sections" className="flex h-full items-center gap-[24px]">
          {tabs.map((tb, i) => {
            const active = p.tab === tb.id;
            return (
              <button
                key={tb.id}
                ref={(el) => {
                  tabsRef.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`tab-${tb.id}`}
                aria-selected={active}
                aria-controls={`panel-${tb.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => p.onTab(tb.id)}
                onKeyDown={(e) => onTabKey(e, i)}
                className={`rounded-sm font-ui-sb text-[12px] font-semibold leading-[1.5] whitespace-nowrap ${
                  active
                    ? 'text-teal underline decoration-solid [text-underline-position:from-font]'
                    : 'text-ink hover:text-teal'
                }`}
              >
                {tb.label}
                {tb.id === 'region' && p.request && (
                  <span className="ml-1.5 font-ui text-[10px] text-muted no-underline tabular-nums">
                    {Math.round(p.request.progress)}%
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={p.onClose}
          aria-label="Hide inspector"
          title="Hide inspector"
          className="flex size-8 items-center justify-center rounded-md text-muted hover:bg-mint hover:text-teal"
        >
          <PanelRightClose size={16} strokeWidth={1.6} aria-hidden />
        </button>
      </div>
      <div
        role="tabpanel"
        id={`panel-${p.tab}`}
        aria-labelledby={`tab-${p.tab}`}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {p.tab === 'annotations' ? <AnnotationsPanel {...p} /> : <RegionPanel {...p} />}
      </div>
    </aside>
  );
}

function AnnotationsPanel(p: InspectorProps) {
  const [expanded, setExpanded] = useState(false);
  const list = p.annotations;
  const manualCount = list.filter((a) => a.manual).length;
  const selected = list.find((a) => a.id === p.selectedAnnId) ?? null;
  const selIdx = selected ? list.indexOf(selected) : 0;
  const start = Math.max(0, Math.min(selIdx - 2, list.length - 3));
  const rows = expanded ? list : list.slice(start, start + 3);

  return (
    <>
      <div className="flex flex-col gap-[12px] p-[16px]">
        <div className="flex items-baseline justify-between">
          <p className="font-ui-sb text-[26px] font-semibold leading-[1.5] text-ink tabular-nums">{list.length}</p>
          <Badge>Annotations</Badge>
        </div>
        <p className="font-ui text-[11px] leading-[1.5] text-muted">
          Annotations on this slide
          {manualCount > 0 && ` · includes ${manualCount} manual`}
        </p>
        <div className="flex items-start justify-between text-[11px] leading-[1.5]">
          <p className="font-ui text-muted">Demo context</p>
          <p className="font-ui-md font-medium text-ink">Simulation</p>
        </div>
      </div>
      <Divider />
      <div className="flex flex-col gap-[14px] p-[16px]">
        <p className="font-ui-sb text-[12px] font-semibold leading-[1.5] text-ink">Overlay controls</p>
        <Toggle checked={p.showOutlines} onChange={p.onShowOutlines} label="Annotation outlines" />
        <Toggle checked={p.showLabels} onChange={p.onShowLabels} label="Labels" />
        <div className="flex items-center gap-[10px]">
          <label htmlFor="overlay-opacity" className="font-ui text-[11px] leading-[1.5] text-muted">
            Opacity
          </label>
          <input
            id="overlay-opacity"
            type="range"
            min={10}
            max={100}
            step={5}
            value={p.opacity}
            onChange={(e) => p.onOpacity(Number(e.target.value))}
            aria-valuetext={`${p.opacity}% annotation overlay opacity`}
            disabled={!p.showOutlines}
            className="opacity-range w-[112px] disabled:cursor-not-allowed disabled:opacity-40"
            style={{ ['--fill' as string]: `${((p.opacity - 10) / 90) * 100}%` }}
          />
          <p className="font-ui text-[10px] leading-[1.5] text-ink tabular-nums">{p.opacity}%</p>
        </div>
        {!p.showOutlines && (
          <p className="-mt-1 font-ui text-[10px] leading-[1.4] text-muted">Opacity applies to annotation outlines.</p>
        )}
      </div>
      <Divider />
      <div className="flex flex-col gap-[12px] p-[16px]">
        <div className="flex items-center justify-between">
          <p className="min-w-0 truncate font-ui-sb text-[16px] font-semibold leading-[1.5] text-ink" aria-live="polite">
            {selected ? annTitle(selected) : 'No selection'}
          </p>
          {selected && <Badge>{selected.manual ? 'Manual' : 'TLS'}</Badge>}
        </div>
        <p className="font-ui text-[11px] leading-[1.5] text-muted">
          {selected
            ? selected.manual
              ? `${selected.id} · Use the Move handle or corners on the slide`
              : 'Detected by the TLS model · Click empty canvas to deselect'
            : 'Click an outline on the slide or a row below.'}
        </p>
        {selected?.manual && (
          <ManualEditor
            ann={selected}
            focusRequest={p.focusRequest}
            onUpdate={p.onUpdateAnnotation}
            onDelete={p.onDeleteAnnotation}
          />
        )}
        {selected && <AnnotationInfo ann={selected} world={p.world} />}
        <button
          type="button"
          onClick={p.onCenterAnnotation}
          disabled={!selected}
          className="flex h-[36px] w-full items-center justify-center gap-[8px] rounded-[6px] border border-line bg-white px-[12px] transition-colors hover:border-line-strong hover:bg-mint disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-white"
        >
          <img src={icons.crosshair} alt="" className="size-[16px]" />
          <span className="font-ui-sb text-[12px] font-semibold leading-[1.5] text-teal">Center on selection</span>
        </button>
      </div>
      <Divider />
      <div className="flex flex-col gap-[10px] p-[16px]">
        <div className="flex items-start justify-between">
          <p className="font-ui-sb text-[12px] font-semibold leading-[1.5] text-ink" id="annotation-list-heading">
            Annotations
          </p>
          {!expanded && list.length > 3 && (
            <p className="font-ui text-[10px] leading-[1.5] text-muted">
              {start + 1}–{Math.min(start + 3, list.length)} of {list.length}
            </p>
          )}
        </div>
        {list.length === 0 ? (
          <p className="font-ui text-[11px] text-muted">No annotations on this slide.</p>
        ) : (
          <ul className="flex flex-col gap-[10px]" aria-labelledby="annotation-list-heading">
            {rows.map((a) => {
              const sel = a.id === p.selectedAnnId;
              const title = annTitle(a);
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => p.onSelectAnnotation(a.id)}
                    aria-pressed={sel}
                    aria-label={`${title}${a.manual ? ', manual annotation' : ''}${a.details ? `, ${a.details}` : ''}${sel ? ', selected' : ''}`}
                    className={`flex min-h-[29px] w-full items-center justify-between gap-2 rounded-[4px] border px-[8px] py-[4px] text-left transition-colors ${
                      sel ? 'border-line-strong bg-mint' : 'border-line bg-panel hover:border-line-strong hover:bg-white'
                    }`}
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate font-ui-md text-[11px] font-medium leading-[1.5] text-ink">{title}</span>
                      {a.manual && a.details?.trim() && (
                        <span className="line-clamp-2 font-ui text-[10px] leading-[1.4] text-muted">{a.details}</span>
                      )}
                    </span>
                    {a.manual && <span className="shrink-0 font-ui text-[10px] text-muted">Manual</span>}
                    {sel && !a.manual && <img src={icons.dotTeal} alt="" className="size-[4px]" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {list.length > 3 && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="w-fit rounded font-ui-sb text-[11px] font-semibold leading-[1.5] text-teal hover:underline"
          >
            {expanded ? 'Show fewer annotations ↑' : `View all annotations (${list.length}) →`}
          </button>
        )}
      </div>
    </>
  );
}

function RegionPanel(p: InspectorProps) {
  const pending = p.request
    ? { rect: p.request.rect, letter: p.request.letter, note: `Loading ${Math.round(p.request.progress)}%` }
    : p.selection
      ? { rect: p.selection, letter: p.nextLetter, note: 'Selected' }
      : null;

  return (
    <div className="flex flex-col gap-[10px] p-[16px]">
      <button
        type="button"
        onClick={p.onWholeSlide}
        title="Fit the entire slide and show the image preview"
        className="flex h-[36px] w-full items-center justify-center gap-[8px] rounded-[6px] border border-line-strong bg-mint transition-colors hover:bg-[#d3e7e0]"
      >
        <img src={icons.maximize} alt="" className="size-[14px]" />
        <span className="font-ui-sb text-[12px] font-semibold text-teal">Whole-slide preview</span>
      </button>
      <p className="font-ui-sb text-[12px] font-semibold leading-[1.5] text-ink" id="region-list-heading">
        Selected regions
      </p>
      {p.loaded.length === 0 && !pending ? (
        <p className="font-ui text-[11px] leading-[1.5] text-muted">
          No regions yet. Use Select region, then drag a rectangle on the slide.
        </p>
      ) : (
        <ul className="flex flex-col gap-[8px]" aria-labelledby="region-list-heading">
          {p.loaded.map((r) => {
            const on = p.focusRegion?.id === r.id;
            return (
              <li
                key={r.id}
                className={`flex h-[32px] items-center justify-between rounded-[4px] border pr-[4px] pl-[8px] ${
                  on ? 'border-line-strong bg-mint' : 'border-line bg-panel'
                }`}
              >
                <button
                  type="button"
                  onClick={() => p.onSelectRegion(r)}
                  onDoubleClick={() => p.onZoomRegion(r)}
                  aria-pressed={on}
                  title="Click to select, double-click to zoom in"
                  className="flex h-full min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <span className="h-[10px] w-[12px] border border-teal bg-[rgba(20,102,94,0.09)]" aria-hidden />
                  <span className="font-ui-md text-[11px] font-medium text-ink">Region {r.letter}</span>
                </button>
                <button
                  type="button"
                  onClick={() => p.onCenterRegion(r)}
                  aria-label={`Center region ${r.letter} in view`}
                  title={`Center region ${r.letter} in view`}
                  className="flex size-[24px] items-center justify-center rounded hover:bg-mint"
                >
                  <img src={icons.crosshair} alt="" className="size-[14px]" />
                </button>
              </li>
            );
          })}
          {pending && (
            <li className="flex h-[32px] items-center justify-between rounded-[4px] border border-dashed border-teal bg-mint pr-[4px] pl-[8px]">
              <span className="flex items-center gap-2">
                <span className="h-[10px] w-[12px] border border-dashed border-teal" aria-hidden />
                <span className="font-ui-md text-[11px] font-medium text-ink">Region {pending.letter}</span>
                <span className="font-ui text-[10px] text-muted tabular-nums">{pending.note}</span>
              </span>
              <button
                type="button"
                onClick={() => p.onCenterRegion(pending.rect)}
                aria-label={`Center region ${pending.letter} in view`}
                className="flex size-[24px] items-center justify-center rounded hover:bg-white"
              >
                <img src={icons.crosshair} alt="" className="size-[14px]" />
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
