/**
 * Download a movie or episode stream to the device Downloads folder.
 *
 * Direct MP4 streams use the browser download manager: the media relay
 * (/api/media) sends Content-Disposition: attachment, so Chrome saves the file
 * itself, shows progress in the downloads list and keeps the video out of page
 * memory. Subtitles are sent to the same download list.
 *
 * HLS streams are fetched playlist by playlist in the page: the best variant is
 * picked, every segment is fetched (AES-128 encrypted segments are decrypted
 * with Web Crypto), and the parts are joined into one playable file before it
 * is handed to the browser download manager.
 */

import type { StreamSubtitle } from "../types";

const PROXY_PATH = "/api/media";
const ALLOWED_HOSTS = new Set([
  "hakunaymatata.com",
  "net79.cc",
  "net78.cc",
  "netmirror.movie",
]);
const NOTIFY_ICON = "/app-icon.png";

export interface DownloadTask {
  id: string;
  filename: string;
  kind: "video" | "subtitle";
  status: "queued" | "downloading" | "completed" | "failed" | "started" | "cancelled" | "interrupted";
  progress: number;
  detail?: string;
  error?: string;
  createdAt: number;
  updatedAt: number;
}

const STORAGE_KEY = "maxstream.downloads";
let downloadTasks: DownloadTask[] = [];
const downloadListeners = new Set<() => void>();

function loadDownloadTasks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.id === "string");
  } catch {
    return [];
  }
}

downloadTasks = loadDownloadTasks().map((task) =>
  task.status === "downloading" || task.status === "queued"
    ? { ...task, status: "interrupted" as any, detail: "Interrupted" }
    : task,
);

function persistDownloadTasks() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(downloadTasks.slice(-100)));
  } catch {
    // Ignore storage errors.
  }
}

function notifyDownloadTasks() {
  persistDownloadTasks();
  downloadListeners.forEach((listener) => listener());
}

export function getDownloadTasks(): DownloadTask[] {
  return [...downloadTasks];
}

export function subscribeDownloadTasks(listener: () => void): () => void {
  downloadListeners.add(listener);
  return () => downloadListeners.delete(listener);
}

export function clearFinishedDownloads() {
  downloadTasks = downloadTasks.filter(
    (task) =>
      task.status === "downloading" ||
      task.status === "queued" ||
      task.status === "started",
  );
  notifyDownloadTasks();
}

function createDownloadTask(filename: string, kind: DownloadTask["kind"]): string {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  downloadTasks.push({
    id,
    filename,
    kind,
    status: "queued",
    progress: 0,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
  notifyDownloadTasks();
  return id;
}

function updateDownloadTask(id: string, patch: Partial<DownloadTask>) {
  const task = downloadTasks.find((item) => item.id === id);
  if (!task) return;
  Object.assign(task, patch, { updatedAt: Date.now() });
  notifyDownloadTasks();
}

export type DownloadOutcome = "started" | "saved";

let saveFolderHandle: any = null;

export function getSaveFolderName(): string | null {
  return saveFolderHandle?.name ?? null;
}

export async function pickSaveFolder(): Promise<string | null> {
  if (typeof window === "undefined" || !("showDirectoryPicker" in window)) {
    return null;
  }
  try {
    const handle = await (window as any).showDirectoryPicker({
      mode: "readwrite",
    });
    // Make sure write permission is actually granted for this handle.
    if (typeof handle?.requestPermission === "function") {
      const permission = await handle.requestPermission({ mode: "readwrite" });
      if (permission !== "granted") {
        return null;
      }
    }
    saveFolderHandle = handle;
    return handle?.name ?? null;
  } catch {
    return null;
  }
}

export function clearSaveFolder() {
  saveFolderHandle = null;
}

export interface DownloadOptions {
  url: string;
  /** File name without extension. */
  filename: string;
  isHls?: boolean;
  subtitles?: StreamSubtitle[];
  signal?: AbortSignal;
  /** Progress from 0 to 1, with an optional status line. */
  onProgress?: (progress: number, detail?: string) => void;
}

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.+$/, "");
  return (cleaned || "MaxStream-video").slice(0, 120);
}

function canProxy(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  return (
    ALLOWED_HOSTS.has(host) ||
    host === "hakunaymatata.com" ||
    host.endsWith(".hakunaymatata.com")
  );
}

