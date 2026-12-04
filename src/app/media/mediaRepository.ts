import { supabase } from "../../lib/supabase";
import type { MediaAsset, MediaPlacement } from "./mediaTypes";

interface MediaRow {
  id: string;
  storage_bucket: string;
  storage_path: string;
  public_url: string;
  media_type: "image" | "video";
  title: string;
  alt_text: string;
  native_width: number;
  native_height: number;
  placement: MediaPlacement;
  sort_order: number;
  is_published: boolean;
  zoom: number;
  focal_point_x: number;
  focal_point_y: number;
  object_fit: MediaAsset["objectFit"];
  brightness: number;
  contrast: number;
  saturation: number;
  created_by: string | null;
  created_at: string;
}

export function mediaRowToAsset(row: MediaRow): MediaAsset {
  return {
    id: row.id,
    url: row.public_url,
    mediaType: row.media_type,
    title: row.title,
    altText: row.alt_text,
    nativeWidth: row.native_width,
    nativeHeight: row.native_height,
    placement: row.placement,
    sortOrder: row.sort_order,
    isPublished: row.is_published,
    storageBucket: row.storage_bucket,
    storagePath: row.storage_path,
    createdBy: row.created_by ?? undefined,
    zoom: row.zoom,
    focalPointX: row.focal_point_x,
    focalPointY: row.focal_point_y,
    objectFit: row.object_fit,
    brightness: row.brightness,
    contrast: row.contrast,
    saturation: row.saturation,
    createdAt: row.created_at,
  };
}

export async function fetchPublishedMedia(placement?: MediaPlacement): Promise<MediaAsset[]> {
  if (!supabase) return [];
  let query = supabase.from("media_assets").select("*").eq("is_published", true).order("sort_order", { ascending: true });
  if (placement) query = query.in("placement", [placement, "both"]);
  const { data, error } = await query;
  if (error) throw error;
  return (data as MediaRow[]).map(mediaRowToAsset);
}

export async function fetchAllMedia(): Promise<MediaAsset[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("media_assets")
    .select("*")
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return (data as MediaRow[]).map(mediaRowToAsset);
}

export async function saveMediaAsset(asset: MediaAsset): Promise<MediaAsset> {
  if (!supabase) throw new Error("Supabase is not configured");
  const { data, error } = await supabase.from("media_assets").upsert({
    id: asset.id,
    storage_bucket: asset.storageBucket ?? "media",
    storage_path: asset.storagePath ?? `legacy/${asset.id}`,
    public_url: asset.url,
    media_type: asset.mediaType,
    title: asset.title,
    alt_text: asset.altText,
    native_width: asset.nativeWidth,
    native_height: asset.nativeHeight,
    placement: asset.placement,
    sort_order: asset.sortOrder ?? 0,
    is_published: asset.isPublished ?? true,
    zoom: asset.zoom,
    focal_point_x: asset.focalPointX,
    focal_point_y: asset.focalPointY,
    object_fit: asset.objectFit,
    brightness: asset.brightness ?? 100,
    contrast: asset.contrast ?? 100,
    saturation: asset.saturation ?? 100,
  }).select().single();
  if (error) throw error;
  return mediaRowToAsset(data as MediaRow);
}

/** True when the signed-in user is listed in admin_users (uses the existing public.is_admin() function). */
export async function checkIsAdmin(): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc("is_admin");
  if (error) throw error;
  return data === true;
}

export async function uploadMediaFile(file: File, draft: MediaAsset, existingId?: string): Promise<MediaAsset> {
  if (!supabase) throw new Error("Supabase is not configured");

  const mediaFolder = draft.mediaType === "video" ? "videos" : "images";
  const placementFolder = draft.placement === "hero" || draft.placement === "both" ? draft.placement : "gallery";

  // Always write to a fresh path. Overwriting the old path keeps serving the old file from the CDN cache,
  // and a unique path lets browsers cache each file for a long time.
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-").slice(-80);
  const path = `${mediaFolder}/${placementFolder}/${crypto.randomUUID()}-${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from("media")
    .upload(path, file, { contentType: file.type || undefined, upsert: false, cacheControl: "31536000" });

  if (uploadError) throw uploadError;

  const { data } = supabase.storage.from("media").getPublicUrl(path);

  let savedAsset: MediaAsset;
  try {
    savedAsset = await saveMediaAsset({
      ...draft,
      id: existingId ?? crypto.randomUUID(),
      url: data.publicUrl,
      storageBucket: "media",
      storagePath: path,
    });
  } catch (saveError) {
    // Don't leave an orphaned file in the bucket if the database row couldn't be written.
    await supabase.storage.from("media").remove([path]).catch(() => undefined);
    throw saveError;
  }

  // Replacing an existing item: remove the old file now that the row points at the new one.
  if (existingId && draft.storagePath && draft.storageBucket && draft.storagePath !== path) {
    try {
      await supabase.storage.from(draft.storageBucket).remove([draft.storagePath]);
    } catch (cleanupError) {
      console.warn("Unable to remove replaced media file from storage:", cleanupError);
    }
  }
  
  return savedAsset;
}

export async function deleteMediaAsset(asset: MediaAsset): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured");
  
  // Attempt to delete from storage first, but don't block DB deletion if it fails (e.g., file already deleted)
  if (asset.storagePath && asset.storageBucket) {
    try {
      const { error: storageError } = await supabase.storage.from(asset.storageBucket).remove([asset.storagePath]);
      if (storageError) {
        console.warn("Storage deletion warning (continuing to DB deletion):", storageError);
      }
    } catch (storageError) {
      console.warn("Storage deletion failed (continuing to DB deletion):", storageError);
    }
  }
  
  const { error } = await supabase.from("media_assets").delete().eq("id", asset.id);
  if (error) throw error;
}
