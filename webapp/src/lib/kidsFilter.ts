import { getSyncState } from "./sync";
import type { MediaItem } from "../types";

const KID_GENRES = [16, 10751];

export function isKidFriendly(genreIds?: number[] | null): boolean {
  if (!genreIds) return false;
  return genreIds.includes(16) || genreIds.includes(10751);
}

export function isKidsProfile(): boolean {
  const { profiles, profileId } = getSyncState();
  const active = profiles.find((profile) => profile.id === profileId);
  return Boolean(active?.isKids);
}

export function filterForKids(items: MediaItem[]): MediaItem[] {
  if (!isKidsProfile()) return items;
  return items.filter((item) => isKidFriendly(item.genre_ids));
}