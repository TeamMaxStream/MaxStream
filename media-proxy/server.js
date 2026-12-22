"use strict";

const http = require("http");
const https = require("https");
const { URL } = require("url");

const PORT = parseInt(process.env.PORT || "8080", 10);

const ALLOWED_HOST_SUFFIX = "hakunaymatata.com";
const ALLOWED_HOSTS = new Set(["net79.cc", "net78.cc", "netmirror.movie"]);

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Range, If-Range",
  "Access-Control-Expose-Headers":
    "Content-Length, Content-Range, Accept-Ranges, ETag, Last-Modified",
};

function isAllowedHost(hostname) {
  const host = String(hostname || "").toLowerCase();
  return (
    host === ALLOWED_HOST_SUFFIX ||
    host.endsWith(`.${ALLOWED_HOST_SUFFIX}`) ||
    ALLOWED_HOSTS.has(host)
  );
}

function validateUpstream(target) {
  if (!(target instanceof URL)) target = new URL(target);
  if (target.protocol !== "https:") throw new Error("protocol not allowed");
  const host = target.hostname.toLowerCase().replace(/\.$/, "");
  if (!isAllowedHost(host)) throw new Error("host not allowed");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "127.0.0.1" ||
    host === "0.0.0.0"
  ) {
    throw new Error("private host");
  }
  target.hash = "";
  return target;
}

function jsonError(res, status, error) {
  const body = JSON.stringify({ error });
  res.writeHead(status, {
    ...CORS,
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function sanitizeName(raw) {
  return String(raw || "")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

function fetchUpstream(targetUrl, method, headers, redirectsLeft) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const lib = parsed.protocol === "https:" ? https : http;
    const req = lib.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === "https:" ? 443 : 80),
        path: parsed.pathname + parsed.search,
        method,
        headers,
      },
      (res) => {
        if (
          [301, 302, 303, 307, 308].includes(res.statusCode) &&
          res.headers.location &&
          redirectsLeft > 0
        ) {
          res.resume();
          let next;
          try {
            next = validateUpstream(new URL(res.headers.location, targetUrl));
          } catch (err) {
            reject(err);
            return;
          }
          resolve(fetchUpstream(next.href, method === "HEAD" ? "HEAD" : "GET", headers, redirectsLeft - 1));
          return;
        }
        resolve({ response: res, effectiveUrl: targetUrl });
      },
    );
    req.on("error", reject);
    req.end();
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, CORS);
    res.end();
    return;
  }

  let url;
  try {
    url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  } catch {
    jsonError(res, 400, "bad request");
    return;
  }

  if (url.pathname === "/" || url.pathname === "/health") {
    if (!url.searchParams.get("url")) {
      res.writeHead(200, { ...CORS, "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok", service: "maxstream-media-proxy" }));
      return;
    }
  }

  if (url.pathname === "/api/nimbus" || url.pathname === "/nimbus") {
    try {
      const nimbus = require("./nimbus.js");
      const handler = nimbus.default || nimbus;
      const fullUrl = `${req.headers["x-forwarded-proto"] || "http"}://${req.headers.host || "localhost"}${req.url}`;
      const request = new Request(fullUrl, {
        method: req.method,
        headers: req.headers,
      });
      const response = await handler(request, process.env);
      const body = await response.text();
      const headers = {};
      response.headers.forEach((value, key) => {
        headers[key] = value;
      });
      res.writeHead(response.status, headers);
      res.end(body);
    } catch (err) {
      jsonError(res, 502, `Nimbus failed: ${err.message}`);
    }
    return;
  }

  if (url.pathname !== "/api/media" && url.pathname !== "/media") {
    res.writeHead(404, { ...CORS, "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not found" }));
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    jsonError(res, 405, "Method not allowed");
    return;
  }

  const raw = url.searchParams.get("url");
  if (!raw) {
    jsonError(res, 400, "url required");
    return;
  }

  let target;
  try {
    target = validateUpstream(new URL(raw));
  } catch (err) {
    jsonError(res, 403, "Host not allowed");
    return;
  }

  const headers = {
    "User-Agent": USER_AGENT,
    Referer: "https://moviebox01.com/",
    Origin: "https://moviebox01.com",
    Accept: "*/*",
    "Accept-Language": "en-US,en;q=0.9",
  };
  if (req.headers.range) headers.Range = req.headers.range;
  if (req.headers["if-range"]) headers["If-Range"] = req.headers["if-range"];

  let upstream;
  try {
    upstream = await fetchUpstream(target.href, req.method, headers, 5);
  } catch (err) {
    jsonError(res, 502, `Upstream fetch failed: ${err.message}`);
    return;
  }

  const upRes = upstream.response;
  const status = upRes.statusCode || 502;
  if (status >= 400 && status !== 416) {
    let body = "";
    upRes.on("data", (chunk) => (body += chunk));
    upRes.on("end", () => jsonError(res, 502, `Upstream media error ${status}`));
    return;
  }

  const outHeaders = { ...CORS };
  for (const name of [
    "Content-Type",
    "Content-Length",
    "Content-Range",
    "Accept-Ranges",
    "ETag",
    "Last-Modified",
    "Content-Disposition",
  ]) {
    const value = upRes.headers[name.toLowerCase()];
    if (value) {
      // Node's http rejects header values with non-ASCII characters
      // (e.g. Arabic filenames in Content-Disposition). Sanitize them.
      if (name === "Content-Disposition") {
        const safe = String(value).replace(/[^ -~]/g, "_");
        if (safe.trim()) outHeaders[name] = safe;
      } else {
        outHeaders[name] = value;
      }
    }
  }

  const downloadName = sanitizeName(url.searchParams.get("name") || "");
  if (downloadName) {
    const ascii = downloadName
      .replace(/[^\x20-\x7e]/g, "_")
      .replace(/"/g, "'");
    outHeaders["Content-Disposition"] =
      `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(downloadName)}`;
  }
  outHeaders["Cache-Control"] = "private, max-age=300";

  res.writeHead(status, outHeaders);
  if (req.method === "HEAD") {
    res.end();
    upRes.resume();
    return;
  }
  upRes.pipe(res);
  upRes.on("error", () => {
    try {
      res.end();
    } catch {
      // ignore
    }
  });
});

server.listen(PORT, () => {
  console.log(`maxstream-media-proxy listening on port ${PORT}`);
});
