# MaxStream Media Proxy

Small Node.js service that relays media bytes from the allowed CDNs
(hakunaymatata.com, net79.cc, net78.cc, netmirror.movie) to the browser.
It runs outside Vercel so video traffic does not count against Vercel
Fast Origin Transfer.

## Run locally

    npm start
    # listens on PORT (default 8080)
    # test: curl "http://localhost:8080/api/media?url=https://..."

## Deploy

Deploy this folder to any Node host (Render, Railway, Fly.io, a VPS).
Set the port env var if the host requires a specific one (most set PORT).

## Point the web app at it

Set these env vars (client + server):

- Web app build (Vite): `VITE_MEDIA_PROXY_URL=https://<host>/api/media`
- Vercel server env (nimbus edge function): `MEDIA_PROXY_URL=https://<host>/api/media`
- Cloudflare Worker: set `MEDIA_RELAY=https://<host>/api/media` (wrangler secret/var)

If unset, everything falls back to the Vercel `/api/media` proxy.
