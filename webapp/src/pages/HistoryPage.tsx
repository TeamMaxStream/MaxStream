import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { WatchProgress } from "../types";
import {
  clearProgress,
  formatDuration,
  getAllProgress,
  progressPercent,
  removeProgress,
  subscribeStorage,
} from "../lib/storage";
import { detailsPath, watchPath } from "../lib/navigation";
import { HistoryIcon, PlayIcon, TrashIcon } from "../components/AppIcon";

function formatWhen(timestamp: number): string {
  if (!timestamp) return "";
  const diff = Date.now() - timestamp;
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

export default function HistoryPage() {
  const [items, setItems] = useState<WatchProgress[]>([]);

  useEffect(() => {
    const refresh = () => setItems(getAllProgress());
    refresh();
    return subscribeStorage(refresh);
  }, []);

  const removeItem = (key: string) => {
    removeProgress(key);
    setItems(getAllProgress());
  };

  const clearAll = () => {
    clearProgress();
    setItems([]);
  };

  return (
    <div className="history-page">
      <div className="page-heading">
        <h1>Watch History</h1>
        <p>Every title you started, newest first.</p>
      </div>

      {items.length === 0 ? (
        <div className="empty-state">
          <HistoryIcon width={26} height={26} />
          <p>No watch history yet. Start a movie or episode and it will show here.</p>
          <Link className="button secondary" to="/">
            Browse titles
          </Link>
        </div>
      ) : (
        <>
          <div className="row-head">
            <h2>
              {items.length} item{items.length === 1 ? "" : "s"}
            </h2>
            <button type="button" className="text-button danger" onClick={clearAll}>
              <TrashIcon width={16} height={16} />
              Clear history
            </button>
          </div>
          <div className="history-list">
            {items.map((item) => {
              const percent = progressPercent(item);
              const remaining =
                item.duration > item.position
                  ? formatDuration(item.duration - item.position)
                  : "";
              return (
                <div className="history-card" key={item.key}>
                  <Link
                    className="history-poster"
                    to={detailsPath(item.mediaType, item.tmdbId)}
                    aria-label={item.title}
                  >
                    {item.poster ? (
                      <img src={item.poster} alt="" loading="lazy" />
                    ) : (
                      <div className="poster-fallback">{item.title.slice(0, 1)}</div>
                    )}
                  </Link>
                  <div className="history-info">
                    <div className="history-title-row">
                      <Link
                        className="history-title"
                        to={detailsPath(item.mediaType, item.tmdbId)}
                      >
                        {item.title}
                      </Link>
                      <span className="history-when">{formatWhen(item.updatedAt)}</span>
                    </div>
                    <p className="history-episode">
                      {item.mediaType === "tv"
                        ? `S${item.season} E${item.episode}${item.episodeTitle ? ` · ${item.episodeTitle}` : ""}`
                        : "Movie"}
                    </p>
                    <div className="history-progress">
                      <span style={{ width: `${percent}%` }} />
                    </div>
                    <p className="history-meta">
                      {Math.round(percent)}% watched
                      {remaining ? ` · ${remaining} left` : ""}
                    </p>
                  </div>
                  <div className="history-actions">
                    <Link
                      className="button primary small"
                      to={
                        item.mediaType === "tv"
                          ? watchPath("tv", item.tmdbId, item.season, item.episode)
                          : watchPath("movie", item.tmdbId)
                      }
                    >
                      <PlayIcon width={14} height={14} />
                      Resume
                    </Link>
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => removeItem(item.key)}
                      aria-label={`Remove ${item.title} from history`}
                    >
                      <TrashIcon width={16} height={16} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
