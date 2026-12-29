/// Cloudflare Worker: MaxStream Stream Extractor
/// Extracts stream URLs server-side via HTTP requests and regex parsing.
/// No iframes, no popups, no ads.

import { secretbox } from "./secretbox.js";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const TOKEN_TTL_SECONDS = 6 * 60 * 60;
const MAX_REDIRECTS = 5;
const MAX_PLAYLIST_BYTES = 2 * 1024 * 1024;

const VIDLINK_BASE = "https://vidlink.pro";
const VIDLINK_API_KEY = "c75136c5668bbfe65a7ecad431a745db68b5f381555b38d8f6c699449cf11fcd";
const NETMIRROR_BASES = ["https://netmirror.ltd", "https://netmirror.film", "https://netmirror.movie"];
const NETMIRROR_BASE = NETMIRROR_BASES[0];
// Moonflix stream API: the HLS provider used by the new NetMirror sites
// (netmirror.ltd / netmirror.film) through their player.moonflix.website embed.
const MOONFLIX_API = "https://moon2377-001-site1.itempurl.com/api/stream";
const MOONFLIX_REFERER = "https://player.moonflix.website/";
const NIMBUS_API = "https://h5-api.aoneroom.com";
const NIMBUS_SITE = "https://moviebox01.com";
const MEDIA_RELAY_DEFAULT = "https://media-proxy-vercel.vercel.app/api/media";
const PROVIDER_RELAY = "https://media-proxy-vercel.vercel.app/api/relay-node";
const PRIMEMIRROR_API = "https://media-proxy-vercel.vercel.app/api/net11";
const MD5_SHIFTS = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];
const MD5_K = Array.from({ length: 64 }, (_, i) =>
  Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0
);

