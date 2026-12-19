import type { MediaType, StreamResult } from "../types";

export const EXTRACTOR_BASE =
  "https://maxstream-extractor.maxstream123.workers.dev";

export interface ServerOption {
  id: string;
  label: string;
  description: string;
}

export const SERVERS: ServerOption[] = [
  {
    id: "netmirror",
    label: "NetMirror",
    description: "TMDB based, MP4, multiple audio languages and subtitles",
  },
  {
    id: "nimbus",
    label: "Nimbus",
    description: "MovieBox library, MP4, subtitles",
  },
  {
    id: "vixsrc",
    label: "VixSrc",
    description: "HLS stream",
  },
  {
    id: "vidlink",
    label: "VidLink",
    description: "Multiple qualities",
  },
  {
    id: "goodstream",
    label: "Goodstream",
    description: "HLS stream",
  },
  {
    id: "2embed",
    label: "2Embed",
    description: "Fallback stream",
  },
];

export function serverLabel(id: string): string {
  return SERVERS.find((server) => server.id === id)?.label || id;
}

export interface ResolveRequest {
  tmdbId: string;
  mediaType: MediaType;
  season: number;
  episode: number;
  server: string;
  title: string;
  signal?: AbortSignal;
}

export async function extractStream({
  tmdbId,
  mediaType,
  season,
  episode,
  server,
  title,
  signal,
}: ResolveRequest): Promise<StreamResult> {
  const params = new URLSearchParams({
    tmdb_id: tmdbId,
    type: mediaType,
    season: String(season),
    episode: String(episode),
    server,
  });
  if (title.trim()) params.set("title", title.trim());

  const endpoint =
    server === "nimbus"
      ? `/api/nimbus?${params}`
      : `${EXTRACTOR_BASE}/api/extract?${params}`;
  const response = await fetch(endpoint, {
    headers: { Accept: "application/json" },
    signal,
  });

  let body: any = null;
  try {
    body = await response.json();
  } catch {
    // ignore non-JSON error
  }
  if (!response.ok || !body?.url) {
    const message =
      body?.error ||
      body?.message ||
      `Stream server returned HTTP ${response.status}`;
    throw new Error(message);
  }
  return body as StreamResult;
}
