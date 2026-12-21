import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import Hls from "hls.js";
import type { Episode, MediaType, StreamResult, TitleDetails } from "../types";
import { isTmdbConfigured, stillUrl, tmdb } from "../lib/tmdb";
import {
  EXTRACTOR_BASE,
  SERVERS,
  extractStream,
  serverLabel,
} from "../lib/worker";
import {
  getPlaybackPrefs,
  getProgress,
  progressKey,
  removeProgress,
  savePlaybackPrefs,
  saveProgress,
} from "../lib/storage";
import { detailsPath, watchPath } from "../lib/navigation";
import {
  getSettings,
  saveSettings,
  subtitleSizePercent,
  type SubtitleSize,
} from "../lib/settings";
import {
  sanitizeFilename,
  startDownload,
} from "../lib/download";
import {
  ArrowLeftIcon,
  CloseIcon,
  DownloadIcon,
  FullscreenIcon,
  PauseIcon,
  PipIcon,
  PlayIcon,
  RefreshIcon,
  RotateIcon,
  ServerIcon,
  SettingsIcon,
  VolumeIcon,
} from "../components/AppIcon";

type ServerStatus = "idle" | "trying" | "ok" | "error";
type PlayerSheet = "servers" | "playback" | "episodes" | null;

function pickQualityIndex(result: StreamResult, preferred: string): number {
  const list =
    result.qualities && result.qualities.length > 0
      ? result.qualities
      : [{ label: "Auto", url: result.url }];
  if (!preferred.trim()) return 0;
  const wanted = preferred.trim().toLowerCase();
  const height = wanted.replace(/p$/, "");
  const index = list.findIndex((quality) => {
    const label = (quality.label || "").toLowerCase();
    if (label.includes(wanted)) return true;
    return Boolean(quality.height && String(quality.height) === height);
  });
  return index >= 0 ? index : 0;
}

