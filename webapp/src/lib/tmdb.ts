import type {
  Episode,
  Genre,
  MediaItem,
  MediaType,
  TitleDetails,
} from "../types";

const TMDB_BASE = "https://api.themoviedb.org/3";

function apiKey(): string {
  const injected =
    typeof __TMDB_API_KEY__ !== "undefined" ? __TMDB_API_KEY__ : "";
  return injected || (import.meta.env.VITE_TMDB_API_KEY as string) || "";
}

export function isTmdbConfigured(): boolean {
  return apiKey().trim().length > 0;
}

export function posterUrl(path?: string | null, size = "w500"): string {
  return path ? `https://image.tmdb.org/t/p/${size}${path}` : "";
}

export function backdropUrl(path?: string | null, size = "w1280"): string {
  return path ? `https://image.tmdb.org/t/p/${size}${path}` : "";
}

export function profileUrl(path?: string | null): string {
  return path ? `https://image.tmdb.org/t/p/w185${path}` : "";
}

export function stillUrl(path?: string | null): string {
  return path ? `https://image.tmdb.org/t/p/w300${path}` : "";
}

export function itemTitle(item: MediaItem): string {
  return item.title || item.name || "Untitled";
}

export function itemYear(item: MediaItem): string {
  const date = item.release_date || item.first_air_date || "";
  return date ? date.slice(0, 4) : "";
}

export function itemMediaType(item: MediaItem): MediaType {
  if (item.media_type === "tv") return "tv";
  if (item.media_type === "movie") return "movie";
  if (item.first_air_date || item.name) return "tv";
  return "movie";
}

const cache = new Map<string, Promise<unknown>>();

function authHeaders(key: string): Record<string, string> {
  if (key.startsWith("eyJ") || key.length > 40) {
    return { Authorization: `Bearer ${key}` };
  }
  return {};
}

async function getJson<T>(
  path: string,
  params: Record<string, string | number | undefined> = {},
  signal?: AbortSignal,
): Promise<T> {
  const key = apiKey().trim();
  if (!key) {
    throw new Error(
      "TMDB_API_KEY is not configured. Set TMDB_API_KEY in Vercel or .env.",
    );
  }
  const url = new URL(`${TMDB_BASE}${path}`);
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(name, String(value));
    }
  }
  if (!authHeaders(key).Authorization) {
    url.searchParams.set("api_key", key);
  }

  const cacheKey = url.toString();
  if (!signal && cache.has(cacheKey)) {
    return cache.get(cacheKey) as Promise<T>;
  }

  const request = (async () => {
    const response = await fetch(url, {
      headers: { Accept: "application/json", ...authHeaders(key) },
      signal,
    });
    if (!response.ok) {
      let detail = "";
      try {
        const body = await response.json();
        detail = body?.status_message || "";
      } catch {
        // ignore
      }
      throw new Error(
        detail
          ? `TMDB returned HTTP ${response.status}: ${detail}`
          : `TMDB returned HTTP ${response.status}`,
      );
    }
    return (await response.json()) as T;
  })();

  if (!signal) {
    cache.set(cacheKey, request);
    request.catch(() => cache.delete(cacheKey));
  }
  return request;
}

async function results(
  path: string,
  params: Record<string, string | number | undefined> = {},
): Promise<MediaItem[]> {
  const data = await getJson<{ results?: MediaItem[] }>(path, params);
  return data.results || [];
}

export const tmdb = {
  trendingMovies: (page = 1) => results("/trending/movie/week", { page }),
  popularMovies: (page = 1) => results("/movie/popular", { page }),
  topRatedMovies: (page = 1) => results("/movie/top_rated", { page }),
  upcomingMovies: (page = 1) => results("/movie/upcoming", { page }),
  nowPlayingMovies: (page = 1) => results("/movie/now_playing", { page }),

  trendingSeries: (page = 1) => results("/trending/tv/week", { page }),
  popularSeries: (page = 1) => results("/tv/popular", { page }),
  topRatedSeries: (page = 1) => results("/tv/top_rated", { page }),
  onTheAirSeries: (page = 1) => results("/tv/on_the_air", { page }),
  airingTodaySeries: (page = 1) => results("/tv/airing_today", { page }),
  upcomingSeries: (page = 1) =>
    results("/discover/tv", {
      page,
      sort_by: "first_air_date.asc",
      "first_air_date.gte": new Date().toISOString().slice(0, 10),
      "vote_count.gte": 10,
    }),

  searchMulti: (query: string, page = 1) =>
    results("/search/multi", { query, page, include_adult: "false" }),
  searchMovies: (query: string, page = 1) =>
    results("/search/movie", { query, page, include_adult: "false" }),
  searchSeries: (query: string, page = 1) =>
    results("/search/tv", { query, page, include_adult: "false" }),

  genres: async (type: MediaType): Promise<Genre[]> => {
    const data = await getJson<{ genres?: Genre[] }>(`/genre/${type}/list`);
    return data.genres || [];
  },

  discover: (type: MediaType, params: Record<string, string | number | undefined>) =>
    results(`/discover/${type}`, params),

  providerMovies: (providerId: number | string, page = 1) =>
    results("/discover/movie", {
      with_watch_providers: providerId,
      watch_region: "US",
      page,
    }),
  providerSeries: (providerId: number | string, page = 1) =>
    results("/discover/tv", {
      with_watch_providers: providerId,
      watch_region: "US",
      page,
    }),

  async details(type: MediaType, id: string | number, signal?: AbortSignal): Promise<TitleDetails> {
    const raw = await getJson<Record<string, any>>(
      `/${type}/${id}`,
      {
        append_to_response: "credits,videos,similar,recommendations",
      },
      signal,
    );

    const videos: VideoItemLike[] = raw.videos?.results || [];
    const trailer =
      videos.find(
        (video) =>
          video.site === "YouTube" &&
          video.type === "Trailer" &&
          video.official,
      ) ||
      videos.find(
        (video) => video.site === "YouTube" && video.type === "Trailer",
      ) ||
      videos.find(
        (video) => video.site === "YouTube" && video.type === "Teaser",
      );

    return {
      id: raw.id,
      mediaType: type,
      title: type === "movie" ? raw.title || "Untitled" : raw.name || "Untitled",
      tagline: raw.tagline || "",
      overview: raw.overview || "",
      poster_path: raw.poster_path || null,
      backdrop_path: raw.backdrop_path || null,
      releaseDate: type === "movie" ? raw.release_date : raw.first_air_date,
      vote_average: raw.vote_average || 0,
      runtime: raw.runtime,
      status: raw.status,
      genres: raw.genres || [],
      seasons: raw.seasons || [],
      number_of_seasons: raw.number_of_seasons,
      number_of_episodes: raw.number_of_episodes,
      cast: (raw.credits?.cast || []).slice(0, 18),
      trailerKey: trailer?.key,
      recommendations: (raw.recommendations?.results || []).map(
        (item: MediaItem) => ({ ...item, media_type: type }),
      ),
      similar: (raw.similar?.results || []).map((item: MediaItem) => ({
        ...item,
        media_type: type,
      })),
    };
  },

  async seasonEpisodes(
    seriesId: string | number,
    seasonNumber: number,
    signal?: AbortSignal,
  ): Promise<Episode[]> {
    const raw = await getJson<{ episodes?: Episode[] }>(
      `/tv/${seriesId}/season/${seasonNumber}`,
      {},
      signal,
    );
    return raw.episodes || [];
  },
};

interface VideoItemLike {
  key: string;
  site?: string;
  type?: string;
  official?: boolean;
}
