import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import type { Episode, MediaType, TitleDetails } from "../types";
import {
  backdropUrl,
  isTmdbConfigured,
  posterUrl,
  profileUrl,
  stillUrl,
  tmdb,
} from "../lib/tmdb";
import {
  formatDuration,
  getLatestSeriesProgress,
  getProgress,
  isInWatchlist,
  progressPercent,
  subscribeStorage,
  toggleWatchlist,
} from "../lib/storage";
import { watchPath } from "../lib/navigation";
import { MAXSTREAM_API_SERVER, extractStream } from "../lib/worker";
import { downloadStream, sanitizeFilename } from "../lib/download";
import MediaRow from "../components/MediaRow";
import TrailerModal from "../components/TrailerModal";
import {
  ArrowLeftIcon,
  CheckIcon,
  DownloadIcon,
  PlayIcon,
  PlusIcon,
} from "../components/AppIcon";

export default function DetailsPage() {
  const params = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const mediaType: MediaType = params.mediaType === "tv" ? "tv" : "movie";
  const tmdbId = params.id || "";

  const [details, setDetails] = useState<TitleDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [inWatchlist, setInWatchlist] = useState(false);
  const [selectedSeason, setSelectedSeason] = useState(1);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [episodesLoading, setEpisodesLoading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [downloadNote, setDownloadNote] = useState("");
  const downloadAbortRef = useRef<AbortController | null>(null);
  const [, setProgressTick] = useState(0);

  useEffect(() => {
    if (!tmdbId) return;
    if (!isTmdbConfigured()) {
      setError("TMDB is not configured.");
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setDetails(null);
    setEpisodes([]);
    setInWatchlist(isInWatchlist(tmdbId, mediaType));

    tmdb
      .details(mediaType, tmdbId, controller.signal)
      .then((data) => {
        setDetails(data);
        if (mediaType === "tv") {
          const seasons = (data.seasons || [])
            .filter((season) => season.season_number > 0)
            .sort((a, b) => a.season_number - b.season_number);
          const saved = getLatestSeriesProgress(tmdbId);
          const preferred =
            saved && seasons.some((season) => season.season_number === saved.season)
              ? saved.season
              : seasons[0]?.season_number ?? 1;
          setSelectedSeason(preferred);
        }
        setLoading(false);
      })
      .catch((err: Error) => {
        if (err.name === "AbortError") return;
        setError(err.message || "Could not load details");
        setLoading(false);
      });

    return () => controller.abort();
  }, [mediaType, tmdbId]);

  useEffect(() => {
    if (mediaType !== "tv" || !tmdbId || !details) return;
    let cancelled = false;
    setEpisodesLoading(true);
    tmdb
      .seasonEpisodes(tmdbId, selectedSeason)
      .then((list) => {
        if (!cancelled) setEpisodes(list);
      })
      .catch(() => {
        if (!cancelled) setEpisodes([]);
      })
      .finally(() => {
        if (!cancelled) setEpisodesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mediaType, tmdbId, selectedSeason, details]);

  useEffect(() => {
    setProgressTick((value) => value + 1);
  }, [selectedSeason]);

  useEffect(() => {
    return subscribeStorage(() => {
      setInWatchlist(isInWatchlist(tmdbId, mediaType));
      setProgressTick((value) => value + 1);
    });
  }, [tmdbId, mediaType]);

  useEffect(() => {
    return () => {
      downloadAbortRef.current?.abort();
      downloadAbortRef.current = null;
    };
  }, []);

  if (loading) {
    return (
      <div className="details-page">
        <div className="details-hero details-loading">
          <div className="skeleton-line wide" />
          <div className="skeleton-line" />
          <div className="skeleton-line short" />
        </div>
      </div>
    );
  }

  if (error || !details) {
    return (
      <div className="details-page">
        <div className="notice error">
          <p>{error || "Title not found."}</p>
          <button type="button" className="button secondary" onClick={() => navigate("/")}>
            Back to home
          </button>
        </div>
      </div>
    );
  }

  const backdrop = backdropUrl(details.backdrop_path, "original");
  const poster = posterUrl(details.poster_path, "w500");
  const year = details.releaseDate ? details.releaseDate.slice(0, 4) : "";
  const savedMovie = mediaType === "movie" ? getProgress(tmdbId, "movie") : undefined;
  const savedSeries = mediaType === "tv" ? getLatestSeriesProgress(tmdbId) : undefined;
  const hasMovieSaved = Boolean(savedMovie && savedMovie.position > 10);
  const playLink =
    mediaType === "movie"
      ? watchPath("movie", tmdbId)
      : savedSeries
        ? watchPath("tv", tmdbId, savedSeries.season, savedSeries.episode)
        : watchPath("tv", tmdbId, selectedSeason, 1);
  const playLabel =
    mediaType === "movie"
      ? hasMovieSaved
        ? "Resume"
        : "Play"
      : savedSeries
        ? `Resume S${savedSeries.season} E${savedSeries.episode}`
        : `Play S${selectedSeason} E1`;

  const handleWatchlist = () => {
    const next = toggleWatchlist({
      tmdbId,
      mediaType,
      title: details.title,
      poster,
      backdrop: backdropUrl(details.backdrop_path, "w780"),
      year,
      rating: details.vote_average,
    });
    setInWatchlist(next);
  };

  const handleDownload = async () => {
    if (!details || mediaType !== "movie" || downloadProgress !== null) return;
    const controller = new AbortController();
    downloadAbortRef.current = controller;
    setDownloadProgress(0);
    setDownloadNote("Finding a stream…");
    try {
      const result = await extractStream({
        tmdbId,
        mediaType,
        season: 1,
        episode: 1,
        server: MAXSTREAM_API_SERVER,
        title: details.title,
        signal: controller.signal,
      });
      const source = result.url;
      if (!source) throw new Error("No downloadable stream was found.");
      const isHls =
        result.type === "hls" || source.toLowerCase().includes(".m3u8");
      await downloadStream({
        url: source,
        isHls,
        filename: sanitizeFilename(
          `${details.title}${year ? ` (${year})` : ""}`,
        ),
        signal: controller.signal,
        onProgress: (progress, detail) => {
          setDownloadProgress(progress);
          setDownloadNote(
            detail || `Downloading… ${Math.round(progress * 100)}%`,
          );
        },
      });
      setDownloadProgress(null);
      setDownloadNote("Download saved to your device Downloads folder.");
    } catch (error) {
      setDownloadProgress(null);
      const err = error as Error;
      setDownloadNote(
        err?.name === "AbortError"
          ? "Download cancelled."
          : err?.message || "Download failed.",
      );
    } finally {
      downloadAbortRef.current = null;
    }
  };

  const seasons = (details.seasons || [])
    .filter((season) => season.season_number > 0)
    .sort((a, b) => a.season_number - b.season_number);

  const metaBits: string[] = [];
  if (year) metaBits.push(year);
  if (mediaType === "movie" && details.runtime) {
    metaBits.push(formatDuration(details.runtime * 60));
  }
  if (mediaType === "tv" && details.number_of_seasons) {
    metaBits.push(
      `${details.number_of_seasons} season${details.number_of_seasons > 1 ? "s" : ""}`,
    );
  }
  if (details.number_of_episodes) {
    metaBits.push(`${details.number_of_episodes} episodes`);
  }
  if (details.status) metaBits.push(details.status);

  return (
    <div className="details-page">
      <div className="details-hero">
        {backdrop && <img className="details-backdrop" src={backdrop} alt="" />}
        <div className="details-shade" />
        <button
          type="button"
          className="icon-button details-back"
          onClick={() => {
            if (location.key && location.key !== "default") navigate(-1);
            else navigate("/", { replace: true });
          }}
          aria-label="Go back"
        >
          <ArrowLeftIcon />
        </button>

        <div className="details-main">
          <div className="details-poster">
            {poster ? (
              <img src={poster} alt={details.title} />
            ) : (
              <div className="poster-fallback">{details.title.slice(0, 1)}</div>
            )}
          </div>
          <div className="details-info">
            <span className="hero-kicker">
              {mediaType === "tv" ? "Series" : "Movie"}
            </span>
            <h1>{details.title}</h1>
            {details.tagline && <p className="details-tagline">{details.tagline}</p>}
            <div className="details-meta">
              {details.vote_average ? (
                <span className="hero-rating">★ {details.vote_average.toFixed(1)}</span>
              ) : null}
              {metaBits.map((bit) => (
                <span key={bit}>{bit}</span>
              ))}
            </div>
            <div className="chip-row genre-row">
              {details.genres.map((genre) => (
                <span className="chip static" key={genre.id}>
                  {genre.name}
                </span>
              ))}
            </div>
            <p className="details-overview">{details.overview || "No description available."}</p>
            <div className="details-actions">
              <Link
                className="button primary"
                to={playLink}
                state={{ fromDetails: true }}
              >
                <PlayIcon width={18} height={18} />
                {playLabel}
              </Link>
              {details.trailerKey && (
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setTrailerOpen(true)}
                >
                  Watch trailer
                </button>
              )}
              <button
                type="button"
                className={inWatchlist ? "button secondary active" : "button secondary"}
                onClick={handleWatchlist}
              >
                {inWatchlist ? <CheckIcon width={18} height={18} /> : <PlusIcon width={18} height={18} />}
                {inWatchlist ? "In watchlist" : "Add to watchlist"}
              </button>
              {mediaType === "movie" && (
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => void handleDownload()}
                  disabled={downloadProgress !== null}
                >
                  <DownloadIcon width={18} height={18} />
                  {downloadProgress !== null
                    ? `Downloading ${Math.round(downloadProgress * 100)}%`
                    : "Download"}
                </button>
              )}
            </div>
            {downloadNote && <p className="source-note">{downloadNote}</p>}
          </div>
        </div>
      </div>

      <div className="details-body">
        {mediaType === "tv" && (
          <section className="episodes-section">
            <div className="row-head">
              <h2>Episodes</h2>
              <select
                className="select"
                value={selectedSeason}
                onChange={(event) => setSelectedSeason(Number(event.target.value))}
                aria-label="Select season"
              >
                {seasons.map((season) => (
                  <option key={season.id} value={season.season_number}>
                    {season.name || `Season ${season.season_number}`}
                  </option>
                ))}
              </select>
            </div>
            {episodesLoading ? (
              <div className="episode-list">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div className="episode-card skeleton-episode" key={index}>
                    <div className="skeleton-poster" />
                    <div className="episode-info">
                      <div className="skeleton-line" />
                      <div className="skeleton-line short" />
                    </div>
                  </div>
                ))}
              </div>
            ) : episodes.length === 0 ? (
              <div className="empty-state">
                <p>No episodes found for this season.</p>
              </div>
            ) : (
              <div className="episode-list">
                {episodes.map((ep) => {
                  const epProgress = getProgress(tmdbId, "tv", selectedSeason, ep.episode_number);
                  const activeProgress =
                    epProgress && epProgress.position > 10 && epProgress.duration > 0
                      ? epProgress
                      : undefined;
                  return (
                    <div className="episode-card" key={ep.id}>
                      <Link
                        className="episode-still"
                        to={watchPath("tv", tmdbId, selectedSeason, ep.episode_number)}
                        state={{ fromDetails: true }}
                      >
                        {ep.still_path ? (
                          <img src={stillUrl(ep.still_path)} alt="" loading="lazy" />
                        ) : (
                          <div className="poster-fallback">{ep.episode_number}</div>
                        )}
                        <span className="episode-play">
                          <PlayIcon width={20} height={20} />
                        </span>
                        {activeProgress && (
                          <span className="continue-progress">
                            <span style={{ width: `${progressPercent(activeProgress)}%` }} />
                          </span>
                        )}
                      </Link>
                      <div className="episode-info">
                        <div className="episode-head">
                          <h3>
                            {ep.episode_number}. {ep.name}
                          </h3>
                          <span className="episode-date">
                            {ep.air_date || ""}
                            {ep.runtime ? ` · ${ep.runtime}m` : ""}
                          </span>
                        </div>
                        {ep.overview && <p>{ep.overview}</p>}
                        <Link
                          className="text-link"
                          to={watchPath("tv", tmdbId, selectedSeason, ep.episode_number)}
                          state={{ fromDetails: true }}
                        >
                          {activeProgress ? "Resume episode" : "Play episode"}
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {details.cast.length > 0 && (
          <section className="cast-section">
            <div className="row-head">
              <h2>Cast</h2>
            </div>
            <div className="cast-row">
              {details.cast.map((member) => (
                <div className="cast-card" key={member.id}>
                  <div className="cast-photo">
                    {member.profile_path ? (
                      <img src={profileUrl(member.profile_path)} alt={member.name} loading="lazy" />
                    ) : (
                      <div className="poster-fallback">{member.name.slice(0, 1)}</div>
                    )}
                  </div>
                  <p className="cast-name">{member.name}</p>
                  {member.character && <p className="cast-role">{member.character}</p>}
                </div>
              ))}
            </div>
          </section>
        )}

        {details.recommendations.length > 0 && (
          <MediaRow
            title="More Like This"
            items={details.recommendations}
            mediaType={mediaType}
          />
        )}
        {details.similar.length > 0 && (
          <MediaRow title="Similar" items={details.similar} mediaType={mediaType} />
        )}
      </div>

      {trailerOpen && details.trailerKey && (
        <TrailerModal
          trailerKey={details.trailerKey}
          title={details.title}
          onClose={() => setTrailerOpen(false)}
        />
      )}
    </div>
  );
}
