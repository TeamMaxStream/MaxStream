import { useEffect, useState } from "react";
import type { MediaItem } from "../types";
import { isTmdbConfigured, tmdb } from "../lib/tmdb";
import HeroBanner from "../components/HeroBanner";
import MediaRow from "../components/MediaRow";

interface SeriesData {
  hero: MediaItem[];
  trending: MediaItem[];
  popular: MediaItem[];
  topRated: MediaItem[];
  onTheAir: MediaItem[];
  airingToday: MediaItem[];
  upcoming: MediaItem[];
}

const EMPTY: SeriesData = {
  hero: [],
  trending: [],
  popular: [],
  topRated: [],
  onTheAir: [],
  airingToday: [],
  upcoming: [],
};

export default function SeriesPage() {
  const [data, setData] = useState<SeriesData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isTmdbConfigured()) {
      setLoading(false);
      setError("TMDB is not configured. Set TMDB_API_KEY in Vercel.");
      return;
    }
    let cancelled = false;
    const safe = async (fn: () => Promise<MediaItem[]>) => {
      try {
        return await fn();
      } catch {
        return [] as MediaItem[];
      }
    };
    const withType = (items: MediaItem[]) =>
      items.map((item) => ({ ...item, media_type: "tv" as const }));

    (async () => {
      const [trending, popular, topRated, onTheAir, airingToday, upcoming] =
        await Promise.all([
          safe(() => tmdb.trendingSeries()),
          safe(() => tmdb.popularSeries()),
          safe(() => tmdb.topRatedSeries()),
          safe(() => tmdb.onTheAirSeries()),
          safe(() => tmdb.airingTodaySeries()),
          safe(() => tmdb.upcomingSeries()),
        ]);
      if (cancelled) return;
      const trendingTyped = withType(trending);
      if (trendingTyped.length === 0 && popular.length === 0) {
        setError("Could not load series from TMDB.");
        setLoading(false);
        return;
      }
      setData({
        hero: trendingTyped
          .filter((item) => item.backdrop_path)
          .slice(0, 5),
        trending: trendingTyped,
        popular: withType(popular),
        topRated: withType(topRated),
        onTheAir: withType(onTheAir),
        airingToday: withType(airingToday),
        upcoming: withType(upcoming),
      });
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="series-page">
      <HeroBanner items={data.hero} loading={loading} />
      {error && <div className="notice error">{error}</div>}
      <MediaRow
        title="Trending Series"
        items={data.trending}
        mediaType="tv"
        loading={loading}
        seeMoreTo="/list/trending-series"
      />
      <MediaRow
        title="Popular Series"
        items={data.popular}
        mediaType="tv"
        loading={loading}
        seeMoreTo="/list/popular-series"
      />
      <MediaRow
        title="On The Air"
        items={data.onTheAir}
        mediaType="tv"
        loading={loading}
        seeMoreTo="/list/on-the-air"
      />
      <MediaRow
        title="Airing Today"
        items={data.airingToday}
        mediaType="tv"
        loading={loading}
        seeMoreTo="/list/airing-today"
      />
      <MediaRow
        title="Top Rated Series"
        items={data.topRated}
        mediaType="tv"
        loading={loading}
        seeMoreTo="/list/top-rated-series"
      />
      <MediaRow
        title="Upcoming Series"
        items={data.upcoming}
        mediaType="tv"
        loading={loading}
        seeMoreTo="/list/upcoming-series"
      />
    </div>
  );
}
