import { Link } from "react-router-dom";
import type { MediaItem, MediaType } from "../types";
import { detailsPath } from "../lib/navigation";
import { itemTitle, itemYear, posterUrl } from "../lib/tmdb";

interface Props {
  item: MediaItem;
  mediaType?: MediaType;
}

export default function MediaCard({ item, mediaType }: Props) {
  const type = mediaType || item.media_type || "movie";
  const resolvedType = type === "tv" ? "tv" : "movie";
  const poster = posterUrl(item.poster_path);
  const title = itemTitle(item);
  const year = itemYear(item);
  const rating = item.vote_average || 0;
  const releaseDate = item.release_date || item.first_air_date;
  const isUpcoming = Boolean(
    releaseDate && new Date(`${releaseDate}T00:00:00`) > new Date(),
  );
  const releaseDateLabel = isUpcoming
    ? new Date(`${releaseDate}T00:00:00`).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "";

  return (
    <Link
      className="media-card"
      to={detailsPath(resolvedType, item.id)}
      aria-label={`${title}${year ? ` (${year})` : ""}`}
      title={title}
    >
      <div className="media-card-poster">
        {poster ? (
          <img src={poster} alt={title} loading="lazy" />
        ) : (
          <div className="poster-fallback">{title.slice(0, 1)}</div>
        )}
        {rating > 0 && (
          <span className="media-card-rating">★ {rating.toFixed(1)}</span>
        )}
      </div>
      <div className="media-card-info">
        <p className="media-card-title">{title}</p>
        {releaseDateLabel ? (
          <p className="media-card-year">{releaseDateLabel}</p>
        ) : (
          year && <p className="media-card-year">{year}</p>
        )}
      </div>
    </Link>
  );
}