/**
 * Build a same-origin download link for the media relay. Returns null when the
 * URL cannot go through the relay.
 */
function buildProxyDownloadUrl(rawUrl: string, filename: string): string | null {
  if (!rawUrl) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl, window.location.origin);
  } catch {
    return null;
  }
  if (parsed.origin === window.location.origin && parsed.pathname === PROXY_PATH) {
    const target = parsed.searchParams.get("url");
    if (!target) return null;
    try {
      if (!canProxy(new URL(target))) return null;
    } catch {
      return null;
    }
    const params = new URLSearchParams();
    params.set("url", target);
    params.set("name", filename);
    return `${PROXY_PATH}?${params.toString()}`;
  }
  if (parsed.protocol === "https:" && canProxy(parsed)) {
    const params = new URLSearchParams();
    params.set("url", parsed.href);
    params.set("name", filename);
    return `${PROXY_PATH}?${params.toString()}`;
  }
  return null;
}

/** Click a download link. Must run inside the click event (user gesture). */
function clickDownload(href: string) {
  const link = document.createElement("a");
  link.href = href;
  link.rel = "noopener";
  link.style.display = "none";
  // The relay sends Content-Disposition, but setting download too makes Chrome
  // treat the click as a download even when several files are saved at once.
  try {
    const parsed = new URL(href, window.location.origin);
    const name = parsed.searchParams.get("name");
    if (name) link.download = name;
  } catch {
    // Keep the href-only behavior.
  }
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => link.remove(), 1000);
}

/** Ask for notification permission while the click gesture is still active. */
export function requestDownloadNotifications() {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  try {
    if (Notification.permission === "default") {
      void Notification.requestPermission().catch(() => undefined);
    }
  } catch {
    // Notifications are optional.
  }
}

async function showNotification(title: string, body: string, tag: string) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  const options: NotificationOptions = {
    body,
    icon: NOTIFY_ICON,
    badge: NOTIFY_ICON,
    tag,
  };
  try {
    const registration =
      "serviceWorker" in navigator
        ? await navigator.serviceWorker.getRegistration()
        : undefined;
    if (registration) {
      await registration.showNotification(title, options);
      return;
    }
  } catch {
    // Fall through to the constructor.
  }
  try {
    new Notification(title, options);
  } catch {
    // Some browsers only allow service worker notifications.
  }
}

function subtitleExtension(rawUrl: string): string {
  let candidate = rawUrl;
  try {
    const parsed = new URL(candidate, window.location.origin);
    const inner = parsed.searchParams.get("url");
    if (inner) candidate = inner;
  } catch {
    // Keep the original URL.
  }
  try {
    const path = new URL(candidate, window.location.origin).pathname.toLowerCase();
    for (const ext of [".vtt", ".srt", ".ass", ".ssa", ".ttml", ".json"]) {
      if (path.endsWith(ext)) return ext;
    }
  } catch {
    // Use the default extension.
  }
  return ".srt";
}

/**
 * Send subtitle tracks to the browser download list next to the video. Only
 * relayable URLs are used, and every click stays inside the user gesture.
 */
async function downloadSubtitlesNatively(
  subtitles: StreamSubtitle[] | undefined,
  filename: string,
) {
  if (!subtitles || subtitles.length === 0) return;
  const used = new Set<string>();
  for (let index = 0; index < subtitles.length; index += 1) {
    const track = subtitles[index];
    if (!track?.url) continue;
    const extension = subtitleExtension(track.url);
    const rawLanguage = (track.language || track.label || `subtitle ${index + 1}`)
      .trim()
      .toLowerCase();
    const languageCode =
      rawLanguage.replace(/[^a-z0-9-]/g, "") || `subtitle${index + 1}`;
    let name = `${filename}.${languageCode}${extension}`;
    if (used.has(name)) name = `${filename}.${languageCode}.${index + 1}${extension}`;
    used.add(name);
    const href = buildProxyDownloadUrl(track.url, name);
    if (!href) continue;
    const taskId = createDownloadTask(name, "subtitle");
    updateDownloadTask(taskId, { status: "downloading", progress: 0 });
    if (saveFolderHandle) {
      try {
        const response = await fetch(href);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const total = Number(response.headers.get("Content-Length") || 0);
        const reader = response.body?.getReader();
        const chunks: Uint8Array[] = [];
        let received = 0;
        if (reader) {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!value) continue;
            chunks.push(value);
            received += value.byteLength;
            const progress = total > 0 ? Math.min(0.99, received / total) : 0;
            updateDownloadTask(taskId, {
              status: "downloading",
              progress,
              detail: total > 0 ? `${Math.round(progress * 100)}%` : "Downloading…",
            });
          }
        } else {
          const buffer = new Uint8Array(await response.arrayBuffer());
          chunks.push(buffer);
          received = buffer.byteLength;
        }
        const blob = new Blob(chunks as unknown as BlobPart[]);
        await saveBlob(blob, name);
        updateDownloadTask(taskId, { status: "completed", progress: 1, detail: "Saved" });
        continue;
      } catch (error) {
        const err = error as Error;
        updateDownloadTask(taskId, {
          status: err?.name === "AbortError" ? "cancelled" : "failed",
          error: err?.message,
        });
        // Fall back to clickDownload.
      }
    }
    clickDownload(href);
    updateDownloadTask(taskId, {
      status: "started",
      progress: 1,
      detail: "Sent to browser Downloads",
    });
  }
}

