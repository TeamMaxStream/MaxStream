export const config = { runtime: "edge" };

const ALLOWED_HOST_SUFFIX = "hakunaymatata.com";
// NetMirror caption relay hosts (subtitles).
const ALLOWED_HOSTS = new Set(["net79.cc", "net78.cc", "netmirror.movie"]);
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Range, If-Range",
  "Access-Control-Expose-Headers":
    "Content-Length, Content-Range, Accept-Ranges, ETag, Last-Modified",
};

function jsonError(status: number, error: string) {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return jsonError(405, "Method not allowed");
  }

  const { searchParams } = new URL(request.url);
  const raw = searchParams.get("url");
  if (!raw) return jsonError(400, "url required");

  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return jsonError(400, "Invalid url");
  }
  const hostname = target.hostname.toLowerCase();
  if (
    target.protocol !== "https:" ||
    (hostname !== ALLOWED_HOST_SUFFIX &&
      !hostname.endsWith(`.${ALLOWED_HOST_SUFFIX}`) &&
      !ALLOWED_HOSTS.has(hostname))
  ) {
    return jsonError(403, "Host not allowed");
  }
  target.hash = "";

  const headers: Record<string, string> = {
    "User-Agent": USER_AGENT,
    Referer: "https://moviebox01.com/",
    Origin: "https://moviebox01.com",
    Accept: "*/*",
    "Accept-Language": "en-US,en;q=0.9",
  };
  const range = request.headers.get("range");
  if (range) headers.Range = range;
  const ifRange = request.headers.get("if-range");
  if (ifRange) headers["If-Range"] = ifRange;

  let upstream: Response;
  try {
    upstream = await fetch(target.toString(), {
      method: request.method,
      headers,
      redirect: "follow",
    });
  } catch (error) {
    return jsonError(502, `Upstream fetch failed: ${(error as Error).message}`);
  }

  if (!upstream.ok && upstream.status !== 206 && upstream.status !== 416) {
    return jsonError(502, `Upstream media error ${upstream.status}`);
  }

  const out = new Headers(corsHeaders);
  for (const name of [
    "Content-Type",
    "Content-Length",
    "Content-Range",
    "Accept-Ranges",
    "ETag",
    "Last-Modified",
    "Content-Disposition",
  ]) {
    const value = upstream.headers.get(name);
    if (value) out.set(name, value);
  }
  const downloadName = (searchParams.get("name") || "")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  if (downloadName) {
    const ascii = downloadName.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "'");
    out.set(
      "Content-Disposition",
      `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(downloadName)}`,
    );
  }
  out.set("Cache-Control", "private, max-age=300");

  return new Response(request.method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    headers: out,
  });
}
