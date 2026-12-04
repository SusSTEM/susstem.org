import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Bold, ExternalLink, Heading2, Heading3, ImagePlus, Italic, Link2, List, ListOrdered, Newspaper, Plus, Quote, Trash2 } from "lucide-react";
import { RichText } from "./RichText";
import {
  deleteNewsletter,
  fetchAllNewsletters,
  removeCover,
  saveNewsletter,
  uploadNewsletterCover,
  type Newsletter,
  type NewsletterStatus,
} from "./newsletterRepository";

interface NewsletterAdminProps {
  /** False until we know the signed-in user is an admin. */
  canEdit: boolean;
  onViewOnSite?: (slug: string) => void;
}

interface Draft {
  id?: string;
  slug?: string;
  title: string;
  excerpt: string;
  body: string;
  publishedDate: string;
  status: NewsletterStatus;
  coverImageId: string | null;
  cover: Newsletter["cover"];
}

const card = "rounded-2xl border border-[#dce8e5] bg-white p-5 shadow-sm sm:p-6";
const label = "block text-sm font-semibold text-[#072d2d]";
const field = "mt-2 w-full rounded-xl border border-[#dce8e5] bg-white px-4 py-3 text-base font-normal text-[#072d2d] focus:border-[#20593a] focus:outline-none focus:ring-2 focus:ring-[#20593a]/20";

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function toDateKey(iso: string | null) {
  if (!iso) return todayKey();
  const date = new Date(iso);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatDate(iso: string | null) {
  return iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";
}

function emptyDraft(): Draft {
  return { title: "", excerpt: "", body: "", publishedDate: todayKey(), status: "draft", coverImageId: null, cover: null };
}

function toDraft(newsletter: Newsletter): Draft {
  return {
    id: newsletter.id,
    slug: newsletter.slug,
    title: newsletter.title,
    excerpt: newsletter.excerpt,
    body: newsletter.body,
    publishedDate: toDateKey(newsletter.publishedAt),
    status: newsletter.status,
    coverImageId: newsletter.coverImageId,
    cover: newsletter.cover,
  };
}

function describeError(error: unknown) {
  if (error instanceof Error && error.message) return error.message;
  if (error && typeof error === "object" && "message" in error) return String((error as { message: unknown }).message);
  return "Something went wrong. Please try again.";
}

export function NewsletterAdmin({ canEdit, onViewOnSite }: NewsletterAdminProps) {
  const [items, setItems] = useState<Newsletter[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState("");
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [confirm, setConfirm] = useState<"delete" | "leave" | null>(null);
  const [previewOnly, setPreviewOnly] = useState(false);
  // Covers uploaded in this editing session that no saved issue points at yet.
  const unsavedCovers = useRef<Array<{ id: string; cover: NonNullable<Newsletter["cover"]> }>>([]);
  // Covers that were replaced or removed; deleted once the issue is saved.
  const replacedCovers = useRef<Array<{ id: string; cover: Newsletter["cover"] }>>([]);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const load = () => {
    setLoadError("");
    fetchAllNewsletters().then(setItems).catch((error) => {
      console.error("Unable to load newsletters:", error);
      setLoadError("Couldn't load newsletters. Check your connection and reload.");
    });
  };

  useEffect(() => {
    if (canEdit) load();
  }, [canEdit]);

  const snapshot = (value: Draft | null) => (value ? JSON.stringify([value.title, value.excerpt, value.body, value.publishedDate, value.coverImageId]) : "");
  const dirty = draft !== null && snapshot(draft) !== savedSnapshot;

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const update = (changes: Partial<Draft>) => setDraft((current) => (current ? { ...current, ...changes } : current));

  const openEditor = (next: Draft) => {
    unsavedCovers.current = [];
    replacedCovers.current = [];
    setDraft(next);
    setSavedSnapshot(snapshot(next));
    setMessage(null);
    setConfirm(null);
    setPreviewOnly(false);
  };

  const discardUnsavedCovers = async () => {
    const covers = unsavedCovers.current;
    unsavedCovers.current = [];
    await Promise.all(covers.map((entry) => removeCover(entry.id, entry.cover)));
  };

  const closeEditor = async () => {
    await discardUnsavedCovers();
    replacedCovers.current = [];
    setDraft(null);
    setConfirm(null);
    setMessage(null);
  };

  const requestClose = () => {
    if (dirty && confirm !== "leave") {
      setConfirm("leave");
      return;
    }
    void closeEditor();
  };

  const save = async (status: NewsletterStatus) => {
    if (!draft) return;
    if (!draft.title.trim()) {
      setMessage({ kind: "error", text: "Add a title first." });
      return;
    }
    if (status === "published" && !draft.body.trim()) {
      setMessage({ kind: "error", text: "Write some text before publishing." });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const saved = await saveNewsletter({
        id: draft.id,
        title: draft.title,
        excerpt: draft.excerpt,
        body: draft.body,
        status,
        publishedDate: draft.publishedDate,
        coverImageId: draft.coverImageId,
      });
      // Now that the issue points at its final cover, clean up the ones it no longer uses.
      const stale = replacedCovers.current.filter((entry) => entry.id !== saved.coverImageId);
      replacedCovers.current = [];
      unsavedCovers.current = unsavedCovers.current.filter((entry) => entry.id !== saved.coverImageId);
      await Promise.all(stale.map((entry) => removeCover(entry.id, entry.cover)));
      await discardUnsavedCovers();

      const next = toDraft(saved);
      setDraft(next);
      setSavedSnapshot(snapshot(next));
      setConfirm(null);
      setMessage({ kind: "ok", text: status === "published" ? "Published. It's live on the Insider Updates page." : "Saved as a draft. Visitors can't see it yet." });
      load();
    } catch (error) {
      console.error("Unable to save newsletter:", error);
      setMessage({ kind: "error", text: describeError(error) });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!draft?.id) return;
    const target = items?.find((item) => item.id === draft.id);
    if (!target) return;
    if (confirm !== "delete") {
      setConfirm("delete");
      return;
    }
    setBusy(true);
    try {
      await deleteNewsletter(target);
      await discardUnsavedCovers();
      replacedCovers.current = [];
      setDraft(null);
      setConfirm(null);
      load();
    } catch (error) {
      console.error("Unable to delete newsletter:", error);
      setMessage({ kind: "error", text: describeError(error) });
    } finally {
      setBusy(false);
    }
  };

  const chooseCover = async (file: File | undefined) => {
    if (!file || !draft) return;
    setUploading(true);
    setMessage(null);
    try {
      const uploaded = await uploadNewsletterCover(file, draft.title);
      if (draft.coverImageId) {
        const previous = unsavedCovers.current.find((entry) => entry.id === draft.coverImageId);
        if (previous) {
          // Never saved, so it can go right away.
          unsavedCovers.current = unsavedCovers.current.filter((entry) => entry.id !== previous.id);
          await removeCover(previous.id, previous.cover);
        } else {
          replacedCovers.current.push({ id: draft.coverImageId, cover: draft.cover });
        }
      }
      const cover = { url: uploaded.url, storageBucket: uploaded.storageBucket, storagePath: uploaded.storagePath, alt: uploaded.alt };
      unsavedCovers.current.push({ id: uploaded.id, cover });
      update({ coverImageId: uploaded.id, cover });
    } catch (error) {
      console.error("Unable to upload cover:", error);
      setMessage({ kind: "error", text: describeError(error) });
    } finally {
      setUploading(false);
      if (coverInputRef.current) coverInputRef.current.value = "";
    }
  };

  const clearCover = async () => {
    if (!draft?.coverImageId) return;
    const previous = unsavedCovers.current.find((entry) => entry.id === draft.coverImageId);
    if (previous) {
      unsavedCovers.current = unsavedCovers.current.filter((entry) => entry.id !== previous.id);
      await removeCover(previous.id, previous.cover);
    } else {
      replacedCovers.current.push({ id: draft.coverImageId, cover: draft.cover });
    }
    update({ coverImageId: null, cover: null });
  };

  // ---- text formatting toolbar ----
  const setBody = (value: string, selectStart: number, selectEnd: number) => {
    update({ body: value });
    requestAnimationFrame(() => {
      const area = bodyRef.current;
      if (!area) return;
      area.focus();
      area.setSelectionRange(selectStart, selectEnd);
    });
  };

  const wrapSelection = (before: string, after: string, placeholder: string) => {
    const area = bodyRef.current;
    if (!area || !draft) return;
    const { selectionStart: start, selectionEnd: end } = area;
    const selected = draft.body.slice(start, end);
    if (!selected) {
      const next = draft.body.slice(0, start) + before + placeholder + after + draft.body.slice(end);
      setBody(next, start + before.length, start + before.length + placeholder.length);
      return;
    }
    // Marks can't span lines, so wrap each line of a multi-line selection on its own.
    const wrapped = selected.split("\n").map((line) => (line.trim() ? before + line + after : line)).join("\n");
    const next = draft.body.slice(0, start) + wrapped + draft.body.slice(end);
    setBody(next, start, start + wrapped.length);
  };

  const insertLink = () => {
    const area = bodyRef.current;
    if (!area || !draft) return;
    const { selectionStart: start, selectionEnd: end } = area;
    const text = draft.body.slice(start, end) || "link text";
    const url = "https://";
    const next = `${draft.body.slice(0, start)}[${text}](${url})${draft.body.slice(end)}`;
    const urlStart = start + text.length + 3;
    setBody(next, urlStart, urlStart + url.length);
  };

  const prefixLines = (kind: "h2" | "h3" | "ul" | "ol" | "quote") => {
    const area = bodyRef.current;
    if (!area || !draft) return;
    const { selectionStart, selectionEnd } = area;
    const lineStart = draft.body.lastIndexOf("\n", selectionStart - 1) + 1;
    const newline = draft.body.indexOf("\n", selectionEnd);
    const lineEnd = newline === -1 ? draft.body.length : newline;
    const lines = draft.body.slice(lineStart, lineEnd).split("\n");
    const marks = /^(###\s+|##\s+|[-*]\s+|\d+[.)]\s+|>\s?)/;
    const prefixFor = (index: number) => ({ h2: "## ", h3: "### ", ul: "- ", ol: `${index + 1}. `, quote: "> " })[kind];
    const allHave = lines.every((line, index) => line.startsWith(prefixFor(index)));
    const changed = lines.map((line, index) => (allHave ? line.slice(prefixFor(index).length) : prefixFor(index) + line.replace(marks, ""))).join("\n");
    const next = draft.body.slice(0, lineStart) + changed + draft.body.slice(lineEnd);
    setBody(next, lineStart, lineStart + changed.length);
  };

  const onBodyKey = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(event.metaKey || event.ctrlKey)) return;
    if (event.key.toLowerCase() === "b") { event.preventDefault(); wrapSelection("**", "**", "bold text"); }
    if (event.key.toLowerCase() === "i") { event.preventDefault(); wrapSelection("*", "*", "italic text"); }
  };

  const tools = useMemo(() => [
    { title: "Bold (Ctrl+B)", icon: Bold, run: () => wrapSelection("**", "**", "bold text") },
    { title: "Italic (Ctrl+I)", icon: Italic, run: () => wrapSelection("*", "*", "italic text") },
    { title: "Heading", icon: Heading2, run: () => prefixLines("h2") },
    { title: "Smaller heading", icon: Heading3, run: () => prefixLines("h3") },
    { title: "Bullet list", icon: List, run: () => prefixLines("ul") },
    { title: "Numbered list", icon: ListOrdered, run: () => prefixLines("ol") },
    { title: "Quote", icon: Quote, run: () => prefixLines("quote") },
    { title: "Link", icon: Link2, run: insertLink },
  ], [draft]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- list view ----
  if (!draft) {
    return (
      <main className="mx-auto max-w-[1100px] px-5 py-8 sm:px-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#6b8983]">Insider Updates</p>
            <h2 className="mt-1 text-2xl font-bold">Newsletters</h2>
            <p className="mt-1 text-sm text-[#607975]">Write an issue, add a cover and publish it. Published issues appear on the Insider Updates page.</p>
          </div>
          <button type="button" disabled={!canEdit} onClick={() => openEditor(emptyDraft())} className="inline-flex items-center gap-2 rounded-xl bg-[#20593a] px-5 py-3 text-sm font-bold text-white shadow-md transition-all hover:bg-[#072d2d] disabled:opacity-50">
            <Plus className="h-4 w-4" /> New newsletter
          </button>
        </div>

        {loadError ? <p role="alert" className="rounded-xl bg-[#fff1f0] px-4 py-3 text-sm font-semibold text-[#b42318]">{loadError}</p> : null}
        {items === null && !loadError ? <p className="text-sm text-[#607975]">Loading...</p> : null}
        {items && items.length === 0 ? (
          <div className={`${card} flex flex-col items-center gap-3 py-12 text-center`}>
            <Newspaper className="h-10 w-10 text-[#7da79e]" />
            <p className="text-lg font-semibold">No newsletters yet</p>
            <p className="max-w-md text-sm text-[#607975]">Press "New newsletter" to write the first one.</p>
          </div>
        ) : null}

        <ul className="space-y-3">
          {items?.map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => openEditor(toDraft(item))} className="flex w-full items-center gap-4 rounded-2xl border border-[#dce8e5] bg-white p-4 text-left shadow-sm transition-all hover:border-[#20593a]">
                {item.cover ? (
                  <img src={item.cover.url} alt="" className="h-16 w-28 shrink-0 rounded-lg object-cover" />
                ) : (
                  <span className="flex h-16 w-28 shrink-0 items-center justify-center rounded-lg bg-[#edf5f2] text-[#7da79e]"><Newspaper className="h-6 w-6" /></span>
                )}
                <span className="min-w-0 flex-1">
                  <strong className="block truncate text-base font-semibold">{item.title}</strong>
                  <span className="mt-0.5 block text-sm text-[#607975]">{item.status === "published" ? `Published ${formatDate(item.publishedAt)}` : "Draft, not visible to visitors"}</span>
                </span>
                <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${item.status === "published" ? "bg-[#e3f4d9] text-[#20593a]" : "bg-[#fff4d6] text-[#8a6a00]"}`}>{item.status === "published" ? "Published" : "Draft"}</span>
              </button>
            </li>
          ))}
        </ul>
      </main>
    );
  }

  // ---- editor view ----
  const isPublished = draft.status === "published";

  return (
    <main className="mx-auto max-w-[1440px] px-5 py-8 sm:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={requestClose} className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-[#35514e] hover:bg-[#eaf3f1]">
          <ArrowLeft className="h-4 w-4" /> All newsletters
        </button>
        <div className="flex flex-wrap items-center gap-2">
          {isPublished && draft.slug && onViewOnSite ? (
            <button type="button" onClick={() => onViewOnSite(draft.slug!)} className="inline-flex items-center gap-2 rounded-xl border border-[#dce8e5] bg-white px-4 py-2.5 text-sm font-semibold hover:border-[#20593a]">
              <ExternalLink className="h-4 w-4" /> View on site
            </button>
          ) : null}
          <button type="button" disabled={busy || !canEdit} onClick={() => void save("draft")} className="rounded-xl border border-[#20593a] bg-white px-5 py-2.5 text-sm font-bold text-[#20593a] hover:bg-[#edf5f2] disabled:opacity-50">
            {isPublished ? "Unpublish (save as draft)" : "Save draft"}
          </button>
          <button type="button" disabled={busy || !canEdit} onClick={() => void save("published")} className="rounded-xl bg-[#20593a] px-5 py-2.5 text-sm font-bold text-white shadow-md hover:bg-[#072d2d] disabled:opacity-50">
            {busy ? "Saving..." : isPublished ? "Save changes" : "Publish"}
          </button>
        </div>
      </div>

      {confirm === "leave" ? (
        <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#fff4d6] px-4 py-3 text-sm font-semibold text-[#6b4f00]">
          <span>You have changes that aren't saved. Leave without saving?</span>
          <span className="flex gap-2">
            <button type="button" onClick={() => setConfirm(null)} className="rounded-lg bg-white px-3 py-1.5">Keep editing</button>
            <button type="button" onClick={() => void closeEditor()} className="rounded-lg bg-[#b42318] px-3 py-1.5 text-white">Discard changes</button>
          </span>
        </div>
      ) : null}
      {message ? (
        <p role={message.kind === "error" ? "alert" : "status"} className={`mb-5 rounded-xl px-4 py-3 text-sm font-semibold ${message.kind === "error" ? "bg-[#fff1f0] text-[#b42318]" : "bg-[#e3f4d9] text-[#20593a]"}`}>{message.text}</p>
      ) : null}

      <div className="grid items-start gap-6 xl:grid-cols-[420px_1fr]">
        <section className={`${card} space-y-5`}>
          <label className={label}>
            Title
            <input value={draft.title} maxLength={120} onChange={(event) => update({ title: event.target.value })} placeholder="e.g. SusSTEM Insider No. 1" className={field} />
          </label>
          <label className={label}>
            Short summary <span className="font-normal text-[#607975]">(shown in the list of issues)</span>
            <textarea value={draft.excerpt} maxLength={240} rows={3} onChange={(event) => update({ excerpt: event.target.value })} className={`${field} resize-none`} />
            <span className="mt-1 block text-right text-xs font-normal text-[#607975]">{draft.excerpt.length}/240</span>
          </label>
          <label className={label}>
            Publication date
            <input type="date" value={draft.publishedDate} onChange={(event) => update({ publishedDate: event.target.value })} className={field} />
            <span className="mt-1 block text-xs font-normal text-[#607975]">Used when published. Pick an earlier date for an older issue.</span>
          </label>

          <div>
            <p className={label}>Publication cover</p>
            <div className="mt-2 overflow-hidden rounded-xl border border-dashed border-[#b9d0ca] bg-[#f4f8f7]">
              {draft.cover ? (
                <img src={draft.cover.url} alt={draft.cover.alt} className="aspect-[16/9] w-full object-cover" />
              ) : (
                <div className="flex aspect-[16/9] w-full flex-col items-center justify-center gap-2 text-[#7da79e]">
                  <Newspaper className="h-9 w-9" />
                  <span className="text-sm font-medium text-[#607975]">No cover yet</span>
                </div>
              )}
            </div>
            <input ref={coverInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="sr-only" onChange={(event) => void chooseCover(event.target.files?.[0])} />
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={uploading || !canEdit} onClick={() => coverInputRef.current?.click()} className="inline-flex items-center gap-2 rounded-xl bg-[#edf5f2] px-4 py-2.5 text-sm font-bold text-[#20593a] hover:bg-[#dcebe6] disabled:opacity-50">
                <ImagePlus className="h-4 w-4" /> {uploading ? "Uploading..." : draft.cover ? "Replace image" : "Choose image"}
              </button>
              {draft.cover ? <button type="button" onClick={() => void clearCover()} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-[#b42318] hover:bg-[#fff1f0]">Remove</button> : null}
            </div>
            <p className="mt-2 text-xs text-[#607975]">Landscape works best, such as 1600 × 900. JPG, PNG, WebP or AVIF, up to 8 MB.</p>
          </div>

          {draft.id ? (
            <div className="border-t border-[#dce8e5] pt-4">
              {confirm === "delete" ? (
                <div role="alert" className="space-y-3 rounded-xl bg-[#fff1f0] p-4 text-sm font-semibold text-[#b42318]">
                  <p>Delete this newsletter for good?</p>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setConfirm(null)} className="rounded-lg bg-white px-3 py-1.5 text-[#072d2d]">Cancel</button>
                    <button type="button" disabled={busy} onClick={() => void remove()} className="rounded-lg bg-[#b42318] px-3 py-1.5 text-white disabled:opacity-50">Yes, delete</button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => void remove()} className="inline-flex items-center gap-2 text-sm font-semibold text-[#b42318] hover:underline">
                  <Trash2 className="h-4 w-4" /> Delete this newsletter
                </button>
              )}
            </div>
          ) : null}
        </section>

        <section className={`${card} space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1 rounded-xl border border-[#dce8e5] bg-[#f4f8f7] p-1" role="toolbar" aria-label="Text formatting">
              {tools.map(({ title, icon: Icon, run }) => (
                <button key={title} type="button" title={title} aria-label={title} onMouseDown={(event) => event.preventDefault()} onClick={run} disabled={previewOnly} className="flex h-10 w-10 items-center justify-center rounded-lg text-[#35514e] hover:bg-white hover:text-[#20593a] disabled:opacity-40">
                  <Icon className="h-4.5 w-4.5" />
                </button>
              ))}
            </div>
            <div className="flex rounded-xl border border-[#dce8e5] bg-[#f4f8f7] p-1 text-sm font-semibold xl:hidden">
              <button type="button" onClick={() => setPreviewOnly(false)} className={`rounded-lg px-4 py-2 ${!previewOnly ? "bg-white shadow-sm" : "text-[#607975]"}`}>Write</button>
              <button type="button" onClick={() => setPreviewOnly(true)} className={`rounded-lg px-4 py-2 ${previewOnly ? "bg-white shadow-sm" : "text-[#607975]"}`}>Preview</button>
            </div>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <div className={previewOnly ? "hidden xl:block" : ""}>
              <label className="sr-only" htmlFor="newsletter-body">Newsletter text</label>
              <textarea
                id="newsletter-body"
                ref={bodyRef}
                value={draft.body}
                onChange={(event) => update({ body: event.target.value })}
                onKeyDown={onBodyKey}
                placeholder={"Write your newsletter here.\n\nPress Enter twice to start a new paragraph. Use the buttons above for headings, bold text, lists and links."}
                className="min-h-[420px] w-full rounded-xl border border-[#dce8e5] bg-white p-4 text-base leading-7 text-[#072d2d] focus:border-[#20593a] focus:outline-none focus:ring-2 focus:ring-[#20593a]/20"
              />
            </div>
            <div className={`min-h-[420px] rounded-xl border border-[#dce8e5] bg-[#fbfcfb] p-5 ${previewOnly ? "" : "hidden xl:block"}`} aria-label="Preview">
              <p className="mb-3 text-xs font-bold uppercase tracking-[0.14em] text-[#6b8983]">Preview</p>
              {draft.body.trim() ? <RichText source={draft.body} /> : <p className="text-sm text-[#607975]">What you write appears here, the way readers will see it.</p>}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