async function saveBlob(blob: Blob, filename: string) {
  if (saveFolderHandle) {
    try {
      if (typeof saveFolderHandle.requestPermission === "function") {
        const permission = await saveFolderHandle.requestPermission({
          mode: "readwrite",
        });
        if (permission !== "granted") {
          throw new Error("Write permission was not granted.");
        }
      }
      const fileHandle = await saveFolderHandle.getFileHandle(filename, {
        create: true,
      });
      const writable = await fileHandle.createWritable();
      await writable.write(blob);
      await writable.close();
      return;
    } catch (error) {
      // Fall back to the browser download manager.
      console.warn("Save folder write failed, falling back to Downloads.", error);
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 120_000);
}

function absoluteUrl(uri: string, base: string): string {
  try {
    return new URL(uri, base).href;
  } catch {
    return uri;
  }
}

function parseAttributes(line: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const pattern = /([A-Z0-9-]+)=("([^"]*)"|[^,]*)/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(line)) !== null) {
    const key = match[1].toUpperCase();
    const value = match[3] !== undefined ? match[3] : match[2];
    attrs[key] = value.trim();
  }
  return attrs;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/^0x/i, "");
  const padded = clean.length % 2 === 0 ? clean : `0${clean}`;
  const bytes = new Uint8Array(padded.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = parseInt(padded.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function sequenceIv(sequence: number): Uint8Array {
  const iv = new Uint8Array(16);
  const view = new DataView(iv.buffer);
  view.setBigUint64(8, BigInt(sequence));
  return iv;
}

async function fetchText(url: string, signal?: AbortSignal): Promise<string> {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Playlist returned HTTP ${response.status}`);
  }
  return response.text();
}

interface HlsVariant {
  url: string;
  height: number;
  bandwidth: number;
}

function parseVariants(playlist: string, baseUrl: string): HlsVariant[] {
  const variants: HlsVariant[] = [];
  const lines = playlist.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line.startsWith("#EXT-X-STREAM-INF:")) continue;
    const attrs = parseAttributes(line.slice("#EXT-X-STREAM-INF:".length));
    let next = index + 1;
    while (
      next < lines.length &&
      (lines[next].trim() === "" || lines[next].trim().startsWith("#"))
    ) {
      next += 1;
    }
    if (next >= lines.length) continue;
    const uri = lines[next].trim();
    if (!uri) continue;
    const resolution = (attrs.RESOLUTION || "").split("x");
    variants.push({
      url: absoluteUrl(uri, baseUrl),
      height: resolution.length === 2 ? Number(resolution[1]) || 0 : 0,
      bandwidth: Number(attrs.BANDWIDTH) || 0,
    });
  }
  return variants;
}

interface HlsKey {
  uri: string;
  iv?: Uint8Array;
}

interface HlsSegment {
  url: string;
  key?: HlsKey;
  sequence: number;
}

interface HlsMedia {
  segments: HlsSegment[];
  mapUrl?: string;
  isFmp4: boolean;
}

function parseMediaPlaylist(playlist: string, baseUrl: string): HlsMedia {
  const lines = playlist.split(/\r?\n/);
  const segments: HlsSegment[] = [];
  let currentKey: HlsKey | undefined;
  let mapUrl: string | undefined;
  let mediaSequence = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("#EXT-X-MEDIA-SEQUENCE:")) {
      mediaSequence = Number(line.split(":")[1]) || 0;
      continue;
    }
    if (line.startsWith("#EXT-X-KEY:")) {
      const attrs = parseAttributes(line.slice("#EXT-X-KEY:".length));
      const method = (attrs.METHOD || "NONE").toUpperCase();
      if (method === "NONE") {
        currentKey = undefined;
        continue;
      }
      if (method !== "AES-128") {
        throw new Error(`This stream uses unsupported encryption (${method}).`);
      }
      if (!attrs.URI) {
        throw new Error("This stream is missing its decryption key.");
      }
      currentKey = {
        uri: absoluteUrl(attrs.URI, baseUrl),
        iv: attrs.IV ? hexToBytes(attrs.IV) : undefined,
      };
      continue;
    }
    if (line.startsWith("#EXT-X-MAP:")) {
      const attrs = parseAttributes(line.slice("#EXT-X-MAP:".length));
      if (attrs.URI) mapUrl = absoluteUrl(attrs.URI, baseUrl);
      continue;
    }
    if (line.startsWith("#")) continue;
    segments.push({
      url: absoluteUrl(line, baseUrl),
      key: currentKey,
      sequence: mediaSequence + segments.length,
    });
  }

  if (segments.length === 0) {
    throw new Error("No video segments found in this stream.");
  }

  const firstPath = (() => {
    try {
      return new URL(segments[0].url).pathname.toLowerCase();
    } catch {
      return "";
    }
  })();
  const isFmp4 =
    Boolean(mapUrl) || firstPath.endsWith(".m4s") || firstPath.endsWith(".mp4");

  return { segments, mapUrl, isFmp4 };
}

async function fetchBytes(
  url: string,
  signal?: AbortSignal,
  onBytes?: (received: number, total: number) => void,
): Promise<Uint8Array> {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Download failed with HTTP ${response.status}`);
  }
  const total = Number(response.headers.get("Content-Length") || 0);
  if (!response.body) {
    const buffer = new Uint8Array(await response.arrayBuffer());
    onBytes?.(buffer.byteLength, total || buffer.byteLength);
    return buffer;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.byteLength;
      onBytes?.(received, total);
    }
  }
  const merged = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

