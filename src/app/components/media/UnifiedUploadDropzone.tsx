import { useEffect, useRef, useState } from "react";
import JSZip from "jszip";
import { AlertCircle, CheckCircle2, FileImage, Loader2, RotateCcw, UploadCloud, X } from "lucide-react";
import type { MediaAsset, MediaType } from "../../media/mediaTypes";
import { DEFAULT_MEDIA_ASSET } from "../../media/mediaTypes";

interface UnifiedUploadDropzoneProps {
  /** Upload one new file. Resolve when it is stored; throw with a readable message on failure. */
  onUpload: (file: File, draft: MediaAsset) => Promise<void>;
  /** Replace the file of the selected item. Omit when nothing is selected. */
  onReplace?: (file: File, draft: MediaAsset) => Promise<void>;
  describeError: (error: unknown) => string;
  disabled?: boolean;
}

type ItemStatus = "queued" | "uploading" | "done" | "error";

interface QueueItem {
  key: string;
  file: File;
  previewUrl: string;
  mediaType: MediaType;
  status: ItemStatus;
  error?: string;
}

// Keep in step with the bucket limits in the Supabase SQL (file_size_limit / allowed_mime_types).
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];
const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];
const EXTENSION_TYPES: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", avif: "image/avif",
  mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", mov: "video/quicktime",
};
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const MAX_FILES_PER_BATCH = 30;
const PARALLEL_UPLOADS = 2;
const ACCEPT = [...IMAGE_TYPES, ...VIDEO_TYPES, ".zip"].join(",");

const formatMb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** Fill in a MIME type from the extension when the browser leaves it blank (common for files from ZIPs). */
function normaliseFile(file: File): File {
  if (file.type) return file;
  const type = EXTENSION_TYPES[file.name.split(".").pop()?.toLowerCase() ?? ""];
  return type ? new File([file], file.name, { type }) : file;
}

function validate(file: File): string | null {
  if (/\.(heic|heif)$/i.test(file.name) || /hei[cf]/i.test(file.type)) {
    return "HEIC photos aren't supported. Export as JPEG, or on iPhone set Settings > Camera > Formats > Most Compatible.";
  }
  const isImage = IMAGE_TYPES.includes(file.type);
  const isVideo = VIDEO_TYPES.includes(file.type);
  if (!isImage && !isVideo) return "Unsupported file type. Use JPG, PNG, WebP, GIF, AVIF, MP4, WebM or MOV.";
  const limit = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (file.size > limit) return `Too large (${formatMb(file.size)}). ${isVideo ? "Videos" : "Images"} must be under ${formatMb(limit)}.`;
  if (file.size === 0) return "This file is empty.";
  return null;
}

function getDimensions(url: string, type: MediaType): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const timeout = window.setTimeout(() => resolve({ width: 0, height: 0 }), 8000);
    const done = (width: number, height: number) => { window.clearTimeout(timeout); resolve({ width, height }); };
    if (type === "image") {
      const image = new Image();
      image.onload = () => done(image.naturalWidth, image.naturalHeight);
      image.onerror = () => done(0, 0);
      image.src = url;
      return;
    }
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => done(video.videoWidth, video.videoHeight);
    video.onerror = () => done(0, 0);
    video.src = url;
  });
}

