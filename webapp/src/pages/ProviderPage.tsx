import { useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import type { MediaType } from "../types";
import { isTmdbConfigured, tmdb } from "../lib/tmdb";
import { findProvider, providerLogoUrl } from "../lib/providers";
import { usePagedList } from "../lib/usePagedList";
import MediaCard from "../components/MediaCard";
import { ArrowLeftIcon } from "../components/AppIcon";

type Tab = "movie" | "tv";

export default function ProviderPage() {
  const params = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const provider = findProvider(params.providerId || "");
  const [tab, setTab] = useState<Tab>("movie");

  if (!provider) {
    return (
      <div className="list-page">
        <div className="notice error">
          <p>Provider not found.</p>
          <Link className="button secondary small" to="/">
            Back to home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <ProviderContent
      key={provider.id}
      providerId={provider.id}
      providerName={provider.name}
      providerColor={provider.color}
      providerLogo={providerLogoUrl(provider.logoPath)}
      tab={tab}
      onTabChange={setTab}
      onBack={() => {
        if (location.key && location.key !== "default") navigate(-1);
        else navigate("/", { replace: true });
      }}
    />
  );
}

interface ContentProps {
  providerId: number;
  providerName: string;
  providerColor: string;
  providerLogo: string;
  tab: Tab;
  onTabChange: (tab: Tab) => void;
  onBack: () => void;
}

function ProviderContent({
  providerId,
  providerName,
  providerColor,
  providerLogo,
  tab,
  onTabChange,
  onBack,
}: ContentProps) {
  const mediaType: MediaType = tab;
  const fetchPage = isTmdbConfigured()
    ? (page: number) =>
        tab === "movie"
          ? tmdb.providerMovies(providerId, page)
          : tmdb.providerSeries(providerId, page)
    : () => Promise.resolve([]);

  const { items, loading, loadingMore, error, hasMore, loadMore, sentinelRef } =
    usePagedList(`provider:${providerId}:${tab}`, fetchPage, mediaType);

  return (
    <div className="list-page provider-page">
      <div className="page-heading list-heading">
        <button type="button" className="icon-button back-button" onClick={onBack} aria-label="Go back">
          <ArrowLeftIcon />
        </button>
        <span className="provider-logo provider-page-logo" style={{ background: providerColor }}>
          <img
            src={providerLogo}
            alt=""
            onError={(event) => {
              event.currentTarget.style.display = "none";
            }}
          />
          <span className="provider-initial">{providerName.slice(0, 1)}</span>
        </span>
        <div>
          <h1>{providerName}</h1>
          <p>Movies and series streaming on {providerName}.</p>
        </div>
      </div>

      <div className="provider-tabs" role="tablist" aria-label="Provider content type">
        {(
          [
            ["movie", "Movies"],
            ["tv", "TV Shows"],
          ] as [Tab, string][]
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            className={tab === value ? "provider-tab active" : "provider-tab"}
            style={tab === value ? { borderBottomColor: providerColor } : undefined}
            onClick={() => onTabChange(value)}
          >
            {label}
          </button>
        ))}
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

      {!loading && !error && items.length === 0 && isTmdbConfigured() && (
        <div className="empty-state">
          <p>No titles found for this provider.</p>
        </div>
      )}

      {!loading && items.length > 0 && (
        <>
          <div className="poster-grid">
            {items.map((item) => (
              <MediaCard
                key={`${tab}-${item.id}`}
                item={item}
                mediaType={mediaType}
              />
            ))}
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
