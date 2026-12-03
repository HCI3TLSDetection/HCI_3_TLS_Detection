import { icons, statusText, type Slide } from '../../../../TLS Results Explorer/src/data';

type IconProps = {
  size?: number;
  strokeWidth?: number;
  'aria-hidden'?: boolean;
};

function PanelLeftClose({ size = 17, strokeWidth = 1.6, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16m10-11-3 3 3 3" />
    </svg>
  );
}

function PanelLeftOpen({ size = 18, strokeWidth = 1.6, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16m5-11 3 3-3 3" />
    </svg>
  );
}

function X({ size = 13, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="m18 6-12 12M6 6l12 12" />
    </svg>
  );
}

interface SidebarProps {
  slides: Slide[];
  selectedId: string;
  query: string;
  onQuery: (q: string) => void;
  onSelect: (slide: Slide) => void;
  notice: string | null;
  onNotice: (id: string | null) => void;
  open: boolean;
  onToggle: () => void;
  onUnavailable: (message: string) => void;
}

function matches(slide: Slide, q: string) {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return [slide.file, slide.sample, slide.id].some((v) => v.toLowerCase().includes(s));
}

export function Sidebar(props: SidebarProps) {
  const { slides, selectedId, query, onQuery, onSelect, notice, onNotice, open, onToggle, onUnavailable } =
    props;
  const filtered = slides.filter((s) => matches(s, query));
  const readyCount = slides.filter((s) => s.status === 'ready').length;

  if (!open) {
    return (
      <aside
        className="sticky top-0 flex h-dvh w-[60px] shrink-0 flex-col items-center gap-3 border-r border-line bg-panel py-4"
        aria-label="Batch slides (collapsed)"
      >
        <button
          type="button"
          onClick={onToggle}
          className="flex size-9 items-center justify-center rounded-md text-teal hover:bg-mint"
          aria-label="Show slide list"
          title="Show slide list"
        >
          <PanelLeftOpen size={18} strokeWidth={1.6} aria-hidden />
        </button>
        <div className="h-px w-8 bg-line" />
        <ul className="flex flex-col gap-2">
          {slides.map((s) => {
            const ready = s.status === 'ready';
            const selected = s.id === selectedId;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() =>
                    ready ? onSelect(s) : onUnavailable(`${s.file}: ${statusText[s.status].explain}`)
                  }
                  aria-disabled={!ready}
                  aria-current={selected ? 'true' : undefined}
                  title={ready ? s.file : `${s.file} · ${statusText[s.status].label}`}
                  aria-label={ready ? `Open ${s.file}` : `${s.file}, ${statusText[s.status].label}, unavailable`}
                  className={`relative block size-10 overflow-hidden rounded border bg-white ${
                    selected ? 'border-teal ring-2 ring-teal/25' : 'border-line hover:border-line-strong'
                  } ${ready ? '' : 'cursor-not-allowed'}`}
                >
                  <img
                    src={s.thumb}
                    alt=""
                    className={`size-full object-cover ${ready ? '' : 'opacity-40 grayscale'}`}
                  />
                </button>
              </li>
            );
          })}
        </ul>
      </aside>
    );
  }

  return (
    <aside
      className="sticky top-0 flex h-dvh w-[320px] shrink-0 flex-col overflow-hidden border-r border-line bg-panel"
      aria-label="Batch slides"
    >
      <div className="flex items-start justify-between p-[24px] pb-[20px]">
        <div className="flex flex-col gap-[4px] leading-[1.5]">
          <p className="font-ui text-[23px] text-ink">TLS Workspace</p>
          <p className="font-ui text-[10px] text-muted">HUNTSMAN CANCER INSTITUTE</p>
        </div>
        <button
          type="button"
          onClick={onToggle}
          className="-mr-2 flex size-8 items-center justify-center rounded-md text-muted hover:bg-mint hover:text-teal"
          aria-label="Hide slide list"
          title="Hide slide list"
        >
          <PanelLeftClose size={17} strokeWidth={1.6} aria-hidden />
        </button>
      </div>

      <div className="flex flex-col gap-[14px] px-[24px] pb-[22px]">
        <button
          type="button"
          aria-disabled="true"
          onClick={() => onUnavailable('Back to batch is outside this results-only demo.')}
          title="Outside this results-only demo"
          className="flex w-fit items-center gap-[8px] rounded text-left"
        >
          <img src={icons.arrowLeft} alt="" className="size-[15px]" />
          <span className="font-ui text-[12px] text-muted">Back to batch</span>
        </button>
        <div className="flex flex-col gap-[3px] leading-[1.5]">
          <p className="font-ui-sb text-[16px] font-semibold text-ink">Lung TLS · Pilot A</p>
          <p className="font-ui text-[11px] text-muted">LUNG-TLS-26 · 6 source files</p>
        </div>
      </div>

      <div className="h-px w-full shrink-0 bg-line" />

      <div className="flex flex-col gap-[12px] p-[20px]">
        <div className="flex items-start justify-between text-[11px] leading-[1.5] text-muted">
          <p className="font-ui-sb font-semibold" id="batch-slides-heading">
            BATCH SLIDES
          </p>
          <p className="font-ui">
            {readyCount} of {slides.length} ready
          </p>
        </div>
        <label className="flex h-[40px] items-center gap-[8px] rounded-[6px] border border-line-strong bg-white px-[12px] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-teal">
          <img src={icons.search} alt="" className="size-[14px] shrink-0" />
          <span className="sr-only">Search slides by filename or sample</span>
          <input
            type="search"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder="Search slide or sample"
            className="min-w-0 flex-1 bg-transparent font-ui text-[12px] text-ink outline-none placeholder:text-muted"
          />
          {query && (
            <button
              type="button"
              onClick={() => onQuery('')}
              className="flex size-5 items-center justify-center rounded text-muted hover:text-ink"
              aria-label="Clear search"
            >
              <X size={13} aria-hidden />
            </button>
          )}
        </label>
      </div>

      <ul
        className="flex min-h-0 flex-1 flex-col gap-[8px] overflow-y-auto px-[12px] pb-2"
        aria-labelledby="batch-slides-heading"
      >
        {filtered.length === 0 && (
          <li className="rounded-[6px] border border-dashed border-line-strong bg-white/60 p-4 text-center">
            <p className="font-ui-sb text-[12px] font-semibold text-ink">No slides match “{query.trim()}”</p>
            <p className="mt-1 font-ui text-[11px] text-muted">Try a filename such as R002 or a sample identifier.</p>
            <button
              type="button"
              onClick={() => onQuery('')}
              className="mt-3 rounded-[6px] border border-line-strong bg-white px-3 py-1.5 font-ui-sb text-[11px] font-semibold text-teal hover:bg-mint"
            >
              Clear search
            </button>
          </li>
        )}
        {filtered.map((s) => (
          <SlideRow
            key={s.id}
            slide={s}
            selected={s.id === selectedId}
            noticeOpen={notice === s.id}
            onSelect={() => (s.status === 'ready' ? onSelect(s) : onNotice(notice === s.id ? null : s.id))}
          />
        ))}
      </ul>

      <div className="flex shrink-0 flex-col gap-[16px] p-[24px] pt-[16px]">
        <button
          type="button"
          aria-disabled="true"
          onClick={() => onUnavailable('The viewer guide and support pages are outside this demo.')}
          title="Outside this demo"
          className="flex w-fit items-center gap-[8px] rounded"
        >
          <img src={icons.help} alt="" className="size-[16px]" />
          <span className="font-ui text-[11px] text-ink">Viewer guide &amp; support</span>
        </button>
        <div className="h-px w-full bg-line" />
        <div className="flex items-center gap-[9px]">
          <div className="flex size-[30px] items-center justify-center rounded-[5px] bg-line">
            <span className="font-ui text-[10px] text-ink">UT</span>
          </div>
          <div className="flex flex-col gap-px text-[11px] leading-[1.5]">
            <p className="font-ui-sb font-semibold text-ink">University of Utah</p>
            <p className="font-ui text-muted">Research workspace</p>
          </div>
        </div>
      </div>
    </aside>
  );
}

