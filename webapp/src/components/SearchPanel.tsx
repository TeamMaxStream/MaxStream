import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { MediaItem } from "../types";
import { isTmdbConfigured, tmdb, itemTitle, itemYear, posterUrl } from "../lib/tmdb";
import { filterForKids } from "../lib/kidsFilter";
import { detailsPath } from "../lib/navigation";
import { SearchIcon, CloseIcon } from "./AppIcon";

const SUGGESTIONS = [
  "The Boys",
  "Inception",
  "Breaking Bad",
  "Dune",
  "Arcane",
  "Interstellar",
];

interface Props {
  open: boolean;
  onClose: () => void;
}

export default function SearchPanel({ open, onClose }: Props) {
  const navigate = useNavigate();
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MediaItem[]>([]);
  const [recommended, setRecommended] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    if (!isTmdbConfigured()) return;
    let cancelled = false;
    tmdb
      .trendingMovies(1)
      .then((items) => {
        if (cancelled) return;
        setRecommended(filterForKids(items).slice(0, 12));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      setQuery(input.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [input, open]);

  useEffect(() => {
    if (!open) return;
    if (!query) {
      setResults([]);
      setError("");
      setLoading(false);
      return;
    }
    if (!isTmdbConfigured()) {
      setError("TMDB is not configured.");
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError("");
    tmdb
      .searchMulti(query)
      .then((items) => {
        if (cancelled) return;
        setResults(
          filterForKids(
            items.filter(
              (item) => item.media_type === "movie" || item.media_type === "tv",
            ),
          ),
        );
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setError(err.message || "Search failed");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [query, open]);

  useEffect(() => {
    if (!open) {
      setInput("");
      setQuery("");
      setResults([]);
      setError("");
    }
  }, [open]);

  if (!open) return null;

  const goFull = () => {
    if (input.trim()) {
      navigate(`/search?q=${encodeURIComponent(input.trim())}`);
      onClose();
    }
  };

  return (
    <div className="search-panel-backdrop" onClick={onClose} aria-hidden="true">
      <div
        className="search-panel"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Search"
      >
        <div className="search-panel-header">
          <SearchIcon />
          <input
            type="search"
            placeholder="Search movies and series…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") goFull();
              if (e.key === "Escape") onClose();
            }}
            autoFocus
            aria-label="Search movies and series"
          />
          {input && (
            <button
              type="button"
              className="clear-input"
              onClick={() => setInput("")}
              aria-label="Clear search"
            >
              ×
            </button>
          )}
          <button
            type="button"
            className="search-panel-close"
            onClick={onClose}
            aria-label="Close search"
          >
            <CloseIcon />
          </button>
        </div>

        {!query && (
          <div className="search-panel-body">
            <div className="search-panel-section">
              <p>Try a title:</p>
              <div className="chip-row">
                {SUGGESTIONS.map((title) => (
                  <button
                    type="button"
                    className="chip"
                    key={title}
                    onClick={() => setInput(title)}
                  >
                    {title}
                  </button>
                ))}
              </div>
            </div>
            {recommended.length > 0 && (
              <div className="search-panel-section">
                <p>Recommended for you</p>
                <div className="search-panel-grid">
                  {recommended.map((item) => {
                    const type = item.media_type === "tv" ? "tv" : "movie";
                    return (
                      <Link
                        key={`${item.media_type}-${item.id}`}
                        className="search-panel-card"
                        to={detailsPath(type, item.id)}
                        onClick={onClose}
                      >
                        <div className="search-panel-poster">
                          {posterUrl(item.poster_path) ? (
                            <img
                              src={posterUrl(item.poster_path)}
                              alt={itemTitle(item)}
                              loading="lazy"
                            />
                          ) : (
                            <div className="poster-fallback">
                              {itemTitle(item).slice(0, 1)}
                            </div>
                          )}
                        </div>
                        <p className="search-panel-title">{itemTitle(item)}</p>
                        <p className="search-panel-year">{itemYear(item)}</p>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {query && (
          <div className="search-panel-body">
            {error && <div className="notice error">{error}</div>}
            {loading && (
              <div className="search-panel-grid">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div className="media-card skeleton-card" key={i}>
                    <div className="skeleton-poster" />
                    <div className="skeleton-line" />
                  </div>
                ))}
              </div>
            )}
            {!loading && results.length === 0 && !error && (
              <div className="empty-state">
                <p>No results for “{query}”.</p>
              </div>
            )}
            {!loading && results.length > 0 && (
              <>
                <div className="search-panel-grid">
                  {results.slice(0, 12).map((item) => {
                    const type = item.media_type === "tv" ? "tv" : "movie";
                    return (
                      <Link
                        key={`${item.media_type}-${item.id}`}
                        className="search-panel-card"
                        to={detailsPath(type, item.id)}
                        onClick={onClose}
                      >
                        <div className="search-panel-poster">
                          {posterUrl(item.poster_path) ? (
                            <img
                              src={posterUrl(item.poster_path)}
                              alt={itemTitle(item)}
                              loading="lazy"
                            />
                          ) : (
                            <div className="poster-fallback">
                              {itemTitle(item).slice(0, 1)}
                            </div>
                          )}
                        </div>
                        <p className="search-panel-title">{itemTitle(item)}</p>
                        <p className="search-panel-year">{itemYear(item)}</p>
                      </Link>
                    );
                  })}
                </div>
                {results.length > 12 && (
                  <div className="search-panel-more">
                    <button type="button" className="button secondary" onClick={goFull}>
                      See all results
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
