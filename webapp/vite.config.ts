import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The Vercel project already stores TMDB_API_KEY. Also accept VITE_TMDB_API_KEY
// for local development.
const tmdbApiKey =
  process.env.TMDB_API_KEY || process.env.VITE_TMDB_API_KEY || "";

export default defineConfig({
  plugins: [react()],
  define: {
    __TMDB_API_KEY__: JSON.stringify(tmdbApiKey),
  },
  server: {
    port: 5173,
  },
});
