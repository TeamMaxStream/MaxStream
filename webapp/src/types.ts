export type MediaType = "movie" | "tv";

export interface MediaItem {
  id: number;
  media_type?: MediaType | "person";
  title?: string;
  name?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  genre_ids?: number[];
}

export interface Genre {
  id: number;
  name: string;
}

export interface SeasonSummary {
  id: number;
  name: string;
  season_number: number;
  episode_count: number;
  poster_path?: string | null;
  air_date?: string;
  overview?: string;
}

export interface Episode {
  id: number;
  name: string;
  episode_number: number;
  season_number: number;
  overview?: string;
  still_path?: string | null;
  air_date?: string;
  runtime?: number;
  vote_average?: number;
}

export interface CastMember {
  id: number;
  name: string;
  character?: string;
  profile_path?: string | null;
}

export interface VideoItem {
  key: string;
  site: string;
  type: string;
  name?: string;
}

export interface TitleDetails {
  id: number;
  mediaType: MediaType;
  title: string;
  tagline?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  releaseDate?: string;
  vote_average?: number;
  runtime?: number;
  status?: string;
  genres: Genre[];
  seasons?: SeasonSummary[];
  number_of_seasons?: number;
  number_of_episodes?: number;
  cast: CastMember[];
  trailerKey?: string;
  recommendations: MediaItem[];
  similar: MediaItem[];
}

export interface StreamQuality {
  label: string;
  url: string;
  height?: number;
  codec?: string;
  size?: number;
}

export interface StreamSubtitle {
  language: string;
  label?: string;
  url: string;
}

export interface StreamResult {
  url: string;
  source: string;
  type: string;
  qualities?: StreamQuality[];
  subtitles?: StreamSubtitle[];
}

export interface WatchlistItem {
  tmdbId: string;
  mediaType: MediaType;
  title: string;
  poster?: string;
  backdrop?: string;
  year?: string;
  rating?: number;
  addedAt: number;
}

export interface WatchProgress {
  key: string;
  tmdbId: string;
  mediaType: MediaType;
  title: string;
  poster?: string;
  backdrop?: string;
  season: number;
  episode: number;
  episodeTitle?: string;
  position: number;
  duration: number;
  updatedAt: number;
}
