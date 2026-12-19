import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { MediaItem, WatchProgress } from "../types";
import { isTmdbConfigured, tmdb } from "../lib/tmdb";
import {
  getContinueWatching,
  removeProgress,
  subscribeStorage,
} from "../lib/storage";
import HeroBanner from "../components/HeroBanner";
import MediaRow from "../components/MediaRow";
import ContinueCard from "../components/ContinueCard";

interface HomeData {
  hero: MediaItem[];
  trendingMovies: MediaItem[];
  popularMovies: MediaItem[];
  topRatedMovies: MediaItem[];
  nowPlaying: MediaItem[];
  comingSoon: MediaItem[];
  trendingSeries: MediaItem[];
  popularSeries: MediaItem[];
  topRatedSeries: MediaItem[];
  onTheAir: MediaItem[];
}

const EMPTY: HomeData = {
  hero: [],
  trendingMovies: [],
  popularMovies: [],
  topRatedMovies: [],
  nowPlaying: [],
  comingSoon: [],
  trendingSeries: [],
  popularSeries: [],
  topRatedSeries: [],
  onTheAir: [],
};

export default function HomePage() {
  const [data, setData] = useState<HomeData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [continueWatching, setContinueWatching] = useState<WatchProgress[]>([]);

  useEffect(() => {
    const refresh = () => setContinueWatching(getContinueWatching());
    refresh();
    return subscribeStorage(refresh);
  }, []);

  useEffect(() => {
    if (!isTmdbConfigured()) {
      setLoading(false);
      setError(
        "TMDB is not configured. Set TMDB_API_KEY in Vercel (or VITE_TMDB_API_KEY in webapp/.env) and restart.",
      );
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

    (async () => {
      const [
        trendingMovies,
        popularMovies,
        topRatedMovies,
        upcomingMovies,
        nowPlaying,
        trendingSeries,
        popularSeries,
        topRatedSeries,
        onTheAir,
        upcomingSeries,
      ] = await Promise.all([
        safe(() => tmdb.trendingMovies()),
        safe(() => tmdb.popularMovies()),
        safe(() => tmdb.topRatedMovies()),
        safe(() => tmdb.upcomingMovies()),
        safe(() => tmdb.nowPlayingMovies()),
        safe(() => tmdb.trendingSeries()),
        safe(() => tmdb.popularSeries()),
        safe(() => tmdb.topRatedSeries()),
        safe(() => tmdb.onTheAirSeries()),
        safe(() => tmdb.upcomingSeries()),
      ]);
      if (cancelled) return;

      const today = new Date().toISOString().slice(0, 10);
      const future = (item: MediaItem, dateField: "release_date" | "first_air_date") =>
        Boolean(item[dateField] && item[dateField]! > today);
      const comingSoon = [
        ...upcomingMovies
          .filter((item) => future(item, "release_date"))
          .map((item) => ({ ...item, media_type: "movie" as const })),
        ...upcomingSeries
          .filter((item) => future(item, "first_air_date"))
          .map((item) => ({ ...item, media_type: "tv" as const })),
      ].sort(() => Math.random() - 0.5);

      const heroPool = [
        ...trendingMovies.slice(0, 4).map((item) => ({
          ...item,
          media_type: "movie" as const,
        })),
        ...trendingSeries.slice(0, 3).map((item) => ({
          ...item,
          media_type: "tv" as const,
        })),
      ]
        .filter((item) => item.backdrop_path)
        .sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0))
        .slice(0, 5);

      const total =
        trendingMovies.length +
        popularMovies.length +
        trendingSeries.length +
        popularSeries.length;
      if (total === 0) {
        if (!cancelled) {
          setError("Could not load titles from TMDB. Check your network and API key.");
          setLoading(false);
        }
        return;
      }

      setData({
        hero: heroPool,
        trendingMovies: trendingMovies.map((item) => ({
          ...item,
          media_type: "movie" as const,
        })),
        popularMovies: popularMovies.map((item) => ({
          ...item,
          media_type: "movie" as const,
        })),
        topRatedMovies: topRatedMovies.map((item) => ({
          ...item,
          media_type: "movie" as const,
        })),
        nowPlaying: nowPlaying.map((item) => ({
          ...item,
          media_type: "movie" as const,
        })),
        comingSoon,
        trendingSeries: trendingSeries.map((item) => ({
          ...item,
          media_type: "tv" as const,
        })),
        popularSeries: popularSeries.map((item) => ({
          ...item,
          media_type: "tv" as const,
        })),
        topRatedSeries: topRatedSeries.map((item) => ({
          ...item,
          media_type: "tv" as const,
        })),
        onTheAir: onTheAir.map((item) => ({
          ...item,
          media_type: "tv" as const,
        })),
      });
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const removeContinue = (progress: WatchProgress) => {
    removeProgress(progress.key);
    setContinueWatching(getContinueWatching());
  };

  return (
    <div className="home-page">
      <HeroBanner items={data.hero} loading={loading} />

      {error && (
        <div className="notice error">
          <p>{error}</p>
        </div>
      )}

      {continueWatching.length > 0 && (
        <section className="media-row">
          <div className="row-head">
            <h2>Continue Watching</h2>
            <Link className="text-link" to="/library">
              View library
            </Link>
          </div>
          <div className="continue-row">
            {continueWatching.slice(0, 10).map((progress) => (
              <ContinueCard
                key={progress.key}
                progress={progress}
                onRemove={() => removeContinue(progress)}
              />
            ))}
          </div>
        </section>
      )}

      <MediaRow title="Trending Movies" items={data.trendingMovies} mediaType="movie" loading={loading} />
      <MediaRow title="Popular Movies" items={data.popularMovies} mediaType="movie" loading={loading} />
      <MediaRow title="Now Playing" items={data.nowPlaying} mediaType="movie" loading={loading} />
      <MediaRow title="Top Rated Movies" items={data.topRatedMovies} mediaType="movie" loading={loading} />
      <MediaRow title="Coming Soon" items={data.comingSoon} loading={loading} />
      <MediaRow title="Trending Series" items={data.trendingSeries} mediaType="tv" loading={loading} />
      <MediaRow title="Popular Series" items={data.popularSeries} mediaType="tv" loading={loading} />
      <MediaRow title="On The Air" items={data.onTheAir} mediaType="tv" loading={loading} />
      <MediaRow title="Top Rated Series" items={data.topRatedSeries} mediaType="tv" loading={loading} />
    </div>
  );
}
