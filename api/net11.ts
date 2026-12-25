import { createHmac, timingSafeEqual } from "crypto";

// Extraktor for the Net11 / PrimeMirror site (https://net11.cc/home).
// The desktop API (net11.cc/pv) is blocked for datacenter IPs, so the live
// mobile API (net89.cc/mobile/pv) is used. The returned HLS manifest is built
// by this endpoint because NetMirror serves a placeholder manifest and keeps
// the real MPEG-TS segments under the content id, disguised as .jpg/.js files.

const UA_MOBILE =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";
const UA_DESKTOP =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const MOBILE_BASE = "https://net89.cc";
const NET11_BASE = "https://net11.cc/pv";
const NEWTV_BASE = "https://tv.imgcdn.kim";
const NEWTV_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:136.0) Gecko/20100101 Firefox/136.0 /OS.GatuNewTV v1.0";
const NEWTV_REFERER = "https://net89.cc/";
// The real NewTV master endpoint needs a Referer and is blocked for Vercel's
// IP, so the JSON API goes through Google/Yandex translate proxies and the
// master is fetched through those or by probing the known CDN hosts.
const NEWTV_HOSTS = [
  "s20.freecdn1.top",
  "s21.makhi25.top",
  "s22.makhi23.top",
  "s23.nm-cdn9.top",
  "s24.freecdn3.top",
  "s25.nm-cdn6.top",
  "s26.makhi24.top",
  "s13.freecdn2.top",
  "s14.freecdn2.top",
  "s15.makhi26.top",
  "s10.makhi22.top",
  "s35.freecdn34.top",
  "s36.freecdn34.top",
];
const TMDB_KEY = "439c478a771f35c05022f9feabcca01c";
const TOKEN_TTL_SECONDS = 6 * 60 * 60;
const SECRET = process.env.PROXY_SECRET || process.env.NET11_SECRET || "maxstream-net11-v1";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Range, If-Range",
  "Access-Control-Expose-Headers":
    "Content-Length, Content-Range, Accept-Ranges, ETag, Last-Modified",
};

const QUALITY_RES: Record<string, { width: number; height: number; bandwidth: number }> = {
  "1080p": { width: 1920, height: 1080, bandwidth: 1000000 },
  "720p": { width: 1280, height: 720, bandwidth: 600000 },
  "480p": { width: 854, height: 480, bandwidth: 400000 },
  "360p": { width: 640, height: 360, bandwidth: 300000 },
};

type AudioTrack = { i: number; code: string; name: string };
type SubTrack = { label: string; code: string; url: string };

type MainToken = {
  v: 1;
  k: "m";
  id: string;
  host: string;
  prefix: string;
  count: number;
  avg: number;
  qs: string[];
  audios: AudioTrack[];
  title: string;
  year: string;
  exp: number;
};

type SegToken = {
  v: 1;
  k: "s" | "a";
  h: string;
  i: string;
  p: string;
  q?: string;
  a?: number;
  exp: number;
};

type SubToken = {
  v: 1;
  k: "t";
  u: string;
  exp: number;
};

function json(res: any, status: number, body: any) {
  res.statusCode = status;
  for (const [name, value] of Object.entries(CORS)) res.setHeader(name, value);
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(body));
}

function text(res: any, status: number, body: string, type: string, extra: Record<string, string> = {}) {
  res.statusCode = status;
  for (const [name, value] of Object.entries(CORS)) res.setHeader(name, value);
  res.setHeader("Content-Type", type);
  for (const [name, value] of Object.entries(extra)) res.setHeader(name, value);
  res.end(body);
}

