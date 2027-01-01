import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { MediaItem, WatchProgress } from "../types";
import { isTmdbConfigured, tmdb } from "../lib/tmdb";
import { filterForKids } from "../lib/kidsFilter";
import {
  getContinueWatching,
  removeProgress,
  subscribeStorage,
} from "../lib/storage";
import HeroBanner from "../components/HeroBanner";
import MediaRow from "../components/MediaRow";
import ContinueCard from "../components/ContinueCard";
import StreamingProviders from "../components/StreamingProviders";
import AppPromo from "../components/AppPromo";

interface HomeData {
  hero: MediaItem[];
  trendingMovies: MediaItem[];
  popularMovies: MediaItem[];
  topRatedMovies: MediaItem[];
  comingSoon: MediaItem[];
  trendingSeries: MediaItem[];
}

const EMPTY: HomeData = {
  hero: [],
  trendingMovies: [],
  popularMovies: [],
  topRatedMovies: [],
  comingSoon: [],
  trendingSeries: [],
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
        upcomingMovies1,
        upcomingMovies2,
        trendingSeries,
        upcomingSeries1,
        upcomingSeries2,
      ] = await Promise.all([
        safe(() => tmdb.trendingMovies()),
        safe(() => tmdb.popularMovies()),
        safe(() => tmdb.topRatedMovies()),
        safe(() => tmdb.upcomingMovies(1)),
        safe(() => tmdb.upcomingMovies(2)),
        safe(() => tmdb.trendingSeries()),
        safe(() => tmdb.upcomingSeries(1)),
        safe(() => tmdb.upcomingSeries(2)),
      ]);
      if (cancelled) return;

      const upcomingMovies = [...upcomingMovies1, ...upcomingMovies2];
      const upcomingSeries = [...upcomingSeries1, ...upcomingSeries2];

      const today = new Date().toISOString().slice(0, 10);
      const future = (item: MediaItem, dateField: "release_date" | "first_air_date") =>
        Boolean(item[dateField] && item[dateField]! > today);
      const seen = new Set<string>();
      const comingSoon = [
        ...upcomingMovies
          .filter((item) => future(item, "release_date"))
          .map((item) => ({ ...item, media_type: "movie" as const })),
        ...upcomingSeries
          .filter((item) => future(item, "first_air_date"))
          .map((item) => ({ ...item, media_type: "tv" as const })),
      ]
        .filter((item) => {
          const key = `${item.media_type}-${item.id}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .sort((a, b) => {
          const da = a.release_date || a.first_air_date || "";
          const db = b.release_date || b.first_air_date || "";
          return da.localeCompare(db);
        });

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

      const total = trendingMovies.length + popularMovies.length;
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
        comingSoon,
        trendingSeries: trendingSeries.map((item) => ({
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

  const filteredTrendingMovies = filterForKids(data.trendingMovies);
  const filteredPopularMovies = filterForKids(data.popularMovies);
  const filteredTopRatedMovies = filterForKids(data.topRatedMovies);
  const filteredComingSoon = filterForKids(data.comingSoon);
  const filteredHero = filterForKids(data.hero);
  const filteredTrendingSeries = filterForKids(data.trendingSeries);

  const removeContinue = (progress: WatchProgress) => {
    removeProgress(progress.key);
    setContinueWatching(getContinueWatching());
  };

  return (
    <div className="home-page">
      <HeroBanner items={filteredHero} loading={loading} />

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

      <StreamingProviders />

      <AppPromo />

      <MediaRow
        title="Trending Movies"
        items={filteredTrendingMovies}
        mediaType="movie"
        loading={loading}
        seeMoreTo="/list/trending-movies"
      />
      <MediaRow
        title="Popular Movies"
        items={filteredPopularMovies}
        mediaType="movie"
        loading={loading}
        seeMoreTo="/list/popular-movies"
      />
      <MediaRow
        title="Top Rated Movies"
        items={filteredTopRatedMovies}
        mediaType="movie"
        loading={loading}
        seeMoreTo="/list/top-rated-movies"
      />
      <MediaRow
        title="Trending TV"
        items={filteredTrendingSeries}
        mediaType="tv"
        loading={loading}
        seeMoreTo="/list/trending-series"
      />
      <MediaRow
        title="Coming Soon"
        items={filteredComingSoon}
        loading={loading}
        seeMoreTo="/list/coming-soon"
      />
    </div>
  );
}
