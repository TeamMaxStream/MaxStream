import { useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import type { MediaType } from "../types";
import { isTmdbConfigured } from "../lib/tmdb";
import { MEDIA_LISTS } from "../lib/lists";
import { filterForKids } from "../lib/kidsFilter";
import { usePagedList } from "../lib/usePagedList";
import MediaCard from "../components/MediaCard";
import { ArrowLeftIcon } from "../components/AppIcon";

export default function ListPage() {
  const params = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const list = MEDIA_LISTS[params.listId || ""];

  if (!list) {
    return (
      <div className="list-page">
        <div className="notice error">
          <p>List not found.</p>
          <Link className="button secondary small" to="/">
            Back to home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <ListContent
      listId={list.id}
      title={list.title}
      subtitle={list.subtitle}
      mediaType={list.mediaType}
      fetchPage={list.fetchPage}
      onBack={() => {
        if (location.key && location.key !== "default") navigate(-1);
        else navigate("/", { replace: true });
      }}
    />
  );
}

interface ContentProps {
  listId: string;
  title: string;
  subtitle: string;
  mediaType?: MediaType;
  fetchPage: (page: number) => Promise<import("../types").MediaItem[]>;
  onBack: () => void;
}

function ListContent({
  listId,
  title,
  subtitle,
  mediaType,
  fetchPage,
  onBack,
}: ContentProps) {
  const { items, loading, loadingMore, error, hasMore, loadMore, sentinelRef } =
    usePagedList(`list:${listId}`, isTmdbConfigured() ? fetchPage : () => Promise.resolve([]), mediaType);

  const isComingSoon = listId === "coming-soon";
  const kidFilteredItems = filterForKids(items);
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());

  const itemReleaseYear = (item: import("../types").MediaItem): number | null => {
    const date = item.release_date || item.first_air_date;
    if (!date) return null;
    const year = new Date(`${date}T00:00:00`).getFullYear();
    return Number.isFinite(year) ? year : null;
  };
  const currentYear = new Date().getFullYear();
  const availableYears = Array.from(
    new Set(
      kidFilteredItems
        .map((item) => itemReleaseYear(item))
        .filter((year): year is number => year !== null),
    ),
  );
  const yearOptions = Array.from(
    new Set([currentYear, currentYear + 1, ...availableYears]),
  ).sort((a, b) => a - b);
  const visibleItems = isComingSoon
    ? kidFilteredItems.filter((item) => itemReleaseYear(item) === selectedYear)
    : kidFilteredItems;

  return (
    <div className="list-page">
      <div className="page-heading list-heading">
        <button type="button" className="icon-button back-button" onClick={onBack} aria-label="Go back">
          <ArrowLeftIcon />
        </button>
        <div>
          <h1>{title}</h1>
          <p>{subtitle}</p>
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

      {loading && (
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

      {isComingSoon && (
        <div className="filter-row year-filter-row">
          {yearOptions.map((year) => (
            <button
              key={year}
              type="button"
              className={`chip ${selectedYear === year ? "active" : ""}`}
              onClick={() => setSelectedYear(year)}
            >
              {year}
            </button>
          ))}
        </div>
      )}

      {!loading && !error && visibleItems.length === 0 && isTmdbConfigured() && (
        <div className="empty-state">
          <p>No titles found.</p>
        </div>
      )}

      {!loading && visibleItems.length > 0 && (
        <>
          <div className="poster-grid">
            {visibleItems.map((item) => {
              const type: MediaType =
                item.media_type === "tv" ? "tv" : mediaType || "movie";
              return (
                <MediaCard
                  key={`${item.media_type || mediaType || "movie"}-${item.id}`}
                  item={item}
                  mediaType={type}
                />
              );
            })}
          </div>
          <div className="list-footer" ref={sentinelRef}>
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