function SlideRow({
  slide,
  selected,
  noticeOpen,
  onSelect,
}: {
  slide: Slide;
  selected: boolean;
  noticeOpen: boolean;
  onSelect: () => void;
}) {
  const ready = slide.status === 'ready';
  const st = ready ? null : statusText[slide.status];
  const noticeId = `slide-notice-${slide.id}`;
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? 'true' : undefined}
        aria-disabled={!ready}
        aria-expanded={ready ? undefined : noticeOpen}
        aria-describedby={!ready && noticeOpen ? noticeId : undefined}
        aria-label={
          ready
            ? `${slide.file}, ${slide.sample}, ${slide.annotations.length} TLS candidates, ready${selected ? ', currently open' : ''}`
            : `${slide.file}, ${slide.sample}, ${st!.label}, unavailable in this demo`
        }
        className={`group flex w-full flex-col gap-[10px] rounded-[6px] border p-[12px] text-left transition-colors ${
          selected
            ? 'border-line-strong bg-white shadow-[inset_3px_0_0_var(--color-teal)]'
            : ready
              ? 'border-line bg-white hover:border-line-strong hover:bg-[#fbfdfc]'
              : 'cursor-not-allowed border-line bg-white/70 hover:bg-white'
        }`}
      >
        <span className="flex w-full items-center gap-[9px]">
          <span
            className={`flex h-[50px] w-[56px] shrink-0 items-center justify-center overflow-hidden rounded-[4px] border bg-white ${
              selected ? 'border-line-strong' : 'border-line'
            }`}
          >
            <img
              src={slide.thumb}
              alt=""
              className={`h-[48px] w-[56px] object-cover ${ready ? '' : 'opacity-35 grayscale'}`}
            />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-[2px] leading-[1.5]">
            <span
              className={`truncate text-[12px] ${ready ? 'text-ink' : 'text-muted'} ${
                selected ? 'font-ui-sb font-semibold' : 'font-ui-md font-medium'
              }`}
            >
              {slide.file}
            </span>
            <span className="font-ui text-[11px] text-muted">
              {slide.sample} · {slide.size}
            </span>
          </span>
        </span>
        {ready ? (
          <span className="flex w-full items-start justify-between">
            <span className="flex items-center gap-[6px] rounded-[4px] bg-mint px-[8px] py-[4px]">
              <img src={icons.dotTeal} alt="" className="size-[4px]" />
              <span className="font-ui-sb text-[11px] font-semibold leading-[1.5] text-teal">
                {slide.annotations.length} TLS candidates
              </span>
            </span>
            <span className="font-ui text-[11px] leading-[1.5] text-muted">
              {selected ? 'Open' : 'Ready'}
            </span>
          </span>
        ) : (
          <span className="flex items-center gap-[6px]">
            <img
              src={slide.status === 'attention' ? icons.dotAmber : icons.dotGray}
              alt=""
              className="size-[4px]"
            />
            <span
              className={`font-ui-md text-[11px] font-medium leading-[1.5] ${
                slide.status === 'attention' ? 'text-amber' : 'text-muted'
              }`}
            >
              {st!.label}
            </span>
            <span className="font-ui text-[10px] text-muted opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
              · Not available
            </span>
          </span>
        )}
      </button>
      {!ready && noticeOpen && (
        <p
          id={noticeId}
          role="status"
          className="mx-1 mt-1 rounded-b-[6px] border border-t-0 border-line bg-panel px-3 py-2 font-ui text-[11px] leading-[1.45] text-muted"
        >
          {st!.explain}
        </p>
      )}
    </li>
  );
}
