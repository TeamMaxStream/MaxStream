import type { MediaType, WatchlistItem, WatchProgress } from "../types";
import {
  notifyProgressChanged,
  notifyWatchlistChanged,
} from "./syncHooks";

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

function emitStorageChange(): void {
  window.dispatchEvent(new Event("maxstream-storage"));
}

/** Listen for local or cloud-synced storage changes. */
export function subscribeStorage(listener: () => void): () => void {
  window.addEventListener("maxstream-storage", listener);
  return () => window.removeEventListener("maxstream-storage", listener);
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
    emitStorageChange();
    notifyWatchlistChanged({
      type: "remove",
      tmdbId: item.tmdbId,
      mediaType: item.mediaType,
    });
    return false;
  }
  const added: WatchlistItem = { ...item, addedAt: Date.now() };
  list.push(added);
  writeArray(WATCHLIST_KEY, list);
  emitStorageChange();
  notifyWatchlistChanged({ type: "add", item: added });
  return true;
}

export function removeFromWatchlist(tmdbId: string, mediaType: MediaType): void {
  const list = readArray<WatchlistItem>(WATCHLIST_KEY).filter(
    (entry) => !(entry.tmdbId === tmdbId && entry.mediaType === mediaType),
  );
  writeArray(WATCHLIST_KEY, list);
  emitStorageChange();
  notifyWatchlistChanged({ type: "remove", tmdbId, mediaType });
}

export function clearWatchlist(): void {
  writeArray(WATCHLIST_KEY, []);
  emitStorageChange();
  notifyWatchlistChanged({ type: "clear" });
}

/** Replace the local watchlist from a cloud snapshot without pushing back. */
export function replaceWatchlistLocal(items: WatchlistItem[]): void {
  writeArray(
    WATCHLIST_KEY,
    [...items].sort((a, b) => b.addedAt - a.addedAt),
  );
  emitStorageChange();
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

export function getAllProgress(): WatchProgress[] {
  return readArray<WatchProgress>(PROGRESS_KEY).sort(
    (a, b) => b.updatedAt - a.updatedAt,
  );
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
  emitStorageChange();
  notifyProgressChanged({ type: "save", progress });
}

export function removeProgress(key: string): void {
  const list = readArray<WatchProgress>(PROGRESS_KEY);
  const removed = list.find((item) => item.key === key);
  writeArray(
    PROGRESS_KEY,
    list.filter((item) => item.key !== key),
  );
  emitStorageChange();
  notifyProgressChanged({ type: "remove", progress: removed });
}

export function clearProgress(): void {
  writeArray(PROGRESS_KEY, []);
  emitStorageChange();
  notifyProgressChanged({ type: "clear" });
}

/** Replace the local progress list from a cloud snapshot without pushing back. */
export function replaceProgressLocal(items: WatchProgress[]): void {
  const map = new Map<string, WatchProgress>();
  for (const item of items) {
    if (item && item.key) map.set(item.key, item);
  }
  const sorted = [...map.values()]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 200);
  writeArray(PROGRESS_KEY, sorted);
  emitStorageChange();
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

export interface PlaybackPrefs {
  volume?: number;
  muted?: boolean;
  playbackRate?: number;
  quality?: string;
  subtitleLanguage?: string;
}

const PLAYBACK_PREFS_KEY = "maxstream_playback_prefs_v1";

function readPlaybackPrefs(): Record<string, PlaybackPrefs> {
  try {
    const raw = localStorage.getItem(PLAYBACK_PREFS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, PlaybackPrefs>)
      : {};
  } catch {
    return {};
  }
}

function writePlaybackPrefs(value: Record<string, PlaybackPrefs>): void {
  try {
    localStorage.setItem(PLAYBACK_PREFS_KEY, JSON.stringify(value));
  } catch {
    // Storage may be blocked; prefs still apply for this session.
  }
}

export function getPlaybackPrefs(key: string): PlaybackPrefs | undefined {
  const prefs = readPlaybackPrefs();
  const entry = prefs[key];
  return entry && typeof entry === "object" ? entry : undefined;
}

export function savePlaybackPrefs(key: string, patch: Partial<PlaybackPrefs>): void {
  const prefs = readPlaybackPrefs();
  prefs[key] = { ...(prefs[key] || {}), ...patch };
  writePlaybackPrefs(prefs);
  window.dispatchEvent(new Event("maxstream-storage"));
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
