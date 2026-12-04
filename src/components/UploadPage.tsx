import { useRef, useState, type DragEvent } from 'react';
import { ArrowLeft, CloudUpload, FileArchive, FileImage, X } from 'lucide-react';

const acceptedExtensions = ['.svs', '.ndpi', '.tif', '.tiff', '.mrxs', '.scn', '.vsi', '.zip'];
const accept = acceptedExtensions.join(',');

interface SelectedFile {
  id: number;
  file: File;
}

function formatSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function UploadPage({ onBack }: { onBack: () => void }) {
  const [files, setFiles] = useState<SelectedFile[]>([]);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(0);
  const dragDepth = useRef(0);

  const addFiles = (incoming: File[]) => {
    const supported: File[] = [];
    const rejected: string[] = [];

    setStatus(null);
    for (const file of incoming) {
      const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
      if (!acceptedExtensions.includes(extension)) rejected.push(`${file.name}: unsupported file type`);
      else if (file.size === 0) rejected.push(`${file.name}: file is empty`);
      else supported.push(file);
    }

    if (supported.length) {
      setFiles((current) => [
        ...current,
        ...supported.map((file) => ({ id: nextId.current++, file })),
      ]);
    }
    setError(rejected.length ? rejected.join('. ') : null);
  };

  const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer.types).includes('Files');
  const totalSize = files.reduce((total, item) => total + item.file.size, 0);

  return (
    <div className="flex min-h-dvh flex-col bg-page">
      <header className="flex h-[64px] shrink-0 items-center justify-between gap-4 border-b border-line bg-white px-5 md:px-[40px]">
        <div className="flex items-center gap-[10px]">
          <CloudUpload size={19} strokeWidth={1.7} className="text-teal" aria-hidden />
          <span className="font-ui-sb text-[14px] font-semibold text-ink">Slide uploads</span>
        </div>
        <div className="flex items-center gap-4">
          <p className="hidden font-ui text-[11px] text-muted sm:block">For research use only</p>
          <button
            type="button"
            onClick={onBack}
            className="flex h-[36px] items-center gap-2 rounded-[6px] border border-line-strong bg-white px-3 font-ui-sb text-[12px] font-semibold text-teal hover:bg-mint"
          >
            <ArrowLeft size={15} aria-hidden />
            Back to results
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1120px] flex-col gap-6 px-5 py-8 md:px-10 md:py-10">
        <div className="flex flex-col gap-2">
          <nav aria-label="Breadcrumb" className="font-ui text-[11px] text-muted">
            <span>Uploads</span>
            <span className="px-2" aria-hidden>/</span>
            <span className="text-teal" aria-current="page">New upload</span>
          </nav>
          <h1 className="font-ui-sb text-[28px] font-semibold leading-tight text-ink md:text-[30px]">
            Upload research slides
          </h1>
          <p className="max-w-[680px] font-ui text-[13px] leading-relaxed text-muted">
            Add whole-slide images or a ZIP archive. You can select multiple slide files at once.
          </p>
        </div>

        <section
          onDragEnter={(event) => {
            if (!hasFiles(event)) return;
            event.preventDefault();
            dragDepth.current += 1;
            setDragging(true);
          }}
          onDragOver={(event) => {
            if (!hasFiles(event)) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'copy';
          }}
          onDragLeave={() => {
            dragDepth.current = Math.max(0, dragDepth.current - 1);
            if (dragDepth.current === 0) setDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            dragDepth.current = 0;
            setDragging(false);
            addFiles(Array.from(event.dataTransfer.files));
          }}
          className={`flex min-h-[360px] flex-col items-center justify-center gap-5 rounded-[12px] border border-dashed px-5 py-10 text-center transition-colors md:min-h-[420px] ${
            dragging ? 'border-teal bg-[#f0f8f5]' : 'border-line-strong bg-white'
          }`}
        >
          <div className="flex size-[68px] items-center justify-center rounded-[16px] bg-mint text-teal">
            <CloudUpload size={32} strokeWidth={1.5} aria-hidden />
          </div>
          <div className="flex flex-col gap-2">
            <h2 className="font-ui-sb text-[22px] font-semibold leading-tight text-ink">
              {dragging ? 'Drop your files to add them' : 'Drop your slide images here'}
            </h2>
            <p className="font-ui text-[14px] text-muted">Or choose files from your computer.</p>
          </div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex h-[42px] items-center justify-center gap-2 rounded-[6px] bg-teal px-5 font-ui-sb text-[13px] font-semibold text-white transition-colors hover:bg-teal-dark"
          >
            <CloudUpload size={17} aria-hidden />
            Choose files
          </button>
          <input
            ref={inputRef}
            type="file"
            hidden
            multiple
            accept={accept}
            onChange={(event) => {
              addFiles(Array.from(event.target.files ?? []));
              event.target.value = '';
            }}
          />
          <p className="font-ui text-[11px] leading-relaxed text-muted">
            Supported formats: SVS, NDPI, TIF/TIFF, MRXS, SCN, VSI, ZIP
          </p>
        </section>

        <div className="flex flex-col gap-4 rounded-[8px] border border-line bg-white p-4 md:flex-row md:items-center md:justify-between md:px-5">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-mint text-teal">
              <FileImage size={16} aria-hidden />
            </span>
            <div>
              <p className="font-ui-sb text-[12px] font-semibold text-ink">Before you upload</p>
              <p className="mt-1 max-w-[650px] font-ui text-[11px] leading-relaxed text-muted">
                Upload processing is not connected in this demo. Files remain on this device and are not sent to a server.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={files.length === 0}
            onClick={() => {
              setStatus('Demo only: no files were sent or stored.');
            }}
            className="h-[40px] shrink-0 rounded-[6px] bg-teal px-4 font-ui-sb text-[12px] font-semibold text-white hover:bg-teal-dark disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-teal"
          >
            Start demo upload
          </button>
        </div>

        {error && (
          <p role="alert" className="rounded-[6px] border border-[#e6c9a0] bg-[#fffaf2] px-4 py-3 font-ui text-[12px] text-amber">
            {error}
          </p>
        )}
        {status && (
          <p role="status" className="rounded-[6px] border border-line-strong bg-mint px-4 py-3 font-ui text-[12px] text-teal">
            {status}
          </p>
        )}

        {files.length > 0 && (
          <section aria-labelledby="selected-files-heading" className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 id="selected-files-heading" className="font-ui-sb text-[15px] font-semibold text-ink">
                  Selected files
                </h2>
                <p className="font-ui text-[11px] text-muted">
                  {files.length} {files.length === 1 ? 'file' : 'files'} · {formatSize(totalSize)} total
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFiles([]);
                  setStatus(null);
                }}
                className="font-ui-sb text-[11px] font-semibold text-teal hover:underline"
              >
                Clear all
              </button>
            </div>
            <ul className="flex flex-col gap-2">
              {files.map(({ id, file }) => {
                const isZip = file.name.toLowerCase().endsWith('.zip');
                const FileIcon = isZip ? FileArchive : FileImage;
                return (
                  <li
                    key={id}
                    className="flex min-w-0 items-center gap-3 rounded-[6px] border border-line bg-white px-3 py-3"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-[5px] bg-panel text-teal">
                      <FileIcon size={18} aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-ui-sb text-[12px] font-semibold text-ink">{file.name}</span>
                      <span className="font-ui text-[10px] text-muted">{formatSize(file.size)}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setFiles((current) => current.filter((item) => item.id !== id));
                        setStatus(null);
                      }}
                      aria-label={`Remove ${file.name}`}
                      className="flex size-8 shrink-0 items-center justify-center rounded-[5px] text-muted hover:bg-panel hover:text-ink"
                    >
                      <X size={16} aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
