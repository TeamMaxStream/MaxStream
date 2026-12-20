/**
 * Download a movie or episode stream to the device Downloads folder.
 *
 * Direct MP4 streams are fetched as one file. HLS streams are fetched playlist
 * by playlist: the best variant is picked, every segment is fetched (AES-128
 * encrypted segments are decrypted with Web Crypto), and the parts are joined
 * into one playable file. The final file is handed to the browser download
 * manager, so it lands in the device Downloads folder just like any other
 * download.
 */

export interface DownloadOptions {
  url: string;
  /** File name without extension. */
  filename: string;
  isHls?: boolean;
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

function saveBlob(blob: Blob, filename: string) {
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
  const bytes = await fetchBytes(url, signal);
  return bytes;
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

async function downloadDirect(
  url: string,
  filename: string,
  onProgress: DownloadOptions["onProgress"],
  signal?: AbortSignal,
) {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Download failed with HTTP ${response.status}`);
  }
  const total = Number(response.headers.get("Content-Length") || 0);
  const chunks: Uint8Array[] = [];
  let received = 0;

  if (response.body) {
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      chunks.push(value);
      received += value.byteLength;
      onProgress?.(
        total > 0 ? Math.min(0.99, received / total) : 0,
        total > 0
          ? `Downloading… ${Math.round((received / total) * 100)}%`
          : "Downloading…",
      );
    }
  } else {
    const buffer = new Uint8Array(await response.arrayBuffer());
    chunks.push(buffer);
    received = buffer.byteLength;
    onProgress?.(0.99, "Saving…");
  }

  if (received === 0) {
    throw new Error("The stream returned no data.");
  }

  const contentType = response.headers.get("Content-Type") || "";
  const mime = contentType.toLowerCase().startsWith("video/")
    ? contentType.split(";")[0]
    : "video/mp4";
  const parts: BlobPart[] = chunks.map(
    (chunk) => chunk as unknown as BlobPart,
  );
  const blob = new Blob(parts, { type: mime });
  saveBlob(blob, `${filename}.mp4`);
  onProgress?.(1, "Saved to device Downloads.");
}

async function downloadHls(
  url: string,
  filename: string,
  onProgress: DownloadOptions["onProgress"],
  signal?: AbortSignal,
) {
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

  onProgress?.(0.01, `Downloading 0 of ${total} parts…`);

  if (media.mapUrl) {
    parts.push(await fetchBytes(media.mapUrl, signal));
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
    parts.push(data);
    const progress = 0.01 + ((index + 1) / total) * 0.98;
    onProgress?.(
      Math.min(0.99, progress),
      `Downloading ${index + 1} of ${total} parts…`,
    );
  }

  const blobParts: BlobPart[] = parts.map(
    (part) => part as unknown as BlobPart,
  );
  const extension = media.isFmp4 ? "mp4" : "ts";
  const blob = new Blob(blobParts, {
    type: media.isFmp4 ? "video/mp4" : "video/mp2t",
  });
  saveBlob(blob, `${filename}.${extension}`);
  onProgress?.(1, "Saved to device Downloads.");
}

export async function downloadStream({
  url,
  filename,
  isHls,
  signal,
  onProgress,
}: DownloadOptions): Promise<void> {
  if (!url) throw new Error("No stream URL to download.");
  const hls = Boolean(isHls) || /\.m3u8(\?|#|$)/i.test(url);
  if (hls) {
    await downloadHls(url, filename, onProgress, signal);
  } else {
    await downloadDirect(url, filename, onProgress, signal);
  }
}
