import type { MediaItem, MediaType } from "../types";
import { getLatestSeriesProgress } from "./storage";
import { itemMediaType } from "./tmdb";

export function detailsPath(mediaType: MediaType, id: string | number): string {
  return `/title/${mediaType}/${id}`;
}

export function watchPath(
  mediaType: MediaType,
  id: string | number,
  season?: number,
  episode?: number,
): string {
  if (mediaType === "movie") return `/watch/movie/${id}`;
  const s = season ?? 1;
  const e = episode ?? 1;
  return `/watch/tv/${id}?season=${s}&episode=${e}`;
}

export function resumePath(item: MediaItem): string {
  const type = itemMediaType(item);
  const id = String(item.id);
  if (type === "movie") return watchPath("movie", id);
  const saved = getLatestSeriesProgress(id);
  return watchPath("tv", id, saved?.season ?? 1, saved?.episode ?? 1);
}
