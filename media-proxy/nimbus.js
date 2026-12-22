"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.config = void 0;
exports.default = handler;
exports.config = { runtime: "edge" };
const NIMBUS_API = "https://h5-api.aoneroom.com";
const NIMBUS_SITE = "https://moviebox01.com";
const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
    "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const MD5_SHIFTS = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];
const MD5_K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0);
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
            }
            else if (i < 32) {
                f = (d & b) | (~d & c);
                g = (5 * i + 1) % 16;
            }
            else if (i < 48) {
                f = b ^ c ^ d;
                g = (3 * i + 5) % 16;
            }
            else {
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
const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
};
function jsonError(status, error) {
    return new Response(JSON.stringify({ error }), {
        status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
}
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
async function getJSONWithRetry(url, headers, attempts = 3) {
    let lastError = null;
    for (let attempt = 1; attempt <= attempts; attempt++) {
        try {
            const response = await fetch(url, {
                headers,
                signal: AbortSignal.timeout(15000),
            });
            if (!response.ok)
                throw new Error(`HTTP ${response.status}`);
            const text = await response.text();
            try {
                return JSON.parse(text);
            }
            catch {
                throw new Error("Invalid JSON");
            }
        }
        catch (error) {
            lastError = error;
            if (attempt < attempts)
                await sleep(300 * attempt);
        }
    }
    throw lastError || new Error("Request failed");
}
function normalize(value) {
    return String(value || "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
}
function mediaKind(value) {
    const url = String(value || "").toLowerCase();
    if (url.includes(".m3u8"))
        return "hls";
    if (url.includes(".mpd"))
        return "dash";
    return "direct";
}
function pickDefaultQuality(qualities) {
    if (qualities.length === 0)
        return null;
    const h264 = qualities.filter((entry) => entry.codec !== "hevc" && (entry.height || 0) > 0);
    const pool = h264.length > 0
        ? h264
        : qualities.filter((entry) => entry.codec !== "hevc");
    const candidates = pool.length > 0 ? pool : qualities;
    return candidates.reduce((best, entry) => (entry.height || 0) > (best.height || 0) ? entry : best);
}
function mediaProxyBase(origin, env) {
    const configured = ((typeof process !== "undefined" && process.env?.MEDIA_PROXY_URL) ||
        env?.MEDIA_PROXY_URL ||
        "")
        .trim()
        .replace(/\/$/, "");
    return configured || "https://media-proxy-vercel.vercel.app/api/media";
}
function relayUrl(origin, upstreamUrl, env) {
    return `${mediaProxyBase(origin, env)}?url=${encodeURIComponent(upstreamUrl)}`;
}
async function handler(request, env) {
    if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders });
    }
    if (request.method !== "GET") {
        return jsonError(405, "Method not allowed");
    }
    const { searchParams, origin } = new URL(request.url);
    const keyword = (searchParams.get("title") || "").trim();
    const typeParam = (searchParams.get("type") || "movie").toLowerCase();
    const isMovie = typeParam !== "tv";
    const season = Math.max(1, parseInt(searchParams.get("season") || "1", 10) || 1);
    const episode = Math.max(1, parseInt(searchParams.get("episode") || "1", 10) || 1);
    if (!keyword)
        return jsonError(400, "Nimbus needs a title");
    const baseHeaders = {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
        "X-Request-Lang": "en",
        "X-Client-Info": JSON.stringify({ timezone: "UTC" }),
    };
    let token = "";
    let tokenError = "";
    for (let attempt = 1; attempt <= 3 && !token; attempt++) {
        try {
            const ts = Math.floor(Date.now() / 1000);
            const clientToken = `${ts},${md5Hex(String(ts).split("").reverse().join(""))}`;
            const home = await fetch(`${NIMBUS_API}/wefeed-h5api-bff/home?host=moviebox01.com`, {
                headers: { ...baseHeaders, "X-Client-Token": clientToken },
                signal: AbortSignal.timeout(15000),
            });
            if (!home.ok) {
                tokenError = `HTTP ${home.status}`;
            }
            else {
                const raw = home.headers.get("x-user") || "{}";
                token = JSON.parse(raw).token || "";
                if (!token)
                    tokenError = "No token in response";
            }
        }
        catch (error) {
            tokenError = error.message;
        }
        if (!token && attempt < 3)
            await sleep(300 * attempt);
    }
    if (!token)
        return jsonError(502, `Nimbus token unavailable (${tokenError})`);
    try {
        const wanted = normalize(keyword);
        const words = wanted.split(" ").filter(Boolean);
        const queries = [];
        const pushQuery = (value) => {
            const trimmed = String(value || "").trim();
            if (trimmed && !queries.includes(trimmed))
                queries.push(trimmed);
        };
        pushQuery(keyword);
        if (words.length > 3)
            pushQuery(words.slice(0, 3).join(" "));
        if (words.length > 2)
            pushQuery(words.slice(0, 2).join(" "));
        const wantedType = isMovie ? "1" : "2";
        let best = null;
        let bestScore = 0;
        for (const query of queries) {
            const response = await fetch(`${NIMBUS_API}/wefeed-h5api-bff/subject/search`, {
                method: "POST",
                headers: {
                    ...baseHeaders,
                    "content-type": "application/json",
                    Referer: `${NIMBUS_SITE}/`,
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    keyword: query,
                    page: 1,
                    perPage: 12,
                    subjectType: 0,
                }),
                signal: AbortSignal.timeout(15000),
            });
            if (!response.ok)
                continue;
            const json = await response.json();
            if (json.code !== 0)
                continue;
            const items = json.data?.items || [];
            for (const item of items) {
                if (String(item.subjectType) !== wantedType)
                    continue;
                if (item.hasResource === false)
                    continue;
                const candidate = normalize(item.title);
                let score = 0;
                if (candidate === wanted)
                    score = 4;
                else if (candidate.startsWith(wanted))
                    score = 3;
                else if (wanted.startsWith(candidate))
                    score = 2;
                else if (candidate.includes(wanted) || wanted.includes(candidate))
                    score = 1;
                else if (words.length >= 2 &&
                    candidate.startsWith(words.slice(0, 2).join(" ")))
                    score = 1;
                if (score > bestScore) {
                    bestScore = score;
                    best = item;
                }
            }
            if (best)
                break;
        }
        if (!best) {
            return jsonError(404, `Nimbus has no match for "${keyword}"`);
        }
        const subjectId = best.subjectId || "";
        const detailPath = best.detailPath || "";
        if (!subjectId || !detailPath) {
            return jsonError(502, "Nimbus returned an incomplete subject");
        }
        const se = isMovie ? 0 : season;
        const ep = isMovie ? 0 : episode;
        const playUrl = `${NIMBUS_API}/wefeed-h5api-bff/subject/play` +
            `?subjectId=${encodeURIComponent(subjectId)}&se=${se}&ep=${ep}` +
            `&detailPath=${encodeURIComponent(detailPath)}&streamSignType=0`;
        const play = await getJSONWithRetry(playUrl, {
            ...baseHeaders,
            Referer: `${NIMBUS_SITE}/detail/${detailPath}`,
            Authorization: `Bearer ${token}`,
        });
        if (!play || play.code !== 0) {
            return jsonError(502, `Nimbus play failed: ${play?.message || "unknown"}`);
        }
        const streams = play.data?.streams || [];
        const qualities = [];
        const seen = new Set();
        for (const entry of streams) {
            if (!entry || entry.vipLocked)
                continue;
            const url = entry.url || "";
            if (!url)
                continue;
            const height = parseInt(String(entry.resolutions || ""), 10) || 0;
            if (height > 0 && seen.has(height))
                continue;
            if (height > 0)
                seen.add(height);
            qualities.push({
                label: height > 0 ? `${height}p` : "Auto",
                height,
                codec: entry.codecName || "h264",
                url,
            });
        }
        if (qualities.length === 0) {
            return jsonError(502, "Nimbus returned no playable MP4 streams");
        }
        qualities.sort((a, b) => b.height - a.height);
        const subtitles = [];
        try {
            const downloadUrl = `${NIMBUS_API}/wefeed-h5api-bff/subject/download` +
                `?subjectId=${encodeURIComponent(subjectId)}&se=${se}&ep=${ep}` +
                `&detailPath=${encodeURIComponent(detailPath)}`;
            const download = await getJSONWithRetry(downloadUrl, {
                ...baseHeaders,
                Referer: `${NIMBUS_SITE}/detail/${detailPath}`,
                Authorization: `Bearer ${token}`,
            });
            const captions = download?.data?.captions || [];
            for (const entry of captions) {
                const url = entry?.url || "";
                if (!url)
                    continue;
                subtitles.push({
                    language: entry.lanName || entry.lan || "Subtitle",
                    url: relayUrl(origin, url, env),
                });
            }
        }
        catch {
            // Subtitles are optional.
        }
        const chosen = pickDefaultQuality(qualities) || qualities[0];
        return new Response(JSON.stringify({
            url: relayUrl(origin, chosen.url, env),
            source: "Nimbus",
            type: mediaKind(chosen.url),
            qualities: qualities.map((quality) => ({
                label: quality.label,
                height: quality.height,
                codec: quality.codec,
                url: relayUrl(origin, quality.url, env),
            })),
            subtitles,
        }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
    }
    catch (error) {
        return jsonError(502, error.message || "Nimbus failed");
    }
}
