import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import type { Episode, MediaType, StreamResult, TitleDetails } from "../types";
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
import { applyPageMeta } from "../lib/meta";
import { MAXSTREAM_API_SERVER, extractStream } from "../lib/worker";
import {
  getSaveFolderName,
  pickSaveFolder,
  sanitizeFilename,
  startDownload,
} from "../lib/download";
import MediaRow from "../components/MediaRow";
import TrailerModal from "../components/TrailerModal";
import {
  ArrowLeftIcon,
  CheckIcon,
  CloseIcon,
  DownloadIcon,
  PlayIcon,
  PlusIcon,
} from "../components/AppIcon";

interface DownloadPick {
  /** Name shown in the download dialog. */
  label: string;
  /** File name without extension. */
  baseName: string;
  /** Title sent to the stream API. */
  title: string;
  season: number;
  episode: number;
}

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
  const [downloadNote, setDownloadNote] = useState("");
  const [downloadPick, setDownloadPick] = useState<DownloadPick | null>(null);
  const [seasonDownloadBusy, setSeasonDownloadBusy] = useState(false);
  const [downloadResult, setDownloadResult] = useState<StreamResult | null>(null);
  const [downloadQuality, setDownloadQuality] = useState(0);
  const [selectedSubtitles, setSelectedSubtitles] = useState<Set<number>>(new Set());
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [saveFolderName, setSaveFolderName] = useState<string | null>(getSaveFolderName());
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
    if (!details) return;
    applyPageMeta({
      title: details.title,
      description: details.overview || "Watch on MaxStream.",
      image: details.backdrop_path
        ? `https://image.tmdb.org/t/p/w780${details.backdrop_path}`
        : undefined,
      url: window.location.href,
    });
  }, [details]);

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
  const heroSeason = savedSeries ? savedSeries.season : selectedSeason;
  const heroEpisode = savedSeries ? savedSeries.episode : 1;
  const movieBaseName = `${details.title}${year ? ` (${year})` : ""}`;
  const episodeBaseName = (seasonNumber: number, episodeNumber: number, name?: string) =>
    `${details.title} S${String(seasonNumber).padStart(2, "0")}E${String(
      episodeNumber,
    ).padStart(2, "0")}${name ? ` - ${name}` : ""}`;
  const heroDownloadPick: DownloadPick =
    mediaType === "movie"
      ? {
          label: details.title,
          baseName: movieBaseName,
          title: details.title,
          season: 1,
          episode: 1,
        }
      : {
          label: episodeBaseName(heroSeason, heroEpisode),
          baseName: episodeBaseName(heroSeason, heroEpisode),
          title: details.title,
          season: heroSeason,
          episode: heroEpisode,
        };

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

  const closeDownload = () => {
    downloadAbortRef.current?.abort();
    downloadAbortRef.current = null;
    setDownloadPick(null);
    setDownloadResult(null);
    setSelectedSubtitles(new Set());
    setDownloadBusy(false);
    setDownloadProgress(null);
  };

  const openDownload = async (pick: DownloadPick) => {
    if (downloadBusy || downloadProgress !== null) return;
    downloadAbortRef.current?.abort();
    const controller = new AbortController();
    downloadAbortRef.current = controller;
    setDownloadPick(pick);
    setDownloadResult(null);
    setDownloadQuality(0);
    setDownloadBusy(true);
    setDownloadProgress(null);
    setDownloadNote("Finding a stream…");
    try {
      const result = await extractStream({
        tmdbId,
        mediaType,
        season: pick.season,
        episode: pick.episode,
        server: MAXSTREAM_API_SERVER,
        title: pick.title,
        signal: controller.signal,
      });
      if (!result.url && (!result.qualities || result.qualities.length === 0)) {
        throw new Error("No downloadable stream was found.");
      }
      setDownloadResult(result);
      setSelectedSubtitles(
        new Set((result.subtitles || []).map((_, index) => index)),
      );
      setDownloadNote("");
    } catch (error) {
      setDownloadPick(null);
      const err = error as Error;
      setDownloadNote(
        err?.name === "AbortError"
          ? "Download cancelled."
          : err?.message || "Download failed.",
      );
    } finally {
      setDownloadBusy(false);
    }
  };

  const downloadWholeSeason = async () => {
    if (seasonDownloadBusy || downloadBusy || downloadProgress !== null) return;
    const releasedEpisodes = episodes.filter(
      (ep) =>
        !ep.air_date || new Date(`${ep.air_date}T00:00:00`) <= new Date(),
    );
    if (releasedEpisodes.length === 0) {
      setDownloadNote("No released episodes to download for this season.");
      return;
    }
    downloadAbortRef.current?.abort();
    const controller = new AbortController();
    downloadAbortRef.current = controller;
    setSeasonDownloadBusy(true);
    let done = 0;
    let failed = 0;
    const total = releasedEpisodes.length;
    for (let index = 0; index < releasedEpisodes.length; index += 1) {
      const ep = releasedEpisodes[index];
      if (controller.signal.aborted) break;
      const base = episodeBaseName(selectedSeason, ep.episode_number, ep.name);
      setDownloadNote(`Episode ${index + 1} of ${total}: finding stream for ${base}…`);
      try {
        const result = await extractStream({
          tmdbId,
          mediaType: "tv",
          season: selectedSeason,
          episode: ep.episode_number,
          server: MAXSTREAM_API_SERVER,
          title: details?.title || "",
          signal: controller.signal,
        });
        if (!result.url && (!result.qualities || result.qualities.length === 0)) {
          throw new Error("No downloadable stream was found.");
        }
        const quality = result.qualities?.[0];
        const source = quality?.url || result.url;
        if (!source) throw new Error("No stream to download.");
        const isHls =
          result.type === "hls" || source.toLowerCase().includes(".m3u8");
        setDownloadNote(`Episode ${index + 1} of ${total}: downloading ${base}…`);
        await startDownload({
          url: source,
          isHls,
          filename: base,
          subtitles: result.subtitles,
          signal: controller.signal,
        });
        done += 1;
      } catch (error) {
        const err = error as Error;
        if (err?.name === "AbortError") break;
        failed += 1;
        setDownloadNote(`Failed ${base}: ${err?.message || "Download failed."}`);
      }
    }
    downloadAbortRef.current = null;
    setSeasonDownloadBusy(false);
    setDownloadNote(
      controller.signal.aborted
        ? `Season download cancelled after ${done} episode${done === 1 ? "" : "s"}.`
        : `Season download finished: ${done} downloaded${failed ? `, ${failed} failed` : ""}.`,
    );
  };

  const confirmDownload = async () => {
    if (!downloadPick || !downloadResult || downloadBusy) return;
    const quality = downloadResult.qualities?.[downloadQuality];
    const source = quality?.url || downloadResult.url;
    if (!source) {
      setDownloadNote("No stream to download.");
      return;
    }
    const qualityLabel =
      quality?.label && quality.label.toLowerCase() !== "auto"
        ? ` ${quality.label}`
        : "";
    const filename = sanitizeFilename(`${downloadPick.baseName}${qualityLabel}`);
    const isHls =
      downloadResult.type === "hls" || source.toLowerCase().includes(".m3u8");
    const controller = new AbortController();
    downloadAbortRef.current = controller;
    setDownloadBusy(true);
    setDownloadProgress(0);
    setDownloadNote("Starting download…");
    try {
      const outcome = await startDownload({
        url: source,
        isHls,
        filename,
        subtitles: (downloadResult.subtitles || []).filter(
          (_, index) => selectedSubtitles.has(index),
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
      setDownloadBusy(false);
      setDownloadPick(null);
      setDownloadResult(null);
      setDownloadNote(
        outcome === "started"
          ? "Download started. Chrome saves the video and subtitles to your Downloads folder."
          : "Download saved to your device Downloads folder.",
      );
    } catch (error) {
      setDownloadProgress(null);
      setDownloadBusy(false);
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
                  onClick={() => void openDownload(heroDownloadPick)}
                  disabled={downloadBusy || downloadProgress !== null}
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
              <button
                type="button"
                className="button secondary small"
                onClick={() => void downloadWholeSeason()}
                disabled={seasonDownloadBusy || downloadBusy || downloadProgress !== null}
              >
                <DownloadIcon width={14} height={14} />
                {seasonDownloadBusy ? "Downloading…" : "Download season"}
              </button>
              {seasonDownloadBusy && (
                <button
                  type="button"
                  className="button secondary small"
                  onClick={() => downloadAbortRef.current?.abort()}
                >
                  Cancel
                </button>
              )}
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
                  const released =
                    !ep.air_date ||
                    new Date(`${ep.air_date}T00:00:00`) <= new Date();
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
                        <div className="episode-actions">
                          {released ? (
                            <>
                              <Link
                                className="text-link"
                                to={watchPath("tv", tmdbId, selectedSeason, ep.episode_number)}
                                state={{ fromDetails: true }}
                              >
                                {activeProgress ? "Resume episode" : "Play episode"}
                              </Link>
                              <button
                                type="button"
                                className="text-link episode-download"
                                onClick={() =>
                                  void openDownload({
                                    label: episodeBaseName(
                                      selectedSeason,
                                      ep.episode_number,
                                      ep.name,
                                    ),
                                    baseName: episodeBaseName(
                                      selectedSeason,
                                      ep.episode_number,
                                      ep.name,
                                    ),
                                    title: details.title,
                                    season: selectedSeason,
                                    episode: ep.episode_number,
                                  })
                                }
                                disabled={downloadBusy || downloadProgress !== null}
                              >
                                <DownloadIcon width={14} height={14} />
                                Download
                              </button>
                            </>
                          ) : (
                            <span className="episode-date">
                              {ep.air_date
                                ? `Releases ${ep.air_date}`
                                : "Not released yet"}
                            </span>
                          )}
                        </div>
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

      {downloadPick && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (downloadProgress === null) closeDownload();
          }}
        >
          <div
            className="download-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={`Download ${downloadPick.label}`}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="download-sheet-head">
              <h3>Download</h3>
              {downloadProgress === null && (
                <button
                  type="button"
                  className="icon-button"
                  onClick={closeDownload}
                  aria-label="Close download dialog"
                >
                  <CloseIcon width={18} height={18} />
                </button>
              )}
            </div>
            <p className="download-sheet-title">{downloadPick.label}</p>
            {!downloadResult ? (
              <p className="source-note">
                {downloadNote || "Finding a stream…"}
              </p>
            ) : (
              <>
                {downloadResult.qualities &&
                  downloadResult.qualities.length > 0 && (
                    <div className="download-quality-list">
                      {downloadResult.qualities.map((quality, index) => (
                        <button
                          key={`${quality.label}-${index}`}
                          type="button"
                          className={
                            index === downloadQuality
                              ? "button secondary small active"
                              : "button secondary small"
                          }
                          onClick={() => setDownloadQuality(index)}
                          disabled={downloadProgress !== null}
                        >
                          {quality.label}
                        </button>
                      ))}
                    </div>
                  )}
                {downloadResult.subtitles && downloadResult.subtitles.length > 0 && (
                  <div className="download-subtitle-list">
                    <p className="source-note">Subtitles to download:</p>
                    {downloadResult.subtitles.map((subtitle, index) => (
                      <label className="download-subtitle-item" key={`${subtitle.language}-${index}`}>
                        <input
                          type="checkbox"
                          checked={selectedSubtitles.has(index)}
                          onChange={(event) => {
                            setSelectedSubtitles((previous) => {
                              const next = new Set(previous);
                              if (event.target.checked) next.add(index);
                              else next.delete(index);
                              return next;
                            });
                          }}
                          disabled={downloadProgress !== null}
                        />
                        <span>
                          {subtitle.label || subtitle.language || `Subtitle ${index + 1}`}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
                <p className="source-note">
                  The video is saved with its subtitles to your device
                  Downloads folder.
                </p>
                {downloadProgress !== null && (
                  <div
                    className="player-download-bar"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(downloadProgress * 100)}
                  >
                    <span
                      style={{
                        width: `${Math.round(downloadProgress * 100)}%`,
                      }}
                    />
                  </div>
                )}
                {downloadNote && <p className="source-note">{downloadNote}</p>}
                {"showDirectoryPicker" in window && (
                  <div className="download-folder-row">
                    <span className="source-note">
                      Save folder: {saveFolderName || "Browser Downloads"}
                    </span>
                    <button
                      type="button"
                      className="button secondary small"
                      onClick={async () => {
                        const name = await pickSaveFolder();
                        setSaveFolderName(name);
                      }}
                      disabled={downloadProgress !== null}
                    >
                      Choose folder
                    </button>
                  </div>
                )}
                <div className="download-sheet-actions">
                  <button
                    type="button"
                    className="button primary"
                    onClick={() => void confirmDownload()}
                    disabled={downloadBusy}
                  >
                    <DownloadIcon width={16} height={16} />
                    {downloadProgress !== null
                      ? `Downloading ${Math.round(downloadProgress * 100)}%`
                      : "Download"}
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={closeDownload}
                  >
                    {downloadProgress !== null ? "Cancel" : "Close"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