async function fetchKey(url: string, signal?: AbortSignal): Promise<Uint8Array> {
  return fetchBytes(url, signal);
}

async function decryptAes128(
  data: Uint8Array,
  keyBytes: Uint8Array,
  iv: Uint8Array,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes as unknown as BufferSource,
    { name: "AES-CBC" },
    false,
    ["decrypt"],
  );
  const plain = await crypto.subtle.decrypt(
    { name: "AES-CBC", iv: iv as unknown as BufferSource },
    key,
    data as unknown as BufferSource,
  );
  return new Uint8Array(plain);
}

async function openFolderWritable(filename: string): Promise<any | null> {
  if (!saveFolderHandle) return null;
  if (typeof saveFolderHandle.requestPermission === "function") {
    const permission = await saveFolderHandle.requestPermission({
      mode: "readwrite",
    });
    if (permission !== "granted") {
      throw new Error("Write permission was not granted for the save folder.");
    }
  }
  const fileHandle = await saveFolderHandle.getFileHandle(filename, {
    create: true,
  });
  return fileHandle.createWritable();
}

async function downloadDirectInPage(
  url: string,
  filename: string,
  onProgress: DownloadOptions["onProgress"],
  signal?: AbortSignal,
) {
  const taskId = createDownloadTask(`${filename}.mp4`, "video");
  updateDownloadTask(taskId, { status: "downloading", progress: 0 });
  let writable: any = null;
  let streamedToFolder = false;
  try {
    const response = await fetch(url, { signal });
    if (!response.ok) {
      throw new Error(`Download failed with HTTP ${response.status}`);
    }
    const total = Number(response.headers.get("Content-Length") || 0);
    const chunks: Uint8Array[] = [];
    let received = 0;

    // When a save folder is chosen, stream bytes straight to disk instead of
    // buffering the whole video in memory (which fails for large files).
    if (saveFolderHandle) {
      writable = await openFolderWritable(`${filename}.mp4`);
      streamedToFolder = true;
    }

    if (response.body) {
      const reader = response.body.getReader();
      for (;;) {
        if (signal?.aborted) {
          throw new DOMException("Download cancelled.", "AbortError");
        }
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        if (writable) {
          await writable.write(value);
        } else {
          chunks.push(value);
        }
        received += value.byteLength;
        const progress = total > 0 ? Math.min(0.99, received / total) : 0;
        const detail =
          total > 0
            ? `Downloading… ${Math.round((received / total) * 100)}%`
            : "Downloading…";
        onProgress?.(progress, detail);
        updateDownloadTask(taskId, {
          status: "downloading",
          progress,
          detail,
        });
      }
    } else {
      const buffer = new Uint8Array(await response.arrayBuffer());
      if (writable) {
        await writable.write(buffer);
      } else {
        chunks.push(buffer);
      }
      received = buffer.byteLength;
      onProgress?.(0.99, "Saving…");
      updateDownloadTask(taskId, { status: "downloading", progress: 0.99, detail: "Saving…" });
    }

    if (received === 0) {
      throw new Error("The stream returned no data.");
    }

    if (writable) {
      await writable.close();
      writable = null;
    } else {
      const contentType = response.headers.get("Content-Type") || "";
      const mime = contentType.toLowerCase().startsWith("video/")
        ? contentType.split(";")[0]
        : "video/mp4";
      const parts: BlobPart[] = chunks.map((chunk) => chunk as unknown as BlobPart);
      const blob = new Blob(parts, { type: mime });
      await saveBlob(blob, `${filename}.mp4`);
    }

    onProgress?.(1, "Saved to device Downloads.");
    updateDownloadTask(taskId, {
      status: "completed",
      progress: 1,
      detail: "Saved",
    });
  } catch (error) {
    if (writable) {
      try {
        await writable.abort();
      } catch {
        // Ignore abort errors.
      }
      writable = null;
    }
    const err = error as Error;
    updateDownloadTask(taskId, {
      status: err?.name === "AbortError" ? "cancelled" : "failed",
      error: err?.message,
    });
    throw error;
  }
}

