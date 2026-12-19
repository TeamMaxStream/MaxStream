import type { MediaType, WatchProgress } from "../types";
import type { WebSettings } from "./settings";

export type WatchlistChange =
  | { type: "add"; item: import("../types").WatchlistItem }
  | { type: "remove"; tmdbId: string; mediaType: MediaType }
  | { type: "clear" };

export type ProgressChange =
  | { type: "save"; progress: WatchProgress }
  | { type: "remove"; progress: WatchProgress | undefined }
  | { type: "clear" };

interface StorageHooks {
  onWatchlistChanged?: (change: WatchlistChange) => void;
  onProgressChanged?: (change: ProgressChange) => void;
  onSettingsChanged?: (settings: WebSettings) => void;
}

let hooks: StorageHooks = {};

export function registerStorageHooks(next: StorageHooks): void {
  hooks = next;
}

export function notifyWatchlistChanged(change: WatchlistChange): void {
  hooks.onWatchlistChanged?.(change);
}

export function notifyProgressChanged(change: ProgressChange): void {
  hooks.onProgressChanged?.(change);
}

export function notifySettingsChanged(settings: WebSettings): void {
  hooks.onSettingsChanged?.(settings);
}
