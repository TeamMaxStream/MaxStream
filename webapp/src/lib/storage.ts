import type { MediaType, WatchlistItem, WatchProgress } from "../types";

const WATCHLIST_KEY = "maxstream_watchlist_v1";
const PROGRESS_KEY = "maxstream_progress_v1";

function readArray<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeArray<T>(key: string, value: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage may be full or blocked; playback still works.
  }
}

export function getWatchlist(): WatchlistItem[] {
  return readArray<WatchlistItem>(WATCHLIST_KEY).sort(
    (a, b) => b.addedAt - a.addedAt,
  );
}

export function isInWatchlist(tmdbId: string, mediaType: MediaType): boolean {
  return getWatchlist().some(
    (item) => item.tmdbId === tmdbId && item.mediaType === mediaType,
  );
}

export function toggleWatchlist(item: Omit<WatchlistItem, "addedAt">): boolean {
  const list = readArray<WatchlistItem>(WATCHLIST_KEY);
  const index = list.findIndex(
    (entry) =>
      entry.tmdbId === item.tmdbId && entry.mediaType === item.mediaType,
  );
  if (index >= 0) {
    list.splice(index, 1);
    writeArray(WATCHLIST_KEY, list);
    return false;
  }
  list.push({ ...item, addedAt: Date.now() });
  writeArray(WATCHLIST_KEY, list);
  return true;
}

export function removeFromWatchlist(tmdbId: string, mediaType: MediaType): void {
  const list = readArray<WatchlistItem>(WATCHLIST_KEY).filter(
    (entry) => !(entry.tmdbId === tmdbId && entry.mediaType === mediaType),
  );
  writeArray(WATCHLIST_KEY, list);
}

export function clearWatchlist(): void {
  writeArray(WATCHLIST_KEY, []);
}

export function progressKey(
  tmdbId: string,
  mediaType: MediaType,
  season = 0,
  episode = 0,
): string {
  if (mediaType === "movie") return `movie:${tmdbId}`;
  return `tv:${tmdbId}:${season}:${episode}`;
}

export function getProgressMap(): Record<string, WatchProgress> {
  const list = readArray<WatchProgress>(PROGRESS_KEY);
  const map: Record<string, WatchProgress> = {};
  for (const item of list) {
    if (item && item.key) map[item.key] = item;
  }
  return map;
}

export function getProgress(
  tmdbId: string,
  mediaType: MediaType,
  season = 0,
  episode = 0,
): WatchProgress | undefined {
  return getProgressMap()[progressKey(tmdbId, mediaType, season, episode)];
}

export function getLatestSeriesProgress(
  tmdbId: string,
): WatchProgress | undefined {
  return Object.values(getProgressMap())
    .filter(
      (item) =>
        item.mediaType === "tv" &&
        item.tmdbId === tmdbId &&
        item.position > 10 &&
        item.duration > 0 &&
        item.position < item.duration - 20,
    )
    .sort((a, b) => b.updatedAt - a.updatedAt)[0];
}

export function saveProgress(progress: WatchProgress): void {
  const list = readArray<WatchProgress>(PROGRESS_KEY);
  const index = list.findIndex((item) => item.key === progress.key);
  if (index >= 0) list[index] = progress;
  else list.push(progress);
  const trimmed = list
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 80);
  writeArray(PROGRESS_KEY, trimmed);
}

export function removeProgress(key: string): void {
  writeArray(
    PROGRESS_KEY,
    readArray<WatchProgress>(PROGRESS_KEY).filter((item) => item.key !== key),
  );
}

export function clearProgress(): void {
  writeArray(PROGRESS_KEY, []);
}

export function getContinueWatching(): WatchProgress[] {
  return readArray<WatchProgress>(PROGRESS_KEY)
    .filter(
      (item) =>
        item.position > 10 &&
        item.duration > 0 &&
        item.position < item.duration - 20,
    )
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function progressPercent(progress: WatchProgress): number {
  if (!progress.duration || progress.duration <= 0) return 0;
  return Math.min(100, Math.max(0, (progress.position / progress.duration) * 100));
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}
