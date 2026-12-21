import type { MediaType, StreamResult } from "../types";

export const EXTRACTOR_BASE =
  "https://maxstream-api.maxstream123.workers.dev";

export interface ServerOption {
  id: string;
  label: string;
  description: string;
}

/**
 * Pseudo-server that lets the API run its own provider chain (NetMirror,
 * Nimbus, VixSrc, VidLink, Videasy) and return the first working stream with
 * its qualities and subtitles.
 */
export const MAXSTREAM_API_SERVER = "maxstream";

export const SERVERS: ServerOption[] = [
  {
    id: MAXSTREAM_API_SERVER,
    label: "MaxStream API",
    description: "Automatic: tries every server in order, with qualities and subtitles",
  },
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
    id: "videasy",
    label: "Videasy",
    description: "HLS stream",
  },
];

export function serverLabel(id: string): string {
  return SERVERS.find((server) => server.id === id)?.label || id;
}

/** Pick the highest H.264 quality index, falling back to the first entry. */
export function pickH264QualityIndex(
  qualities: { codec?: string; height?: number }[] | undefined,
): number {
  if (!qualities || qualities.length === 0) return 0;
  const h264 = qualities
    .map((quality, index) => ({ quality, index }))
    .filter((entry) => entry.quality.codec !== "hevc");
  const pool = h264.length > 0 ? h264 : qualities.map((quality, index) => ({ quality, index }));
  let best = pool[0];
  for (const entry of pool) {
    if ((entry.quality.height || 0) > (best.quality.height || 0)) best = entry;
  }
  return best.index;
}

export interface ProviderHealth {
  id: string;
  label: string;
  healthy: boolean;
  responseMs?: number;
  error?: string;
}

export interface HealthResponse {
  ok: boolean;
  timestamp?: string;
  providers: ProviderHealth[];
  summary?: { total: number; healthy: number };
}

/** Provider reachability from the MaxStream API health endpoint. */
export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch(`${EXTRACTOR_BASE}/health`, {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    throw new Error(`Health check returned HTTP ${response.status}`);
  }
  const body = (await response.json()) as HealthResponse;
  return {
    ...body,
    providers: Array.isArray(body.providers) ? body.providers : [],
  };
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

/**
 * maxstream-api returns direct CDN URLs that require provider headers
 * (Referer/Origin). Browsers cannot attach those headers to a <video src>,
 * so relay any hakunaymatata.com URL through our same-origin Vercel media
 * proxy, which attaches the required headers. Other hosts are left as-is.
 */
function relayUrl(url: string): string {
  if (!url) return url;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (host === "hakunaymatata.com" || host.endsWith(".hakunaymatata.com")) {
      return `/api/media?url=${encodeURIComponent(url)}`;
    }
  } catch {
    // Not a parseable URL; leave untouched.
  }
  return url;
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
    tmdb: tmdbId,
    type: mediaType,
    season: String(season),
    episode: String(episode),
  });
  if (server && server !== MAXSTREAM_API_SERVER) params.set("server", server);
  if (title.trim()) params.set("title", title.trim());

  const response = await fetch(`${EXTRACTOR_BASE}/v1/stream?${params}`, {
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
      body?.error || body?.message || `Stream server returned HTTP ${response.status}`;
    throw new Error(message);
  }

  const qualities = Array.isArray(body.qualities)
    ? body.qualities.map((quality: any) => ({
        label: quality?.label || "Auto",
        url: relayUrl(quality?.url || ""),
        height: quality?.height,
        codec: quality?.codec,
      }))
    : [];

  const subtitles = Array.isArray(body.subtitles)
    ? body.subtitles.map((subtitle: any) => ({
        language: subtitle?.language || subtitle?.label || "Subtitle",
        label: subtitle?.label || subtitle?.language || "Subtitle",
        url: relayUrl(subtitle?.url || ""),
      }))
    : [];

  return {
    url: relayUrl(body.url),
    source: body.label || body.provider || server,
    type: body.type || "direct",
    qualities,
    subtitles,
  } as StreamResult;
}