function md5Hex(input) {
  const bytes = new TextEncoder().encode(input);
  const paddedLength = (((bytes.length + 8) >> 6) + 1) << 6;
  const data = new Uint8Array(paddedLength);
  data.set(bytes);
  data[bytes.length] = 0x80;
  const view = new DataView(data.buffer);
  const bitLength = bytes.length * 8;
  view.setUint32(paddedLength - 8, bitLength >>> 0, true);
  view.setUint32(paddedLength - 4, Math.floor(bitLength / 0x100000000), true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;
  for (let offset = 0; offset < paddedLength; offset += 64) {
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;
    for (let i = 0; i < 64; i++) {
      let f;
      let g;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }
      const word = view.getUint32(offset + g * 4, true);
      const sum = (f + a + MD5_K[i] + word) >>> 0;
      const shift = MD5_SHIFTS[i];
      a = d;
      d = c;
      c = b;
      b = (b + ((sum << shift) | (sum >>> (32 - shift)))) >>> 0;
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }
  const out = new DataView(new ArrayBuffer(16));
  out.setUint32(0, a0, true);
  out.setUint32(4, b0, true);
  out.setUint32(8, c0, true);
  out.setUint32(12, d0, true);
  return Array.from(new Uint8Array(out.buffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export default {
  async fetch(request, env) {
    this.mediaRelay = (env && env.MEDIA_RELAY) || MEDIA_RELAY_DEFAULT;
    const corsHeaders = {
      "Access-Control-Allow-Origin": env.CORS_ORIGIN || "*",
      "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Range, If-Range",
      "Access-Control-Expose-Headers":
        "Content-Length, Content-Range, Accept-Ranges, ETag, Last-Modified",
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    const url = new URL(request.url);

    if (url.pathname === "/") {
      return new Response(
        JSON.stringify({ status: "ok", service: "maxstream-extractor" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Served raw by GitHub Pages, so the website's /status page fetches it
    // cross-origin from the browser: CORS must be on this response too.
    if (url.pathname === "/health") {
      return this.handleHealth(url, corsHeaders, env);
    }

    if (url.pathname === "/v1/geo") {
      const country = (request.cf && request.cf.country) || "";
      return new Response(JSON.stringify({ country }), {
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      });
    }

    if (url.pathname === "/api/extract" || url.pathname === "/v1/stream") {
      return this.handleExtract(url, corsHeaders, env, url.origin);
    }

    if (url.pathname === "/api/media") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return this.jsonError("Method not allowed", 405, corsHeaders);
      }
      return this.handleMedia(request, url, corsHeaders, env);
    }

    return new Response(JSON.stringify({ error: "Not found" }), {
      status: 404,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  },

  async handleExtract(url, corsHeaders, env, workerOrigin) {
    if (!env.PROXY_SECRET) {
      return this.jsonError("Media proxy is not configured", 503, corsHeaders);
    }
    const tmdbId = url.searchParams.get("tmdb_id") || url.searchParams.get("tmdb");
    const typeParam = (url.searchParams.get("type") || "").toLowerCase();
    const isMovie = typeParam
      ? typeParam === "movie"
      : url.searchParams.get("is_movie") === "true";
    const season = parseInt(url.searchParams.get("season") || "1", 10) || 1;
    const episode = parseInt(url.searchParams.get("episode") || "1", 10) || 1;
    const server = (url.searchParams.get("server") || "").toLowerCase();
    const title = url.searchParams.get("title") || "";

    if (!tmdbId) {
      return new Response(JSON.stringify({ error: "tmdb_id required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    console.log(`Extract: TMDB ${tmdbId} movie=${isMovie} s${season}e${episode} server=${server || "all"}`);

    const extractors = {
      netmirror: () => this.extractNetMirror(tmdbId, isMovie, season, episode),
      primemirror: () => this.extractPrimeMirror(tmdbId, isMovie, season, episode, title),
      net11: () => this.extractPrimeMirror(tmdbId, isMovie, season, episode, title),
      moonflix: () => this.extractMoonflix(tmdbId, isMovie, season, episode),
      moviebox: () => this.extractMovieBoxMobile(title, isMovie, season, episode),
      nimbus: async () => {
        // Only the mobile V3 API returns full-length streams. The web BFF
        // play endpoint returns a ~23s trailer/ad, so never fall back to it.
        return await this.extractMovieBoxMobile(title, isMovie, season, episode);
      },
      vixsrc: () => this.extractVixSrc(tmdbId, isMovie, season, episode),
      vidlink: () => this.extractVidLink(tmdbId, isMovie, season, episode),
      "2embed": () => this.extract2Embed(tmdbId, isMovie, season, episode),
      goodstream: () => this.extractGoodstream(tmdbId, isMovie, season, episode),
    };

    // If a specific server was requested, only try that one.
    if (server) {
      if (!extractors[server]) {
        return this.jsonError(`Unknown server: ${server}`, 400, corsHeaders);
      }
      try {
        const result = await Promise.race([
          extractors[server](),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error(`${server} timed out`)), 45000)
          ),
        ]);
        if (result) {
          console.log(`${server} success: ${result.url}`);
          const publicResult = await this.createPublicResult(result, env, workerOrigin);
          return new Response(JSON.stringify(publicResult), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      } catch (e) {
        console.log(`${server} failed: ${e.message}`);
      }
      return new Response(JSON.stringify({ error: `${server} failed` }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Try all servers in order. Each provider is bounded by a timeout so one
    // slow or hanging host (e.g. NetMirror from Cloudflare) cannot stall the
    // whole chain.
    for (const id of ["netmirror", "primemirror", "nimbus", "vixsrc", "2embed"]) {
      try {
        const result = await Promise.race([
          extractors[id](),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error(`${id} timed out`)), 45000)
          ),
        ]);
        if (result) {
          console.log(`${id} success: ${result.url}`);
          const publicResult = await this.createPublicResult(result, env, workerOrigin);
          return new Response(JSON.stringify(publicResult), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      } catch (e) {
        console.log(`${id} failed: ${e.message}`);
      }
    }

    return new Response(JSON.stringify({ error: "No stream found" }), {
      status: 404,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  },

  async createPublicResult(result, env, workerOrigin) {
    if (!env.PROXY_SECRET) throw new Error("PROXY_SECRET is not configured");
    this.validateUpstreamUrl(result.url);
    if (result.direct) {
      const payload = {
        ok: true,
        provider: result.profile || "primemirror",
        label: result.source || "PrimeMirror",
        url: result.url,
        source: result.source || "PrimeMirror",
        type: result.type || "hls",
      };
      if (Array.isArray(result.qualities)) {
        payload.qualities = result.qualities.map((quality) => ({
          label: quality.label,
          height: quality.height,
          codec: quality.codec,
          url: quality.url,
        }));
      }
      if (Array.isArray(result.subtitles)) {
        payload.subtitles = result.subtitles;
      }
      return payload;
    }
    const profile = this.profileForResult(result);
    const type = result.type === "hls" ? "hls" : result.type === "dash" ? "dash" : "direct";
    // HLS manifests get rewritten; direct MP4/DASH is streamed through the same
    // signed proxy with Range passthrough (NetMirror and VidLink both serve MP4).
    const kind = type === "hls" ? "playlist" : "segment";
    const url = await this.createMediaUrl(workerOrigin, result.url, kind, profile, env.PROXY_SECRET);
    const payload = {
      ok: true,
      provider: profile,
      label: result.source,
      url,
      source: result.source,
      type,
    };

    if (Array.isArray(result.qualities) && result.qualities.length > 0) {
      const qualityKind = type === "hls" ? "playlist" : "segment";
      payload.qualities = await Promise.all(
        result.qualities.map(async (quality) => ({
          label: quality.label,
          height: quality.height,
          codec: quality.codec,
          url: await this.createMediaUrl(
            workerOrigin,
            quality.url,
            qualityKind,
            profile,
            env.PROXY_SECRET
          ),
        }))
      );
    }
    if (Array.isArray(result.subtitles) && result.subtitles.length > 0) {
      payload.subtitles = await Promise.all(
        result.subtitles.map(async (subtitle) => ({
          ...subtitle,
          url: await this.createMediaUrl(
            workerOrigin,
            subtitle.url,
            "segment",
            profile,
            env.PROXY_SECRET
          ),
        }))
      );
    }
    return payload;
  },

  profileForResult(result) {
    if (result.profile) return result.profile;
    const source = result.source || "";
    if (source === "NetMirror") return "netmirror";
    if (source === "PrimeMirror" || source === "Net11") return "primemirror";
    if (source === "Moonflix") return "moonflix";
    if (source === "Nimbus") return "nimbus";
    if (source === "VixSrc") return "vixsrc";
    if (source === "VidLink") return "vidlink";
    if (source === "2Embed") return "2embed";
    if (source === "Goodstream") return "goodstream";
    throw new Error("Unsupported provider profile");
  },

  profileHeaders(profile, url) {
    // The hakunaymatata CDN (VidLink and NetMirror both serve from it) now
    // requires a browser User-Agent and the moviebox01 Referer. Without the
    // Referer it answers 429; without the User-Agent it answers 428.
    if (url && url.includes("hakunaymatata.com")) {
      return { "User-Agent": USER_AGENT, Referer: "https://moviebox01.com/" };
    }

    const headers = { "User-Agent": USER_AGENT };
    if (profile === "vixsrc") {
      headers.Referer = "https://vixsrc.to/";
      headers.Origin = "https://vixsrc.to";
    } else if (profile === "vidlink") {
      headers.Referer = "https://vidlink.pro/";
      headers.Origin = "https://vidlink.pro";
    } else if (profile === "netmirror") {
      headers.Referer = `${NETMIRROR_BASE}/`;
    } else if (profile === "primemirror" || profile === "net11") {
      headers.Referer = "https://net89.cc/";
      headers.Origin = "https://net89.cc";
    } else if (profile === "moonflix") {
      headers.Referer = MOONFLIX_REFERER;
      headers.Origin = "https://player.moonflix.website";
    } else if (profile === "nimbus") {
      headers.Referer = `${NIMBUS_SITE}/`;
      headers.Origin = NIMBUS_SITE;
    } else if (profile === "2embed") {
      headers.Referer = "https://www.2embed.cc/";
      headers.Origin = "https://www.2embed.cc";
    } else if (profile === "goodstream") {
      headers.Referer = "https://goodstream.one/";
      headers.Origin = "https://goodstream.one";
    } else {
      throw new Error("Invalid provider profile");
    }
    return headers;
  },

  async handleMedia(request, url, corsHeaders, env) {
    if (!env.PROXY_SECRET) {
      return this.jsonError("Media proxy is not configured", 503, corsHeaders);
    }
    try {
      const payload = await this.verifyMediaToken(
        url.searchParams.get("token"),
        url.searchParams.get("sig"),
        env.PROXY_SECRET
      );
      this.validateUpstreamUrl(payload.url);
      const headers = this.profileHeaders(payload.profile, payload.url);
      const range = request.headers.get("Range");
      const ifRange = request.headers.get("If-Range");
      if (range) headers.Range = range;
      if (ifRange) headers["If-Range"] = ifRange;

      const fetchCandidates =
        payload.profile === "moonflix"
          ? [this.moonflixProxyUrl(payload.url), payload.url]
          : [payload.url];
      let response = null;
      let effectiveUrl = payload.url;
      for (const candidate of fetchCandidates) {
        try {
          const result = await this.fetchWithRedirects(candidate, {
            method: request.method === "HEAD" ? "HEAD" : "GET",
            headers,
          });
          response = result.response;
          effectiveUrl = result.effectiveUrl;
        } catch (error) {
          response = null;
          continue;
        }
        if (response.ok || response.status === 206 || response.status === 416) break;
        try {
          await response.body?.cancel();
        } catch (_) {}
      }
      if (!response) throw new Error("Upstream fetch failed");
      if (!response.ok && response.status !== 206 && response.status !== 416) {
        const detail = await response.text().catch(() => "");
        console.log(
          `Upstream media error ${response.status} for ${payload.profile} ${payload.url}: ${detail.slice(0, 300)}`
        );
        return this.jsonError(`Upstream media error ${response.status}`, 502, corsHeaders);
      }

      if (payload.kind === "playlist" && request.method !== "HEAD") {
        const length = Number(response.headers.get("Content-Length") || "0");
        if (length > MAX_PLAYLIST_BYTES) throw new Error("Playlist is too large");
        const text = await response.text();
        if (text.length > MAX_PLAYLIST_BYTES || !text.trimStart().startsWith("#EXTM3U")) {
          throw new Error("Invalid HLS playlist");
        }
        const rewritten = await this.rewritePlaylist(
          text,
          payload.profile === "moonflix" ? payload.url : effectiveUrl,
          payload.profile,
          url.origin,
          env.PROXY_SECRET
        );
        return new Response(rewritten, {
          status: response.status,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/vnd.apple.mpegurl",
            "Cache-Control": "no-store",
          },
        });
      }

      const outputHeaders = { ...corsHeaders };
      for (const name of [
        "Content-Type",
        "Content-Length",
        "Content-Range",
        "Accept-Ranges",
        "ETag",
        "Last-Modified",
      ]) {
        const value = response.headers.get(name);
        if (value) outputHeaders[name] = value;
      }
      outputHeaders["Cache-Control"] = payload.kind === "key" ? "no-store" : "private, max-age=300";
      return new Response(request.method === "HEAD" ? null : response.body, {
        status: response.status,
        headers: outputHeaders,
      });
    } catch (error) {
      console.log(`Media proxy failed: ${error.message}`);
      return this.jsonError("Invalid or unavailable media URL", 403, corsHeaders);
    }
  },

  async rewritePlaylist(text, baseUrl, profile, workerOrigin, secret) {
    if (!baseUrl) throw new Error("Playlist base URL is missing");
    const lines = text.split(/\r?\n/);
    let nextUriIsPlaylist = false;
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index];
      if (line.startsWith("#EXT-X-STREAM-INF:")) {
        nextUriIsPlaylist = true;
        continue;
      }
      if (line && !line.startsWith("#")) {
        const kind = nextUriIsPlaylist ? "playlist" : "segment";
        lines[index] = await this.proxyChildUrl(line.trim(), baseUrl, kind, profile, workerOrigin, secret);
        nextUriIsPlaylist = false;
        continue;
      }
      if (!line.startsWith("#") || !line.includes("URI=")) continue;
      let kind = "segment";
      if (line.startsWith("#EXT-X-KEY:") || line.startsWith("#EXT-X-SESSION-KEY:")) kind = "key";
      else if (line.startsWith("#EXT-X-MAP:")) kind = "map";
      else if (
        line.startsWith("#EXT-X-MEDIA:") ||
        line.startsWith("#EXT-X-I-FRAME-STREAM-INF:") ||
        line.startsWith("#EXT-X-RENDITION-REPORT:")
      ) kind = "playlist";
      const match = line.match(/URI=("([^"]*)"|([^,]*))/);
      if (!match) continue;
      const child = match[2] ?? match[3];
      const proxied = await this.proxyChildUrl(child, baseUrl, kind, profile, workerOrigin, secret);
      lines[index] = line.replace(match[0], `URI="${proxied}"`);
    }
    return lines.join("\n");
  },

  async proxyChildUrl(child, baseUrl, kind, profile, workerOrigin, secret) {
    const base = new URL(baseUrl);
    const resolvedUrl = new URL(child, base);
    // Some providers (Moonflix) put the access key in the playlist query
    // string. Relative child playlists and segments need the same key.
    if (profile === "moonflix" && !resolvedUrl.search && base.search) {
      resolvedUrl.search = base.search;
    }
    const resolved = resolvedUrl.href;
    this.validateUpstreamUrl(resolved);
    return this.createMediaUrl(workerOrigin, resolved, kind, profile, secret);
  },

  async createMediaUrl(workerOrigin, upstreamUrl, kind, profile, secret) {
    let hostname = "";
    try {
      hostname = new URL(upstreamUrl).hostname.toLowerCase();
    } catch (_) {
      hostname = "";
    }
    if (
      kind === "segment" &&
      (hostname === "hakunaymatata.com" || hostname.endsWith(".hakunaymatata.com"))
    ) {
      return `${this.mediaRelay || MEDIA_RELAY_DEFAULT}?url=${encodeURIComponent(upstreamUrl)}`;
    }
    // TV shows on gzip.rousav.tech are public and send CORS headers, so the
    // player can load them directly without a worker round trip.
    if (profile === "moonflix" && hostname.endsWith("gzip.rousav.tech")) {
      return upstreamUrl;
    }
    const payload = {
      v: 1,
      url: upstreamUrl,
      kind,
      profile,
      exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS,
    };
    const token = this.base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
    const sig = await this.sign(token, secret);
    return `${workerOrigin}/api/media?token=${encodeURIComponent(token)}&sig=${encodeURIComponent(sig)}`;
  },

  async verifyMediaToken(token, signature, secret) {
    if (!token || !signature) throw new Error("Missing media token");
    if (token.length > 16384 || signature.length > 128) throw new Error("Media token is too large");
    const expected = await this.sign(token, secret);
    if (!this.constantTimeEqual(expected, signature)) throw new Error("Invalid media signature");
    const payload = JSON.parse(new TextDecoder().decode(this.base64UrlDecode(token)));
    if (payload.v !== 1 || !payload.url || !payload.kind || !payload.profile) {
      throw new Error("Invalid media token");
    }
    if (!["playlist", "segment", "key", "map"].includes(payload.kind)) {
      throw new Error("Invalid media resource kind");
    }
    if (!Number.isFinite(payload.exp) || payload.exp < Math.floor(Date.now() / 1000)) {
      throw new Error("Expired media token");
    }
    return payload;
  },

  async sign(value, secret) {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
    return this.base64UrlEncode(new Uint8Array(signature));
  },

  base64UrlEncode(bytes) {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  },

  base64UrlDecode(value) {
    const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
    const binary = atob(padded);
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  },

  constantTimeEqual(left, right) {
    if (left.length !== right.length) return false;
    let difference = 0;
    for (let index = 0; index < left.length; index++) {
      difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
    }
    return difference === 0;
  },

  validateUpstreamUrl(value) {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) {
      throw new Error("Unsafe upstream URL");
    }
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host === "0.0.0.0" ||
      host === "127.0.0.1" ||
      host === "169.254.169.254" ||
      host === "metadata.google.internal" ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host === "::1" ||
      host === "[::1]" ||
      host.startsWith("fc") ||
      host.startsWith("fd") ||
      host.startsWith("fe80:")
    ) throw new Error("Private upstream URL is not allowed");
    return url;
  },

  async fetchWithRedirects(value, init) {
    let current = this.validateUpstreamUrl(value);
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
      const response = await fetch(current.href, { ...init, redirect: "manual" });
      if (![301, 302, 303, 307, 308].includes(response.status)) {
        return { response, effectiveUrl: current.href };
      }
      const location = response.headers.get("Location");
      if (!location || redirects === MAX_REDIRECTS) throw new Error("Invalid media redirect");
      current = this.validateUpstreamUrl(new URL(location, current).href);
    }
    throw new Error("Too many media redirects");
  },

  jsonError(message, status, corsHeaders) {
    return new Response(JSON.stringify({ error: message }), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  },

  // === VixSrc Extractor ===
  // Flow: API -> embed page -> parse JS vars -> construct playlist URL
  async extractFallback(tmdbId, isMovie, season, episode, label) {
    try {
      return await this.extractMoonflix(tmdbId, isMovie, season, episode, label);
    } catch (error) {
      console.log(`${label} Moonflix fallback failed: ${error.message}`);
    }
    try {
      const result = await this.extractVidLinkDirect(tmdbId, isMovie, season, episode);
      if (result && (await this.verifyMediaUrl(result.url, "vidlink"))) {
        result.source = label;
        result.profile = "vidlink";
        return result;
      }
    } catch (error) {
      console.log(`${label} VidLink fallback failed: ${error.message}`);
    }
    return null;
  },

  async extractVixSrc(tmdbId, isMovie, season, episode) {
    try {
      return await this.extractVixSrcDirect(tmdbId, isMovie, season, episode);
    } catch (error) {
      console.log(`VixSrc direct failed: ${error.message}; using fallback`);
      const fallback = await this.extractFallback(tmdbId, isMovie, season, episode, "VixSrc");
      if (fallback) return fallback;
      throw error;
    }
  },

  async extractVixSrcDirect(tmdbId, isMovie, season, episode) {
    const apiUrl = isMovie
      ? `https://vixsrc.to/api/movie/${tmdbId}?lang=en`
      : `https://vixsrc.to/api/tv/${tmdbId}/${season}/${episode}?lang=en`;

    console.log(`VixSrc API: ${apiUrl}`);

    // Step 1: Call API to get embed path
    const apiResp = await fetch(apiUrl, {
      headers: {
        "User-Agent": USER_AGENT,
        "Referer": "https://vixsrc.to",
        "X-Requested-With": "XMLHttpRequest",
      },
    });

    if (!apiResp.ok) throw new Error(`API ${apiResp.status}`);

    const apiData = await apiResp.json();
    let embedPath = (apiData.src || "").replace(/^\//, "");
    if (!embedPath) throw new Error("No embed path in API response");

    // Step 2: Fetch embed page
    const embedUrl = `https://vixsrc.to/${embedPath}`;
    console.log(`VixSrc embed: ${embedUrl}`);

    const embedResp = await fetch(embedUrl, {
      headers: {
        "User-Agent": USER_AGENT,
        "Referer": "https://vixsrc.to",
      },
    });

    if (!embedResp.ok) throw new Error(`Embed ${embedResp.status}`);

    const html = await embedResp.text();

    // Step 3: Parse JS variables from HTML
    // window.video = { id: '...' }
    const videoSection = html.split("window.video = {")[1] || "";
    const videoId = this.between(videoSection, "id: '", "'");

    // window.masterPlaylist ... 'token': '...' ... 'expires': '...'
    const playlistSection = html.split("window.masterPlaylist")[1] || "";
    const token = this.between(playlistSection, "'token': '", "'");
    const expires = this.between(playlistSection, "'expires': '", "'");

    if (!videoId || !token || !expires) {
      throw new Error("Could not parse player parameters");
    }

    // Step 4: Construct playlist URL
    const queryParts = [`token=${encodeURIComponent(token)}`, `expires=${encodeURIComponent(expires)}`, "lang=en"];
    if (html.includes("b=1")) queryParts.push("b=1");
    if (html.includes("window.canPlayFHD = true")) queryParts.push("h=1");

    const playlistUrl = `https://vixsrc.to/playlist/${videoId}?${queryParts.join("&")}`;
    console.log(`VixSrc playlist: ${playlistUrl}`);

    // Step 5: Verify it's a valid HLS playlist
    const playlistResp = await fetch(playlistUrl, {
      headers: {
        "User-Agent": USER_AGENT,
        "Referer": "https://vixsrc.to",
        "Origin": "https://vixsrc.to",
      },
    });

    if (!playlistResp.ok) throw new Error(`Playlist ${playlistResp.status}`);

    const playlistText = await playlistResp.text();
    if (!playlistText.trimStart().startsWith("#EXTM3U")) {
      throw new Error("Not a valid HLS playlist");
    }

    return {
      url: playlistUrl,
      source: "VixSrc",
      type: "hls",
      referer: "https://vixsrc.to",
    };
  },

  // === Nimbus Extractor ===
  // Nimbus is the MovieBox backend behind movieboxhd.net. The web BFF is
  // h5-api.aoneroom.com: /home mints a guest bearer, /subject/search finds the
  // subject by title, /subject/play returns signed MP4 streams and
  // /subject/download returns the captions.
  async extractNimbus(title, isMovie, season, episode) {
    const keyword = String(title || "").trim();
    if (!keyword) throw new Error("Nimbus needs a title");
    const baseHeaders = {
      "User-Agent": USER_AGENT,
      Accept: "application/json",
      "X-Request-Lang": "en",
      "X-Client-Info": JSON.stringify({ timezone: "UTC" }),
    };

    let token = "";
    try {
      const ts = Math.floor(Date.now() / 1000);
      const clientToken = `${ts},${md5Hex(String(ts).split("").reverse().join(""))}`;
      const home = await fetch(
        this.providerRelayUrl(`${NIMBUS_API}/wefeed-h5api-bff/home?host=moviebox01.com`),
        {
          headers: { ...baseHeaders, "X-Client-Token": clientToken },
          signal: AbortSignal.timeout(20000),
        }
      );
      const userHeader = home.headers.get("x-user") || "";
      if (!home.ok) {
        const detail = await home.text().catch(() => "");
        console.log(`Nimbus home status=${home.status} body=${detail.slice(0, 200)}`);
      }
      if (home.ok && userHeader) {
        try {
          token = JSON.parse(userHeader).token || "";
        } catch (e) {
          console.log(`Nimbus x-user parse failed: ${e.message}`);
          token = "";
        }
      }
    } catch (e) {
      console.log(`Nimbus token fetch failed: ${e.message}`);
    }
    if (!token) throw new Error("Nimbus token unavailable");

    const normalize = (value) =>
      String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const wanted = normalize(keyword);
    const words = wanted.split(" ").filter(Boolean);
    const queries = [];
    const pushQuery = (value) => {
      const trimmed = String(value || "").trim();
      if (trimmed && !queries.includes(trimmed)) queries.push(trimmed);
    };
    pushQuery(keyword);
    if (words.length > 3) pushQuery(words.slice(0, 3).join(" "));
    if (words.length > 2) pushQuery(words.slice(0, 2).join(" "));

    const wantedType = isMovie ? "1" : "2";
    let best = null;
    let bestScore = 0;
    for (const query of queries) {
      const response = await fetch(this.providerRelayUrl(`${NIMBUS_API}/wefeed-h5api-bff/subject/search`), {
        method: "POST",
        headers: {
          ...baseHeaders,
          "content-type": "application/json",
          Referer: `${NIMBUS_SITE}/`,
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ keyword: query, page: 1, perPage: 12, subjectType: 0 }),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) continue;
      const json = await response.json();
      if (json.code !== 0) continue;
      const items = (json.data && json.data.items) || [];
      for (const item of items) {
        if (String(item.subjectType) !== wantedType) continue;
        if (item.hasResource === false) continue;
        const candidate = normalize(item.title);
        let score = 0;
        if (candidate === wanted) score = 4;
        else if (candidate.startsWith(wanted)) score = 3;
        else if (wanted.startsWith(candidate)) score = 2;
        else if (candidate.includes(wanted) || wanted.includes(candidate)) score = 1;
        else if (words.length >= 2 && candidate.startsWith(words.slice(0, 2).join(" "))) score = 1;
        if (score > bestScore) {
          bestScore = score;
          best = item;
        }
      }
      if (best) break;
    }
    if (!best) throw new Error(`Nimbus has no match for "${keyword}"`);

    const subjectId = best.subjectId || "";
    const detailPath = best.detailPath || "";
    if (!subjectId || !detailPath) throw new Error("Nimbus returned an incomplete subject");
    const se = isMovie ? 0 : season;
    const ep = isMovie ? 0 : episode;
    const playUrl =
      `${NIMBUS_API}/wefeed-h5api-bff/subject/play` +
      `?subjectId=${encodeURIComponent(subjectId)}&se=${se}&ep=${ep}` +
      `&detailPath=${encodeURIComponent(detailPath)}&streamSignType=0`;
    const play = await this.getJSONWithRetry(this.providerRelayUrl(playUrl), {
      ...baseHeaders,
      Referer: `${NIMBUS_SITE}/detail/${detailPath}`,
    });
    if (!play || play.code !== 0) {
      throw new Error(`Nimbus play failed: ${(play && play.message) || "unknown"}`);
    }
    const streams = (play.data && play.data.streams) || [];
    const options = [];
    const seen = new Set();
    for (const entry of streams) {
      if (!entry || entry.vipLocked) continue;
      const url = entry.url || "";
      if (!url) continue;
      const height = parseInt(String(entry.resolutions || ""), 10) || 0;
      if (height > 0 && seen.has(height)) continue;
      if (height > 0) seen.add(height);
      options.push({
        label: height > 0 ? `${height}p` : "Auto",
        url,
        height,
        codec: entry.codecName || "h264",
        size: Number(entry.size) || 0,
      });
    }
    if (options.length === 0) throw new Error("Nimbus returned no playable MP4 streams");
    options.sort((a, b) => b.height - a.height);

    let subtitles = [];
    try {
      const downloadUrl =
        `${NIMBUS_API}/wefeed-h5api-bff/subject/download` +
        `?subjectId=${encodeURIComponent(subjectId)}&se=${se}&ep=${ep}` +
        `&detailPath=${encodeURIComponent(detailPath)}`;
      const download = await this.getJSONWithRetry(this.providerRelayUrl(downloadUrl), {
        ...baseHeaders,
        Referer: `${NIMBUS_SITE}/detail/${detailPath}`,
      });
      const captions = (download && download.data && download.data.captions) || [];
      subtitles = captions
        .map((entry) => {
          const url = entry && entry.url ? entry.url : "";
          if (!url) return null;
          return {
            language: entry.lanName || entry.lan || "Subtitle",
            url,
          };
        })
        .filter(Boolean);
    } catch (e) {
      console.log(`Nimbus captions failed: ${e.message}`);
    }

    const chosen = this.pickDefaultQuality(options) || options[0];
    return {
      url: chosen.url,
      source: "Nimbus",
      type: this.mediaKind(chosen.url),
      referer: `${NIMBUS_SITE}/`,
      qualities: options,
      subtitles,
    };
  },

  // === MovieBox Mobile V3 Extractor ===
  // Uses the mobile API (HMAC-signed) to get real streams instead of the
  // web BFF which only returns trailers/ads.
  async extractMovieBoxMobile(title, isMovie, season, episode) {
    const SECRET_KEY_B64 = "76iRl07s0xSN9jqmEWAt79EBJZulIQIsV64FZr2O";
    const MOBILE_HOSTS = ["api6.aoneroom.com", "api5.aoneroom.com", "api4sg.aoneroom.com", "api3.aoneroom.com", "api.inmoviebox.com"];
    const CLIENT_INFO = JSON.stringify({
      package_name: "com.community.oneroom",
      version_name: "1.0.0",
      version_code: 1,
      os: "android",
      os_version: "13",
      install_ch: "ps",
      device_id: "maxstream",
      install_store: "ps",
      gaid: "00000000-0000-0000-0000-000000000000",
      brand: "google",
      model: "Pixel",
      system_language: "en",
      net: "NETWORK_WIFI",
      region: "US",
      timezone: "America/New_York",
      sp_code: "40401",
      "X-Play-Mode": "2",
    });
    const MOBILE_UA = "com.community.oneroom/1.0.0 (Linux; U; Android 13; en_US; Pixel; Build/TP1A.220624.014; Cronet/135.0.7012.3)";

    function b64Decode(value) {
      const padding = (4 - (value.length % 4)) % 4;
      const padded = value + "=".repeat(padding);
      const binary = atob(padded);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return bytes;
    }
    function b64Encode(buffer) {
      const bytes = new Uint8Array(buffer);
      let binary = "";
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return btoa(binary);
    }
    async function hmacMd5(keyBytes, message) {
      const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "MD5" }, false, ["sign"]);
      return crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
    }
    async function generateClientToken(ts) {
      const reversed = String(ts).split("").reverse().join("");
      const hash = md5Hex(reversed);
      return `${ts},${hash}`;
    }
    function sortedQueryString(url) {
      const u = new URL(url);
      const params = [...u.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b));
      return params.map(([k, v]) => `${k}=${v}`).join("&");
    }
    async function generateSignature(method, accept, contentType, url, body, ts) {
      const u = new URL(url);
      const path = u.pathname;
      const query = sortedQueryString(url);
      const canonicalUrl = query ? `${path}?${query}` : path;
      let bodyHash = "";
      let bodyLength = "";
      if (body !== null) {
        const bodyBytes = new TextEncoder().encode(body);
        const truncated = bodyBytes.slice(0, 102400);
        bodyHash = md5Hex(new TextDecoder().decode(truncated));
        bodyLength = String(bodyBytes.length);
      }
      const canonical = [method.toUpperCase(), accept, contentType, bodyLength, ts, bodyHash, canonicalUrl].join("\n");
      const secretBytes = b64Decode(SECRET_KEY_B64);
      const mac = await hmacMd5(secretBytes, canonical);
      return `${ts}|2|${b64Encode(mac)}`;
    }

    async function mobileFetch(host, path, method, params, body, authToken, extraHeaders = {}) {
      const base = `https://${host}`;
      const url = new URL(path, base);
      if (params) for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
      const fullUrl = url.toString();
      const ts = Date.now();
      const accept = "application/json";
      const contentType = body !== null ? "application/json; charset=utf-8" : "application/json";
      const bodyStr = body !== null ? JSON.stringify(body) : null;
      const [clientToken, signature] = await Promise.all([
        generateClientToken(ts),
        generateSignature(method, accept, contentType, fullUrl, bodyStr, ts),
      ]);
      const headers = {
        "User-Agent": MOBILE_UA,
        Accept: accept,
        "Content-Type": contentType,
        "X-Client-Token": clientToken,
        "x-tr-signature": signature,
        "X-Client-Info": CLIENT_INFO,
        "X-Client-Status": "0",
        "X-Play-Mode": "2",
        "X-Request-Lang": "en",
      };
      if (authToken) headers["Authorization"] = `Bearer ${authToken}`;
      Object.assign(headers, extraHeaders);

      // Try direct first; fall back to relay-node if Cloudflare IPs are blocked.
      let res;
      try {
        res = await fetch(fullUrl, { method, headers, body: bodyStr, signal: AbortSignal.timeout(20000) });
        if (!res.ok && (res.status === 403 || res.status === 407 || res.status === 440 || res.status === 530 || res.status >= 500)) throw new Error(`HTTP ${res.status}`);
      } catch (e) {
        console.log(`MovieBox direct ${fullUrl} failed: ${e.message}; trying relay`);
        const relayUrl = `${PROVIDER_RELAY}?url=${encodeURIComponent(fullUrl)}`;
        res = await fetch(relayUrl, { method, headers, body: bodyStr, signal: AbortSignal.timeout(25000) });
      }
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        console.log(`MovieBox upstream ${res.status}: ${detail.slice(0, 300)}`);
        throw new Error(`HTTP ${res.status}`);
      }
      const xUser = res.headers.get("x-user");
      let freshToken = null;
      if (xUser) { try { freshToken = JSON.parse(xUser).token; } catch (_) {} }
      const data = await res.json();
      return { data, freshToken };
    }

    const keyword = String(title || "").trim();
    if (!keyword) throw new Error("MovieBox needs a title");

    // Bootstrap auth token (try hosts).
    let authToken = null;
    for (const host of MOBILE_HOSTS) {
      try {
        const { freshToken } = await mobileFetch(host, "/wefeed-mobile-bff/tab-operating", "GET", { tabId: 0 }, null, null);
        if (freshToken) { authToken = freshToken; break; }
      } catch (e) { console.log(`MovieBox bootstrap ${host} failed: ${e.message}`); }
    }
    if (!authToken) throw new Error("MovieBox token unavailable");

    // Search.
    const wantedType = isMovie ? 1 : 2;
    let best = null;
    for (const host of MOBILE_HOSTS) {
      try {
        const { data } = await mobileFetch(host, "/wefeed-mobile-bff/subject-api/search", "POST", null, { keyword, page: 1, perPage: 12 }, authToken);
        const items = (data && data.data && (data.data.list || data.data.items)) || data.list || data.items || [];
        for (const item of items) {
          if (Number(item.subjectType) !== wantedType) continue;
          if (item.hasResource === false) continue;
          if (!best) best = item;
          else if (String(item.title).toLowerCase() === keyword.toLowerCase()) { best = item; break; }
        }
        if (best) break;
      } catch (e) { console.log(`MovieBox search ${host} failed: ${e.message}`); }
    }
    if (!best) throw new Error(`MovieBox has no match for "${keyword}"`);

    const subjectId = best.subjectId || best.id;
    const detailPath = best.detailPath || "";
    if (!subjectId) throw new Error("MovieBox returned incomplete subject");

    // Fetch play-info (mobile V3) with proper headers; filter out 23s decoys.
    const se = isMovie ? 0 : season;
    const ep = isMovie ? 0 : episode;
    const webBase = "https://moviebox.ph";
    const playbackHeaders = { "Origin": webBase, "Referer": `${webBase}/`, "x-vip-restrict": "0", "x-no-high-risk-restrict": "0" };
    let playData = null;
    for (const host of MOBILE_HOSTS) {
      try {
        const r = await mobileFetch(host, "/wefeed-mobile-bff/subject-api/play-info", "GET", { subjectId, se, ep, streamSignType: 1, "supportCodecs[hevc]": 1, "supportCodecs[h264]": 1 }, null, authToken, playbackHeaders);
        if (r && r.data) { playData = r.data; if (r.freshToken) authToken = r.freshToken; break; }
      } catch (e) { /* try next */ }
    }
    const streamsArr = (playData && playData.data && playData.data.streams) || (playData && playData.streams) || [];

    function extractPolicyResource(signCookie) {
      if (!signCookie) return null;
      const edgeMatch = signCookie.match(/Edge-Cache-Cookie=urlprefix=([^:;\s]+)/);
      if (edgeMatch) {
        try {
          let std = edgeMatch[1].replace(/_/g, "/").replace(/-/g, "+");
          const rem = (4 - (std.length % 4)) % 4;
          if (rem > 0) std += "=".repeat(rem);
          const decoded = atob(std).replace(/\/+$/, "");
          if (decoded) return `${decoded}/index.mpd`;
        } catch (_) {}
      }
      const cfMatch = signCookie.match(/CloudFront-Policy=([^;]+)/);
      if (cfMatch) {
        try {
          let raw = cfMatch[1];
          for (const transform of ["cf", "std"]) {
            try {
              let b = transform === "cf" ? raw.replace(/-/g, "+").replace(/~/g, "/").replace(/_/g, "=") : raw;
              const rem = (-b.length % 4 + 4) % 4;
              if (rem > 0) b += "=".repeat(rem);
              const json = JSON.parse(atob(b));
              const stmts = json && json.Statement;
              if (Array.isArray(stmts)) {
                for (const st of stmts) {
                  const res = st && st.Resource;
                  if (res) return String(res).replace(/[\*\/]+$/, "") + "/index.mpd";
                }
              }
            } catch (_) {}
          }
        } catch (_) {}
      }
      return null;
    }

    const seen = new Set();
    const options = [];
    for (const s of streamsArr) {
      const rawUrl = s.url || s.resourceLink || s.playUrl || "";
      const signCookie = s.signCookie || "";
      const policyUrl = extractPolicyResource(signCookie);
      const finalUrl = policyUrl || rawUrl;
      if (!finalUrl) continue;
      if (finalUrl.includes("b164fbfb4347792950bdfbfb563d39d9")) continue;
      if (rawUrl.includes("/other/2026/09/")) continue;
      let host = "";
      try { host = new URL(finalUrl).host; } catch (_) {}
      if (host === "macdn.aoneroom.com") continue;
      const dur = Number(s.duration || 0);
      if (dur >= 1 && dur <= 119) continue;
      if (seen.has(finalUrl)) continue;
      seen.add(finalUrl);
      const height = parseInt(String(s.resolutions || s.resolution || "").split(",")[0], 10) || 0;
      options.push({
        label: height > 0 ? `${height}p` : "Auto",
        url: finalUrl,
        height,
        codec: s.codecName || "h264",
      });
    }
    if (options.length === 0) throw new Error("MovieBox returned no playable streams");
    options.sort((a, b) => b.height - a.height);

    // Captions (best effort from resource endpoint extCaptions).
    const subtitles = [];
    try {
      const { data: rdata } = await mobileFetch(MOBILE_HOSTS[0], "/wefeed-mobile-bff/subject-api/resource", "GET", { subjectId, se, ep, resolution: 1080, page: 1, perPage: 10 }, null, authToken);
      const items = (rdata && rdata.data && (rdata.data.list || rdata.data.items)) || rdata.list || rdata.items || [];
      const caps = items.length ? items[0].extCaptions : null;
      if (Array.isArray(caps)) {
        for (const c of caps) {
          const url = c.url || c.captionUrl || "";
          if (!url) continue;
          subtitles.push({ language: c.lanName || c.lan || "Subtitle", url });
        }
      }
    } catch (e) { /* ignore */ }

    const chosen = options[0];
    return {
      url: chosen.url,
      source: "MovieBox",
      type: this.mediaKind(chosen.url),
      referer: `https://${MOBILE_HOSTS[0]}/`,
      qualities: options,
      subtitles,
    };
  },

  // === PrimeMirror (Net11) Extractor ===
  // Net11 serves a Prime Video style catalog. The Vercel endpoint does the
  // guest handshake, title search, season/episode lookup and HLS rebuilding,
  // because the site's desktop API blocks datacenter IPs.
  async extractPrimeMirror(tmdbId, isMovie, season, episode, title = "") {
    const params = new URLSearchParams({
      action: "stream",
      tmdb: String(tmdbId),
      type: isMovie ? "movie" : "tv",
      season: String(season),
      episode: String(episode),
    });
    if (title) params.set("title", title);
    const response = await fetch(`${PRIMEMIRROR_API}?${params}`, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(35000),
    });
    const bodyText = await response.text();
    let data = null;
    try {
      data = JSON.parse(bodyText);
    } catch (_) {
      // handled below
    }
    if (!response.ok || !data || !data.url) {
      throw new Error((data && data.error) || `PrimeMirror HTTP ${response.status}`);
    }
    return {
      url: data.url,
      source: "PrimeMirror",
      type: "hls",
      direct: true,
      profile: "primemirror",
      qualities: Array.isArray(data.qualities) ? data.qualities : [],
      subtitles: Array.isArray(data.subtitles) ? data.subtitles : [],
    };
  },

  // === Moonflix Extractor ===
  // The new NetMirror sites (netmirror.ltd / netmirror.film) play through the
  // Moonflix embed. Its stream API returns a signed HLS master playlist with
  // quality variants and WebVTT subtitle tracks.
  async extractMoonflix(tmdbId, isMovie, season, episode, label = "Moonflix") {
    const params = new URLSearchParams({ tmdb: String(tmdbId) });
    if (isMovie) {
      params.set("type", "movie");
    } else {
      params.set("s", String(season));
      params.set("e", String(episode));
    }
    const headers = {
      "User-Agent": USER_AGENT,
      Accept: "application/json",
      Referer: MOONFLIX_REFERER,
    };
    const response = await fetch(`${MOONFLIX_API}?${params}`, {
      headers,
      signal: AbortSignal.timeout(25000),
    });
    if (!response.ok) throw new Error(`Moonflix API HTTP ${response.status}`);
    const data = await response.json();
    if (!data || data.available === false) {
      throw new Error((data && data.error) || "Moonflix has no stream for this title");
    }
    const sources = Array.isArray(data.sources) ? data.sources : [];
    const source = sources.find((entry) => entry && entry.url);
    if (!source) throw new Error("Moonflix returned no playable source");
    const masterUrl = this.absolutize(source.url, MOONFLIX_API);
    if (!masterUrl) throw new Error("Moonflix returned an invalid stream URL");

    const qualities = [];
    const subtitles = [];
    const playlistHeaders = { "User-Agent": USER_AGENT, Referer: MOONFLIX_REFERER };
    try {
      const text = await this.fetchMoonflixText(masterUrl, playlistHeaders, 20000);
      {
        const lines = text.split(/\r?\n/);
        const subtitleTracks = [];
        for (let index = 0; index < lines.length; index++) {
          const line = lines[index].trim();
          if (line.startsWith("#EXT-X-MEDIA:") && line.includes("TYPE=SUBTITLES")) {
            const name = this.attribute(line, "NAME") || this.attribute(line, "LANGUAGE") || "Subtitle";
            const language = this.attribute(line, "LANGUAGE") || name;
            const uri = this.attribute(line, "URI");
            if (uri) {
              const trackUrl = new URL(uri, masterUrl);
              if (!trackUrl.search && new URL(masterUrl).search) {
                trackUrl.search = new URL(masterUrl).search;
              }
              subtitleTracks.push({
                language,
                label: name,
                url: trackUrl.href,
              });
            }
            continue;
          }
          if (line.startsWith("#EXT-X-STREAM-INF:")) {
            const resolution = this.attribute(line, "RESOLUTION") || "";
            const height = parseInt(resolution.split("x")[1] || "0", 10) || 0;
            let next = index + 1;
            while (next < lines.length && (!lines[next].trim() || lines[next].trim().startsWith("#"))) next++;
            const child = lines[next] ? lines[next].trim() : "";
            if (child) {
              const childUrl = new URL(child, masterUrl);
              if (!childUrl.search && new URL(masterUrl).search) {
                childUrl.search = new URL(masterUrl).search;
              }
              qualities.push({
                label: height > 0 ? `${height}p` : "Auto",
                url: childUrl.href,
                height,
                codec: "h264",
              });
            }
          }
        }
        // Subtitle tracks are tiny HLS playlists that point at one WebVTT file.
        for (const track of subtitleTracks.slice(0, 12)) {
          try {
            let subText = "";
            try {
              subText = await this.fetchMoonflixText(track.url, playlistHeaders, 10000);
            } catch (error) {
              // Some hosts block server-side playlist fetches but still serve the
              // single WebVTT file at the predictable path.
              const guess = track.url.replace(/\.m3u8(\?|$)/, "/00000.vtt$1");
              if (guess !== track.url) {
                subtitles.push({ language: track.label || track.language, url: guess });
              }
              continue;
            }
            const childLine = subText
              .split(/\r?\n/)
              .map((entry) => entry.trim())
              .find((entry) => entry && !entry.startsWith("#"));
            if (!childLine) continue;
            const vttUrl = new URL(childLine, track.url);
            if (!vttUrl.search && new URL(track.url).search) {
              vttUrl.search = new URL(track.url).search;
            }
            subtitles.push({ language: track.label || track.language, url: vttUrl.href });
          } catch (error) {
            console.log(`Moonflix subtitle ${track.language} failed: ${error.message}`);
          }
        }
      }
    } catch (error) {
      console.log(`Moonflix playlist parse failed: ${error.message}`);
    }

    // Return the master playlist as the main URL. It carries the separate
    // audio tracks, subtitle tracks and all video variants, so HLS players
    // (hls.js, ExoPlayer) keep audio and can switch quality by themselves.
    return {
      url: masterUrl,
      source: label,
      type: "hls",
      referer: MOONFLIX_REFERER,
      profile: "moonflix",
      qualities: [{ label: "Auto", url: masterUrl, height: 0, codec: "h264" }],
      subtitles,
    };
  },

  attribute(line, name) {
    const quoted = line.match(new RegExp(`${name}="([^"]*)"`));
    if (quoted) return quoted[1];
    const plain = line.match(new RegExp(`${name}=([^,]*)`));
    return plain ? plain[1].trim() : "";
  },

  // Moonflix media hosts (rousav.tech) reject fetches from Cloudflare Worker
  // IPs. The Moonflix player proxy fetches the same URLs and keeps access keys.
  moonflixProxyUrl(url) {
    const params = new URLSearchParams({
      url,
      referer: MOONFLIX_REFERER,
      origin: "https://player.moonflix.website",
      playlist: "origin",
    });
    return `https://player.moonflix.website/proxy/stream?${params}`;
  },

  providerRelayUrl(url) {
    return `${PROVIDER_RELAY}?url=${encodeURIComponent(url)}`;
  },

  async fetchMoonflixText(url, headers, timeout = 20000) {
    let lastError = new Error("Moonflix playlist unavailable");
    for (const candidate of [this.moonflixProxyUrl(url), url]) {
      try {
        const response = await fetch(candidate, {
          headers,
          signal: AbortSignal.timeout(timeout),
        });
        if (!response.ok) {
          lastError = new Error(`HTTP ${response.status}`);
          continue;
        }
        const text = await response.text();
        if (text.trimStart().startsWith("#EXTM3U")) return text;
        lastError = new Error("Not an HLS playlist");
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError;
  },

  // === NetMirror Extractor ===
  // NetMirror (netmirror.ltd / netmirror.film) plays through the Moonflix HLS
  // API. Keep the legacy mirror flow as a fallback.
  async extractNetMirror(tmdbId, isMovie, season, episode) {
    try {
      return await this.extractMoonflix(tmdbId, isMovie, season, episode, "NetMirror");
    } catch (error) {
      console.log(`NetMirror Moonflix flow failed: ${error.message}`);
    }
    const type = isMovie ? "movie" : "tv";
    const se = isMovie ? 0 : season;
    const ep = isMovie ? 0 : episode;

    let base = "";
    let headers = null;
    let variants = null;
    let lastError = null;
    for (const candidateBase of NETMIRROR_BASES) {
      const candidateHeaders = {
        "User-Agent": USER_AGENT,
        Referer: `${candidateBase}/`,
      };
      const variantsUrl =
        `${candidateBase}/api/variants-tmdb/${type}/${encodeURIComponent(tmdbId)}` +
        `?se=${se}&ep=${ep}`;
      try {
        const response = await this.getJSONWithRetry(variantsUrl, candidateHeaders);
        if (!response || !response.ok) {
          lastError = new Error(`NetMirror has no title for tmdb ${tmdbId}`);
          continue;
        }
        base = candidateBase;
        headers = candidateHeaders;
        variants = response;
        break;
      } catch (e) {
        lastError = e;
        console.log(`NetMirror lookup failed on ${candidateBase}: ${e.message}`);
      }
    }
    if (!variants) {
      throw new Error(
        (lastError && lastError.message) || `NetMirror has no title for tmdb ${tmdbId}`,
      );
    }

    const candidates = this.netMirrorCandidates(variants);
    if (candidates.length === 0) throw new Error("NetMirror returned no variants");

    let primary = null;
    for (const candidate of candidates) {
      const infoUrl =
        `${base}/api/download-info?subjectId=` +
        `${encodeURIComponent(candidate.subjectId)}&se=${se}&ep=${ep}`;
      try {
        const info = await this.getJSONWithRetry(infoUrl, headers);
        if (info && info.ok && Array.isArray(info.qualities) && info.qualities.length > 0) {
          primary = info;
          break;
        }
      } catch (e) {
        console.log(`NetMirror variant ${candidate.language || candidate.subjectId} failed: ${e.message}`);
      }
    }
    if (!primary) throw new Error(`NetMirror has no copy of this ${isMovie ? "movie" : "episode"}`);

    const qualities = (primary.qualities || [])
      .map((entry) => {
        const url = this.absolutize(entry && (entry.url || entry.raw), base);
        if (!url) return null;
        return {
          label: entry.res ? `${entry.res}p` : "Auto",
          url,
          height: Number(entry.res) || 0,
          codec: entry.codec || "h264",
          size: Number(entry.size) || 0,
        };
      })
      .filter(Boolean);
    if (qualities.length === 0) throw new Error("NetMirror returned no playable qualities");

    const chosen = this.pickDefaultQuality(qualities) || qualities[0];
    const subtitles = (primary.captions || [])
      .map((entry) => {
        const url = this.absolutize(entry && (entry.raw || entry.url), base);
        if (!url) return null;
        return {
          language: entry.lang || entry.name || "Subtitle",
          url,
        };
      })
      .filter(Boolean);

    return {
      url: chosen.url,
      source: "NetMirror",
      type: this.mediaKind(chosen.url),
      referer: `${base}/`,
      qualities,
      subtitles,
    };
  },

  netMirrorCandidates(variants) {
    const seen = new Set();
    const candidates = [];
    const add = (subjectId, language) => {
      const value = String(subjectId || "").trim();
      if (!value || seen.has(value)) return;
      seen.add(value);
      candidates.push({ subjectId: value, language: String(language || "").trim() });
    };

    const list = Array.isArray(variants.variants) ? variants.variants : [];
    const defaultLanguage =
      list.find((entry) => String(entry && entry.dubSubjectId) === String(variants.defaultSubjectId))
        ?.language || "Default";
    add(variants.defaultSubjectId, defaultLanguage);
    for (const variant of list) add(variant && variant.dubSubjectId, variant && variant.language);
    return candidates.slice(0, 2);
  },

  // === VidLink Extractor ===
  // VidLink signs its /api/b/ path with XSalsa20-Poly1305: the token is
  // nonce(24) || secretbox(mediaId || be64(expiresAt)). The API answers
  // `null` under load, so retry before giving up.
  async extractVidLink(tmdbId, isMovie, season, episode) {
    try {
      const result = await this.extractVidLinkDirect(tmdbId, isMovie, season, episode);
      if (result && (await this.verifyMediaUrl(result.url, "vidlink"))) return result;
      console.log("VidLink stream unavailable; using fallback");
    } catch (error) {
      console.log(`VidLink direct failed: ${error.message}; using fallback`);
    }
    try {
      const fallback = await this.extractMoonflix(tmdbId, isMovie, season, episode, "VidLink");
      if (fallback) return fallback;
    } catch (error) {
      console.log(`VidLink Moonflix fallback failed: ${error.message}`);
    }
    throw new Error("VidLink failed");
  },

  async verifyMediaUrl(url, profile) {
    try {
      const headers = this.profileHeaders(profile, url);
      headers.Range = "bytes=0-1";
      const response = await fetch(url, {
        headers,
        redirect: "follow",
        signal: AbortSignal.timeout(12000),
      });
      const type = String(response.headers.get("content-type") || "").toLowerCase();
      try {
        await response.body?.cancel();
      } catch (_) {}
      return (
        (response.status === 200 || response.status === 206 || response.status === 416) &&
        !type.includes("text/html") &&
        !type.includes("application/json")
      );
    } catch (_) {
      return false;
    }
  },

  async extractVidLinkDirect(tmdbId, isMovie, season, episode) {
    const mediaId = String(tmdbId);
    const token = this.vidLinkToken(mediaId);
    const apiUrl = isMovie
      ? `${VIDLINK_BASE}/api/b/movie/${token}?multiLang=1`
      : `${VIDLINK_BASE}/api/b/tv/${token}/${season}/${episode}?multiLang=1`;

    console.log(`VidLink API: ${apiUrl}`);

    const headers = {
      "User-Agent": USER_AGENT,
      Referer: `${VIDLINK_BASE}/`,
      Origin: VIDLINK_BASE,
      "X-Playback-Environment": "standard",
    };

    let data = null;
    let lastError = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      if (attempt > 0) await this.sleep(1200 * attempt);
      try {
        const response = await fetch(apiUrl, {
          headers,
          signal: AbortSignal.timeout(20000),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const text = (await response.text()).trim();
        if (!text || text === "null") throw new Error("empty response");
        const parsed = JSON.parse(text);
        if (!parsed || !parsed.stream) throw new Error("no stream");
        const stream = parsed.stream;
        if (Object.keys(stream.qualities || {}).length === 0 && !stream.playlist) {
          throw new Error("empty qualities");
        }
        data = parsed;
        break;
      } catch (error) {
        lastError = error;
        data = null;
      }
    }
    if (!data) throw new Error(`VidLink API failed (${lastError ? lastError.message : "empty response"})`);

    const stream = data.stream;
    const isPlayableUrl = (value) => {
      try {
        const parsed = new URL(value);
        const host = parsed.hostname.toLowerCase();
        if (host.endsWith("fzmovies.net") || host.endsWith("fzmovies.cms")) return false;
        if (/\.html?$/i.test(parsed.pathname) || /\.html?-/i.test(parsed.pathname)) return false;
        return parsed.pathname.includes("/resource/") || /\.(mp4|m3u8|webm)$/i.test(parsed.pathname);
      } catch (_) {
        return false;
      }
    };
    const qualities = [];
    for (const [label, entry] of Object.entries(stream.qualities || {})) {
      const url = this.absolutize(entry && entry.url, VIDLINK_BASE);
      if (!url || !isPlayableUrl(url)) continue;
      qualities.push({
        label: /p$/i.test(label) ? label : `${label}p`,
        url,
        height: parseInt(label, 10) || 0,
        codec:
          (entry && entry.codecName === "hevc") || this.looksLikeHevc(url) ? "hevc" : "h264",
      });
    }
    if (qualities.length === 0 && stream.playlist) {
      const url = this.absolutize(stream.playlist, VIDLINK_BASE);
      if (url && isPlayableUrl(url)) qualities.push({ label: "Auto", url, height: 0, codec: "h264" });
    }
    if (qualities.length === 0) throw new Error("VidLink returned no playable qualities");

    const chosen = this.pickDefaultQuality(qualities) || qualities[0];
    const pageUrl = isMovie
      ? `${VIDLINK_BASE}/movie/${mediaId}`
      : `${VIDLINK_BASE}/tv/${mediaId}/${season}/${episode}`;
    const subtitles = (stream.captions || [])
      .map((entry) => {
        const raw = String((entry && (entry.url || entry.id)) || "").trim();
        if (!raw) return null;
        const url = raw.startsWith("http") ? raw : this.absolutize(raw, pageUrl);
        if (!url) return null;
        return { language: entry.language || entry.label || "Subtitle", url };
      })
      .filter(Boolean);

    return {
      url: chosen.url,
      source: "VidLink",
      type: this.mediaKind(chosen.url),
      referer: `${VIDLINK_BASE}/`,
      qualities,
      subtitles,
    };
  },

  vidLinkToken(mediaId) {
    const expiresAt = Math.floor(Date.now() / 1000) + 480;
    const idBytes = new TextEncoder().encode(mediaId);
    const message = new Uint8Array(idBytes.length + 8);
    message.set(idBytes, 0);
    let remaining = expiresAt;
    for (let index = 7; index >= 0; index--) {
      message[idBytes.length + index] = remaining & 0xff;
      remaining = Math.floor(remaining / 256);
    }

    const key = this.fromHex(VIDLINK_API_KEY);
    const nonce = new Uint8Array(24);
    const sealed = secretbox(message, key, nonce);
    const token = new Uint8Array(nonce.length + sealed.length);
    token.set(nonce, 0);
    token.set(sealed, nonce.length);
    return this.base64UrlEncode(token);
  },

  // === 2Embed Extractor ===
  // === Goodstream Extractor ===
  // Fetches page and looks for jwplayer sources with file: "url" pattern
  async extractGoodstream(tmdbId, isMovie, season, episode) {
    try {
      const result = await this.extractGoodstreamDirect(tmdbId, isMovie, season, episode);
      if (result) return result;
    } catch (error) {
      console.log(`Goodstream direct failed: ${error.message}; using fallback`);
    }
    const fallback = await this.extractFallback(tmdbId, isMovie, season, episode, "Goodstream");
    if (fallback) return fallback;
    throw new Error("Goodstream failed");
  },

  async extractGoodstreamDirect(tmdbId, isMovie, season, episode) {
    const pageUrl = isMovie
      ? `https://goodstream.one/movie/${tmdbId}`
      : `https://goodstream.one/tv/${tmdbId}/${season}/${episode}`;

    console.log(`Goodstream page: ${pageUrl}`);

    const resp = await fetch(pageUrl, {
      headers: {
        "User-Agent": USER_AGENT,
        "Referer": "https://goodstream.one",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(5000),
    });

    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);

    const html = await resp.text();

    // Look for jwplayer sources: file: "url"
    const fileMatch = html.match(/file\s*:\s*["']([^"']+)["']/);
    if (fileMatch) {
      const url = fileMatch[1];
      if (url.includes(".m3u8")) {
        return {
          url: url.startsWith("http") ? url : `https://goodstream.one${url}`,
          source: "Goodstream",
          type: "hls",
          referer: "https://goodstream.one",
        };
      }
      return {
        url: url.startsWith("http") ? url : `https://goodstream.one${url}`,
        source: "Goodstream",
        type: "direct",
        referer: "https://goodstream.one",
      };
    }

    // Fallback: look for m3u8 URLs
    const m3u8Urls = this.extractUrls(html, /\.m3u8/);
    if (m3u8Urls.length > 0) {
      return {
        url: m3u8Urls[0],
        source: "Goodstream",
        type: "hls",
        referer: "https://goodstream.one",
      };
    }

    // Look for iframes
    const iframeMatch = html.match(/iframe[^>]+src=["']([^"']+)["']/i);
    if (iframeMatch) {
      let iframeUrl = iframeMatch[1];
      if (!iframeUrl.startsWith("http")) {
        iframeUrl = new URL(iframeUrl, pageUrl).href;
      }

      const iframeResp = await fetch(iframeUrl, {
        headers: {
          "User-Agent": USER_AGENT,
          "Referer": "https://goodstream.one",
        },
      });

      if (iframeResp.ok) {
        const iframeHtml = await iframeResp.text();
        const iframeFileMatch = iframeHtml.match(/file\s*:\s*["']([^"']+)["']/);
        if (iframeFileMatch) {
          const url = iframeFileMatch[1];
          return {
            url: url.startsWith("http") ? url : new URL(url, iframeUrl).href,
            source: "Goodstream",
            type: url.includes(".m3u8") ? "hls" : "direct",
            referer: iframeUrl,
          };
        }

        const iframeM3u8 = this.extractUrls(iframeHtml, /\.m3u8/);
        if (iframeM3u8.length > 0) {
          return {
            url: iframeM3u8[0],
            source: "Goodstream",
            type: "hls",
            referer: iframeUrl,
          };
        }
      }
    }

    return null;
  },

  async extract2Embed(tmdbId, isMovie, season, episode) {
    try {
      const result = await this.extract2EmbedDirect(tmdbId, isMovie, season, episode);
      if (result) return result;
    } catch (error) {
      console.log(`2Embed direct failed: ${error.message}; using fallback`);
    }
    const fallback = await this.extractFallback(tmdbId, isMovie, season, episode, "2Embed");
    if (fallback) return fallback;
    throw new Error("2Embed failed");
  },

  async extract2EmbedDirect(tmdbId, isMovie, season, episode) {
    const pageUrl = isMovie
      ? `https://www.2embed.cc/embed/${tmdbId}`
      : `https://www.2embed.cc/embedtv/${tmdbId}&s=${season}&e=${episode}`;

    console.log(`2Embed page: ${pageUrl}`);

    const resp = await fetch(pageUrl, {
      headers: {
        "User-Agent": USER_AGENT,
        "Referer": "https://www.2embed.cc",
      },
      redirect: "follow",
    });

    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);

    const html = await resp.text();

    // Look for iframes
    const iframeMatch = html.match(/iframe[^>]+src=["']([^"']+)["']/i);
    if (iframeMatch) {
      let iframeUrl = iframeMatch[1];
      if (!iframeUrl.startsWith("http")) {
        iframeUrl = new URL(iframeUrl, pageUrl).href;
      }

      console.log(`2Embed iframe: ${iframeUrl}`);

      const iframeResp = await fetch(iframeUrl, {
        headers: {
          "User-Agent": USER_AGENT,
          "Referer": pageUrl,
        },
      });

      if (iframeResp.ok) {
        const iframeHtml = await iframeResp.text();

        // Look for m3u8
        const m3u8Urls = this.extractUrls(iframeHtml, /\.m3u8/);
        if (m3u8Urls.length > 0) {
          return {
            url: m3u8Urls[0],
            source: "2Embed",
            type: "hls",
            referer: iframeUrl,
          };
        }

        // Look for video source
        const videoUrls = this.extractUrls(iframeHtml, /\.(mp4|webm)/);
        if (videoUrls.length > 0) {
          return {
            url: videoUrls[0],
            source: "2Embed",
            type: "direct",
            referer: iframeUrl,
          };
        }

        // Look for nested iframes
        const nestedIframe = iframeHtml.match(/iframe[^>]+src=["']([^"']+)["']/i);
        if (nestedIframe) {
          let nestedUrl = nestedIframe[1];
          if (!nestedUrl.startsWith("http")) {
            nestedUrl = new URL(nestedUrl, iframeUrl).href;
          }

          const nestedResp = await fetch(nestedUrl, {
            headers: {
              "User-Agent": USER_AGENT,
              "Referer": iframeUrl,
            },
          });

          if (nestedResp.ok) {
            const nestedHtml = await nestedResp.text();
            const nestedM3u8 = this.extractUrls(nestedHtml, /\.m3u8/);
            if (nestedM3u8.length > 0) {
              return {
                url: nestedM3u8[0],
                source: "2Embed",
                type: "hls",
                referer: nestedUrl,
              };
            }
          }
        }
      }
    }

    return null;
  },

  // === Health Check ===
  // The website's /status page expects { servers, extractors, summary }.
  // Probes are cached for 5 minutes so refreshing the page does not hammer
  // the upstream providers.
  async handleHealth(url, corsHeaders, env) {
    const CACHE_TTL = 300;
    const cache = caches.default;
    const cacheKey = new Request(`${url.origin}/health`, { method: "GET" });
    const cached = await cache.match(cacheKey);
    if (cached) {
      return new Response(await cached.text(), {
        headers: { ...corsHeaders, "Content-Type": "application/json", "X-Cache": "HIT" },
      });
    }

    // Mirrors the servers the apps expose.
    const servers = [
      { name: "NetMirror", domain: "netmirror.ltd" },
      { name: "PrimeMirror", domain: "net11.cc" },
      { name: "Moonflix", domain: "player.moonflix.website" },
      { name: "Nimbus", domain: "movieboxhd.net" },
      { name: "VixSrc", domain: "vixsrc.to" },
      { name: "VidLink", domain: "vidlink.pro" },
    ];

    // Extractors implemented by the apps / this worker.
    const extractors = [
      { name: "NetMirror", domain: "netmirror.ltd", kind: "api" },
      { name: "PrimeMirror", domain: "net11.cc", kind: "api" },
      { name: "Moonflix", domain: "player.moonflix.website", kind: "api" },
      { name: "Nimbus", domain: "movieboxhd.net", kind: "api" },
      { name: "VixSrc", domain: "vixsrc.to", kind: "api" },
      { name: "VidLink", domain: "vidlink.pro", kind: "api" },
      { name: "2Embed", domain: "www.2embed.cc", kind: "native" },
    ];

    const checkProvider = async (provider, type) => {
      const startedAt = Date.now();
      try {
        const response = await fetch(`https://${provider.domain}`, {
          method: "HEAD",
          headers: { "User-Agent": USER_AGENT },
          redirect: "follow",
          signal: AbortSignal.timeout(8000),
        });
        return {
          name: provider.name,
          domain: provider.domain,
          type,
          kind: provider.kind || null,
          healthy: response.status > 0 && response.status < 500,
          status: response.status,
          responseMs: Date.now() - startedAt,
        };
      } catch (error) {
        return {
          name: provider.name,
          domain: provider.domain,
          type,
          kind: provider.kind || null,
          healthy: false,
          status: 0,
          responseMs: Date.now() - startedAt,
          error: error.name === "TimeoutError" ? "Timeout" : String(error.message || "Failed").slice(0, 60),
        };
      }
    };

    const [serverResults, extractorResults] = await Promise.all([
      Promise.all(servers.map((provider) => checkProvider(provider, "server"))),
      Promise.all(extractors.map((provider) => checkProvider(provider, "extractor"))),
    ]);

    const payload = {
      status: "ok",
      service: "maxstream-extractor",
      proxyConfigured: Boolean(env.PROXY_SECRET),
      timestamp: new Date().toISOString(),
      servers: serverResults,
      extractors: extractorResults,
      summary: {
        servers: {
          total: serverResults.length,
          healthy: serverResults.filter((result) => result.healthy).length,
          unhealthy: serverResults.filter((result) => !result.healthy).length,
        },
        extractors: {
          total: extractorResults.length,
          healthy: extractorResults.filter((result) => result.healthy).length,
          unhealthy: extractorResults.filter((result) => !result.healthy).length,
        },
      },
    };

    try {
      await cache.put(
        cacheKey,
        new Response(JSON.stringify(payload), {
          headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${CACHE_TTL}` },
        })
      );
    } catch (_) {
      // Caching is best-effort.
    }

    return new Response(JSON.stringify(payload), {
      headers: { ...corsHeaders, "Content-Type": "application/json", "X-Cache": "MISS" },
    });
  },

  // === Utility Functions ===

  async getJSONWithRetry(url, headers, attempts = 1) {
    let lastError = null;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const response = await fetch(url, {
          headers,
          signal: AbortSignal.timeout(20000),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const text = await response.text();
        try {
          return JSON.parse(text);
        } catch (_) {
          throw new Error("Invalid JSON");
        }
      } catch (error) {
        lastError = error;
        if (attempt < attempts) await this.sleep(300 * attempt);
      }
    }
    throw lastError || new Error("Request failed");
  },

  sleep(milliseconds) {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
  },

  fromHex(hex) {
    if (hex.length % 2 !== 0) throw new Error("Invalid hex string");
    const out = new Uint8Array(hex.length / 2);
    for (let index = 0; index < out.length; index++) {
      out[index] = parseInt(hex.slice(index * 2, index * 2 + 2), 16);
    }
    return out;
  },

  absolutize(value, base) {
    if (!value || typeof value !== "string") return "";
    if (value.startsWith("http")) return value;
    if (value.startsWith("//")) return `https:${value}`;
    try {
      return new URL(value, base).href;
    } catch (_) {
      return "";
    }
  },

  mediaKind(value) {
    const url = String(value || "").toLowerCase();
    if (url.includes(".m3u8")) return "hls";
    if (url.includes(".mpd")) return "dash";
    return "direct";
  },

  looksLikeHevc(value) {
    const url = String(value || "").toLowerCase();
    return [
      "/h265/", "/h.265/", "/hevc/",
      "_h265_", "_hevc_", "-h265-", "-hevc-",
    ].some((pattern) => url.includes(pattern));
  },

  // Default pick: highest H.264 rendition; HEVC only when it is all that exists.
  pickDefaultQuality(qualities) {
    const list = qualities || [];
    if (list.length === 0) return null;
    const h264 = list.filter((entry) => entry.codec !== "hevc" && entry.height > 0);
    const pool = h264.length > 0 ? h264 : list.filter((entry) => entry.codec !== "hevc");
    const candidates = pool.length > 0 ? pool : list;
    return candidates.reduce((best, entry) => (entry.height > best.height ? entry : best));
  },

  extractUrls(html, pattern) {
    const urls = new Set();
    const source = pattern instanceof RegExp ? pattern.source : String(pattern);
    const regex = new RegExp(`["'](https?://[^"'<>]*${source}[^"'<>]*)["']`, "gi");
    let match;
    while ((match = regex.exec(html)) !== null) {
      let url = match[1];
      if (url.startsWith("//")) url = "https:" + url;
      urls.add(url);
    }
    // Also check for relative URLs
    const relRegex = new RegExp(`["']([^"'<>]*${source}[^"'<>]*)["']`, "gi");
    while ((match = relRegex.exec(html)) !== null) {
      const url = match[1];
      if (url.startsWith("http") || url.startsWith("//")) {
        urls.add(url.startsWith("//") ? "https:" + url : url);
      }
    }
    return [...urls];
  },

  between(str, start, end) {
    const startIdx = str.indexOf(start);
    if (startIdx === -1) return null;
    const afterStart = str.substring(startIdx + start.length);
    const endIdx = afterStart.indexOf(end);
    if (endIdx === -1) return null;
    return afterStart.substring(0, endIdx);
  },
};
