import type { MediaItem, MediaType } from "../types";
import { tmdb } from "./tmdb";

export interface ListDef {
  id: string;
  title: string;
  subtitle: string;
  mediaType?: MediaType;
  fetchPage: (page: number) => Promise<MediaItem[]>;
}

const withType = (items: MediaItem[], type: MediaType): MediaItem[] =>
  items.map((item) => ({ ...item, media_type: type }));

const filterUnreleased = (
  items: MediaItem[],
  field: "release_date" | "first_air_date",
): MediaItem[] => {
  const today = new Date().toISOString().slice(0, 10);
  return items.filter((item) => Boolean(item[field] && item[field]! > today));
};

export const MEDIA_LISTS: Record<string, ListDef> = {
  "trending-movies": {
    id: "trending-movies",
    title: "Trending Movies",
    subtitle: "Movies trending this week.",
    mediaType: "movie",
    fetchPage: (page) => tmdb.trendingMovies(page).then((list) => withType(list, "movie")),
  },
  "popular-movies": {
    id: "popular-movies",
    title: "Popular Movies",
    subtitle: "What people are watching now.",
    mediaType: "movie",
    fetchPage: (page) => tmdb.popularMovies(page).then((list) => withType(list, "movie")),
  },
  "top-rated-movies": {
    id: "top-rated-movies",
    title: "Top Rated Movies",
    subtitle: "The highest rated movies.",
    mediaType: "movie",
    fetchPage: (page) => tmdb.topRatedMovies(page).then((list) => withType(list, "movie")),
  },
  "coming-soon": {
    id: "coming-soon",
    title: "Coming Soon",
    subtitle: "Movies and series that release soon.",
    fetchPage: async (page) => {
      const pageSize = 3;
      const startPage = (page - 1) * pageSize + 1;
      const pages = Array.from(
        { length: pageSize },
        (_, index) => startPage + index,
      );
      const [moviePages, seriesPages] = await Promise.all([
        Promise.all(pages.map((pageNumber) => tmdb.upcomingMovies(pageNumber))),
        Promise.all(pages.map((pageNumber) => tmdb.upcomingSeries(pageNumber))),
      ]);
      const movies = moviePages.flat();
      const series = seriesPages.flat();
      const seen = new Set<string>();
      const combined = [
        ...filterUnreleased(movies, "release_date").map((item) => ({
          ...item,
          media_type: "movie" as const,
        })),
        ...filterUnreleased(series, "first_air_date").map((item) => ({
          ...item,
          media_type: "tv" as const,
        })),
      ].filter((item) => {
        const key = `${item.media_type}-${item.id}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      return combined.sort((a, b) => {
        const da = a.release_date || a.first_air_date || "";
        const db = b.release_date || b.first_air_date || "";
        return da.localeCompare(db);
      });
    },
  },
  "trending-series": {
    id: "trending-series",
    title: "Trending Series",
    subtitle: "Series trending this week.",
    mediaType: "tv",
    fetchPage: (page) => tmdb.trendingSeries(page).then((list) => withType(list, "tv")),
  },
  "popular-series": {
    id: "popular-series",
    title: "Popular Series",
    subtitle: "The most watched series.",
    mediaType: "tv",
    fetchPage: (page) => tmdb.popularSeries(page).then((list) => withType(list, "tv")),
  },
  "top-rated-series": {
    id: "top-rated-series",
    title: "Top Rated Series",
    subtitle: "The highest rated series.",
    mediaType: "tv",
    fetchPage: (page) => tmdb.topRatedSeries(page).then((list) => withType(list, "tv")),
  },
  "on-the-air": {
    id: "on-the-air",
    title: "On The Air",
    subtitle: "Series with episodes airing now.",
    mediaType: "tv",
    fetchPage: (page) => tmdb.onTheAirSeries(page).then((list) => withType(list, "tv")),
  },
  "airing-today": {
    id: "airing-today",
    title: "Airing Today",
    subtitle: "Series with an episode today.",
    mediaType: "tv",
    fetchPage: (page) => tmdb.airingTodaySeries(page).then((list) => withType(list, "tv")),
  },
  "upcoming-series": {
    id: "upcoming-series",
    title: "Upcoming Series",
    subtitle: "Series that start soon.",
    mediaType: "tv",
    fetchPage: (page) => tmdb.upcomingSeries(page).then((list) => withType(list, "tv")),
  },
};
