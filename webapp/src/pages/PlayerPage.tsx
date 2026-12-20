import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import Hls from "hls.js";
import type { Episode, MediaType, StreamResult, TitleDetails } from "../types";
import { isTmdbConfigured, tmdb } from "../lib/tmdb";
import {
  EXTRACTOR_BASE,
  SERVERS,
  extractStream,
  serverLabel,
} from "../lib/worker";
import {
  formatDuration,
  getProgress,
  progressKey,
  removeProgress,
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
  ArrowLeftIcon,
  FullscreenIcon,
  PipIcon,
  RefreshIcon,
  RotateIcon,
  ServerIcon,
} from "../components/AppIcon";

type ServerStatus = "idle" | "trying" | "ok" | "error";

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

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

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
    output.push(String(cue++), timing, content, "");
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
  const backLink = detailsPath(mediaType, tmdbId);

  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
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
  const [playbackRate, setPlaybackRate] = useState(1);
  const [subtitleSize, setSubtitleSize] = useState<SubtitleSize>(
    () => getSettings().subtitleSize,
  );
  const [fullscreen, setFullscreen] = useState(false);
  const [landscape, setLandscape] = useState(false);
  const [isPhone, setIsPhone] = useState(false);
  const [orientationSupported, setOrientationSupported] = useState(false);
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
  const nextEpisode = useMemo(
    () => episodes.find((item) => item.episode_number === episode + 1),
    [episodes, episode],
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
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const next = Math.max(
      0,
      Math.min(duration || video.currentTime + delta, video.currentTime + delta),
    );
    try {
      video.currentTime = next;
    } catch {
      // Seeking can fail before metadata; ignore.
    }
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

  const toggleOrientation = useCallback(async () => {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (value: string) => Promise<void>;
      unlock?: () => void;
    };
    if (!orientation || typeof orientation.lock !== "function") return;
    const stage = stageRef.current;
    try {
      if (!landscape) {
        if (stage && !document.fullscreenElement) {
          await stage.requestFullscreen?.().catch(() => undefined);
        }
        await orientation.lock("landscape");
        setLandscape(true);
      } else {
        try {
          orientation.unlock?.();
        } catch {
          // ignore
        }
        await orientation.lock("portrait").catch(() => undefined);
        setLandscape(false);
      }
    } catch {
      setLandscape(false);
    }
  }, [landscape]);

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
          setQualityIndex(pickQualityIndex(result, getSettings().preferredQuality));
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
        // Autoplay can be blocked; native controls let the user start it.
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
        const preferred = getSettings().subtitleLanguage.trim().toLowerCase();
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
  }, [stream]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const apply = () => {
      const list = video.textTracks;
      for (let index = 0; index < list.length; index++) {
        list[index].mode = index === selectedSubtitle ? "showing" : "disabled";
      }
    };
    apply();
    const timer = window.setTimeout(apply, 150);
    return () => window.clearTimeout(timer);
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

  // Keep the chosen speed when the stream or quality changes.
  useEffect(() => {
    const video = videoRef.current;
    if (video) video.playbackRate = playbackRate;
  }, [playbackRate, stream, qualityIndex]);

  // Detect phone + orientation support, and track the current orientation.
  useEffect(() => {
    const phone =
      window.matchMedia("(pointer: coarse)").matches &&
      Math.min(window.innerWidth, window.innerHeight) <= 900;
    setIsPhone(phone);
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: unknown;
    };
    setOrientationSupported(Boolean(orientation && typeof orientation.lock === "function"));
    const update = () =>
      setLandscape(Boolean(screen.orientation?.type?.startsWith("landscape")));
    update();
    screen.orientation?.addEventListener?.("change", update);
    return () => screen.orientation?.removeEventListener?.("change", update);
  }, []);

  useEffect(() => {
    const handler = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", handler);
    handler();
    return () => document.removeEventListener("fullscreenchange", handler);
  }, []);

  // When the player closes, release the orientation lock and fullscreen.
  useEffect(() => {
    return () => {
      try {
        (screen.orientation as ScreenOrientation & { unlock?: () => void })?.unlock?.();
      } catch {
        // ignore
      }
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => undefined);
      }
    };
  }, []);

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
      if (key === " " || key === "k") {
        event.preventDefault();
        if (video.paused) video.play().catch(() => undefined);
        else video.pause();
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
        video.muted = !video.muted;
      } else if (key === "p") {
        event.preventDefault();
        void togglePip();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [seekBy, toggleFullscreen, togglePip]);

  const persistProgress = (force = false) => {
    const video = videoRef.current;
    const data = detailsRef.current;
    if (!video || !data) return;
    const duration = video.duration;
    if (!Number.isFinite(duration) || duration <= 0) return;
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
      duration,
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
    if (label) saveSettings({ preferredQuality: label });
  };

  const changeSubtitle = (index: number) => {
    setSelectedSubtitle(index);
    const track = index >= 0 ? subtitleTracks[index] : undefined;
    saveSettings({ subtitleLanguage: track ? track.language || track.label : "" });
  };

  const changeSubtitleSize = (size: SubtitleSize) => {
    setSubtitleSize(size);
    saveSettings({ subtitleSize: size });
  };

  const handleEnded = () => {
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
      const seasons = (detailsRef.current?.seasons || [])
        .filter((item) => item.season_number > 0)
        .sort((a, b) => a.season_number - b.season_number);
      const index = seasons.findIndex((item) => item.season_number === season);
      const nextSeason = index >= 0 ? seasons[index + 1] : undefined;
      if (nextSeason) {
        navigate(watchPath("tv", tmdbId, nextSeason.season_number, 1), {
          replace: true,
          state: location.state,
        });
      }
    }
  };

  const qualities =
    stream?.qualities && stream.qualities.length > 0
      ? stream.qualities
      : stream
        ? [{ label: "Auto", url: stream.url }]
        : [];

  return (
    <div className="player-page">
      <div className="player-stage" ref={stageRef}>
        <video
          ref={videoRef}
          className="video-element"
          controls
          playsInline
          preload="metadata"
          onTimeUpdate={() => persistProgress(false)}
          onPause={() => persistProgress(true)}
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

        <div className="player-topbar">
          <button type="button" className="player-back" onClick={goToDetails}>
            <ArrowLeftIcon width={18} height={18} />
            Back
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
      </div>

      <div className="player-panels">
        <section className="player-panel">
          <h3>
            <ServerIcon width={18} height={18} />
            Servers
          </h3>
          <div className="server-list">
            {SERVERS.map((server) => {
              const state = serverStatus[server.id] || "idle";
              const isActive = activeServer === server.id && Boolean(stream) && !loading;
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
        </section>

        <section className="player-panel">
          <h3>Playback</h3>
          <label className="field-label">
            Quality
            <select
              className="select"
              value={qualityIndex}
              onChange={(event) => changeQuality(Number(event.target.value))}
              disabled={!stream || qualities.length <= 1}
            >
              {qualities.map((quality, index) => (
                <option key={`${quality.label}-${index}`} value={index}>
                  {quality.label}
                  {quality.codec ? ` · ${quality.codec}` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Subtitles
            <select
              className="select"
              value={selectedSubtitle}
              onChange={(event) => changeSubtitle(Number(event.target.value))}
              disabled={subtitleTracks.length === 0}
            >
              <option value={-1}>Off</option>
              {subtitleTracks.map((track, index) => (
                <option key={`${track.label}-${index}`} value={index}>
                  {track.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Subtitle size
            <select
              className="select"
              value={subtitleSize}
              onChange={(event) => changeSubtitleSize(event.target.value as SubtitleSize)}
            >
              <option value="small">Small</option>
              <option value="normal">Normal</option>
              <option value="large">Large</option>
              <option value="xlarge">Extra large</option>
            </select>
          </label>
          <label className="field-label">
            Speed
            <select
              className="select"
              value={playbackRate}
              onChange={(event) => setPlaybackRate(Number(event.target.value))}
            >
              {PLAYBACK_RATES.map((rate) => (
                <option key={rate} value={rate}>
                  {rate === 1 ? "Normal" : `${rate}x`}
                </option>
              ))}
            </select>
          </label>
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
            {isPhone && orientationSupported && (
              <button
                type="button"
                className="button secondary small"
                onClick={() => void toggleOrientation()}
              >
                <RotateIcon width={14} height={14} />
                {landscape ? "Portrait" : "Landscape"}
              </button>
            )}
          </div>
          {stream && <p className="source-note">Source: {stream.source}</p>}
          <p className="source-note">
            Keys: Space play, ←/→ skip 10s, ↑/↓ volume, F fullscreen, M mute, P
            picture-in-picture.
          </p>
        </section>

        <section className="player-panel">
          <h3>{mediaType === "tv" ? "Episode" : "Movie"}</h3>
          {mediaType === "tv" ? (
            <>
              <p className="episode-now">
                S{season} E{episode}
                {currentEpisode ? ` · ${currentEpisode.name}` : ""}
              </p>
              {currentEpisode?.overview && (
                <p className="episode-overview">{currentEpisode.overview}</p>
              )}
              <div className="row-actions">
                {nextEpisode && (
                  <Link
                    className="button secondary small"
                    to={watchPath("tv", tmdbId, season, nextEpisode.episode_number)}
                    replace
                    state={location.state}
                    onClick={() => persistProgress(true)}
                  >
                    Next episode
                  </Link>
                )}
                <button
                  type="button"
                  className="text-link link-button"
                  onClick={goToDetails}
                >
                  All episodes
                </button>
              </div>
            </>
          ) : (
            <p className="episode-now">
              {details?.releaseDate?.slice(0, 4)}
              {details?.runtime ? ` · ${formatDuration(details.runtime * 60)}` : ""}
              {details?.vote_average ? ` · ★ ${details.vote_average.toFixed(1)}` : ""}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
