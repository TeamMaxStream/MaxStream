const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const ALLOWED: Record<string, { profile: string; pathPrefixes: string[] }> = {
  "vixsrc.to": { profile: "vixsrc", pathPrefixes: ["/"] },
  "h5-api.aoneroom.com": { profile: "nimbus", pathPrefixes: ["/wefeed-h5api-bff/"] },
  "api3.aoneroom.com": { profile: "moviebox", pathPrefixes: ["/wefeed-mobile-bff/"] },
  "api4.aoneroom.com": { profile: "moviebox", pathPrefixes: ["/wefeed-mobile-bff/"] },
  "api4sg.aoneroom.com": { profile: "moviebox", pathPrefixes: ["/wefeed-mobile-bff/"] },
  "api5.aoneroom.com": { profile: "moviebox", pathPrefixes: ["/wefeed-mobile-bff/"] },
  "api6.aoneroom.com": { profile: "moviebox", pathPrefixes: ["/wefeed-mobile-bff/"] },
  "api.inmoviebox.com": { profile: "moviebox", pathPrefixes: ["/wefeed-mobile-bff/"] },
  "vidsrc.buzz": { profile: "vidsrc", pathPrefixes: ["/embed/"] },
  "videm.buzz": { profile: "vidsrc", pathPrefixes: ["/embed/"] },
};

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Range, If-Range, X-Client-Token, X-Client-Info, X-Request-Lang, Authorization, Referer",
  "Access-Control-Expose-Headers":
    "Content-Length, Content-Range, Accept-Ranges, ETag, Last-Modified, x-user",
};

function jsonError(res: any, status: number, error: string) {
  res.statusCode = status;
  for (const [name, value] of Object.entries(CORS)) res.setHeader(name, value);
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ error }));
}

export default async function handler(req: any, res: any) {
  for (const [name, value] of Object.entries(CORS)) res.setHeader(name, value);
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (!["GET", "HEAD", "POST"].includes(req.method)) {
    return jsonError(res, 405, "Method not allowed");
  }

  const { searchParams } = new URL(req.url, "https://relay.local");
  const raw = searchParams.get("url");
  if (!raw) return jsonError(res, 400, "url required");

  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return jsonError(res, 400, "Invalid url");
  }
  const host = target.hostname.toLowerCase();
  const rule = ALLOWED[host];
  if (target.protocol !== "https:" || !rule) {
    return jsonError(res, 403, "Host not allowed");
  }
  if (!rule.pathPrefixes.some((prefix) => target.pathname.startsWith(prefix))) {
    return jsonError(res, 403, "Path not allowed");
  }
  target.hash = "";

  const headers: Record<string, string> = {
    "User-Agent": USER_AGENT,
    Accept: "*/*",
  };

  if (rule.profile === "vixsrc") {
    headers.Referer = "https://vixsrc.to/";
    headers.Origin = "https://vixsrc.to";
    headers.Accept = "application/json, text/javascript, */*; q=0.01";
    headers["Accept-Language"] = "en-US,en;q=0.9";
    headers["sec-ch-ua"] = '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"';
    headers["sec-ch-ua-mobile"] = "?0";
    headers["sec-ch-ua-platform"] = '"Windows"';
    headers["sec-fetch-dest"] = "empty";
    headers["sec-fetch-mode"] = "cors";
    headers["sec-fetch-site"] = "same-origin";
  } else if (rule.profile === "nimbus") {
    const incomingRef = req.headers["referer"];
    headers.Referer = incomingRef
      ? Array.isArray(incomingRef)
        ? incomingRef[0]
        : incomingRef
      : "https://moviebox01.com/";
    headers.Accept = "application/json";
    for (const name of [
      "authorization",
      "content-type",
      "x-client-token",
      "x-client-info",
      "x-request-lang",
      "x-client-status",
      "x-tr-signature",
      "x-play-mode",
    ]) {
      const value = req.headers[name];
      if (value) headers[name] = Array.isArray(value) ? value[0] : value;
    }
  } else if (rule.profile === "moviebox") {
    const incomingUA = req.headers["user-agent"];
    if (incomingUA) headers["User-Agent"] = Array.isArray(incomingUA) ? incomingUA[0] : incomingUA;
    headers.Accept = "application/json";
    headers["Accept-Language"] = "en-US,en;q=0.9";
    for (const name of [
      "authorization",
      "content-type",
      "x-client-token",
      "x-client-info",
      "x-request-lang",
      "x-client-status",
      "x-tr-signature",
      "x-play-mode",
    ]) {
      const value = req.headers[name];
      if (value) headers[name] = Array.isArray(value) ? value[0] : value;
    }
  } else if (rule.profile === "vidsrc") {
    headers.Referer = "https://www.2embed.cc/";
    headers.Origin = "https://www.2embed.cc";
    headers.Accept = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
  }

  const range = req.headers["range"];
  if (range) headers.Range = Array.isArray(range) ? range[0] : range;
  const ifRange = req.headers["if-range"];
  if (ifRange) headers["If-Range"] = Array.isArray(ifRange) ? ifRange[0] : ifRange;

  let body: string | undefined;
  if (req.method === "POST") {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    body = Buffer.concat(chunks).toString("utf8");
  }

  let upstream: Response;
  try {
    upstream = await fetch(target.toString(), {
      method: req.method,
      headers,
      body,
      redirect: "follow",
    });
  } catch (error) {
    return jsonError(res, 502, `Upstream fetch failed: ${(error as Error).message}`);
  }

  res.statusCode = upstream.status;
  for (const name of [
    "content-type",
    "content-length",
    "content-range",
    "accept-ranges",
    "etag",
    "last-modified",
    "location",
    "x-user",
  ]) {
    const value = upstream.headers.get(name);
    if (value) res.setHeader(name, value);
  }
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  const buffer = Buffer.from(await upstream.arrayBuffer());
  res.end(buffer);
}
