import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Genre, MediaItem, MediaType } from "../types";
import { isTmdbConfigured, tmdb } from "../lib/tmdb";
import MediaCard from "../components/MediaCard";
import { filterForKids } from "../lib/kidsFilter";
import { ArrowLeftIcon } from "../components/AppIcon";

type BrowseType = "movie" | "tv";

export default function GenrePage() {
  const navigate = useNavigate();
  const [browseType, setBrowseType] = useState<BrowseType>("movie");
  const [genres, setGenres] = useState<Genre[]>([]);
  const [selectedGenre, setSelectedGenre] = useState<Genre | null>(null);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [loadingGenres, setLoadingGenres] = useState(false);
  const [loadingItems, setLoadingItems] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isTmdbConfigured()) return;
    let cancelled = false;
    setLoadingGenres(true);
    setError("");
    setGenres([]);
    setSelectedGenre(null);
    setItems([]);
    setPage(1);
    setHasMore(true);

    tmdb
      .genres(browseType)
      .then((list) => {
        if (cancelled) return;
        setGenres(list);
        if (list.length > 0) {
          setSelectedGenre(list[0]);
        }
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setError(err.message || "Could not load genres.");
      })
      .finally(() => {
        if (!cancelled) setLoadingGenres(false);
      });

    return () => {
      cancelled = true;
    };
  }, [browseType]);

  useEffect(() => {
    if (!isTmdbConfigured() || !selectedGenre) return;
    let cancelled = false;
    setLoadingItems(true);
    setError("");
    setItems([]);
    setPage(1);
    setHasMore(true);

    tmdb
      .discover(browseType, { with_genres: selectedGenre.id, page: 1 })
      .then((list) => {
        if (cancelled) return;
        setItems(filterForKids(list.map((item) => ({ ...item, media_type: browseType }))));
        setHasMore(list.length > 0);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setError(err.message || "Could not load titles.");
      })
      .finally(() => {
        if (!cancelled) setLoadingItems(false);
      });

    return () => {
      cancelled = true;
    };
  }, [browseType, selectedGenre]);

  const loadMore = async () => {
    if (!selectedGenre || loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const list = await tmdb.discover(browseType, {
        with_genres: selectedGenre.id,
        page: nextPage,
      });
      const mapped = filterForKids(
        list.map((item) => ({ ...item, media_type: browseType })),
      );
      setItems((previous) => {
        const seen = new Set(previous.map((item) => `${item.media_type}-${item.id}`));
        const fresh = mapped.filter((item) => {
          const key = `${item.media_type}-${item.id}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        return [...previous, ...fresh];
      });
      setPage(nextPage);
      setHasMore(list.length > 0);
    } catch (err) {
      setError((err as Error).message || "Could not load more titles.");
    } finally {
      setLoadingMore(false);
    }
  };

  const visibleType: MediaType = browseType;

  return (
    <div className="list-page">
      <div className="page-heading list-heading">
        <button
          type="button"
          className="icon-button back-button"
          onClick={() => {
            if (window.history.length > 1) navigate(-1);
            else navigate("/", { replace: true });
          }}
          aria-label="Go back"
        >
          <ArrowLeftIcon />
        </button>
        <div>
          <h1>Browse by Genre</h1>
          <p>Movies and series grouped by genre.</p>
        </div>
      </div>

      {!isTmdbConfigured() && (
        <div className="notice error">
          <p>TMDB is not configured. Set TMDB_API_KEY in Vercel.</p>
        </div>
      )}

      {error && (
        <div className="notice error">
          <p>{error}</p>
        </div>
      )}

      <div className="filter-row">
        {(["movie", "tv"] as BrowseType[]).map((type) => (
          <button
            key={type}
            type="button"
            className={`chip ${browseType === type ? "active" : ""}`}
            onClick={() => setBrowseType(type)}
          >
            {type === "movie" ? "Movies" : "Series"}
          </button>
        ))}
      </div>

      {loadingGenres ? (
        <div className="poster-grid">
          {Array.from({ length: 6 }).map((_, index) => (
            <div className="media-card skeleton-card" key={index}>
              <div className="skeleton-poster" />
            </div>
          ))}
        </div>
      ) : (
        <div className="filter-row">
          {genres.map((genre) => (
            <button
              key={genre.id}
              type="button"
              className={`chip ${selectedGenre?.id === genre.id ? "active" : ""}`}
              onClick={() => setSelectedGenre(genre)}
            >
              {genre.name}
            </button>
          ))}
        </div>
      )}

      {loadingItems && (
        <div className="poster-grid">
          {Array.from({ length: 18 }).map((_, index) => (
            <div className="media-card skeleton-card" key={index}>
              <div className="skeleton-poster" />
              <div className="skeleton-line" />
              <div className="skeleton-line short" />
            </div>
          ))}
        </div>
      )}

      {!loadingItems && !error && items.length === 0 && isTmdbConfigured() && (
        <div className="empty-state">
          <p>No titles found.</p>
        </div>
      )}

      {!loadingItems && items.length > 0 && (
        <>
          <div className="poster-grid">
            {items.map((item) => (
              <MediaCard
                key={`${item.media_type || browseType}-${item.id}`}
                item={item}
                mediaType={visibleType}
              />
            ))}
          </div>
          <div className="list-footer">
            {loadingMore ? (
              <div className="list-loading">
                <span className="spinner small" />
                <span>Loading more…</span>
              </div>
            ) : hasMore ? (
              <button
                type="button"
                className="button secondary small"
                onClick={() => void loadMore()}
              >
                Load more
              </button>
            ) : (
              <p className="list-end">You have reached the end.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}