function titleFromName(name: string) {
  return name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

async function buildDraft(item: QueueItem): Promise<MediaAsset> {
  const dimensions = await getDimensions(item.previewUrl, item.mediaType);
  const title = titleFromName(item.file.name);
  return {
    id: item.key,
    url: item.previewUrl,
    mediaType: item.mediaType,
    title,
    altText: title,
    nativeWidth: dimensions.width,
    nativeHeight: dimensions.height,
    ...DEFAULT_MEDIA_ASSET,
    sourceName: item.file.name,
    createdAt: new Date().toISOString(),
  };
}

async function expandZips(files: File[]): Promise<{ files: File[]; problems: string[] }> {
  const out: File[] = [];
  const problems: string[] = [];
  for (const file of files) {
    if (!file.name.toLowerCase().endsWith(".zip")) { out.push(file); continue; }
    try {
      const zip = await JSZip.loadAsync(file);
      for (const entry of Object.values(zip.files)) {
        const name = entry.name.split("/").pop() || "";
        if (entry.dir || name.startsWith(".") || entry.name.includes("__MACOSX")) continue;
        if (!/\.(jpe?g|png|gif|webp|avif|mp4|webm|mov|m4v)$/i.test(name)) continue;
        out.push(new File([await entry.async("blob")], name));
      }
    } catch {
      problems.push(`${file.name}: couldn't open this ZIP file.`);
    }
  }
  return { files: out, problems };
}

function makeItem(file: File): QueueItem {
  return {
    key: crypto.randomUUID(),
    file,
    previewUrl: URL.createObjectURL(file),
    mediaType: file.type.startsWith("video/") ? "video" : "image",
    status: "queued",
  };
}

export function UnifiedUploadDropzone({ onUpload, onReplace, describeError, disabled = false }: UnifiedUploadDropzoneProps) {
  const addInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [isDragging, setIsDragging] = useState(false);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const [replaceState, setReplaceState] = useState<{ status: "idle" | "working" | "done" | "error"; message?: string }>({ status: "idle" });
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const running = useRef(0);
  const onUploadRef = useRef(onUpload);
  onUploadRef.current = onUpload;

  // Free preview memory when the component goes away.
  useEffect(() => () => queueRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl)), []);

  const patchItem = (key: string, patch: Partial<QueueItem>) =>
    setQueue((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));

  // Simple worker pool: whenever the queue changes, start queued items up to the parallel limit.
  useEffect(() => {
    const startable = queue.filter((item) => item.status === "queued").slice(0, Math.max(0, PARALLEL_UPLOADS - running.current));
    for (const item of startable) {
      running.current += 1;
      patchItem(item.key, { status: "uploading", error: undefined });
      void (async () => {
        try {
          await onUploadRef.current(item.file, await buildDraft(item));
          patchItem(item.key, { status: "done" });
        } catch (error) {
          patchItem(item.key, { status: "error", error: describeError(error) });
        } finally {
          running.current -= 1;
          setQueue((current) => [...current]); // nudge the pool to pick up the next file
        }
      })();
    }
  }, [queue, describeError]);

  const addFiles = async (incoming: File[]) => {
    if (!incoming.length || disabled) return;
    const { files, problems } = await expandZips(incoming);
    const accepted: QueueItem[] = [];
    const errors = [...problems];
    for (const raw of files) {
      const file = normaliseFile(raw);
      const problem = validate(file);
      if (problem) errors.push(`${file.name}: ${problem}`);
      else accepted.push(makeItem(file));
    }
    if (accepted.length > MAX_FILES_PER_BATCH) {
      errors.push(`Only the first ${MAX_FILES_PER_BATCH} files were added. Upload the rest in another batch.`);
      accepted.splice(MAX_FILES_PER_BATCH).forEach((item) => URL.revokeObjectURL(item.previewUrl));
    }
    setRejected(errors);
    setQueue((current) => [...current, ...accepted]);
  };

  const replaceFile = async (raw: File) => {
    if (!onReplace) return;
    const file = normaliseFile(raw);
    const problem = validate(file);
    if (problem) { setReplaceState({ status: "error", message: problem }); return; }
    const item = makeItem(file);
    setReplaceState({ status: "working" });
    try {
      await onReplace(file, await buildDraft(item));
      setReplaceState({ status: "done", message: "File replaced." });
    } catch (error) {
      setReplaceState({ status: "error", message: describeError(error) });
    } finally {
      URL.revokeObjectURL(item.previewUrl);
    }
  };

  const retry = (key?: string) =>
    setQueue((current) => current.map((item) => (item.status === "error" && (!key || item.key === key) ? { ...item, status: "queued", error: undefined } : item)));

  const removeItem = (key: string) =>
    setQueue((current) => current.filter((item) => {
      if (item.key !== key) return true;
      URL.revokeObjectURL(item.previewUrl);
      return false;
    }));

  const clearFinished = () =>
    setQueue((current) => current.filter((item) => {
      if (item.status !== "done") return true;
      URL.revokeObjectURL(item.previewUrl);
      return false;
    }));

  const counts = {
    done: queue.filter((item) => item.status === "done").length,
    failed: queue.filter((item) => item.status === "error").length,
    active: queue.filter((item) => item.status === "queued" || item.status === "uploading").length,
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          aria-disabled={disabled}
          aria-label="Add images or videos"
          onClick={() => !disabled && addInputRef.current?.click()}
          onKeyDown={(event) => { if (!disabled && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); addInputRef.current?.click(); } }}
          onDragEnter={(event) => { event.preventDefault(); dragDepth.current += 1; setIsDragging(true); }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={() => { dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setIsDragging(false); }}
          onDrop={(event) => { event.preventDefault(); dragDepth.current = 0; setIsDragging(false); void addFiles(Array.from(event.dataTransfer.files)); }}
          className={`flex min-h-40 w-full cursor-pointer select-none flex-col items-center justify-center rounded-3xl border-2 border-dashed px-6 py-8 text-center outline-none transition focus-visible:ring-4 focus-visible:ring-[#b9d5ca] ${disabled ? "cursor-not-allowed opacity-50" : ""} ${isDragging ? "border-[#20593a] bg-[#eaf3f1]" : "border-[#cbded9] bg-[#fbfdfc] hover:border-[#7da79e] hover:bg-[#f5faf8]"}`}
        >
          <input ref={addInputRef} type="file" accept={ACCEPT} multiple className="hidden" onChange={(event) => { void addFiles(Array.from(event.target.files || [])); event.currentTarget.value = ""; }} />
          <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#eaf3f1] text-[#20593a]"><UploadCloud className="h-6 w-6" /></span>
          <strong className="text-base text-[#072d2d]">{isDragging ? "Drop to upload" : "Tap to choose photos or videos"}</strong>
          <span className="mt-1 text-xs text-[#607975]">or drag files here. Several at once, or a ZIP.</span>
          <span className="mt-2 text-[11px] text-[#7a918d]">JPG, PNG, WebP, GIF, AVIF up to {formatMb(MAX_IMAGE_BYTES)}. MP4, WebM, MOV up to {formatMb(MAX_VIDEO_BYTES)}.</span>
        </div>
        <button
          type="button"
          disabled={!onReplace || disabled || replaceState.status === "working"}
          onClick={() => replaceInputRef.current?.click()}
          className="flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-3xl border-2 border-[#20593a] bg-[#f1f8f5] px-5 py-4 text-center text-sm font-semibold text-[#20593a] transition hover:bg-[#e5f2ec] disabled:cursor-not-allowed disabled:border-[#cbded9] disabled:text-[#9cb3ae] disabled:hover:bg-[#f1f8f5]"
        >
          <input ref={replaceInputRef} type="file" accept={[...IMAGE_TYPES, ...VIDEO_TYPES].join(",")} className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void replaceFile(file); event.currentTarget.value = ""; }} />
          {replaceState.status === "working" ? <Loader2 className="h-6 w-6 animate-spin" /> : <FileImage className="h-6 w-6" />}
          <span>{replaceState.status === "working" ? "Replacing..." : "Replace selected item"}</span>
          <span className="text-xs font-normal text-[#607975]">{onReplace ? "Swaps the file, keeps title, order and framing" : "Select an item in the library first"}</span>
        </button>
      </div>

      {replaceState.status === "error" || replaceState.status === "done" ? (
        <p role="status" className={`rounded-xl px-4 py-3 text-sm font-semibold ${replaceState.status === "error" ? "bg-[#fff1f0] text-[#b42318]" : "bg-[#eaf3f1] text-[#20593a]"}`}>{replaceState.message}</p>
      ) : null}

      {rejected.length ? (
        <div role="alert" className="rounded-xl bg-[#fff1f0] px-4 py-3 text-sm text-[#b42318]">
          <div className="flex items-start justify-between gap-3">
            <p className="font-semibold">{rejected.length === 1 ? "1 file was skipped" : `${rejected.length} files were skipped`}</p>
            <button type="button" onClick={() => setRejected([])} className="-m-1 p-1" aria-label="Dismiss"><X className="h-4 w-4" /></button>
          </div>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">{rejected.map((line) => <li key={line} className="break-words">{line}</li>)}</ul>
        </div>
      ) : null}

      {queue.length ? (
        <div className="rounded-2xl border border-[#dce8e5] p-3 sm:p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-[#072d2d]" aria-live="polite">
              {counts.active ? `Uploading... ${counts.done} of ${queue.length} done` : `${counts.done} of ${queue.length} uploaded`}
              {counts.failed ? <span className="text-[#b42318]"> · {counts.failed} failed</span> : null}
            </p>
            <div className="flex gap-2">
              {counts.failed ? <button type="button" onClick={() => retry()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#20593a] px-3 py-2 text-xs font-bold text-white"><RotateCcw className="h-3.5 w-3.5" /> Retry failed</button> : null}
              {counts.done ? <button type="button" onClick={clearFinished} className="rounded-lg px-3 py-2 text-xs font-bold text-[#35514e] ring-1 ring-[#dce8e5] hover:bg-[#eaf3f1]">Clear finished</button> : null}
            </div>
          </div>
          <div className="mb-3 h-2 overflow-hidden rounded-full bg-[#e5efed]">
            <div className="h-full rounded-full bg-[#20593a] transition-all" style={{ width: `${Math.round(((counts.done + counts.failed) / queue.length) * 100)}%` }} />
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {queue.map((item) => (
              <li key={item.key} className="overflow-hidden rounded-xl border border-[#e5efed] bg-white">
                <div className="relative aspect-square bg-[#eaf3f1]">
                  {item.mediaType === "video"
                    ? <video src={item.previewUrl} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                    : <img src={item.previewUrl} alt="" className="h-full w-full object-cover" />}
                  <span className="absolute inset-0 flex items-center justify-center">
                    {item.status === "uploading" ? <span className="rounded-full bg-black/55 p-2 text-white"><Loader2 className="h-6 w-6 animate-spin" /></span> : null}
                    {item.status === "done" ? <span className="rounded-full bg-[#20593a] p-1.5 text-white"><CheckCircle2 className="h-6 w-6" /></span> : null}
                    {item.status === "error" ? <span className="rounded-full bg-[#b42318] p-1.5 text-white"><AlertCircle className="h-6 w-6" /></span> : null}
                  </span>
                  {item.status !== "uploading" ? (
                    <button type="button" onClick={() => removeItem(item.key)} className="absolute right-1.5 top-1.5 rounded-full bg-black/60 p-1.5 text-white" aria-label={`Remove ${item.file.name} from list`}><X className="h-3.5 w-3.5" /></button>
                  ) : null}
                </div>
                <div className="space-y-1 p-2">
                  <p className="truncate text-xs font-semibold text-[#072d2d]" title={item.file.name}>{item.file.name}</p>
                  <p className="text-[11px] text-[#607975]">
                    {item.status === "queued" ? "Waiting..." : item.status === "uploading" ? "Uploading..." : item.status === "done" ? "Uploaded" : "Failed"} · {formatMb(item.file.size)}
                  </p>
                  {item.status === "error" ? (
                    <>
                      <p className="break-words text-[11px] leading-snug text-[#b42318]">{item.error}</p>
                      <button type="button" onClick={() => retry(item.key)} className="mt-1 inline-flex w-full items-center justify-center gap-1 rounded-lg bg-[#fff1f0] py-2 text-xs font-bold text-[#b42318]"><RotateCcw className="h-3.5 w-3.5" /> Retry</button>
                    </>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
