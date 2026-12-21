import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { MediaItem } from "../types";
import { isTmdbConfigured, tmdb } from "../lib/tmdb";
import { filterForKids } from "../lib/kidsFilter";
import MediaCard from "../components/MediaCard";
import { SearchIcon } from "../components/AppIcon";

type Filter = "all" | "movie" | "tv";

const SUGGESTIONS = [
  "The Boys",
  "Inception",
  "Breaking Bad",
  "Dune",
  "Arcane",
  "Interstellar",
];

export default function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get("q") || "";
  const [input, setInput] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery.trim());
  const [filter, setFilter] = useState<Filter>("all");
  const [results, setResults] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = input.trim();
      setQuery(next);
      if (next) setSearchParams({ q: next }, { replace: true });
      else setSearchParams({}, { replace: true });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [input, setSearchParams]);

  useEffect(() => {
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
          items.filter(
            (item) => item.media_type === "movie" || item.media_type === "tv",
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
  }, [query]);

  const kidFilteredResults = filterForKids(results);
  const filtered =
    filter === "all"
      ? kidFilteredResults
      : kidFilteredResults.filter((item) => item.media_type === filter);

  return (
    <div className="search-page">
      <div className="page-heading">
        <h1>Search</h1>
        <p>Find movies and series by title.</p>
      </div>

      <div className="search-box">
        <SearchIcon />
        <input
          type="search"
          placeholder="Search movies and series…"
          value={input}
          onChange={(event) => setInput(event.target.value)}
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
      </div>

      {!query && (
        <div className="suggestions">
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
      )}

      {query && (
        <div className="filter-row" role="tablist" aria-label="Result type">
          {(
            [
              ["all", "All"],
              ["movie", "Movies"],
              ["tv", "Series"],
            ] as [Filter, string][]
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={filter === value ? "chip active" : "chip"}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {error && <div className="notice error">{error}</div>}

      {loading && (
        <div className="poster-grid">
          {Array.from({ length: 10 }).map((_, index) => (
            <div className="media-card skeleton-card" key={index}>
              <div className="skeleton-poster" />
              <div className="skeleton-line" />
              <div className="skeleton-line short" />
            </div>
          ))}
        </div>
      )}

      {!loading && query && !error && filtered.length === 0 && (
        <div className="empty-state">
          <p>No movies or series found for “{query}”.</p>
        </div>
      )}

      {!loading && filtered.length > 0 && (
        <div className="poster-grid">
          {filtered.map((item) => (
            <MediaCard
              key={`${item.media_type}-${item.id}`}
              item={item}
              mediaType={item.media_type === "tv" ? "tv" : "movie"}
            />
          ))}
        </div>
      )}
    </div>
  );
}
