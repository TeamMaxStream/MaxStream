import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { WatchlistItem, WatchProgress } from "../types";
import {
  clearProgress,
  clearWatchlist,
  getContinueWatching,
  getWatchlist,
  removeFromWatchlist,
  removeProgress,
  subscribeStorage,
} from "../lib/storage";
import { useSyncState } from "../lib/useSyncState";
import { detailsPath } from "../lib/navigation";
import ContinueCard from "../components/ContinueCard";
import { TrashIcon } from "../components/AppIcon";

export default function LibraryPage() {
  const sync = useSyncState();
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [continueWatching, setContinueWatching] = useState<WatchProgress[]>([]);

  const reload = () => {
    setWatchlist(getWatchlist());
    setContinueWatching(getContinueWatching());
  };

  useEffect(() => {
    const refresh = () => reload();
    refresh();
    return subscribeStorage(refresh);
  }, []);

  const removeWatchlist = (item: WatchlistItem) => {
    removeFromWatchlist(item.tmdbId, item.mediaType);
    reload();
  };

  const removeContinue = (progress: WatchProgress) => {
    removeProgress(progress.key);
    reload();
  };

  return (
    <div className="library-page">
      <div className="page-heading">
        <h1>Library</h1>
        <p>
          {sync.user
            ? "Synced with your MaxStream account across your devices."
            : "Your list and progress are saved on this device. Sign in to sync them."}
        </p>
        <div className="row-actions" style={{ marginTop: 12 }}>
          <Link className="button secondary small" to="/history">
            Watch history
          </Link>
          <Link className="button secondary small" to="/settings">
            Settings
          </Link>
        </div>
      </div>

      <section className="library-section">
        <div className="row-head">
          <h2>Continue Watching</h2>
          {continueWatching.length > 0 && (
            <button
              type="button"
              className="text-button danger"
              onClick={() => {
                clearProgress();
                reload();
              }}
            >
              <TrashIcon width={16} height={16} />
              Clear history
            </button>
          )}
        </div>
        {continueWatching.length === 0 ? (
          <div className="empty-state">
            <p>Nothing in progress yet. Start a movie or episode and it will show here.</p>
            <Link className="button secondary" to="/">
              Browse titles
            </Link>
          </div>
        ) : (
          <div className="continue-row">
            {continueWatching.map((progress) => (
              <ContinueCard
                key={progress.key}
                progress={progress}
                onRemove={() => removeContinue(progress)}
              />
            ))}
          </div>
        )}
      </section>

      <section className="library-section">
        <div className="row-head">
          <h2>Watchlist</h2>
          {watchlist.length > 0 && (
            <button
              type="button"
              className="text-button danger"
              onClick={() => {
                clearWatchlist();
                reload();
              }}
            >
              <TrashIcon width={16} height={16} />
              Clear watchlist
            </button>
          )}
        </div>
        {watchlist.length === 0 ? (
          <div className="empty-state">
            <p>Your watchlist is empty. Open a title and press “Add to watchlist”.</p>
            <Link className="button secondary" to="/search">
              Find something to watch
            </Link>
          </div>
        ) : (
          <div className="poster-grid">
            {watchlist.map((item) => (
              <div className="watchlist-card" key={`${item.mediaType}-${item.tmdbId}`}>
                <Link
                  className="media-card"
                  to={detailsPath(item.mediaType, item.tmdbId)}
                >
                  <div className="media-card-poster">
                    {item.poster ? (
                      <img src={item.poster} alt={item.title} loading="lazy" />
                    ) : (
                      <div className="poster-fallback">{item.title.slice(0, 1)}</div>
                    )}
                    {item.rating ? (
                      <span className="media-card-rating">
                        ★ {item.rating.toFixed(1)}
                      </span>
                    ) : null}
                  </div>
                  <div className="media-card-info">
                    <p className="media-card-title">{item.title}</p>
                    <p className="media-card-year">
                      {item.year || (item.mediaType === "tv" ? "Series" : "Movie")}
                    </p>
                  </div>
                </Link>
                <button
                  type="button"
                  className="watchlist-remove"
                  onClick={() => removeWatchlist(item)}
                  aria-label={`Remove ${item.title} from watchlist`}
                >
                  <TrashIcon width={16} height={16} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