async function downloadHls(
  url: string,
  filename: string,
  onProgress: DownloadOptions["onProgress"],
  signal?: AbortSignal,
) {
  const taskId = createDownloadTask(filename, "video");
  updateDownloadTask(taskId, { status: "downloading", progress: 0, detail: "Reading playlist…" });
  let writable: any = null;
  try {
    onProgress?.(0, "Reading playlist…");
  let playlistUrl = url;
  let playlist = await fetchText(playlistUrl, signal);

  // Master playlist: pick the highest variant and load its media playlist.
  let depth = 0;
  while (playlist.includes("#EXT-X-STREAM-INF:") && depth < 3) {
    const variants = parseVariants(playlist, playlistUrl);
    if (variants.length === 0) break;
    const best = variants.reduce((current, candidate) => {
      if (candidate.height !== current.height) {
        return candidate.height > current.height ? candidate : current;
      }
      return candidate.bandwidth > current.bandwidth ? candidate : current;
    });
    playlistUrl = best.url;
    playlist = await fetchText(playlistUrl, signal);
    depth += 1;
  }

  if (playlist.includes("#EXT-X-STREAM-INF:")) {
    throw new Error("This stream playlist is nested too deeply.");
  }

  const media = parseMediaPlaylist(playlist, playlistUrl);
  const total = media.segments.length;
  const keyCache = new Map<string, Uint8Array>();
  const parts: Uint8Array[] = [];
  const extension = media.isFmp4 ? "mp4" : "ts";
  if (saveFolderHandle) {
    writable = await openFolderWritable(`${filename}.${extension}`);
  }

  onProgress?.(0.01, `Downloading 0 of ${total} parts…`);

  if (media.mapUrl) {
    const mapData = await fetchBytes(media.mapUrl, signal);
    if (writable) await writable.write(mapData);
    else parts.push(mapData);
  }

  for (let index = 0; index < media.segments.length; index += 1) {
    if (signal?.aborted) {
      throw new DOMException("Download cancelled.", "AbortError");
    }
    const segment = media.segments[index];
    let data = await fetchBytes(segment.url, signal);
    if (segment.key) {
      let keyBytes = keyCache.get(segment.key.uri);
      if (!keyBytes) {
        keyBytes = await fetchKey(segment.key.uri, signal);
        keyCache.set(segment.key.uri, keyBytes);
      }
      const iv = segment.key.iv || sequenceIv(segment.sequence);
      data = await decryptAes128(data, keyBytes, iv);
    }
    if (writable) await writable.write(data);
    else parts.push(data);
    const progress = 0.01 + ((index + 1) / total) * 0.98;
    const clamped = Math.min(0.99, progress);
    onProgress?.(
      clamped,
      `Downloading ${index + 1} of ${total} parts…`,
    );
    updateDownloadTask(taskId, {
      status: "downloading",
      progress: clamped,
      detail: `Downloading ${index + 1} of ${total} parts…`,
    });
  }

  if (writable) {
    await writable.close();
    writable = null;
  } else {
    const blobParts: BlobPart[] = parts.map((part) => part as unknown as BlobPart);
    const blob = new Blob(blobParts, {
      type: media.isFmp4 ? "video/mp4" : "video/mp2t",
    });
    await saveBlob(blob, `${filename}.${extension}`);
  }
  updateDownloadTask(taskId, {
    filename: `${filename}.${extension}`,
    status: "completed",
    progress: 1,
    detail: "Saved",
  });
  onProgress?.(1, "Saved to device Downloads.");
  } catch (error) {
    if (writable) {
      try {
        await writable.abort();
      } catch {
        // Ignore abort errors.
      }
      writable = null;
    }
    const err = error as Error;
    updateDownloadTask(taskId, {
      status: err?.name === "AbortError" ? "cancelled" : "failed",
      error: err?.message,
    });
    throw error;
  }
}