function b64url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(value: string): Buffer {
  return Buffer.from(value.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

function signToken(payload: object): string {
  const body = b64url(JSON.stringify(payload));
  const sig = createHmac("sha256", SECRET).update(body).digest("base64url");
  return `${body}.${sig}`;
}

function verifyToken<T extends { exp?: number }>(raw: string | null): T | null {
  if (!raw) return null;
  const dot = raw.lastIndexOf(".");
  if (dot <= 0) return null;
  const body = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const expected = createHmac("sha256", SECRET).update(body).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(fromB64url(body).toString("utf8")) as T;
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function mobileHeaders(cookie = "", ua = UA_MOBILE): Record<string, string> {
  const headers: Record<string, string> = {
    "User-Agent": ua,
    Referer: `${MOBILE_BASE}/`,
    Origin: MOBILE_BASE,
    Accept: "*/*",
    "Accept-Language": "en-US,en;q=0.9",
  };
  if (cookie) headers.Cookie = `t_hash_t=${cookie}; ott=pv; hd=on`;
  return headers;
}

let cookieCache: { value: string; exp: number } | null = null;

async function getGuestCookie(): Promise<string> {
  if (cookieCache && cookieCache.exp > Date.now()) return cookieCache.value;
  const response = await fetch(`${MOBILE_BASE}/verify.php`, {
    method: "POST",
    redirect: "manual",
    headers: {
      "User-Agent": UA_MOBILE,
      Referer: `${MOBILE_BASE}/`,
      Origin: MOBILE_BASE,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: `g-recaptcha-response=${Date.now()}-${Math.random().toString(16).slice(2)}`,
    signal: AbortSignal.timeout(15000),
  });
  const setCookies =
    typeof (response.headers as any).getSetCookie === "function"
      ? (response.headers as any).getSetCookie()
      : [response.headers.get("set-cookie") || ""];
  for (const line of setCookies) {
    const match = String(line).match(/t_hash_t=([^;]+)/i);
    if (match) {
      const value = match[1];
      cookieCache = { value, exp: Date.now() + 25 * 60 * 1000 };
      return value;
    }
  }
  throw new Error(`Net11 verify failed (HTTP ${response.status})`);
}

async function fetchJson(url: string, cookie: string): Promise<any> {
  const response = await fetch(url, {
    headers: mobileHeaders(cookie),
    signal: AbortSignal.timeout(18000),
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`Net11 API HTTP ${response.status}: ${body.slice(0, 120)}`);
  try {
    return JSON.parse(body);
  } catch {
    throw new Error(`Net11 API returned invalid JSON: ${body.slice(0, 120)}`);
  }
}

function normalize(value: string): string {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

async function tmdbTitle(tmdbId: string, isMovie: boolean): Promise<{ title: string; year: string }> {
  try {
    const kind = isMovie ? "movie" : "tv";
    const response = await fetch(
      `https://api.themoviedb.org/3/${kind}/${encodeURIComponent(tmdbId)}?api_key=${TMDB_KEY}&language=en-US`,
      { signal: AbortSignal.timeout(10000), headers: { Accept: "application/json" } }
    );
    if (!response.ok) return { title: "", year: "" };
    const data = (await response.json()) as any;
    const title = data.title || data.name || "";
    const date = data.release_date || data.first_air_date || "";
    return { title, year: date ? String(date).slice(0, 4) : "" };
  } catch {
    return { title: "", year: "" };
  }
}

type SearchItem = { id: string; t: string; y?: string; r?: string };

function pickSearchResult(items: SearchItem[], title: string, isMovie: boolean, year?: string): SearchItem | null {
  if (!items.length) return null;
  const wanted = normalize(title);
  const wantedYear = String(year || "").trim();
  const isSeries = (item: SearchItem) => /series|season|episode/i.test(String(item.r || ""));
  const scored = items.map((item) => {
    const name = normalize(item.t || "");
    let score = 0;
    if (name === wanted) score += 100;
    else if (name.startsWith(wanted) || wanted.startsWith(name)) score += 60;
    else if (name.includes(wanted) || wanted.includes(name)) score += 30;
    if (isMovie && !isSeries(item)) score += 20;
    if (!isMovie && isSeries(item)) score += 20;
    if (wantedYear && String(item.y || "") === wantedYear) score += 15;
    return { item, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].score > 0 ? scored[0].item : null;
}

async function searchTitle(title: string, isMovie: boolean, year: string, cookie: string): Promise<SearchItem> {
  if (!title.trim()) throw new Error("Net11 needs a title to search");
  const url = `${MOBILE_BASE}/mobile/pv/search.php?s=${encodeURIComponent(title.trim())}&t=${Math.floor(Date.now() / 1000)}`;
  const data = await fetchJson(url, cookie);
  const items: SearchItem[] = Array.isArray(data?.searchResult) ? data.searchResult : [];
  const picked = pickSearchResult(items, title, isMovie, year) || items[0];
  if (!picked?.id) throw new Error(`Net11 has no title for "${title}"`);
  return picked;
}

async function resolveEpisode(seriesId: string, season: number, episode: number, cookie: string): Promise<string> {
  const post = await fetchJson(
    `${MOBILE_BASE}/mobile/pv/post.php?id=${encodeURIComponent(seriesId)}`,
    cookie
  );
  if (!post || (post.status && post.status !== "y")) {
    throw new Error(`Net11 post failed: ${post?.error || "unknown error"}`);
  }
  const seasons: any[] = Array.isArray(post.season) ? post.season : [];
  const target = seasons.find((s) => String(s?.s) === String(season));
  if (!target?.id) throw new Error(`Net11 has no season ${season}`);

  const findEp = (list: any): string | null => {
    if (!Array.isArray(list)) return null;
    const want = `e${episode}`;
    const found = list.find((e) => String(e?.ep || "").toLowerCase() === want);
    return found?.id || null;
  };

  const direct = findEp(post.episodes);
  if (direct) {
    const first = Array.isArray(post.episodes) ? post.episodes[0] : null;
    if (!first || String(first.s || "") === `S${season}` || String(first.s || "") === String(season)) {
      return direct;
    }
  }
  for (let page = 1; page <= 8; page++) {
    const data = await fetchJson(
      `${MOBILE_BASE}/mobile/pv/episodes.php?s=${encodeURIComponent(target.id)}&series=${encodeURIComponent(seriesId)}&page=${page}&t=${Math.floor(Date.now() / 1000)}`,
      cookie
    );
    const id = findEp(data?.episodes);
    if (id) return id;
    if (!data?.nextPageShow) break;
  }
  throw new Error(`Net11 has no episode S${season}E${episode}`);
}

async function fetchText(url: string, headers: Record<string, string>): Promise<string> {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(18000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

async function probeRange(url: string, headers: Record<string, string>): Promise<boolean> {
  try {
    const response = await fetch(url, {
      headers: { ...headers, Range: "bytes=0-1" },
      signal: AbortSignal.timeout(10000),
    });
    try {
      await response.body?.cancel();
    } catch {}
    return response.status === 206 || response.status === 200;
  } catch {
    return false;
  }
}

async function countSegments(
  cdnHost: string,
  id: string,
  quality: string,
  prefix: string,
  estimate: number,
  headers: Record<string, string>
): Promise<number> {
  const urlFor = (n: number) =>
    `https://${cdnHost}/files/${encodeURIComponent(id)}/${quality}/${prefix}_${String(n).padStart(3, "0")}.jpg`;
  if (estimate > 0 && (await probeRange(urlFor(estimate - 1), headers))) {
    if (!(await probeRange(urlFor(estimate), headers))) return estimate;
  }
  let lo = 0;
  let hi = Math.max(estimate * 2, 64);
  while ((await probeRange(urlFor(hi), headers)) && hi < 20000) {
    lo = hi;
    hi *= 2;
  }
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (await probeRange(urlFor(mid), headers)) lo = mid;
    else hi = mid;
  }
  return lo + 1;
}

function newtvHeaders(ott = "nf"): Record<string, string> {
  return {
    "User-Agent": NEWTV_UA,
    "X-Requested-With": "NetmirrorNewTV v1.0",
    Accept: "application/json, text/plain, */*",
    Ott: ott,
    Referer: NEWTV_REFERER,
  };
}

function parseJsonLoose(body: string): any {
  const trimmed = body.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.search(/[\[{]/);
    const end = Math.max(trimmed.lastIndexOf("}"), trimmed.lastIndexOf("]"));
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {}
    }
    throw new Error(`Invalid JSON: ${trimmed.slice(0, 100)}`);
  }
}

async function newtvJson(path: string): Promise<any> {
  const target = `${NEWTV_BASE}${path}`;
  // Direct first: works on machines/IPs that are not blocked.
  try {
    const r = await fetch(target, { headers: newtvHeaders(), signal: AbortSignal.timeout(6000) });
    if (r.ok) {
      const text = await r.text();
      if (!text.includes("Missing OTT") && !text.includes("Page Not Found")) return parseJsonLoose(text);
    }
  } catch {}
  // Google Translate proxy: works from Vercel for search/post/player.
  try {
    const sep = path.includes("?") ? "&" : "?";
    const gUrl = `https://tv-imgcdn-kim.translate.goog${path}${sep}_x_tr_sl=auto&_x_tr_tl=en&_x_tr_hl=en`;
    const r = await fetch(gUrl, {
      headers: { "User-Agent": UA_DESKTOP, Accept: "application/json, text/plain, */*" },
      signal: AbortSignal.timeout(10000),
    });
    if (r.ok) {
      const text = await r.text();
      if (!text.includes("Missing OTT") && !text.includes("Page Not Found")) return parseJsonLoose(text);
    }
  } catch {}
  // Yandex proxy fallback (forwards Referer; strips Ott).
  try {
    const yUrl = `https://translate.yandex.com/translate?url=${encodeURIComponent(target)}&lang=en`;
    const r = await fetch(yUrl, {
      headers: { "User-Agent": NEWTV_UA, Referer: NEWTV_REFERER },
      signal: AbortSignal.timeout(10000),
    });
    if (r.ok) {
      const text = await r.text();
      if (!text.includes("Missing OTT") && !text.includes("Page Not Found")) return parseJsonLoose(text);
    }
  } catch {}
  throw new Error(`PrimeMirror API failed: ${path.split("?")[0]}`);
}

type NewTvSearchItem = { id: string; t: string };

function pickNewTvSearch(items: NewTvSearchItem[], title: string): NewTvSearchItem | null {
  if (!items.length) return null;
  const wanted = normalize(title);
  const scored = items.map((item) => {
    const name = normalize(item.t || "");
    let score = 0;
    if (name === wanted) score += 100;
    else if (name.startsWith(wanted) || wanted.startsWith(name)) score += 60;
    else if (name.includes(wanted) || wanted.includes(name)) score += 30;
    // Prefer shorter names when several start with the query.
    score -= Math.min(10, Math.abs(name.length - wanted.length) / 4);
    return { item, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].score > 0 ? scored[0].item : null;
}

async function searchNewTv(title: string): Promise<NewTvSearchItem> {
  if (!title.trim()) throw new Error("PrimeMirror needs a title to search");
  const data = await newtvJson(`/newtv/search.php?s=${encodeURIComponent(title.trim())}`);
  const items: NewTvSearchItem[] = Array.isArray(data?.searchResult) ? data.searchResult : [];
  const picked = pickNewTvSearch(items, title) || items[0];
  if (!picked?.id) throw new Error(`PrimeMirror has no title for "${title}"`);
  return picked;
}

function seasonNumber(label: string): number | null {
  const m = String(label || "").match(/season\s*(\d+)/i);
  return m ? parseInt(m[1], 10) : null;
}

async function resolveNewTvEpisode(
  post: any,
  season: number,
  episode: number
): Promise<string> {
  const seasons: any[] = Array.isArray(post?.season) ? post.season : [];
  if (!seasons.length) throw new Error("PrimeMirror: this title is not a series");
  const target =
    seasons.find((s) => seasonNumber(String(s?.s || "")) === season) ||
    seasons[season - 1];
  if (!target?.id) throw new Error(`PrimeMirror has no season ${season}`);

  const findEp = (list: any): string | null => {
    if (!Array.isArray(list)) return null;
    const found = list.find((e) => {
      const n = parseInt(String(e?.ep ?? "").replace(/[^0-9]/g, ""), 10);
      if (Number.isFinite(n) && n > 0) return n === episode;
      const info = Array.isArray(e?.info) ? e.info : [];
      return info.includes(`E${episode}`);
    });
    return found?.id || null;
  };

  // post.php returns the episodes of the currently selected season.
  const direct = findEp(post.episodes);
  const first = Array.isArray(post.episodes) ? post.episodes[0] : null;
  const info = Array.isArray(first?.info) ? first.info : [];
  const epSeason = info.includes(`S${season}`) || seasonNumber(String(first?.s || "")) === season;
  if (direct && epSeason) return direct;

  // Other seasons need episodes.php, which requires the Ott header.
  // Some proxies strip that header, so fail with a clear error instead of
  // retrying every page for a long time.
  let page = 1;
  while (page <= 8) {
    let data: any;
    try {
      data = await newtvJson(
        `/newtv/episodes.php?id=${encodeURIComponent(target.id)}&page=${page}`
      );
    } catch {
      throw new Error(`PrimeMirror cannot load season ${season} episodes right now`);
    }
    const id = findEp(data?.episodes);
    if (id) return id;
    if (!data?.nextPageShow) break;
    page++;
  }
  throw new Error(`PrimeMirror has no episode S${season}E${episode}`);
}

function parseNewTvMaster(master: string): {
  host: string;
  audios: AudioTrack[];
  subs: SubTrack[];
} {
  let host = "";
  const audios: AudioTrack[] = [];
  const subs: SubTrack[] = [];
  for (const rawLine of master.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (/TYPE=AUDIO/i.test(line)) {
      const uri = line.match(/URI="([^"]+)"/i)?.[1] || "";
      // Audio URIs can be direct (https://s24.freecdn3.top/files/...) or
      // nested behind a proxy host (.../s24.freecdn3.top/files/...). The
      // hostname right before /files/ is the real CDN host.
      const hostMatch = uri.match(/\/([^/"']+)\/files\//i);
      if (hostMatch && hostMatch[1] && !host) host = hostMatch[1];
      const idxMatch = uri.match(/\/a\/(\d+)\/\1\.m3u8/i);
      if (!idxMatch) continue;
      const code = (line.match(/LANGUAGE="([^"]+)"/i)?.[1] || "und").toLowerCase();
      const name = (line.match(/NAME="([^"]+)"/i)?.[1] || code).replace(/^\d+\.\s*/, "");
      const index = parseInt(idxMatch[1], 10);
      if (!audios.some((a) => a.i === index)) audios.push({ i: index, code, name });
    } else if (/TYPE=SUBTITLES/i.test(line)) {
      const uri = line.match(/URI="([^"]+)"/i)?.[1] || "";
      if (!uri) continue;
      let url = uri;
      if (url.startsWith("//")) url = `https:${url}`;
      if (!url.startsWith("http")) continue;
      const label = (line.match(/NAME="([^"]+)"/i)?.[1] || "Subtitle").trim();
      const code = (line.match(/LANGUAGE="([^"]+)"/i)?.[1] || "").toLowerCase();
      if (!subs.some((s) => s.url === url)) subs.push({ label, code, url });
    }
  }
  return { host, audios, subs };
}

async function probeCdnText(url: string, timeoutMs = 6000): Promise<string | null> {
  try {
    const r = await fetch(url, {
      headers: {
        "User-Agent": NEWTV_UA,
        Referer: NEWTV_REFERER,
        Accept: "*/*",
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!r.ok) return null;
    const body = await r.text();
    return body.includes("#EXTM3U") ? body : null;
  } catch {
    return null;
  }
}

async function discoverNewTvSource(id: string): Promise<{
  host: string;
  audios: AudioTrack[];
  subs: SubTrack[];
}> {
  // Try the known CDN hosts in parallel. The real host serves the audio
  // playlist for this content id; other hosts answer 404. Use Promise.any
  // so one slow/dead host cannot delay the whole request.
  const controllers: AbortController[] = [];
  const tryHost = async (host: string): Promise<string> => {
    const controller = new AbortController();
    controllers.push(controller);
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const r = await fetch(
        `https://${host}/files/${encodeURIComponent(id)}/a/0/0.m3u8`,
        {
          headers: { "User-Agent": NEWTV_UA, Referer: NEWTV_REFERER, Accept: "*/*" },
          signal: controller.signal,
        }
      );
      if (!r.ok) throw new Error("missing");
      const body = await r.text();
      if (!body.includes("#EXTM3U")) throw new Error("not a playlist");
      return host;
    } finally {
      clearTimeout(timer);
    }
  };
  let host = "";
  try {
    host = await new Promise<string>((resolve, reject) => {
      let pending = NEWTV_HOSTS.length;
      let settled = false;
      for (const candidate of NEWTV_HOSTS) {
        tryHost(candidate)
          .then((h) => {
            if (settled) return;
            settled = true;
            resolve(h);
          })
          .catch(() => {
            pending--;
            if (pending === 0 && !settled) {
              settled = true;
              reject(new Error("no host"));
            }
          });
      }
    });
  } catch {
    throw new Error("PrimeMirror could not locate the CDN host");
  } finally {
    for (const c of controllers) {
      try {
        c.abort();
      } catch {}
    }
  }

  const tracks: AudioTrack[] = [{ i: 0, code: "und", name: "Audio 1" }];
  const more = await Promise.all(
    [1, 2, 3, 4, 5].map(async (i) => {
      const body = await probeCdnText(
        `https://${host}/files/${encodeURIComponent(id)}/a/${i}/${i}.m3u8`,
        6000
      );
      return body ? i : null;
    })
  );
  for (const i of more) {
    if (i != null) tracks.push({ i, code: "und", name: `Audio ${tracks.length + 1}` });
  }
  const defaultIdx = tracks.length >= 4 && tracks[2] ? 2 : 0;
  for (const t of tracks) {
    if (t.i === defaultIdx) {
      t.code = "eng";
      t.name = "English";
    }
  }

  const subLangs: [string, string][] = [
    ["en", "English"],
    ["es", "Spanish"],
    ["fr", "French"],
    ["de", "German"],
    ["it", "Italian"],
    ["pt", "Portuguese"],
  ];
  const subHits = await Promise.all(
    subLangs.map(async ([code, label]) => {
      const url = `https://subscdn.top/subs/${encodeURIComponent(id)}/${code}.m3u8`;
      try {
        const r = await fetch(url, {
          headers: { "User-Agent": NEWTV_UA, Accept: "*/*" },
          signal: AbortSignal.timeout(5000),
        });
        return r.ok ? { label, code, url } : null;
      } catch {
        return null;
      }
    })
  );
  const subs: SubTrack[] = subHits.filter((x): x is SubTrack => !!x);
  return { host, audios: tracks, subs };
}

async function fetchNewTvMaster(id: string): Promise<{
  host: string;
  audios: AudioTrack[];
  subs: SubTrack[];
}> {
  const target = `${NEWTV_BASE}/newtv/hls/nf/${encodeURIComponent(id)}.m3u8`;
  // Direct fetch works when the API server IP is allowed.
  try {
    const r = await fetch(target, {
      headers: { ...newtvHeaders(), Accept: "*/*" },
      signal: AbortSignal.timeout(12000),
    });
    if (r.ok) {
      const text = await r.text();
      if (text.includes("#EXTM3U")) {
        const parsed = parseNewTvMaster(text);
        if (parsed.host && parsed.audios.length) return parsed;
      }
    }
  } catch {}
  // Yandex proxy forwards Referer; works on some routes, fails on others.
  try {
    const yUrl = `https://translate.yandex.com/translate?url=${encodeURIComponent(target)}&lang=en`;
    const headers = { "User-Agent": NEWTV_UA, Referer: NEWTV_REFERER };
    const r1 = await fetch(yUrl, { headers, redirect: "manual", signal: AbortSignal.timeout(12000) });
    const loc = r1.headers.get("location") || "";
    if (loc) {
      const r2 = await fetch(loc, { headers, signal: AbortSignal.timeout(12000) });
      if (r2.ok) {
        const text = await r2.text();
        if (text.includes("#EXTM3U")) {
          const parsed = parseNewTvMaster(text);
          if (parsed.host && parsed.audios.length) return parsed;
        }
      }
    }
  } catch {}
  return discoverNewTvSource(id);
}

async function buildStream(
  origin: string,
  titleParam: string,
  tmdbId: string,
  isMovie: boolean,
  season: number,
  episode: number
): Promise<any> {
  let title = titleParam.trim();
  let year = "";
  if (!title && tmdbId) {
    const meta = await tmdbTitle(tmdbId, isMovie);
    title = meta.title;
    year = meta.year;
  }
  if (!title) throw new Error("PrimeMirror needs title or tmdb_id");

  const found = await searchNewTv(title);
  const post = await newtvJson(`/newtv/post.php?id=${encodeURIComponent(found.id)}`);
  if (!post || (post.status && post.status !== "ok" && post.status !== "y")) {
    throw new Error(`PrimeMirror post failed: ${post?.error || "unknown error"}`);
  }
  let contentId: string = String(post.main_id || found.id);
  const hasSeasons = Array.isArray(post.season) && post.season.length > 0;
  if (hasSeasons) {
    contentId = await resolveNewTvEpisode(post, season, episode);
  }

  const masterMeta = await fetchNewTvMaster(contentId);
  const cdnHost = masterMeta.host;
  const audios = masterMeta.audios.length
    ? masterMeta.audios
    : [{ i: 0, code: "eng", name: "English" }];
  const subs = masterMeta.subs;

  const cdnHeaders: Record<string, string> = {
    "User-Agent": NEWTV_UA,
    Referer: NEWTV_REFERER,
    Accept: "*/*",
  };

  let prefix = "";
  let durations: number[] = [];
  let audioIndex = audios[0].i;
  for (const track of audios) {
    try {
      const audioText = await fetchText(
        `https://${cdnHost}/files/${encodeURIComponent(contentId)}/a/${track.i}/${track.i}.m3u8`,
        cdnHeaders
      );
      const durs = [...audioText.matchAll(/#EXTINF:([\d.]+)/g)]
        .map((m) => parseFloat(m[1]))
        .filter((n) => Number.isFinite(n));
      const seg = audioText
        .split(/\r?\n/)
        .map((x) => x.trim())
        .find((x) => x && !x.startsWith("#"));
      if (durs.length && seg && seg.includes("_")) {
        prefix = seg.split("_")[0];
        durations = durs;
        audioIndex = track.i;
        break;
      }
    } catch {
      // try the next audio track
    }
  }
  if (!prefix || !durations.length) throw new Error("PrimeMirror audio track unavailable");

  const headersForCdn = { ...cdnHeaders, Referer: NEWTV_REFERER };
  const qualities: string[] = [];
  for (const q of ["1080p", "720p", "480p", "360p"]) {
    const ok = await probeRange(
      `https://${cdnHost}/files/${encodeURIComponent(contentId)}/${q}/${prefix}_000.jpg`,
      headersForCdn
    );
    if (ok) qualities.push(q);
  }
  if (!qualities.length) throw new Error("PrimeMirror has no playable video quality");

  const avg = durations.reduce((a, b) => a + b, 0) / durations.length;
  let count = durations.length;
  const counted = await countSegments(cdnHost, contentId, qualities[0], prefix, count, headersForCdn);
  if (counted > 0) count = counted;

  const payload: MainToken = {
    v: 1,
    k: "m",
    id: contentId,
    host: cdnHost,
    prefix,
    count,
    avg,
    qs: qualities,
    audios,
    title: post.title || found.t || title,
    year: String(post.year || found.t || year || ""),
    exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS,
  };
  const token = signToken(payload);
  const masterUrl = `${origin}/api/net11?action=master&token=${encodeURIComponent(token)}`;

  const defaultAudio = audios.find((a) => /^en/i.test(a.code)) || audios[0];
  const qualitiesPayload = [
    { label: "Auto", url: masterUrl, height: 0, codec: "h264" },
    ...qualities.map((q) => ({
      label: q,
      url: `${origin}/api/net11?action=master&token=${encodeURIComponent(token)}&prefer=${q}`,
      height: QUALITY_RES[q]?.height || 0,
      codec: "h264",
    })),
  ];
  const subtitlesPayload = subs.map((sub) => {
    const subToken = signToken({
      v: 1,
      k: "t",
      u: sub.url,
      exp: payload.exp,
    } as SubToken);
    return {
      language: sub.label,
      label: sub.label,
      url: `${origin}/api/net11?action=sub&st=${encodeURIComponent(subToken)}`,
    };
  });

  return {
    ok: true,
    provider: "PrimeMirror",
    label: "PrimeMirror",
    source: "PrimeMirror",
    type: "hls",
    direct: true,
    url: masterUrl,
    qualities: qualitiesPayload,
    subtitles: subtitlesPayload,
    defaultAudio: defaultAudio.code,
    audioIndex,
    title: payload.title,
    year: payload.year,
  };
}

async function masterPlaylist(origin: string, payload: MainToken, prefer: string): Promise<string> {
  const token = signToken(payload);
  const qs = prefer && payload.qs.includes(prefer) ? [prefer] : payload.qs;
  const defaultAudio = payload.audios.find((a) => /^en/i.test(a.code)) || payload.audios[0];
  const lines: string[] = ["#EXTM3U", "#EXT-X-VERSION:3"];
  for (const audio of payload.audios) {
    const isDefault = audio.i === defaultAudio.i;
    lines.push(
      `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aac",LANGUAGE="${audio.code}",NAME="${audio.name.replace(/"/g, "")}",` +
        `${isDefault ? 'DEFAULT=YES,AUTOSELECT=YES,' : 'DEFAULT=NO,AUTOSELECT=NO,'}URI="${origin}/api/net11?action=audio&a=${audio.i}&token=${encodeURIComponent(token)}"`
    );
  }
  for (const q of qs) {
    const meta = QUALITY_RES[q] || { width: 1280, height: 720, bandwidth: 600000 };
    const segToken = signToken({
      v: 1,
      k: "s",
      h: payload.host,
      i: payload.id,
      p: payload.prefix,
      q,
      exp: payload.exp,
    } as SegToken);
    lines.push(
      `#EXT-X-STREAM-INF:BANDWIDTH=${meta.bandwidth},RESOLUTION=${meta.width}x${meta.height},AUDIO="aac"`,
      `${origin}/api/net11?action=video&q=${encodeURIComponent(q)}&st=${encodeURIComponent(segToken)}&t=${Math.floor(payload.avg * 1000)}&n=${payload.count}`
    );
  }
  return lines.join("\n") + "\n";
}

function mediaPlaylist(
  origin: string,
  helper: string,
  payload: MainToken,
  kind: "a" | "s",
  quality: string,
  audioIndex: number,
  segToken: string
): string {
  const lines = [
    "#EXTM3U",
    "#EXT-X-VERSION:3",
    `#EXT-X-TARGETDURATION:${Math.max(1, Math.ceil(payload.avg))}`,
    "#EXT-X-MEDIA-SEQUENCE:0",
  ];
  for (let n = 0; n < payload.count; n++) {
    lines.push(`#EXTINF:${payload.avg.toFixed(6)},`);
    lines.push(`${origin}/api/net11?action=seg&k=${kind}${kind === "s" ? `&q=${encodeURIComponent(quality)}` : `&a=${audioIndex}`}&n=${n}&${helper}`);
  }
  lines.push("#EXT-X-ENDLIST");
  return lines.join("\n") + "\n";
}

function srtToVtt(input: string): string {
  const text = input.replace(/^\uFEFF/, "").replace(/\r/g, "");
  // If it is already WebVTT, return as-is.
  if (text.trimStart().startsWith("WEBVTT")) return text;
  const body = text.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
  return `WEBVTT\n\n${body}`;
}

export default async function handler(req: any, res: any) {
  for (const [name, value] of Object.entries(CORS)) res.setHeader(name, value);
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (!["GET", "HEAD"].includes(req.method)) return json(res, 405, { error: "Method not allowed" });

  const url = new URL(req.url, "https://relay.local");
  const action = (url.searchParams.get("action") || "stream").toLowerCase();
  const forwardedProto = String(req.headers["x-forwarded-proto"] || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  const protocol = forwardedProto === "http" || forwardedProto === "https" ? forwardedProto : "https";
  const origin = `${protocol}://${req.headers.host}`;

  try {
    if (action === "debugtv") {
      const out: any = {};
      const title = url.searchParams.get("title") || "Stranger Things";
      const season = parseInt(url.searchParams.get("season") || "5", 10) || 5;
      const episode = parseInt(url.searchParams.get("episode") || "1", 10) || 1;
      try {
        const found = await searchNewTv(title);
        out.found = found;
        const post = await newtvJson(`/newtv/post.php?id=${encodeURIComponent(found.id)}`);
        out.post = {
          title: post?.title,
          status: post?.status,
          seasons: Array.isArray(post?.season) ? post.season.length : -1,
          episodes: Array.isArray(post?.episodes) ? post.episodes.length : -1,
          first: Array.isArray(post?.episodes) ? post.episodes[0] : null,
        };
        out.episodeId = await resolveNewTvEpisode(post, season, episode);
        const meta = await fetchNewTvMaster(out.episodeId);
        out.meta = { host: meta.host, audios: meta.audios, subs: meta.subs.length };
      } catch (error: any) {
        out.error = String(error?.message || error);
      }
      return json(res, 200, out);
    }
    if (action === "masterpage") {
      const id = (url.searchParams.get("id") || "").replace(/[^a-zA-Z0-9]/g, "");
      const ott = (url.searchParams.get("ott") || "nf").replace(/[^a-z]/g, "");
      const target = `https://tv.imgcdn.kim/newtv/hls/${ott}/${id}.m3u8`;
      const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="referrer" content="unsafe-url"><title>master</title></head><body><pre id="out">loading</pre><script>
const done = () => { const d = document.createElement("div"); d.id = "done"; document.body.appendChild(d); };
fetch(${JSON.stringify(target)}, { cache: "no-store", referrer: "https://net89.cc/", referrerPolicy: "unsafe-url" })
  .then(r => r.text().then(t => { document.getElementById("out").textContent = r.status + " " + t; done(); }))
  .catch(e => { document.getElementById("out").textContent = "ERR " + e; done(); });
</script></body></html>`;
      return text(res, 200, html, "text/html; charset=utf-8", { "Cache-Control": "no-store" });
    }
    if (action === "debug") {
      const out: any = {};
      const probe = async (name: string, fn: () => Promise<any>) => {
        try {
          out[name] = await fn();
        } catch (error: any) {
          out[name] = { error: String(error?.message || error) };
        }
      };
      let cookie = "";
      await probe("verify", async () => {
        cookie = await getGuestCookie();
        return { ok: true, cookieLen: cookie.length };
      });
      await probe("net89_search", async () => {
        const r = await fetch(`${MOBILE_BASE}/mobile/pv/search.php?s=Inception`, { headers: mobileHeaders(cookie) });
        return { status: r.status, body: (await r.text()).slice(0, 200) };
      });
      await probe("net11_search", async () => {
        const r = await fetch(`${NET11_BASE}/search.php?s=Inception`, {
          headers: { "User-Agent": UA_DESKTOP, Referer: `${NET11_BASE}/` },
        });
        return { status: r.status, body: (await r.text()).slice(0, 200) };
      });
      await probe("net89_master", async () => {
        const r = await fetch(
          `${MOBILE_BASE}/mobile/pv/hls/0HBUB1JMA08CJWY8V76RCRPTSP.m3u8?in=unknown::ek&hd=off&lang=eng`,
          { headers: mobileHeaders(cookie) }
        );
        return { status: r.status, body: (await r.text()).slice(0, 160) };
      });
      await probe("audio_m3u8", async () => {
        const r = await fetch(
          "https://s14.freecdn2.top/files/0HBUB1JMA08CJWY8V76RCRPTSP/a/0/0.m3u8",
          { headers: mobileHeaders(cookie) }
        );
        return { status: r.status, body: (await r.text()).slice(0, 120) };
      });
      await probe("video_seg", async () => {
        const r = await fetch(
          "https://s14.freecdn2.top/files/0HBUB1JMA08CJWY8V76RCRPTSP/720p/9846_000.jpg",
          { headers: { ...mobileHeaders(cookie), Range: "bytes=0-15" } }
        );
        return { status: r.status, ct: r.headers.get("content-type") };
      });
      const appUa = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:136.0) Gecko/20100101 Firefox/136.0 /OS.GatuNewTV v1.0";
      const appHeaders = {
        "User-Agent": appUa,
        "X-Requested-With": "NetmirrorNewTV v1.0",
        Accept: "application/json, text/plain, */*",
        Ott: "pv",
      };
      await probe("checknewtv", async () => {
        const r = await fetch("https://mobiledetect.app/checknewtv.php", { headers: appHeaders });
        return { status: r.status, body: (await r.text()).slice(0, 200) };
      });
      await probe("newtv_search", async () => {
        const r = await fetch("https://tv.imgcdn.kim/newtv/search.php?s=Inception", { headers: appHeaders });
        return { status: r.status, body: (await r.text()).slice(0, 240) };
      });
      await probe("newtv_player", async () => {
        const r = await fetch("https://tv.imgcdn.kim/newtv/player.php?id=0HBUB1JMA08CJWY8V76RCRPTSP", { headers: appHeaders });
        return { status: r.status, body: (await r.text()).slice(0, 240) };
      });
      await probe("newtv_master", async () => {
        const r = await fetch("https://tv.imgcdn.kim/newtv/hls/pv/0HBUB1JMA08CJWY8V76RCRPTSP.m3u8", {
          headers: { ...appHeaders, Accept: "*/*", Referer: "https://net89.cc/", Usertoken: "none" },
        });
        return { status: r.status, body: (await r.text()).slice(0, 240) };
      });
      const masterTarget = "https://tv.imgcdn.kim/newtv/hls/nf/70131314.m3u8";
      const encTarget = encodeURIComponent(masterTarget);
      const proxyHeaders = {
        "User-Agent": appUa,
        Referer: "https://net89.cc/",
        "X-Requested-With": "NetmirrorNewTV v1.0",
        Ott: "nf",
        Accept: "*/*",
      };
      await probe("freeproxy_direct", async () => {
        const r = await fetch(`https://freeproxy.dev/${masterTarget}`, { headers: proxyHeaders });
        return { status: r.status, body: (await r.text()).slice(0, 200) };
      });
      await probe("freeproxy_query", async () => {
        const r = await fetch(`https://freeproxy.dev/p?url=${encTarget}`, { headers: proxyHeaders });
        return { status: r.status, body: (await r.text()).slice(0, 200) };
      });
      await probe("corsdev", async () => {
        const r = await fetch(`https://proxy.cors.dev/${masterTarget}`, { headers: proxyHeaders });
        return { status: r.status, body: (await r.text()).slice(0, 200) };
      });
      await probe("translate_post", async () => {
        const r = await fetch("https://tv-imgcdn-kim.translate.goog/newtv/post.php?id=70131314&_x_tr_sl=auto&_x_tr_tl=en&_x_tr_hl=en");
        return { status: r.status, body: (await r.text()).slice(0, 200) };
      });
      const tr = (u: string) => `https://tv-imgcdn-kim.translate.goog${u}${u.includes("?") ? "&" : "?"}_x_tr_sl=auto&_x_tr_tl=en&_x_tr_hl=en`;
      const yx = (u: string) => `https://translate.yandex.com/translate?url=${encodeURIComponent(u)}&lang=en`;
      const yxHeaders = { "User-Agent": appUa, Referer: "https://net89.cc/" };
      await probe("translate_search", async () => {
        const r = await fetch(tr("/newtv/search.php?s=Inception"));
        return { status: r.status, body: (await r.text()).slice(0, 200) };
      });
      await probe("translate_episodes", async () => {
        const r = await fetch(tr("/newtv/episodes.php?id=80077209&series=80057281&page=1"));
        return { status: r.status, body: (await r.text()).slice(0, 200) };
      });
      await probe("yandex_search", async () => {
        const r = await fetch(yx("https://tv.imgcdn.kim/newtv/search.php?s=Inception"), { headers: yxHeaders });
        return { status: r.status, body: (await r.text()).slice(0, 200) };
      });
      await probe("yandex_post", async () => {
        const r = await fetch(yx("https://tv.imgcdn.kim/newtv/post.php?id=80057281"), { headers: yxHeaders });
        return { status: r.status, body: (await r.text()).slice(0, 200) };
      });
      await probe("yandex_master", async () => {
        const u = yx("https://tv.imgcdn.kim/newtv/hls/nf/70131314.m3u8");
        const r1 = await fetch(u, { headers: yxHeaders, redirect: "manual" });
        const loc = r1.headers.get("location") || "";
        const r2 = loc ? await fetch(loc, { headers: yxHeaders }) : null;
        return {
          s1: r1.status,
          loc: loc.slice(0, 180),
          s2: r2?.status,
          ct2: r2?.headers.get("content-type"),
          body2: r2 ? (await r2.text()).slice(0, 320) : "",
        };
      });
      await probe("yandex_ep_master", async () => {
        const u = yx("https://tv.imgcdn.kim/newtv/hls/nf/80077368.m3u8");
        const r1 = await fetch(u, { headers: yxHeaders, redirect: "manual" });
        const loc = r1.headers.get("location") || "";
        const r2 = loc ? await fetch(loc, { headers: yxHeaders }) : null;
        return { s1: r1.status, loc: loc.slice(0, 180), s2: r2?.status, ct2: r2?.headers.get("content-type"), body2: r2 ? (await r2.text()).slice(0, 240) : "" };
      });
      await probe("yandex_regions", async () => {
        const hosts = ["translate.yandex.ru", "translate.yandex.by", "translate.yandex.kz", "translate.yandex.uz", "translate.yandex.com.tr", "translate.yandex.com.am", "translate.yandex.az", "translate.yandex.co.il", "translate.yandex.fr", "translate.yandex.de", "translate.yandex.com"];
        const target = encodeURIComponent("https://tv.imgcdn.kim/newtv/hls/nf/70131314.m3u8");
        const out2: any = {};
        await Promise.all(hosts.map(async (host) => {
          try {
            const r1 = await fetch(`https://${host}/translate?url=${target}&lang=en`, { headers: yxHeaders, redirect: "manual", signal: AbortSignal.timeout(8000) });
            const loc = r1.headers.get("location") || "";
            if (!loc) { out2[host] = { s1: r1.status, body: (await r1.text()).slice(0, 80) }; return; }
            const r2 = await fetch(loc, { headers: yxHeaders, signal: AbortSignal.timeout(8000) });
            out2[host] = { s1: r1.status, s2: r2.status, ct: r2.headers.get("content-type"), body: (await r2.text()).slice(0, 80) };
          } catch (error: any) {
            out2[host] = { error: String(error?.message || error).slice(0, 80) };
          }
        }));
        return out2;
      });
      return json(res, 200, out);
    }

    if (action === "stream") {
      const title = url.searchParams.get("title") || url.searchParams.get("name") || "";
      const tmdb = url.searchParams.get("tmdb") || url.searchParams.get("tmdb_id") || "";
      const type = (url.searchParams.get("type") || "movie").toLowerCase();
      const isMovie = type === "movie" || type === "1" || url.searchParams.get("is_movie") === "true";
      const season = parseInt(url.searchParams.get("season") || "1", 10) || 1;
      const episode = parseInt(url.searchParams.get("episode") || "1", 10) || 1;
      const result = await buildStream(origin, title, tmdb, isMovie, season, episode);
      return json(res, 200, result);
    }

    if (action === "master") {
      const payload = verifyToken<MainToken>(url.searchParams.get("token"));
      if (!payload || payload.k !== "m") return json(res, 400, { error: "Invalid token" });
      const body = await masterPlaylist(origin, payload, url.searchParams.get("prefer") || "");
      return text(res, 200, body, "application/vnd.apple.mpegurl", { "Cache-Control": "no-store" });
    }

    if (action === "audio") {
      const payload = verifyToken<MainToken>(url.searchParams.get("token"));
      if (!payload || payload.k !== "m") return json(res, 400, { error: "Invalid token" });
      const idx = parseInt(url.searchParams.get("a") || String(payload.audios[0].i), 10);
      const track = payload.audios.find((a) => a.i === idx) || payload.audios[0];
      const segToken = signToken({
        v: 1,
        k: "a",
        h: payload.host,
        i: payload.id,
        p: payload.prefix,
        a: track.i,
        exp: payload.exp,
      } as SegToken);
      const body = mediaPlaylist(origin, `st=${encodeURIComponent(segToken)}`, payload, "a", "", track.i, segToken);
      return text(res, 200, body, "application/vnd.apple.mpegurl", { "Cache-Control": "no-store" });
    }

    if (action === "video") {
      const segToken = url.searchParams.get("st") || "";
      const payload = verifyToken<SegToken>(segToken);
      if (!payload || payload.k !== "s" || !payload.q) return json(res, 400, { error: "Invalid segment token" });
      // A main token is embedded in the playlist helper below through the query.
      const count = parseInt(url.searchParams.get("n") || "0", 10);
      const avg = (parseInt(url.searchParams.get("t") || "0", 10) || 10000) / 1000;
      if (!count || count <= 0 || count > 20000) return json(res, 400, { error: "Invalid segment count" });
      const lines = [
        "#EXTM3U",
        "#EXT-X-VERSION:3",
        `#EXT-X-TARGETDURATION:${Math.max(1, Math.ceil(avg))}`,
        "#EXT-X-MEDIA-SEQUENCE:0",
      ];
      for (let n = 0; n < count; n++) {
        lines.push(`#EXTINF:${avg.toFixed(6)},`);
        lines.push(`${origin}/api/net11?action=seg&k=s&q=${encodeURIComponent(payload.q)}&n=${n}&st=${encodeURIComponent(segToken)}`);
      }
      lines.push("#EXT-X-ENDLIST");
      return text(res, 200, lines.join("\n") + "\n", "application/vnd.apple.mpegurl", { "Cache-Control": "no-store" });
    }

    if (action === "seg") {
      const kind = url.searchParams.get("k") || "s";
      let payload: SegToken | null = null;
      if (kind === "a") {
        const mainToken = url.searchParams.get("token");
        if (mainToken) {
          const main = verifyToken<MainToken>(mainToken);
          const st = verifyToken<SegToken>(url.searchParams.get("st"));
          if (main && st) payload = { ...st, k: "a", a: st.a ?? main.audios[0].i };
        }
        if (!payload) {
          const st = verifyToken<SegToken>(url.searchParams.get("st"));
          if (st) payload = { ...st, k: "a" };
        }
        if (!payload) {
          // Audio segment URLs generated by mediaPlaylist use st only.
          const st = verifyToken<SegToken>(url.searchParams.get("st"));
          if (st) payload = { ...st, k: "a" };
        }
      } else {
        const st = verifyToken<SegToken>(url.searchParams.get("st"));
        if (st) payload = { ...st, k: "s", q: st.q || url.searchParams.get("q") || undefined };
      }
      if (!payload) return json(res, 400, { error: "Invalid media token" });
      const n = parseInt(url.searchParams.get("n") || "-1", 10);
      if (!Number.isFinite(n) || n < 0) return json(res, 400, { error: "Invalid segment" });
      const pad = String(n).padStart(3, "0");
      let targetUrl = "";
      if (payload.k === "a") {
        const audioIdx = payload.a ?? 0;
        targetUrl = `https://${payload.h}/files/${encodeURIComponent(payload.i)}/a/${audioIdx}/${payload.p}_${pad}.js`;
      } else {
        if (!payload.q || !QUALITY_RES[payload.q]) return json(res, 400, { error: "Invalid quality" });
        targetUrl = `https://${payload.h}/files/${encodeURIComponent(payload.i)}/${payload.q}/${payload.p}_${pad}.jpg`;
      }
      const headers: Record<string, string> = {
        "User-Agent": UA_MOBILE,
        Referer: `${MOBILE_BASE}/`,
        Origin: MOBILE_BASE,
        Accept: "*/*",
      };
      const range = req.headers["range"];
      if (range) headers.Range = Array.isArray(range) ? range[0] : range;
      const upstream = await fetch(targetUrl, { headers, signal: AbortSignal.timeout(25000) });
      if (!upstream.ok && upstream.status !== 206) {
        return json(res, 502, { error: `CDN HTTP ${upstream.status}` });
      }
      const buffer = Buffer.from(await upstream.arrayBuffer());
      res.statusCode = upstream.status;
      for (const [name, value] of Object.entries(CORS)) res.setHeader(name, value);
      const ct = upstream.headers.get("content-type") || "video/mp2t";
      res.setHeader("Content-Type", ct.toLowerCase().includes("image") || ct.toLowerCase().includes("javascript") ? "video/mp2t" : ct);
      const len = upstream.headers.get("content-length");
      if (len) res.setHeader("Content-Length", len);
      const cr = upstream.headers.get("content-range");
      if (cr) res.setHeader("Content-Range", cr);
      res.setHeader("Accept-Ranges", upstream.headers.get("accept-ranges") || "bytes");
      res.setHeader("Cache-Control", "private, max-age=300");
      res.end(buffer);
      return;
    }

    if (action === "sub") {
      const subToken = verifyToken<SubToken>(url.searchParams.get("st"));
      if (!subToken || subToken.k !== "t" || !subToken.u) return json(res, 400, { error: "Invalid subtitle token" });
      let subUrl = subToken.u;
      const fetchSub = (target: string) =>
        fetch(target, {
          headers: { "User-Agent": NEWTV_UA, Referer: NEWTV_REFERER, Accept: "*/*" },
          signal: AbortSignal.timeout(20000),
        });
      if (/\.m3u8(?:\?|$)/i.test(subUrl)) {
        const idxRes = await fetchSub(subUrl);
        if (idxRes.ok) {
          const idxText = await idxRes.text();
          const file = idxText
            .split(/\r?\n/)
            .map((x) => x.trim())
            .find((x) => x && !x.startsWith("#"));
          if (file) {
            try {
              subUrl = new URL(file, subUrl).toString();
            } catch {}
          }
        }
      }
      const response = await fetchSub(subUrl);
      if (!response.ok) return json(res, 502, { error: `Subtitle HTTP ${response.status}` });
      const body = srtToVtt(await response.text());
      return text(res, 200, body, "text/vtt; charset=utf-8", { "Cache-Control": "private, max-age=300" });
    }

    return json(res, 404, { error: "Unknown action" });
  } catch (error: any) {
    return json(res, 502, { error: String(error?.message || error) });
  }
}
