import { useRef, useState, type DragEvent, type FormEvent } from 'react';
import { FileUp, Loader2, X } from 'lucide-react';
import { inspectPdfBytes, type InspectedPdfMetadata } from '../../lib/pdfMetadata';
import { uploadBookWithProgress, type BookWithProgress } from '../../lib/libraryApi';
import { MAX_FILE_SIZE_BYTES, formatBytes, validatePdfForUpload } from '../../lib/storageLimits';

interface UploadBookModalProps {
  userId: string;
  currentUsedBytes: number;
  onClose: () => void;
  onUploaded: (book: BookWithProgress) => void;
}

interface PreparedPdf {
  file: File;
  bytes: ArrayBuffer;
  meta: InspectedPdfMetadata;
}

export function UploadBookModal({
  userId,
  currentUsedBytes,
  onClose,
  onUploaded,
}: UploadBookModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [prepared, setPrepared] = useState<PreparedPdf | null>(null);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');

  async function processFile(file: File) {
    setError(null);
    setPrepared(null);

    const validation = validatePdfForUpload(file, currentUsedBytes);
    if (!validation.valid) {
      setError(validation.error);
      return;
    }

    setInspecting(true);
    try {
      const bytes = await file.arrayBuffer();
      const meta = await inspectPdfBytes(bytes, file.name);
      setPrepared({ file, bytes, meta });
      setTitle(meta.title);
      setAuthor(meta.author);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to inspect this PDF file.');
    } finally {
      setInspecting(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    if (inspecting || uploading) return;
    const dropped = event.dataTransfer.files[0];
    if (dropped) {
      void processFile(dropped);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!prepared || uploading) return;

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Please enter a title for this book.');
      return;
    }

    setError(null);
    setUploading(true);
    setProgress(0);

    try {
      const created = await uploadBookWithProgress({
        userId,
        file: prepared.file,
        bytes: prepared.bytes,
        title: trimmedTitle,
        author: author.trim(),
        totalPages: prepared.meta.totalPages,
        coverDataUrl: prepared.meta.coverDataUrl,
        currentUsedBytes,
        onProgress: setProgress,
      });
      onUploaded(created);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-book-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 id="upload-book-title" className="text-lg font-semibold">
            Upload PDF book
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={uploading}
            aria-label="Close upload dialog"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {!prepared ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition ${
                dragActive
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
              }`}
            >
              {inspecting ? (
                <>
                  <Loader2
                    className="h-8 w-8 animate-spin text-[var(--accent-primary)]"
                    aria-hidden="true"
                  />
                  <p className="mt-3 text-sm font-medium">Reading PDF details and cover...</p>
                </>
              ) : (
                <>
                  <FileUp className="h-8 w-8 text-[var(--accent-primary)]" aria-hidden="true" />
                  <p className="mt-3 text-sm font-medium">
                    Drop a PDF here or choose a file
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Max {formatBytes(MAX_FILE_SIZE_BYTES)} per file. Password-protected or
                    corrupted PDFs are rejected before upload.
                  </p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-4 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-white transition hover:opacity-95"
                  >
                    Choose PDF file
                  </button>
                </>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  const selected = e.target.files?.[0];
                  if (selected) {
                    void processFile(selected);
                  }
                }}
              />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
                {prepared.meta.coverDataUrl ? (
                  <img
                    src={prepared.meta.coverDataUrl}
                    alt="Page 1 cover preview"
                    className="h-24 w-18 shrink-0 rounded-md border border-[var(--border-subtle)] object-cover"
                  />
                ) : (
                  <div className="flex h-24 w-18 shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] text-[var(--text-secondary)]">
                    No cover
                  </div>
                )}

                <div className="min-w-0 flex-1 text-xs text-[var(--text-secondary)]">
                  <p className="truncate font-medium text-[var(--text-primary)]">
                    {prepared.file.name}
                  </p>
                  <p className="mt-1">{prepared.meta.totalPages} pages</p>
                  <p>{formatBytes(prepared.file.size)}</p>
                  {!uploading && (
                    <button
                      type="button"
                      onClick={() => {
                        setPrepared(null);
                        setError(null);
                      }}
                      className="mt-2 text-xs font-medium text-[var(--accent-primary)] hover:underline"
                    >
                      Choose a different file
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="upload-book-title-input" className="block text-sm font-medium">
                  Title
                </label>
                <input
                  id="upload-book-title-input"
                  type="text"
                  required
                  disabled={uploading}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm outline-none focus:border-[var(--accent-primary)] disabled:opacity-60"
                />
              </div>

              <div>
                <label htmlFor="upload-book-author-input" className="block text-sm font-medium">
                  Author
                </label>
                <input
                  id="upload-book-author-input"
                  type="text"
                  disabled={uploading}
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="Optional"
                  className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm outline-none focus:border-[var(--accent-primary)] disabled:opacity-60"
                />
              </div>

              {uploading && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                    <span>Uploading to private storage...</span>
                    <span>{progress}%</span>
                  </div>
                  <div
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={progress}
                    className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]"
                  >
                    <div
                      className="h-full rounded-full bg-[var(--accent-primary)] transition-all"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-sm text-[var(--danger-text)]"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={uploading}
              className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!prepared || uploading}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white transition hover:opacity-95 disabled:opacity-50"
            >
              {uploading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{uploading ? 'Uploading...' : 'Upload book'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
