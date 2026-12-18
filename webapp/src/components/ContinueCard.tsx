import { Link } from "react-router-dom";
import type { WatchProgress } from "../types";
import { progressPercent } from "../lib/storage";
import { watchPath } from "../lib/navigation";
import { CloseIcon, PlayIcon } from "./AppIcon";

interface Props {
  progress: WatchProgress;
  onRemove?: () => void;
}

export default function ContinueCard({ progress, onRemove }: Props) {
  const percent = progressPercent(progress);
  const image = progress.backdrop || progress.poster || "";
  const episodeLabel =
    progress.mediaType === "tv"
      ? `S${progress.season} E${progress.episode}${progress.episodeTitle ? ` · ${progress.episodeTitle}` : ""}`
      : "Movie";

  return (
    <div className="continue-card">
      <Link
        to={watchPath(
          progress.mediaType,
          progress.tmdbId,
          progress.mediaType === "tv" ? progress.season : undefined,
          progress.mediaType === "tv" ? progress.episode : undefined,
        )}
        className="continue-link"
      >
        <div className="continue-image">
          {image ? <img src={image} alt="" loading="lazy" /> : null}
          <span className="continue-play">
            <PlayIcon width={22} height={22} />
          </span>
          <span className="continue-progress">
            <span style={{ width: `${percent}%` }} />
          </span>
        </div>
        <div className="continue-info">
          <p className="continue-title">{progress.title}</p>
          <p className="continue-episode">{episodeLabel}</p>
        </div>
      </Link>
      {onRemove && (
        <button
          type="button"
          className="continue-remove"
          onClick={onRemove}
          aria-label={`Remove ${progress.title} from continue watching`}
        >
          <CloseIcon width={16} height={16} />
        </button>
      )}
    </div>
  );
}
