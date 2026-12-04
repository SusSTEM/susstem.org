import { supabase } from "../../lib/supabase";
import { saveMediaAsset } from "../media/mediaRepository";

export type NewsletterStatus = "draft" | "published";

export interface Newsletter {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  /** Newsletter text with the simple marks described in RichText.tsx. */
  body: string;
  status: NewsletterStatus;
  publishedAt: string | null;
  coverImageId: string | null;
  cover: { url: string; storageBucket: string; storagePath: string; alt: string } | null;
  createdAt: string;
}

export interface NewsletterInput {
  id?: string;
  title: string;
  excerpt: string;
  body: string;
  status: NewsletterStatus;
  /** yyyy-mm-dd from the date picker. */
  publishedDate: string;
  coverImageId: string | null;
}

interface NewsletterRow {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  content_json?: { markdown?: unknown } | null;
  status: string;
  published_at: string | null;
  cover_image_id: string | null;
  created_at: string;
  cover: { public_url: string; storage_bucket: string; storage_path: string; alt_text: string } | null;
}

const COVER = "cover:media_assets!cover_image_id(public_url,storage_bucket,storage_path,alt_text)";
const LIST_COLUMNS = `id,title,slug,excerpt,status,published_at,cover_image_id,created_at,${COVER}`;
const FULL_COLUMNS = `${LIST_COLUMNS},content_json`;

function rowToNewsletter(row: NewsletterRow): Newsletter {
  const markdown = row.content_json?.markdown;
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    excerpt: row.excerpt,
    body: typeof markdown === "string" ? markdown : "",
    status: row.status === "published" ? "published" : "draft",
    publishedAt: row.published_at,
    coverImageId: row.cover_image_id,
    cover: row.cover
      ? { url: row.cover.public_url, storageBucket: row.cover.storage_bucket, storagePath: row.cover.storage_path, alt: row.cover.alt_text }
      : null,
    createdAt: row.created_at,
  };
}

function requireClient() {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}

/** Public: published issues, newest first. Row-level security already hides drafts and future dates. */
export async function fetchPublishedNewsletters(): Promise<Newsletter[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("newsletters")
    .select(LIST_COLUMNS)
    .eq("status", "published")
    .order("published_at", { ascending: false });
  if (error) throw error;
  return (data as unknown as NewsletterRow[]).map(rowToNewsletter);
}

/** Public: one published issue by its web address. Returns null when it doesn't exist or isn't published. */
export async function fetchNewsletterBySlug(slug: string): Promise<Newsletter | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from("newsletters").select(FULL_COLUMNS).eq("slug", slug).eq("status", "published").maybeSingle();
  if (error) throw error;
  return data ? rowToNewsletter(data as unknown as NewsletterRow) : null;
}

/** Admin: every issue including drafts (allowed by the "Admins can manage newsletters" policy). */
export async function fetchAllNewsletters(): Promise<Newsletter[]> {
  const client = requireClient();
  const { data, error } = await client.from("newsletters").select(FULL_COLUMNS).order("created_at", { ascending: false });
  if (error) throw error;
  return (data as unknown as NewsletterRow[]).map(rowToNewsletter);
}

export function slugify(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return slug || "issue";
}

function dateToIso(date: string): string {
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  // Today means "now", so a freshly published issue is visible straight away.
  if (!date || date === todayKey) return today.toISOString();
  return new Date(`${date}T00:00:00`).toISOString();
}

export async function saveNewsletter(input: NewsletterInput): Promise<Newsletter> {
  const client = requireClient();
  const { data: userData } = await client.auth.getUser();

  const fields = {
    title: input.title.trim(),
    excerpt: input.excerpt.trim(),
    content_json: { version: 1, format: "newsletter-text", markdown: input.body },
    // The site renders content_json as React elements and never uses stored HTML.
    content_html: "",
    status: input.status,
    published_at: input.status === "published" ? dateToIso(input.publishedDate) : null,
    cover_image_id: input.coverImageId,
  };

  if (input.id) {
    const { data, error } = await client.from("newsletters").update(fields).eq("id", input.id).select(FULL_COLUMNS).single();
    if (error) throw error;
    return rowToNewsletter(data as unknown as NewsletterRow);
  }

  // New issue: make the web address from the title, and add -2, -3... if it is taken.
  const base = slugify(input.title);
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const slug = attempt === 0 ? base : `${base}-${attempt + 1}`;
    const { data, error } = await client
      .from("newsletters")
      .insert({ ...fields, slug, created_by: userData.user?.id ?? null })
      .select(FULL_COLUMNS)
      .single();
    if (!error) return rowToNewsletter(data as unknown as NewsletterRow);
    if (error.code !== "23505") throw error;
  }
  throw new Error("Could not find a free web address for this title. Try a slightly different title.");
}

export async function deleteNewsletter(newsletter: Newsletter): Promise<void> {
  const client = requireClient();
  const { error } = await client.from("newsletters").delete().eq("id", newsletter.id);
  if (error) throw error;
  if (newsletter.coverImageId) await removeCover(newsletter.coverImageId, newsletter.cover);
}

const COVER_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];
const COVER_MAX_BYTES = 8 * 1024 * 1024;

function readImageSize(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: image.naturalWidth, height: image.naturalHeight });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file couldn't be read as an image."));
    };
    image.src = url;
  });
}

/** Uploads a publication cover to the media bucket. It is filed under "library", so it never shows in the hero or gallery. */
export async function uploadNewsletterCover(file: File, title: string): Promise<{ id: string; url: string; storageBucket: string; storagePath: string; alt: string }> {
  const client = requireClient();
  if (!COVER_TYPES.includes(file.type)) throw new Error("Use a JPG, PNG, WebP or AVIF image.");
  if (file.size > COVER_MAX_BYTES) throw new Error("That image is over 8 MB. Please use a smaller one.");

  const { width, height } = await readImageSize(file);
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-").slice(-60);
  const path = `images/newsletters/${crypto.randomUUID()}-${safeName}`;

  const { error: uploadError } = await client.storage.from("media").upload(path, file, { contentType: file.type, upsert: false, cacheControl: "31536000" });
  if (uploadError) throw uploadError;

  const { data } = client.storage.from("media").getPublicUrl(path);
  const alt = title.trim() ? `Cover of ${title.trim()}` : "Newsletter cover";
  const id = crypto.randomUUID();

  try {
    await saveMediaAsset({
      id,
      url: data.publicUrl,
      mediaType: "image",
      title: title.trim() || "Newsletter cover",
      altText: alt,
      nativeWidth: width,
      nativeHeight: height,
      zoom: 1,
      focalPointX: 50,
      focalPointY: 50,
      objectFit: "cover",
      placement: "library",
      storageBucket: "media",
      storagePath: path,
      isPublished: true,
      sortOrder: 0,
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    await client.storage.from("media").remove([path]).catch(() => undefined);
    throw error;
  }

  return { id, url: data.publicUrl, storageBucket: "media", storagePath: path, alt };
}

/** Deletes a cover's database row and its file. Safe to call for a cover that is already gone. */
export async function removeCover(coverId: string, cover: { storageBucket: string; storagePath: string } | null): Promise<void> {
  const client = requireClient();
  if (cover) await client.storage.from(cover.storageBucket).remove([cover.storagePath]).catch(() => undefined);
  const { error } = await client.from("media_assets").delete().eq("id", coverId);
  if (error) console.warn("Unable to remove cover row:", error);
}