function formatClock(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0:00";
  const total = Math.floor(value);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (num: number) => String(num).padStart(2, "0");
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${minutes}:${pad(seconds)}`;
}

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

interface PlayerSelectOption {
  value: string;
  label: string;
}

/**
 * Custom option list that lives inside the player DOM. Native <select> menus
 * are drawn by the browser in portrait and ignore the rotated landscape
 * stage, so the player uses this list instead.
 */
function PlayerSelect({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  options: PlayerSelectOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);
  return (
    <div className={`player-select ${disabled ? "disabled" : ""}`}>
      <span className="field-label">{label}</span>
      <button
        type="button"
        className="player-select-toggle"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span>{selected?.label ?? "—"}</span>
        <span className="player-select-arrow" aria-hidden="true">
          {open ? "▴" : "▾"}
        </span>
      </button>
      {open && !disabled && (
        <div className="player-select-options" role="listbox">
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="option"
              aria-selected={option.value === value}
              className={`player-select-option ${
                option.value === value ? "active" : ""
              }`}
              onClick={() => {
                onChange(option.value);
                setOpen(false);
              }}
            >
              <span>{option.label}</span>
              {option.value === value && <span aria-hidden="true">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface SubtitleTrack {
  label: string;
  language: string;
  url: string;
  isBlob: boolean;
}

function srtToVtt(input: string): string {
  const text = input.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!text) return "";
  if (/^WEBVTT/i.test(text)) return text;

  const blocks = text.split(/\n\s*\n/);
  const output: string[] = ["WEBVTT", ""];
  let cue = 1;
  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((line) => line.trimEnd())
      .filter((line) => line.trim().length > 0);
    const timeIndex = lines.findIndex((line) => line.includes("-->"));
    if (timeIndex < 0) continue;
    const timing = lines[timeIndex]
      .split("-->")
      .map((part) => {
        const value = part.trim().replace(",", ".");
        return /^\d{2}:\d{2}\.\d{3}$/.test(value) ? `00:${value}` : value;
      })
      .join(" --> ");
    const content = lines.slice(timeIndex + 1).join("\n");
    if (!content) continue;
    // Lift cues above the in-player controls and safe area.
    output.push(String(cue++), `${timing} line:86%`, content, "");
  }
  return output.join("\n");
}

export default function PlayerPage() {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const cameFromDetails = Boolean(
    (location.state as { fromDetails?: boolean } | null)?.fromDetails,
  );

  const mediaType: MediaType = params.mediaType === "tv" ? "tv" : "movie";
  const tmdbId = params.id || "";
  const season = mediaType === "tv" ? Math.max(1, Number(searchParams.get("season") || 1) || 1) : 0;
  const episode = mediaType === "tv" ? Math.max(1, Number(searchParams.get("episode") || 1) || 1) : 0;
  const currentKey = progressKey(tmdbId, mediaType, season, episode);
  const playbackPrefsKey = currentKey;
  const backLink = detailsPath(mediaType, tmdbId);

  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const rotatorRef = useRef<HTMLDivElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const attemptRef = useRef(0);
  const triedRef = useRef<Set<string>>(new Set());
  const titleRef = useRef("");
  const activeServerRef = useRef("");
  const detailsRef = useRef<TitleDetails | null>(null);
  const episodesRef = useRef<Episode[]>([]);
  const resumeOverrideRef = useRef<number | null>(null);
  const isSwitchingRef = useRef(false);
  const lastSaveRef = useRef(0);
  const lastActivityRef = useRef(0);
  const startServersRef = useRef<(list: string[], initial: boolean) => Promise<void>>(async () => {});

  const [details, setDetails] = useState<TitleDetails | null>(null);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [stream, setStream] = useState<StreamResult | null>(null);
  const [activeServer, setActiveServer] = useState("");
  const [serverStatus, setServerStatus] = useState<Record<string, ServerStatus>>({});
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState("Loading title…");
  const [fatalError, setFatalError] = useState("");
  const [qualityIndex, setQualityIndex] = useState(0);
  const [subtitleTracks, setSubtitleTracks] = useState<SubtitleTrack[]>([]);
  const [selectedSubtitle, setSelectedSubtitle] = useState(-1);
  const [playbackRate, setPlaybackRate] = useState(
    () => getPlaybackPrefs(progressKey(tmdbId, mediaType, season, episode))?.playbackRate ?? 1,
  );
  const [subtitleSize, setSubtitleSize] = useState<SubtitleSize>(
    () => getSettings().subtitleSize,
  );
  const [fullscreen, setFullscreen] = useState(false);
  const [landscape, setLandscape] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [landscapeWanted, setLandscapeWanted] = useState(false);
  const [physicalLandscape, setPhysicalLandscape] = useState(false);

  const [controlsVisible, setControlsVisible] = useState(true);
  const [activityTick, setActivityTick] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);

  const [sheet, setSheet] = useState<PlayerSheet>(null);
  const [episodeSeason, setEpisodeSeason] = useState(season);
  const [sheetEpisodes, setSheetEpisodes] = useState<Episode[]>([]);
  const [sheetEpisodesLoading, setSheetEpisodesLoading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [downloadNote, setDownloadNote] = useState("");
  const [downloadSheetOpen, setDownloadSheetOpen] = useState(false);
  const [selectedSubtitles, setSelectedSubtitles] = useState<Set<number>>(new Set());
  const downloadAbortRef = useRef<AbortController | null>(null);

  const pipSupported = useMemo(
    () =>
      typeof document !== "undefined" &&
      Boolean((document as Document & { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled) &&
      typeof HTMLVideoElement !== "undefined" &&
      "requestPictureInPicture" in HTMLVideoElement.prototype,
    [],
  );

  const title = details?.title || "";
  const currentEpisode = useMemo(
    () => episodes.find((item) => item.episode_number === episode),
    [episodes, episode],
  );
  const seasons = useMemo(
    () =>
      (details?.seasons || [])
        .filter((item) => item.season_number > 0)
        .sort((a, b) => a.season_number - b.season_number),
    [details],
  );

  useEffect(() => {
    titleRef.current = title;
    detailsRef.current = details;
  }, [title, details]);

  useEffect(() => {
    episodesRef.current = episodes;
  }, [episodes]);

  useEffect(() => {
    activeServerRef.current = activeServer;
  }, [activeServer]);

  const bumpActivity = useCallback(() => {
    const now = Date.now();
    if (now - lastActivityRef.current < 900) return;
    lastActivityRef.current = now;
    setControlsVisible(true);
    setActivityTick((value) => value + 1);
  }, []);

  const stopPlayback = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
  }, []);

  const seekBy = useCallback((delta: number) => {
    const video = videoRef.current;
    if (!video) return;
    const total = Number.isFinite(video.duration) ? video.duration : 0;
    const next = Math.max(
      0,
      Math.min(total || video.currentTime + delta, video.currentTime + delta),
    );
    try {
      video.currentTime = next;
      setCurrentTime(next);
    } catch {
      // Seeking can fail before metadata; ignore.
    }
  }, []);

  const seekTo = useCallback((value: number) => {
    const video = videoRef.current;
    if (!video) return;
    try {
      video.currentTime = value;
      setCurrentTime(value);
    } catch {
      // Seeking can fail before metadata; ignore.
    }
  }, []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => undefined);
    } else {
      video.pause();
    }
  }, []);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await stageRef.current?.requestFullscreen?.();
      }
    } catch {
      // Fullscreen may be blocked by the browser.
    }
  }, []);

  const togglePip = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !pipSupported) return;
    try {
      const doc = document as Document & {
        pictureInPictureElement?: Element | null;
        exitPictureInPicture?: () => Promise<void>;
      };
      if (doc.pictureInPictureElement) {
        await doc.exitPictureInPicture?.();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      // Picture in picture can be blocked or unsupported for this stream.
    }
  }, [pipSupported]);

  const orientationApi = () =>
    screen.orientation as ScreenOrientation & {
      lock?: (value: string) => Promise<void>;
      unlock?: () => void;
    };

  const enterLandscape = useCallback(async () => {
    setLandscapeWanted(true);
    const stage = stageRef.current;
    try {
      if (
        stage &&
        !document.fullscreenElement &&
        typeof stage.requestFullscreen === "function"
      ) {
        await stage.requestFullscreen().catch(() => undefined);
      }
    } catch {
      // Fullscreen may be blocked; orientation lock can still work.
    }
    const orientation = orientationApi();
    try {
      if (!orientation || typeof orientation.lock !== "function") {
        throw new Error("Orientation lock is not supported");
      }
      await orientation.lock("landscape");
    } catch {
      // The CSS rotated layout takes over when the lock is not available.
    }
  }, []);

  const toggleOrientation = useCallback(async () => {
    if (landscapeWanted) {
      setLandscapeWanted(false);
      const orientation = orientationApi();
      try {
        orientation?.unlock?.();
      } catch {
        // ignore
      }
      try {
        await orientation?.lock?.("portrait");
      } catch {
        // ignore
      }
    } else {
      await enterLandscape();
    }
  }, [landscapeWanted, enterLandscape]);

  const startServers = useCallback(
    async (list: string[], initial: boolean) => {
      const token = ++attemptRef.current;
      isSwitchingRef.current = true;
      setFatalError("");
      setLoading(true);
      if (initial) setStatusMessage("Connecting…");
      stopPlayback();
      setStream(null);

      let lastError = "";
      for (let index = 0; index < list.length; index++) {
        if (attemptRef.current !== token) return;
        const id = list[index];
        const label = serverLabel(id);
        triedRef.current.add(id);
        setServerStatus((previous) => ({ ...previous, [id]: "trying" }));
        setStatusMessage(
          initial && index === 0
            ? `Connecting to ${label}…`
            : `Switching to next server… (${label})`,
        );
        try {
          const result = await extractStream({
            tmdbId,
            mediaType,
            season,
            episode,
            server: id,
            title: titleRef.current,
            signal: AbortSignal.timeout(40000),
          });
          if (attemptRef.current !== token) return;
          setActiveServer(id);
          setServerStatus((previous) => ({ ...previous, [id]: "ok" }));
          const preferredQuality =
            getPlaybackPrefs(playbackPrefsKey)?.quality ||
            getSettings().preferredQuality;
          setQualityIndex(pickQualityIndex(result, preferredQuality));
          setStream(result);
          setLoading(false);
          setStatusMessage("");
          isSwitchingRef.current = false;
          return;
        } catch (error) {
          if (attemptRef.current !== token) return;
          lastError = (error as Error).message || "Server failed";
          setServerStatus((previous) => ({ ...previous, [id]: "error" }));
        }
      }

      if (attemptRef.current === token) {
        isSwitchingRef.current = false;
        setLoading(false);
        setStatusMessage("");
        setFatalError(
          lastError
            ? `No working server found. ${lastError}`
            : "No working server found for this title.",
        );
      }
    },
    [tmdbId, mediaType, season, episode, stopPlayback],
  );

  useEffect(() => {
    startServersRef.current = startServers;
  }, [startServers]);

  const handleVideoFailure = useCallback(
    (message: string) => {
      if (isSwitchingRef.current) return;
      const active = activeServerRef.current;
      if (active) {
        setServerStatus((previous) => ({ ...previous, [active]: "error" }));
      }
      isSwitchingRef.current = true;
      const video = videoRef.current;
      if (video && video.currentTime > 0) {
        resumeOverrideRef.current = video.currentTime;
      }
      const remaining = SERVERS.map((server) => server.id).filter(
        (id) => !triedRef.current.has(id),
      );
      if (remaining.length > 0) {
        setStatusMessage("Switching to next server…");
        void startServersRef.current(remaining, false);
      } else {
        stopPlayback();
        setStream(null);
        setLoading(false);
        setFatalError(message || "Playback failed. Try another server or retry.");
        isSwitchingRef.current = false;
      }
    },
    [stopPlayback],
  );

  // Load title metadata, then resolve the first working server.
  useEffect(() => {
    let cancelled = false;
    attemptRef.current++;
    triedRef.current = new Set();
    isSwitchingRef.current = true;
    resumeOverrideRef.current = null;
    setDetails(null);
    titleRef.current = "";
    setEpisodes([]);
    setServerStatus({});
    setActiveServer("");
    setStream(null);
    setQualityIndex(0);
    setSubtitleTracks([]);
    setSelectedSubtitle(-1);
    setFatalError("");
    setLoading(true);
    setStatusMessage("Loading title…");
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(false);
    stopPlayback();

    if (!tmdbId) {
      setLoading(false);
      setFatalError("Invalid title.");
      isSwitchingRef.current = false;
      return;
    }
    if (!isTmdbConfigured()) {
      setLoading(false);
      setFatalError("TMDB is not configured. Set TMDB_API_KEY in Vercel.");
      isSwitchingRef.current = false;
      return;
    }

    (async () => {
      try {
        const data = await tmdb.details(mediaType, tmdbId);
        if (cancelled) return;
        setDetails(data);
        detailsRef.current = data;
        titleRef.current = data.title;
      } catch (error) {
        if (cancelled) return;
        setLoading(false);
        setFatalError((error as Error).message || "Could not load title details.");
        isSwitchingRef.current = false;
        return;
      }
      if (mediaType === "tv") {
        tmdb
          .seasonEpisodes(tmdbId, season)
          .then((list) => {
            if (!cancelled) {
              setEpisodes(list);
              episodesRef.current = list;
            }
          })
          .catch(() => {});
      }
      if (cancelled) return;
      const serverIds = SERVERS.map((server) => server.id);
      const preferredServer = getSettings().preferredServer;
      const initialOrder =
        preferredServer && serverIds.includes(preferredServer)
          ? [
              preferredServer,
              ...serverIds.filter((id) => id !== preferredServer),
            ]
          : serverIds;
      await startServersRef.current(initialOrder, true);
    })();

    return () => {
      cancelled = true;
      attemptRef.current++;
      stopPlayback();
    };
  }, [tmdbId, mediaType, season, episode, stopPlayback]);

  // Attach the selected stream/quality to the video element.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) return;
    const source = stream.qualities?.[qualityIndex]?.url || stream.url;
    if (!source) return;

    let cancelled = false;
    let started = false;
    let hls: Hls | null = null;
    let resumeApplied = false;
    let loadTimer = 0;

    const resumeAt = () => {
      if (resumeApplied || cancelled) return;
      resumeApplied = true;
      let position = resumeOverrideRef.current;
      if (position === null) {
        const saved = getProgress(tmdbId, mediaType, season, episode);
        if (
          saved &&
          saved.position > 10 &&
          saved.duration > 0 &&
          saved.position < saved.duration - 20
        ) {
          position = saved.position;
        }
      }
      resumeOverrideRef.current = null;
      if (position && position > 0 && Number.isFinite(position)) {
        try {
          video.currentTime = position;
        } catch {
          // Some browsers reject seeking before metadata; ignore.
        }
      }
    };

    const tryPlay = () => {
      if (cancelled) return;
      started = true;
      if (loadTimer) window.clearTimeout(loadTimer);
      resumeAt();
      video.play().catch(() => {
        // Autoplay can be blocked; the custom controls let the user start it.
      });
    };

    const onError = () => {
      if (!cancelled) handleVideoFailure("Video playback failed.");
    };

    video.pause();
    video.addEventListener("loadedmetadata", resumeAt, { once: true });
    video.addEventListener("canplay", tryPlay, { once: true });
    video.addEventListener("error", onError);

    const isHls = stream.type === "hls" || source.toLowerCase().includes(".m3u8");
    if (isHls && Hls.isSupported()) {
      hls = new Hls({ enableWorker: true, backBufferLength: 90 });
      hlsRef.current = hls;
      hls.attachMedia(video);
      hls.on(Hls.Events.MEDIA_ATTACHED, () => {
        if (!cancelled) hls?.loadSource(source);
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (cancelled || !data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls?.recoverMediaError();
        } else {
          handleVideoFailure("Stream playback error.");
        }
      });
    } else {
      video.src = source;
      video.load();
    }

    loadTimer = window.setTimeout(() => {
      if (!cancelled && !started && video.readyState < 2) {
        handleVideoFailure("Stream did not start in time.");
      }
    }, 28000);

    return () => {
      cancelled = true;
      if (loadTimer) window.clearTimeout(loadTimer);
      video.removeEventListener("loadedmetadata", resumeAt);
      video.removeEventListener("canplay", tryPlay);
      video.removeEventListener("error", onError);
      if (hls) hls.destroy();
      if (hlsRef.current === hls) hlsRef.current = null;
    };
  }, [stream, qualityIndex, tmdbId, mediaType, season, episode, handleVideoFailure]);

  // Convert subtitle files to WebVTT blobs where possible.
  useEffect(() => {
    const subtitles = stream?.subtitles || [];
    setSelectedSubtitle(-1);
    if (subtitles.length === 0) {
      setSubtitleTracks([]);
      return;
    }
    let cancelled = false;
    const blobUrls: string[] = [];
    (async () => {
      const tracks: SubtitleTrack[] = [];
      for (const subtitle of subtitles) {
        const label = subtitle.label || subtitle.language || "Subtitle";
        let url = subtitle.url;
        let isBlob = false;
        try {
          const response = await fetch(subtitle.url);
          if (response.ok) {
            const raw = await response.text();
            const vtt = srtToVtt(raw);
            if (vtt.trim()) {
              url = URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
              blobUrls.push(url);
              isBlob = true;
            }
          }
        } catch {
          // Keep the original URL as a fallback track source.
        }
        tracks.push({
          label,
          language: subtitle.language || label,
          url,
          isBlob,
        });
      }
      if (!cancelled) {
        setSubtitleTracks(tracks);
        const preferred = (
          getPlaybackPrefs(playbackPrefsKey)?.subtitleLanguage ||
          getSettings().subtitleLanguage
        )
          .trim()
          .toLowerCase();
        if (preferred) {
          const match = tracks.findIndex(
            (track) =>
              track.language.toLowerCase().includes(preferred) ||
              track.label.toLowerCase().includes(preferred),
          );
          if (match >= 0) setSelectedSubtitle(match);
        }
      }
    })();
    return () => {
      cancelled = true;
      blobUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [stream, playbackPrefsKey]);

  // Keep the chosen subtitle track active even after PiP, fullscreen or
  // stream events, because browsers can reset text track modes.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const apply = () => {
      const list = video.textTracks;
      for (let index = 0; index < list.length; index++) {
        const mode = index === selectedSubtitle ? "showing" : "disabled";
        if (list[index].mode !== mode) {
          try {
            list[index].mode = mode;
          } catch {
            // Ignore tracks that cannot change mode yet.
          }
        }
      }
    };
    const reapply = () => {
      apply();
      window.setTimeout(apply, 120);
      window.setTimeout(apply, 500);
    };
    apply();
    const timers = [
      window.setTimeout(apply, 150),
      window.setTimeout(apply, 700),
    ];
    const interval = window.setInterval(apply, 1200);
    const events = [
      "loadedmetadata",
      "loadeddata",
      "canplay",
      "playing",
      "seeked",
      "enterpictureinpicture",
      "leavepictureinpicture",
      "webkitpresentationmodechanged",
    ];
    events.forEach((name) => video.addEventListener(name, reapply));
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      window.clearInterval(interval);
      events.forEach((name) => video.removeEventListener(name, reapply));
    };
  }, [selectedSubtitle, subtitleTracks]);

  // Subtitle text size: browsers style cues through the ::cue pseudo-element.
  useEffect(() => {
    let style = document.getElementById("maxstream-cue-style") as HTMLStyleElement | null;
    if (!style) {
      style = document.createElement("style");
      style.id = "maxstream-cue-style";
      document.head.appendChild(style);
    }
    style.textContent = `video::cue { font-size: ${subtitleSizePercent(subtitleSize)}%; background: rgba(0, 0, 0, 0.65); }`;
  }, [subtitleSize]);

  // Apply per-title volume, mute, and speed when a stream loads.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) return;
    const prefs = getPlaybackPrefs(playbackPrefsKey);
    if (prefs?.volume !== undefined) video.volume = prefs.volume;
    if (prefs?.muted !== undefined) {
      video.muted = prefs.muted;
      setMuted(prefs.muted);
    }
    const rate = prefs?.playbackRate ?? playbackRate;
    video.playbackRate = rate;
    setPlaybackRate(rate);
  }, [stream, playbackPrefsKey]);

  // Keep the chosen speed when the stream or quality changes.
  useEffect(() => {
    const video = videoRef.current;
    if (video) video.playbackRate = playbackRate;
  }, [playbackRate, stream, qualityIndex]);

  // Detect touch devices (phones, tablets, iPads) + orientation support,
  // and track the current orientation.
  useEffect(() => {
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const noHover = window.matchMedia("(hover: none)").matches;
    const iPad =
      /iPad/i.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const touchDevice = coarse || noHover || iPad;
    setIsTouchDevice(touchDevice);
    const update = () => {
      const wide = window.innerWidth >= window.innerHeight;
      setPhysicalLandscape(wide);
      setLandscape(
        Boolean(screen.orientation?.type?.startsWith("landscape")) || wide,
      );
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    screen.orientation?.addEventListener?.("change", update);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
      screen.orientation?.removeEventListener?.("change", update);
    };
  }, []);

  // Touch devices (phones, tablets, iPads) start in landscape.
  // Desktops keep their normal layout.
  useEffect(() => {
    if (!isTouchDevice) return;
    setLandscapeWanted(true);
    void enterLandscape();
    const retry = () => {
      void enterLandscape();
    };
    window.addEventListener("pointerdown", retry, { once: true });
    return () => window.removeEventListener("pointerdown", retry);
  }, [isTouchDevice, enterLandscape]);

  useEffect(() => {
    const handler = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", handler);
    handler();
    return () => document.removeEventListener("fullscreenchange", handler);
  }, []);

  // When the player closes, return the device to portrait and release locks.
  useEffect(() => {
    return () => {
      const orientation = orientationApi();
      try {
        orientation?.unlock?.();
      } catch {
        // ignore
      }
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => undefined);
      }
      try {
        const result = orientation?.lock?.("portrait");
        if (result && typeof result.then === "function") {
          result
            .then(() => {
              window.setTimeout(() => {
                try {
                  orientation?.unlock?.();
                } catch {
                  // ignore
                }
              }, 700);
            })
            .catch(() => undefined);
        }
      } catch {
        // ignore
      }
    };
  }, []);

  // Hide controls while playing, unless a sheet is open.
  useEffect(() => {
    if (sheet || loading || fatalError || !isPlaying) {
      setControlsVisible(true);
      return;
    }
    const timer = window.setTimeout(() => setControlsVisible(false), 4000);
    return () => window.clearTimeout(timer);
  }, [sheet, loading, fatalError, isPlaying, activityTick]);

  // Keyboard shortcuts for playback.
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "SELECT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      const video = videoRef.current;
      if (!video) return;
      const key = event.key.toLowerCase();
      if (key === "escape" && sheet) {
        setSheet(null);
      } else if (key === " " || key === "k") {
        event.preventDefault();
        togglePlay();
      } else if (key === "arrowleft") {
        event.preventDefault();
        seekBy(-10);
      } else if (key === "arrowright") {
        event.preventDefault();
        seekBy(10);
      } else if (key === "arrowup") {
        event.preventDefault();
        video.volume = Math.min(1, video.volume + 0.05);
      } else if (key === "arrowdown") {
        event.preventDefault();
        video.volume = Math.max(0, video.volume - 0.05);
      } else if (key === "f") {
        event.preventDefault();
        void toggleFullscreen();
      } else if (key === "m") {
        event.preventDefault();
        toggleMute();
      } else if (key === "p") {
        event.preventDefault();
        void togglePip();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [seekBy, toggleFullscreen, togglePip, togglePlay, toggleMute, sheet]);

  // Fetch episodes for the season picked in the episodes sheet.
  useEffect(() => {
    if (sheet !== "episodes" || mediaType !== "tv" || !tmdbId) return;
    if (episodeSeason === season) {
      setSheetEpisodes(episodes);
      setSheetEpisodesLoading(false);
      return;
    }
    let cancelled = false;
    setSheetEpisodesLoading(true);
    tmdb
      .seasonEpisodes(tmdbId, episodeSeason)
      .then((list) => {
        if (!cancelled) setSheetEpisodes(list);
      })
      .catch(() => {
        if (!cancelled) setSheetEpisodes([]);
      })
      .finally(() => {
        if (!cancelled) setSheetEpisodesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sheet, episodeSeason, season, episodes, mediaType, tmdbId]);

  const persistProgress = (force = false) => {
    const video = videoRef.current;
    const data = detailsRef.current;
    if (!video || !data) return;
    const total = video.duration;
    if (!Number.isFinite(total) || total <= 0) return;
    const now = Date.now();
    if (!force && now - lastSaveRef.current < 4000) return;
    lastSaveRef.current = now;
    const currentEpisodeData = episodesRef.current.find(
      (item) => item.episode_number === episode,
    );
    saveProgress({
      key: currentKey,
      tmdbId,
      mediaType,
      title: data.title,
      poster: data.poster_path
        ? `https://image.tmdb.org/t/p/w500${data.poster_path}`
        : undefined,
      backdrop: data.backdrop_path
        ? `https://image.tmdb.org/t/p/w780${data.backdrop_path}`
        : undefined,
      season,
      episode,
      episodeTitle: currentEpisodeData?.name,
      position: video.currentTime,
      duration: total,
      updatedAt: now,
    });
  };

  const goToDetails = () => {
    persistProgress(true);
    if (cameFromDetails) navigate(-1);
    else navigate(backLink, { replace: true });
  };

  const selectServer = (id: string) => {
    if (loading && serverStatus[id] === "trying") return;
    if (id === activeServer && stream && !loading) return;
    saveSettings({ preferredServer: id });
    const video = videoRef.current;
    if (video && video.currentTime > 0 && stream) {
      resumeOverrideRef.current = video.currentTime;
    }
    triedRef.current = new Set();
    const reset: Record<string, ServerStatus> = {};
    for (const server of SERVERS) reset[server.id] = "idle";
    setServerStatus(reset);
    setSheet(null);
    const order = [id, ...SERVERS.map((server) => server.id).filter((item) => item !== id)];
    void startServers(order, false);
  };

  const retry = () => {
    const video = videoRef.current;
    if (video && video.currentTime > 0 && stream) {
      resumeOverrideRef.current = video.currentTime;
    }
    triedRef.current = new Set();
    const reset: Record<string, ServerStatus> = {};
    for (const server of SERVERS) reset[server.id] = "idle";
    setServerStatus(reset);
    setFatalError("");
    void startServers(
      SERVERS.map((server) => server.id),
      true,
    );
  };

  const changeQuality = (index: number) => {
    const video = videoRef.current;
    if (video && video.currentTime > 0 && stream) {
      resumeOverrideRef.current = video.currentTime;
    }
    setQualityIndex(index);
    const label = stream?.qualities?.[index]?.label;
    if (label) {
      saveSettings({ preferredQuality: label });
      savePlaybackPrefs(playbackPrefsKey, { quality: label });
    }
  };

  const changeSubtitle = (index: number) => {
    setSelectedSubtitle(index);
    const track = index >= 0 ? subtitleTracks[index] : undefined;
    const language = track ? track.language || track.label : "";
    saveSettings({ subtitleLanguage: language });
    savePlaybackPrefs(playbackPrefsKey, { subtitleLanguage: language });
  };

  // Stop an active download and clear its status when the stream changes or
  // when the player closes.
  useEffect(() => {
    downloadAbortRef.current?.abort();
    downloadAbortRef.current = null;
    setDownloadProgress(null);
    setDownloadNote("");
    return () => {
      downloadAbortRef.current?.abort();
      downloadAbortRef.current = null;
    };
  }, [stream]);

  const openDownloadSheet = () => {
    if (!stream) return;
    setSelectedSubtitles(new Set((stream.subtitles || []).map((_, index) => index)));
    setDownloadSheetOpen(true);
    setDownloadNote("");
  };

  const confirmDownload = async () => {
    if (!stream || downloadProgress !== null) return;
    const quality = stream.qualities?.[qualityIndex];
    const source = quality?.url || stream.url;
    if (!source) {
      setDownloadNote("No stream to download.");
      return;
    }
    const isHls =
      stream.type === "hls" || source.toLowerCase().includes(".m3u8");
    const baseTitle = title || "video";
    const year = details?.releaseDate
      ? ` (${details.releaseDate.slice(0, 4)})`
      : "";
    const qualityLabel =
      quality?.label && quality.label.toLowerCase() !== "auto"
        ? ` ${quality.label}`
        : "";
    const name =
      mediaType === "tv"
        ? `${baseTitle} S${String(season).padStart(2, "0")}E${String(
            episode,
          ).padStart(2, "0")}${
            currentEpisode?.name ? ` - ${currentEpisode.name}` : ""
          }${qualityLabel}`
        : `${baseTitle}${year}${qualityLabel}`;
    const controller = new AbortController();
    downloadAbortRef.current = controller;
    setDownloadProgress(0);
    setDownloadNote("Starting download…");
    try {
      const outcome = await startDownload({
        url: source,
        isHls,
        filename: sanitizeFilename(name),
        subtitles: (stream.subtitles || []).filter((_, index) =>
          selectedSubtitles.has(index),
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
      setDownloadNote(
        outcome === "started"
          ? "Download started. Chrome saves the video and subtitles to your Downloads folder."
          : "Download saved to your device Downloads folder.",
      );
      setDownloadSheetOpen(false);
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

  const changeSubtitleSize = (size: SubtitleSize) => {
    setSubtitleSize(size);
    saveSettings({ subtitleSize: size });
  };

  const handleEnded = () => {
    setIsPlaying(false);
    removeProgress(currentKey);
    if (mediaType === "tv") {
      const next = episodesRef.current.find((item) => item.episode_number === episode + 1);
      if (next) {
        navigate(watchPath("tv", tmdbId, season, next.episode_number), {
          replace: true,
          state: location.state,
        });
        return;
      }
      const list = (detailsRef.current?.seasons || [])
        .filter((item) => item.season_number > 0)
        .sort((a, b) => a.season_number - b.season_number);
      const index = list.findIndex((item) => item.season_number === season);
      const nextSeason = index >= 0 ? list[index + 1] : undefined;
      if (nextSeason) {
        navigate(watchPath("tv", tmdbId, nextSeason.season_number, 1), {
          replace: true,
          state: location.state,
        });
      }
    }
  };

  const openEpisodes = () => {
    setEpisodeSeason(season);
    setSheet("episodes");
  };

  const playEpisode = (episodeNumber: number) => {
    persistProgress(true);
    setSheet(null);
    navigate(watchPath("tv", tmdbId, episodeSeason, episodeNumber), {
      replace: true,
      state: location.state,
    });
  };

  const handleStageClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (
      target !== stageRef.current &&
      target !== rotatorRef.current &&
      target !== videoRef.current
    ) {
      return;
    }
    if (sheet || loading || fatalError) return;
    if (!isPlaying) {
      setControlsVisible(true);
      setActivityTick((value) => value + 1);
      return;
    }
    setControlsVisible((value) => !value);
    setActivityTick((value) => value + 1);
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (video) setCurrentTime(video.currentTime);
    persistProgress(false);
  };

  const handleLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video) return;
    if (Number.isFinite(video.duration)) setDuration(video.duration);
    setCurrentTime(video.currentTime);
  };

  const controlsShown = controlsVisible || Boolean(sheet) || loading || Boolean(fatalError);

  // Keep the stage sideways when the user wants landscape but the device is
  // physically upright. This covers devices that ignore the orientation lock
  // and devices that do not support it.
  const cssLandscape =
    isTouchDevice && landscapeWanted && !physicalLandscape;

  const qualities =
    stream?.qualities && stream.qualities.length > 0
      ? stream.qualities
      : stream
        ? [{ label: "Auto", url: stream.url }]
        : [];

  return (
    <div className="player-page">
      <div
        className={`player-stage ${cssLandscape ? "css-landscape" : ""} ${
          controlsShown ? "controls-shown" : ""
        }`}
        ref={stageRef}
        onClick={handleStageClick}
        onPointerMove={(event) => {
          if (event.pointerType === "mouse") bumpActivity();
        }}
      >
        <div className="player-rotator" ref={rotatorRef}>
        <video
          ref={videoRef}
          className="video-element"
          playsInline
          preload="metadata"
          onTimeUpdate={handleTimeUpdate}
          onLoadedMetadata={handleLoadedMetadata}
          onDurationChange={handleLoadedMetadata}
          onPlay={() => {
            setIsPlaying(true);
            setActivityTick((value) => value + 1);
          }}
          onPause={() => {
            setIsPlaying(false);
            persistProgress(true);
          }}
          onVolumeChange={() => {
            const video = videoRef.current;
            if (video) {
              setMuted(video.muted || video.volume === 0);
              savePlaybackPrefs(playbackPrefsKey, {
                volume: video.volume,
                muted: video.muted,
              });
            }
          }}
          onEnded={handleEnded}
        >
          {subtitleTracks.map((track, index) => (
            <track
              key={`${track.label}-${index}`}
              kind="subtitles"
              label={track.label}
              src={track.url}
            />
          ))}
        </video>

        {loading && !fatalError && (
          <div className="player-overlay">
            <div className="spinner" />
            <p>{statusMessage || "Loading stream…"}</p>
            <p className="overlay-hint">Trying servers in order until one works.</p>
          </div>
        )}

        {fatalError && (
          <div className="player-overlay error">
            <p>{fatalError}</p>
            <p className="overlay-hint">
              The worker at {EXTRACTOR_BASE} must be deployed and configured
              with its proxy secret.
            </p>
            <div className="row-actions">
              <button type="button" className="button primary" onClick={retry}>
                <RefreshIcon width={16} height={16} />
                Retry
              </button>
              <button type="button" className="button secondary" onClick={goToDetails}>
                Details
              </button>
            </div>
          </div>
        )}

        {!loading && !fatalError && (
          <div className="player-controls">
            <div className="player-controls-top">
              <button
                type="button"
                className="player-icon-button player-back-button"
                onClick={goToDetails}
                aria-label="Back"
              >
                <ArrowLeftIcon width={20} height={20} />
              </button>
              <div className="player-title-block">
                <p className="player-title">{details?.title || "Loading…"}</p>
                {mediaType === "tv" && (
                  <p className="player-subtitle">
                    S{season} E{episode}
                    {currentEpisode ? ` · ${currentEpisode.name}` : ""}
                  </p>
                )}
              </div>
            </div>

            <div className="player-controls-center">
              <button
                type="button"
                className="player-icon-button skip"
                onClick={() => seekBy(-10)}
                aria-label="Back 10 seconds"
              >
                <span className="skip-icon">10</span>
                <span className="skip-label">Back</span>
              </button>
              <button
                type="button"
                className="player-icon-button play"
                onClick={togglePlay}
                aria-label={isPlaying ? "Pause" : "Play"}
              >
                {isPlaying ? (
                  <PauseIcon width={30} height={30} />
                ) : (
                  <PlayIcon width={30} height={30} />
                )}
              </button>
              <button
                type="button"
                className="player-icon-button skip"
                onClick={() => seekBy(10)}
                aria-label="Forward 10 seconds"
              >
                <span className="skip-icon">10</span>
                <span className="skip-label">Forward</span>
              </button>
            </div>

            <div className="player-controls-bottom">
              <div className="player-progress-row">
                <span className="player-time">{formatClock(currentTime)}</span>
                <input
                  type="range"
                  className="player-progress"
                  min={0}
                  max={duration > 0 ? duration : 0}
                  step={0.1}
                  value={duration > 0 ? Math.min(currentTime, duration) : 0}
                  onChange={(event) => seekTo(Number(event.target.value))}
                  aria-label="Seek"
                />
                <span className="player-time">{formatClock(duration)}</span>
              </div>
              <div className="player-controls-buttons">
                <button type="button" onClick={() => setSheet("servers")}>
                  <ServerIcon width={16} height={16} />
                  <span>Servers</span>
                </button>
                <button type="button" onClick={() => setSheet("playback")}>
                  <SettingsIcon width={16} height={16} />
                  <span>Playback</span>
                </button>
                {mediaType === "tv" && (
                  <button type="button" onClick={openEpisodes}>
                    <PlayIcon width={14} height={14} />
                    <span>Episodes</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={muted ? "Unmute" : "Mute"}
                >
                  <VolumeIcon width={16} height={16} />
                  <span>{muted ? "Unmute" : "Mute"}</span>
                </button>
                {pipSupported && (
                  <button
                    type="button"
                    onClick={() => void togglePip()}
                    aria-label="Picture in picture"
                  >
                    <PipIcon width={16} height={16} />
                    <span>PiP</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
                >
                  <FullscreenIcon width={16} height={16} />
                  <span>{fullscreen ? "Exit full" : "Fullscreen"}</span>
                </button>
                {isTouchDevice && (
                  <button
                    type="button"
                    onClick={() => void toggleOrientation()}
                    aria-label="Rotate screen"
                  >
                    <RotateIcon width={16} height={16} />
                    <span>{landscapeWanted ? "Portrait" : "Landscape"}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {sheet && (
          <div
            className="player-sheet-backdrop"
            onClick={(event) => {
              event.stopPropagation();
              setSheet(null);
            }}
          >
            <div
              className="player-sheet"
              role="dialog"
              aria-modal="true"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="player-sheet-head">
                <h3>
                  {sheet === "servers"
                    ? "Servers"
                    : sheet === "playback"
                      ? "Playback controls"
                      : "Episodes"}
                </h3>
                <button
                  type="button"
                  className="player-icon-button"
                  onClick={() => setSheet(null)}
                  aria-label="Close"
                >
                  <CloseIcon width={18} height={18} />
                </button>
              </div>

              <div className="player-sheet-body">
                {sheet === "servers" && (
                  <>
                    <div className="server-list">
                      {SERVERS.map((server) => {
                        const state = serverStatus[server.id] || "idle";
                        const isActive =
                          activeServer === server.id && Boolean(stream) && !loading;
                        const stateText =
                          state === "ok"
                            ? "Ready"
                            : state === "error"
                              ? "Failed"
                              : state === "trying"
                                ? "Trying…"
                                : isActive
                                  ? "Playing"
                                  : "Try";
                        return (
                          <button
                            key={server.id}
                            type="button"
                            className={`server-button ${state} ${isActive ? "active" : ""}`}
                            onClick={() => selectServer(server.id)}
                            title={server.description}
                          >
                            <span className="server-name">{server.label}</span>
                            <span className="server-state">{stateText}</span>
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      className="button secondary small"
                      onClick={retry}
                      disabled={loading}
                    >
                      <RefreshIcon width={16} height={16} />
                      Retry all servers
                    </button>
                    {stream && <p className="source-note">Source: {stream.source}</p>}
                  </>
                )}

                {sheet === "playback" && (
                  <>
                    <PlayerSelect
                      label="Quality"
                      value={String(qualityIndex)}
                      disabled={!stream || qualities.length <= 1}
                      options={qualities.map((quality, index) => ({
                        value: String(index),
                        label: `${quality.label}${
                          quality.codec ? ` · ${quality.codec}` : ""
                        }`,
                      }))}
                      onChange={(value) => changeQuality(Number(value))}
                    />
                    <PlayerSelect
                      label="Subtitles"
                      value={String(selectedSubtitle)}
                      disabled={subtitleTracks.length === 0}
                      options={[
                        { value: "-1", label: "Off" },
                        ...subtitleTracks.map((track, index) => ({
                          value: String(index),
                          label: track.label,
                        })),
                      ]}
                      onChange={(value) => changeSubtitle(Number(value))}
                    />
                    <PlayerSelect
                      label="Subtitle size"
                      value={subtitleSize}
                      options={[
                        { value: "small", label: "Small" },
                        { value: "normal", label: "Normal" },
                        { value: "large", label: "Large" },
                        { value: "xlarge", label: "Extra large" },
                      ]}
                      onChange={(value) =>
                        changeSubtitleSize(value as SubtitleSize)
                      }
                    />
                    <PlayerSelect
                      label="Speed"
                      value={String(playbackRate)}
                      options={PLAYBACK_RATES.map((rate) => ({
                        value: String(rate),
                        label: rate === 1 ? "Normal" : `${rate}x`,
                      }))}
                      onChange={(value) => {
                        const rate = Number(value);
                        setPlaybackRate(rate);
                        savePlaybackPrefs(playbackPrefsKey, { playbackRate: rate });
                      }}
                    />
                    <div className="player-extras">
                      <button
                        type="button"
                        className="button secondary small"
                        onClick={() => seekBy(-10)}
                      >
                        −10s
                      </button>
                      <button
                        type="button"
                        className="button secondary small"
                        onClick={() => seekBy(10)}
                      >
                        +10s
                      </button>
                      {pipSupported && (
                        <button
                          type="button"
                          className="button secondary small"
                          onClick={() => void togglePip()}
                        >
                          <PipIcon width={14} height={14} />
                          PiP
                        </button>
                      )}
                      <button
                        type="button"
                        className="button secondary small"
                        onClick={() => void toggleFullscreen()}
                      >
                        <FullscreenIcon width={14} height={14} />
                        {fullscreen ? "Exit full" : "Fullscreen"}
                      </button>
                      {isTouchDevice && (
                        <button
                          type="button"
                          className="button secondary small"
                          onClick={() => void toggleOrientation()}
                        >
                          <RotateIcon width={14} height={14} />
                          {landscapeWanted ? "Portrait" : "Landscape"}
                        </button>
                      )}
                      <button
                        type="button"
                        className="button secondary small"
                        onClick={() => void openDownloadSheet()}
                        disabled={!stream || loading || downloadProgress !== null}
                      >
                        <DownloadIcon width={14} height={14} />
                        {downloadProgress !== null
                          ? `Downloading ${Math.round(downloadProgress * 100)}%`
                          : "Download"}
                      </button>
                    </div>
                    {downloadProgress !== null && (
                      <div
                        className="player-download-bar"
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(downloadProgress * 100)}
                      >
                        <span
                          style={{ width: `${Math.round(downloadProgress * 100)}%` }}
                        />
                      </div>
                    )}
                    {downloadNote && (
                      <p className="source-note">{downloadNote}</p>
                    )}
                    <p className="source-note">
                      Download saves the video and subtitles to your device
                      Downloads folder.
                    </p>
                    <p className="source-note">
                      Keys: Space play, ←/→ skip 10s, ↑/↓ volume, F fullscreen, M
                      mute, P picture-in-picture.
                    </p>
                  </>
                )}

                {sheet === "episodes" && mediaType === "tv" && (
                  <>
                    {seasons.length > 0 && (
                      <PlayerSelect
                        label="Season"
                        value={String(episodeSeason)}
                        options={seasons.map((seasonItem) => ({
                          value: String(seasonItem.season_number),
                          label:
                            seasonItem.name ||
                            `Season ${seasonItem.season_number}`,
                        }))}
                        onChange={(value) =>
                          setEpisodeSeason(Number(value))
                        }
                      />
                    )}
                    {sheetEpisodesLoading ? (
                      <p className="source-note">Loading episodes…</p>
                    ) : sheetEpisodes.length === 0 ? (
                      <p className="source-note">No episodes found for this season.</p>
                    ) : (
                      <div className="player-episode-list">
                        {sheetEpisodes.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            className={`player-episode ${
                              item.episode_number === episode &&
                              episodeSeason === season
                                ? "active"
                                : ""
                            }`}
                            onClick={() => playEpisode(item.episode_number)}
                          >
                            {item.still_path ? (
                              <img
                                className="player-episode-still"
                                src={stillUrl(item.still_path)}
                                alt=""
                                loading="lazy"
                              />
                            ) : (
                              <span className="player-episode-num">
                                {item.episode_number}
                              </span>
                            )}
                            <span className="player-episode-info">
                              <strong>
                                {item.episode_number}. {item.name}
                              </strong>
                              <span className="player-episode-meta">
                                {[item.air_date, item.runtime ? `${item.runtime} min` : ""]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                              {item.overview && <small>{item.overview}</small>}
                            </span>
                            <PlayIcon width={16} height={16} />
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        )}
        {downloadSheetOpen && (
          <div
            className="modal-backdrop"
            onClick={() => {
              if (downloadProgress === null) {
                setDownloadSheetOpen(false);
              }
            }}
          >
            <div
              className="download-sheet"
              role="dialog"
              aria-modal="true"
              aria-label="Download"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="download-sheet-head">
                <h3>Download</h3>
                {downloadProgress === null && (
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => setDownloadSheetOpen(false)}
                    aria-label="Close download dialog"
                  >
                    <CloseIcon width={18} height={18} />
                  </button>
                )}
              </div>
              {stream?.qualities && stream.qualities.length > 0 && (
                <div className="download-quality-list">
                  {stream.qualities.map((quality, index) => (
                    <button
                      key={`${quality.label}-${index}`}
                      type="button"
                      className={
                        index === qualityIndex
                          ? "button secondary small active"
                          : "button secondary small"
                      }
                      onClick={() => setQualityIndex(index)}
                      disabled={downloadProgress !== null}
                    >
                      {quality.label}
                    </button>
                  ))}
                </div>
              )}
              {stream?.subtitles && stream.subtitles.length > 0 && (
                <div className="download-subtitle-list">
                  <p className="source-note">Subtitles to download:</p>
                  {stream.subtitles.map((subtitle, index) => (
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
              {downloadProgress !== null && (
                <div
                  className="player-download-bar"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(downloadProgress * 100)}
                >
                  <span style={{ width: `${Math.round(downloadProgress * 100)}%` }} />
                </div>
              )}
              {downloadNote && <p className="source-note">{downloadNote}</p>}
              <div className="download-sheet-actions">
                <button
                  type="button"
                  className="button primary"
                  onClick={() => void confirmDownload()}
                  disabled={downloadProgress !== null}
                >
                  <DownloadIcon width={16} height={16} />
                  {downloadProgress !== null
                    ? `Downloading ${Math.round(downloadProgress * 100)}%`
                    : "Download"}
                </button>
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setDownloadSheetOpen(false)}
                >
                  {downloadProgress !== null ? "Cancel" : "Close"}
                </button>
              </div>
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  );
}
