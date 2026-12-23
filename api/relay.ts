export const config = { runtime: "edge" };

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const ALLOWED = {
  "vixsrc.to": { profile: "vixsrc", pathPrefixes: ["/"] },
  "h5-api.aoneroom.com": { profile: "nimbus", pathPrefixes: ["/wefeed-h5api-bff/"] },
  "vidsrc.buzz": { profile: "vidsrc", pathPrefixes: ["/embed/"] },
  "videm.buzz": { profile: "vidsrc", pathPrefixes: ["/embed/"] },
} as const;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Range, If-Range, X-Client-Token, X-Client-Info, X-Request-Lang, Authorization, Referer",
  "Access-Control-Expose-Headers":
    "Content-Length, Content-Range, Accept-Ranges, ETag, Last-Modified, x-user",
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
  if (!["GET", "HEAD", "POST"].includes(request.method)) {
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
  const host = target.hostname.toLowerCase();
  const rule = (ALLOWED as Record<string, { profile: string; pathPrefixes: readonly string[] }>)[host];
  if (target.protocol !== "https:" || !rule) {
    return jsonError(403, "Host not allowed");
  }
  if (!rule.pathPrefixes.some((prefix) => target.pathname.startsWith(prefix))) {
    return jsonError(403, "Path not allowed");
  }
  target.hash = "";

  const headers: Record<string, string> = {
    "User-Agent": USER_AGENT,
    Accept: "*/*",
  };

  if (rule.profile === "vixsrc") {
    headers.Referer = "https://vixsrc.to/";
    headers.Origin = "https://vixsrc.to";
  } else if (rule.profile === "nimbus") {
    headers.Referer = request.headers.get("referer") || "https://moviebox01.com/";
    headers.Accept = "application/json";
    for (const name of [
      "authorization",
      "content-type",
      "x-client-token",
      "x-client-info",
      "x-request-lang",
      "x-client-status",
    ]) {
      const value = request.headers.get(name);
      if (value) headers[name === "authorization" ? "Authorization" : name] = value;
    }
  } else if (rule.profile === "vidsrc") {
    headers.Referer = "https://www.2embed.cc/";
    headers.Origin = "https://www.2embed.cc";
    headers.Accept = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
  }

  const range = request.headers.get("range");
  if (range) headers.Range = range;
  const ifRange = request.headers.get("if-range");
  if (ifRange) headers["If-Range"] = ifRange;

  let body: string | undefined;
  if (request.method === "POST") {
    body = await request.text();
  }

  let upstream: Response;
  try {
    upstream = await fetch(target.toString(), {
      method: request.method,
      headers,
      body,
      redirect: "follow",
    });
  } catch (error) {
    return jsonError(502, `Upstream fetch failed: ${(error as Error).message}`);
  }

  const out = new Headers(corsHeaders);
  for (const name of [
    "Content-Type",
    "Content-Length",
    "Content-Range",
    "Accept-Ranges",
    "ETag",
    "Last-Modified",
    "Location",
    "x-user",
  ]) {
    const value = upstream.headers.get(name);
    if (value) out.set(name, value);
  }
  out.set("Cache-Control", "no-store");
  return new Response(request.method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    headers: out,
  });
}