/**
 * Start a download. Call this directly from a click handler so Chrome keeps
 * the user gesture for the download manager. Direct MP4 streams resolve as
 * "started" right away; HLS streams resolve as "saved" after the joined file
 * is handed to the browser.
 */
export function startDownload({
  url,
  filename,
  isHls,
  subtitles,
  signal,
  onProgress,
}: DownloadOptions): Promise<DownloadOutcome> {
  if (!url) return Promise.reject(new Error("No stream URL to download."));
  const hls = Boolean(isHls) || /\.m3u8(\?|#|$)/i.test(url);
  requestDownloadNotifications();

  if (!hls) {
    const videoHref = buildProxyDownloadUrl(url, `${filename}.mp4`);
    if (videoHref) {
      if (saveFolderHandle) {
        void downloadSubtitlesNatively(subtitles, filename);
        const tag = `maxstream-${filename}`;
        onProgress?.(0, "Starting download…");
        return downloadDirectInPage(videoHref, filename, onProgress, signal).then(
          () => {
            void showNotification("Download complete", `${filename} is saved.`, tag);
            return "saved" as DownloadOutcome;
          },
          (error: Error) => {
            void showNotification(
              "Download failed",
              error?.message || `Could not download ${filename}.`,
              tag,
            );
            throw error;
          },
        );
      }
      // Keep these clicks synchronous inside the user click gesture.
      clickDownload(videoHref);
      const startedTaskId = createDownloadTask(`${filename}.mp4`, "video");
      updateDownloadTask(startedTaskId, {
        status: "started",
        progress: 1,
        detail: "Sent to browser Downloads",
      });
      void downloadSubtitlesNatively(subtitles, filename);
      onProgress?.(1, "Download started. Chrome saves it to your Downloads folder.");
      void showNotification(
        "Download started",
        `Saving ${filename}.mp4 and subtitles in Chrome Downloads.`,
        `maxstream-${filename}`,
      );
      return Promise.resolve("started");
    }
  }

  // Subtitle files can still go to the browser download list right away.
  void downloadSubtitlesNatively(subtitles, filename);
  const tag = `maxstream-${filename}`;
  void showNotification("Download started", `Downloading ${filename}.`, tag);
  onProgress?.(0, "Starting download…");

  const job = hls
    ? downloadHls(url, filename, onProgress, signal)
    : downloadDirectInPage(url, filename, onProgress, signal);
  return job.then(
    () => {
      void showNotification(
        "Download complete",
        `${filename} is saved in your Downloads folder.`,
        tag,
      );
      return "saved" as DownloadOutcome;
    },
    (error: Error) => {
      void showNotification(
        "Download failed",
        error?.message || `Could not download ${filename}.`,
        tag,
      );
      throw error;
    },
  );
}
