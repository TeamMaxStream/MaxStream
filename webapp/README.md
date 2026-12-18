# MaxStream Web App

React + TypeScript + Vite web app for MaxStream.

## Features

- Home with hero banner, Continue Watching, and TMDB rows
- Search movies and series
- Series browse page
- Watchlist and continue watching saved on the device
- Title details with cast, trailer, seasons and episodes
- Player with server failover, quality choice, subtitles, progress saving, and next episode

## Local development

1. Copy `.env.example` to `.env` and add your TMDB key.
2. Run:

```bash
npm install
npm run dev
```

## Vercel

The root Vercel project should use `webapp` as its Root Directory.

- Build command: `npm run build`
- Output directory: `dist`
- Environment variable: `TMDB_API_KEY` (already used by the previous web app)

The player calls the Cloudflare worker at
`https://maxstream-extractor.maxstream123.workers.dev/api/extract`.
Deploy the worker in `cloudflare-worker/` for NetMirror failover and Nimbus to work.
