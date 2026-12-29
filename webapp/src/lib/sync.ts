import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import {
  get,
  onValue,
  ref,
  remove,
  set,
} from "firebase/database";
import type { MediaType, WatchlistItem, WatchProgress } from "../types";
import { auth, rtdb } from "./firebase";
import { recordWebActivity } from "./analytics";
import {
  getAllProgress,
  getWatchlist,
  progressKey,
  replaceProgressLocal,
  replaceWatchlistLocal,
} from "./storage";
import {
  getSettings,
  setSettingsLocal,
  type WebSettings,
} from "./settings";
import { registerStorageHooks } from "./syncHooks";

export interface SyncProfile {
  id: string;
  name: string;
  createdAt: string;
  isKids: boolean;
}

export interface SyncUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
}

export interface SyncState {
  ready: boolean;
  user: SyncUser | null;
  profiles: SyncProfile[];
  profileId: string | null;
  syncing: boolean;
  lastSyncedAt: number | null;
  error: string;
}

let state: SyncState = {
  ready: false,
  user: null,
  profiles: [],
  profileId: null,
  syncing: false,
  lastSyncedAt: null,
  error: "",
};

const listeners = new Set<() => void>();

function setState(patch: Partial<SyncState>): void {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

export function getSyncState(): SyncState {
  return state;
}

export function subscribeSync(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const profileCacheKey = (uid: string) => `maxstream_sync_profile_${uid}`;
const watchlistPath = (uid: string, profileId: string) =>
  `users/${uid}/profiles/${profileId}/watchlist`;
const historyPath = (uid: string, profileId: string) =>
  `users/${uid}/profiles/${profileId}/watch_history`;
const settingsPath = (uid: string) =>
  `users/${uid}/user_preferences/web_settings`;

let sessionToken = 0;
let activeUid = "";
let activeProfileId = "";
let unsubscribers: Array<() => void> = [];
let applyingRemote = false;

function stopListeners(): void {
  unsubscribers.forEach((unsubscribe) => unsubscribe());
  unsubscribers = [];
}

function watchlistCloudKey(tmdbId: string, mediaType: MediaType): string {
  return `${tmdbId}_${mediaType}`;
}

function historyCloudKey(progress: WatchProgress): string {
  return progress.mediaType === "movie"
    ? `movie_${progress.tmdbId}`
    : `tv_${progress.tmdbId}_${progress.season}_${progress.episode}`;
}

function toCloudWatchlist(item: WatchlistItem): Record<string, unknown> {
  return {
    id: item.tmdbId,
    title: item.title,
    description: "",
    thumbnail: item.poster || "",
    backdrop: item.backdrop || "",
    videoUrl: "",
    trailerUrl: "",
    genres: "",
    year: item.year || "",
    rating: item.rating ?? 0,
    mediaType: item.mediaType,
    country: "",
    updatedAt: item.addedAt || Date.now(),
  };
}

function fromCloudWatchlist(value: Record<string, any>): WatchlistItem | null {
  const tmdbId = String(value?.id ?? value?.tmdbId ?? "").trim();
  if (!tmdbId || tmdbId === "0") return null;
  const mediaType: MediaType = value?.mediaType === "tv" ? "tv" : "movie";
  const rating = Number(value?.rating);
  return {
    tmdbId,
    mediaType,
    title: String(value?.title || value?.name || "Untitled"),
    poster: value?.thumbnail || value?.poster || undefined,
    backdrop: value?.backdrop || undefined,
    year: value?.year ? String(value.year) : undefined,
    rating: Number.isFinite(rating) && rating > 0 ? rating : undefined,
    addedAt: Number(value?.updatedAt) || Date.now(),
  };
}

function toCloudHistory(progress: WatchProgress): Record<string, unknown> {
  const isMovie = progress.mediaType === "movie";
  const position = Math.max(0, Math.round(progress.position || 0));
  const duration = Math.max(0, Math.round(progress.duration || 0));
  const percentage =
    duration > 0
      ? Math.min(100, Math.max(0, (position / duration) * 100))
      : 0;
  const payload: Record<string, unknown> = {
    tmdbId: progress.tmdbId,
    title: isMovie
      ? progress.title
      : progress.episodeTitle || progress.title || "Episode",
    isMovie,
    season: isMovie ? 1 : Math.max(1, progress.season || 1),
    episode: isMovie ? 1 : Math.max(1, progress.episode || 1),
    posterUrl: progress.poster || "",
    position,
    duration,
    watchPercentage: percentage,
    isWatched: percentage >= 90,
    genreIds: [],
    timestamp: progress.updatedAt || Date.now(),
  };
  if (!isMovie) {
    payload.seriesTitle = progress.title;
    if (progress.episodeTitle) payload.episodeName = progress.episodeTitle;
  }
  return payload;
}

function fromCloudHistory(value: Record<string, any>): WatchProgress | null {
  const tmdbId = String(value?.tmdbId ?? value?.itemId ?? "").trim();
  if (!tmdbId || tmdbId === "0") return null;
  const isMovie =
    value?.isMovie === true ||
    (value?.isMovie !== false && value?.mediaType !== "tv");
  const mediaType: MediaType = isMovie ? "movie" : "tv";
  const season = isMovie
    ? 0
    : Math.max(1, Number(value?.season) || 1);
  const episode = isMovie
    ? 0
    : Math.max(1, Number(value?.episode) || 1);
  const position = Number(
    value?.position ?? (Number(value?.positionMs) || 0) / 1000,
  );
  const duration = Number(
    value?.duration ?? (Number(value?.lengthMs) || 0) / 1000,
  );
  const timestamp =
    Number(value?.timestamp) || Number(value?.updatedAt) || Date.now();
  const poster = String(
    value?.posterUrl || value?.thumbnail || value?.posterPath || "",
  );
  const title = isMovie
    ? String(value?.title || "Untitled")
    : String(value?.seriesTitle || value?.title || "Untitled");
  const episodeTitle = isMovie
    ? undefined
    : value?.episodeName
      ? String(value.episodeName)
      : value?.title
        ? String(value.title)
        : undefined;
  return {
    key: progressKey(tmdbId, mediaType, season, episode),
    tmdbId,
    mediaType,
    title,
    poster: poster || undefined,
    backdrop: undefined,
    season,
    episode,
    episodeTitle,
    position: Number.isFinite(position) ? Math.max(0, position) : 0,
    duration: Number.isFinite(duration) ? Math.max(0, duration) : 0,
    updatedAt: timestamp,
  };
}

function parseProgressKey(key: string): {
  tmdbId: string;
  mediaType: MediaType;
  season: number;
  episode: number;
} | null {
  const parts = key.split(":");
  if (parts[0] === "movie" && parts[1]) {
    return { tmdbId: parts[1], mediaType: "movie", season: 0, episode: 0 };
  }
  if (parts[0] === "tv" && parts[1]) {
    return {
      tmdbId: parts[1],
      mediaType: "tv",
      season: Math.max(1, Number(parts[2]) || 1),
      episode: Math.max(1, Number(parts[3]) || 1),
    };
  }
  return null;
}

function cloudTimestamp(): number {
  return Date.now();
}

function pushWithRetry(
  path: string,
  value: unknown,
  label: string,
  attempts = 2,
): void {
  const tryPush = (remaining: number) => {
    set(ref(rtdb, path), value).catch((error) => {
      console.warn(`Sync: ${label} push failed`, error);
      if (remaining > 1) {
        window.setTimeout(() => tryPush(remaining - 1), 1000);
      }
    });
  };
  tryPush(attempts);
}

function pushWatchlistItem(item: WatchlistItem): void {
  if (!activeUid || !activeProfileId) return;
  const path = `${watchlistPath(activeUid, activeProfileId)}/${watchlistCloudKey(item.tmdbId, item.mediaType)}`;
  pushWithRetry(path, toCloudWatchlist(item), "watchlist");
}

function removeWatchlistItem(tmdbId: string, mediaType: MediaType): void {
  if (!activeUid || !activeProfileId) return;
  const path = `${watchlistPath(activeUid, activeProfileId)}/${watchlistCloudKey(tmdbId, mediaType)}`;
  remove(ref(rtdb, path)).catch((error) => {
    console.warn("Sync: watchlist delete failed", error);
  });
}

function pushProgress(progress: WatchProgress): void {
  if (!activeUid || !activeProfileId) return;
  const path = `${historyPath(activeUid, activeProfileId)}/${historyCloudKey(progress)}`;
  const payload = toCloudHistory(progress);
  payload.timestamp = progress.updatedAt || cloudTimestamp();
  pushWithRetry(path, payload, "progress");
}

function removeProgressCloud(progress: WatchProgress | undefined, key: string) {
  if (!activeUid || !activeProfileId) return;
  const target =
    progress ||
    (() => {
      const parsed = parseProgressKey(key);
      if (!parsed) return undefined;
      return {
        key,
        tmdbId: parsed.tmdbId,
        mediaType: parsed.mediaType,
        season: parsed.season,
        episode: parsed.episode,
      } as WatchProgress;
    })();
  if (!target) return;
  const path = `${historyPath(activeUid, activeProfileId)}/${historyCloudKey(target)}`;
  remove(ref(rtdb, path)).catch((error) => {
    console.warn("Sync: progress delete failed", error);
  });
}

function pushSettings(settings: WebSettings): void {
  if (!activeUid) return;
  pushWithRetry(
    settingsPath(activeUid),
    {
      preferredServer: settings.preferredServer || "",
      preferredQuality: settings.preferredQuality || "",
      subtitleLanguage: settings.subtitleLanguage || "",
      subtitleSize: settings.subtitleSize || "normal",
      updatedAt: Date.now(),
    },
    "settings",
  );
}

function parseCloudSettings(value: Record<string, any> | null): WebSettings {
  const size = value?.subtitleSize;
  return {
    preferredServer:
      typeof value?.preferredServer === "string" ? value.preferredServer : "",
    preferredQuality:
      typeof value?.preferredQuality === "string" ? value.preferredQuality : "",
    subtitleLanguage:
      typeof value?.subtitleLanguage === "string"
        ? value.subtitleLanguage
        : "",
    subtitleSize:
      size === "small" || size === "large" || size === "xlarge" || size === "normal"
        ? size
        : "normal",
  };
}

registerStorageHooks({
  onWatchlistChanged(change) {
    if (applyingRemote || !activeUid || !activeProfileId) return;
    if (change.type === "add") {
      pushWatchlistItem(change.item);
    } else if (change.type === "remove") {
      removeWatchlistItem(change.tmdbId, change.mediaType);
    } else if (change.type === "clear") {
      remove(ref(rtdb, watchlistPath(activeUid, activeProfileId))).catch(
        (error) => console.warn("Sync: watchlist clear failed", error),
      );
    }
  },
  onProgressChanged(change) {
    if (applyingRemote || !activeUid || !activeProfileId) return;
    if (change.type === "save") {
      pushProgress(change.progress);
    } else if (change.type === "remove") {
      removeProgressCloud(change.progress, "");
    } else if (change.type === "clear") {
      remove(ref(rtdb, historyPath(activeUid, activeProfileId))).catch(
        (error) => console.warn("Sync: history clear failed", error),
      );
    }
  },
  onSettingsChanged(settings) {
    if (applyingRemote || !activeUid) return;
    pushSettings(settings);
  },
});

async function ensureProfile(
  user: User,
): Promise<{ profiles: SyncProfile[]; profileId: string }> {
  const profilesRef = ref(rtdb, `users/${user.uid}/profiles`);
  const snapshot = await get(profilesRef);
  const raw = (snapshot.val() as Record<string, any> | null) || {};
  let profiles: SyncProfile[] = Object.entries(raw)
    .map(([key, value]) => ({
      id: String(value?.id || key),
      name: String(value?.name || "Profile"),
      createdAt: String(value?.createdAt || ""),
      isKids: Boolean(value?.isKids),
    }))
    .filter((profile) => profile.id.length > 0);
  profiles.sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  if (profiles.length === 0) {
    const id = `p_${Date.now()}_${String(
      Math.floor(Math.random() * 100000),
    ).padStart(5, "0")}`;
    const name = user.displayName || "Profile 1";
    await set(ref(rtdb, `users/${user.uid}/profiles/${id}`), {
      id,
      name,
      avatar: { colorIndex: 0, iconCodePoint: 0xe4ff },
      isKids: false,
      createdAt: new Date().toISOString(),
    });
    profiles = [
      { id, name, createdAt: new Date().toISOString(), isKids: false },
    ];
  }

  const saved = localStorage.getItem(profileCacheKey(user.uid));
  const selected =
    profiles.find((profile) => profile.id === saved) || profiles[0];
  localStorage.setItem(profileCacheKey(user.uid), selected.id);
  return { profiles, profileId: selected.id };
}

async function mergeInitial(
  token: number,
  uid: string,
  profileId: string,
  mergeLocal: boolean,
) {
  const wPath = watchlistPath(uid, profileId);
  const hPath = historyPath(uid, profileId);
  const sPath = settingsPath(uid);
  const [watchlistSnap, historySnap, settingsSnap] = await Promise.all([
    get(ref(rtdb, wPath)),
    get(ref(rtdb, hPath)),
    get(ref(rtdb, sPath)),
  ]);
  if (token !== sessionToken) return;

  const cloudWatchlistRaw =
    (watchlistSnap.val() as Record<string, any> | null) || {};
  const cloudWatchlist = new Map<string, WatchlistItem>();
  for (const value of Object.values(cloudWatchlistRaw)) {
    if (!value || typeof value !== "object") continue;
    const item = fromCloudWatchlist(value as Record<string, any>);
    if (item) {
      cloudWatchlist.set(watchlistCloudKey(item.tmdbId, item.mediaType), item);
    }
  }
  const localWatchlist = mergeLocal ? getWatchlist() : [];
  const mergedWatchlist = new Map(cloudWatchlist);
  const pushWatchlist: WatchlistItem[] = [];
  for (const item of localWatchlist) {
    const key = watchlistCloudKey(item.tmdbId, item.mediaType);
    const cloudItem = cloudWatchlist.get(key);
    if (!cloudItem || item.addedAt > cloudItem.addedAt) {
      mergedWatchlist.set(key, item);
      pushWatchlist.push(item);
    }
  }
  applyingRemote = true;
  replaceWatchlistLocal([...mergedWatchlist.values()]);
  applyingRemote = false;

  const cloudHistoryRaw =
    (historySnap.val() as Record<string, any> | null) || {};
  const cloudHistory = new Map<string, WatchProgress>();
  for (const value of Object.values(cloudHistoryRaw)) {
    if (!value || typeof value !== "object") continue;
    const progress = fromCloudHistory(value as Record<string, any>);
    if (progress) cloudHistory.set(historyCloudKey(progress), progress);
  }
  const localHistory = mergeLocal ? getAllProgress() : [];
  const mergedHistory = new Map(cloudHistory);
  const pushHistory: WatchProgress[] = [];
  for (const progress of localHistory) {
    const key = historyCloudKey(progress);
    const cloudProgress = cloudHistory.get(key);
    if (!cloudProgress || progress.updatedAt > cloudProgress.updatedAt) {
      mergedHistory.set(key, progress);
      pushHistory.push(progress);
    }
  }
  applyingRemote = true;
  replaceProgressLocal([...mergedHistory.values()]);
  applyingRemote = false;

  if (token !== sessionToken) return;

  const cloudSettings = settingsSnap.exists()
    ? parseCloudSettings(settingsSnap.val() as Record<string, any>)
    : null;
  if (cloudSettings) {
    applyingRemote = true;
    setSettingsLocal(cloudSettings);
    applyingRemote = false;
  } else {
    pushSettings(getSettings());
  }

  await Promise.all([
    ...pushWatchlist.map((item) =>
      set(
        ref(
          rtdb,
          `${wPath}/${watchlistCloudKey(item.tmdbId, item.mediaType)}`,
        ),
        toCloudWatchlist(item),
      ),
    ),
    ...pushHistory.map((progress) =>
      set(
        ref(rtdb, `${hPath}/${historyCloudKey(progress)}`),
        {
          ...toCloudHistory(progress),
          timestamp: progress.updatedAt || cloudTimestamp(),
        },
      ),
    ),
  ]);
}

function attachListeners(token: number, uid: string, profileId: string) {
  if (token !== sessionToken) return;
  const wPath = watchlistPath(uid, profileId);
  const hPath = historyPath(uid, profileId);
  const sPath = settingsPath(uid);

  const watchlistUnsub = onValue(ref(rtdb, wPath), (snapshot) => {
    if (token !== sessionToken) return;
    const raw = (snapshot.val() as Record<string, any> | null) || {};
    const items: WatchlistItem[] = [];
    for (const value of Object.values(raw)) {
      if (!value || typeof value !== "object") continue;
      const item = fromCloudWatchlist(value as Record<string, any>);
      if (item) items.push(item);
    }
    applyingRemote = true;
    replaceWatchlistLocal(items);
    applyingRemote = false;
    setState({ lastSyncedAt: Date.now() });
  });
  unsubscribers.push(watchlistUnsub);

  const historyUnsub = onValue(
    ref(rtdb, hPath),
    (snapshot) => {
      if (token !== sessionToken) return;
      const raw = (snapshot.val() as Record<string, any> | null) || {};
      const items: WatchProgress[] = [];
      for (const value of Object.values(raw)) {
        if (!value || typeof value !== "object") continue;
        const progress = fromCloudHistory(value as Record<string, any>);
        if (progress) items.push(progress);
      }
      applyingRemote = true;
      replaceProgressLocal(items);
      applyingRemote = false;
      setState({ lastSyncedAt: Date.now() });
    },
    (error) => {
      if (token === sessionToken) {
        setState({ error: `History sync failed: ${error.message}` });
      }
    },
  );
  unsubscribers.push(historyUnsub);

  const settingsUnsub = onValue(
    ref(rtdb, sPath),
    (snapshot) => {
      if (token !== sessionToken) return;
      if (!snapshot.exists()) return;
      const value = parseCloudSettings(
        snapshot.val() as Record<string, any> | null,
      );
      applyingRemote = true;
      setSettingsLocal(value);
      applyingRemote = false;
      setState({ lastSyncedAt: Date.now() });
    },
    () => {
      // Settings sync is best-effort.
    },
  );
  unsubscribers.push(settingsUnsub);
}

async function startProfileSync(
  user: User,
  profiles: SyncProfile[],
  profileId: string,
  mergeLocal = true,
) {
  stopListeners();
  const token = ++sessionToken;
  activeUid = user.uid;
  activeProfileId = profileId;
  setState({
    profiles,
    profileId,
    syncing: true,
    error: "",
  });
  try {
    await mergeInitial(token, user.uid, profileId, mergeLocal);
    if (token !== sessionToken) return;
    attachListeners(token, user.uid, profileId);
    setState({ syncing: false, lastSyncedAt: Date.now() });
  } catch (error) {
    if (token !== sessionToken) return;
    setState({
      syncing: false,
      error:
        (error as Error).message || "Could not sync with your account.",
    });
  }
}

let authUser: User | null = null;

onAuthStateChanged(auth, async (user) => {
  const token = ++sessionToken;
  stopListeners();
  activeUid = "";
  activeProfileId = "";
  authUser = user;
  if (!user) {
    setState({
      ready: true,
      user: null,
      profiles: [],
      profileId: null,
      syncing: false,
      lastSyncedAt: null,
      error: "",
    });
    return;
  }
  setState({
    ready: true,
    user: {
      uid: user.uid,
      email: user.email || "",
      displayName: user.displayName || "",
      photoURL: user.photoURL || "",
    },
    profiles: [],
    profileId: null,
    syncing: true,
    error: "",
  });
  void recordWebActivity(user.uid, user.email || "");
  try {
    const { profiles, profileId } = await ensureProfile(user);
    if (token !== sessionToken) return;
    await startProfileSync(user, profiles, profileId, true);
  } catch (error) {
    if (token !== sessionToken) return;
    setState({
      syncing: false,
      error:
        (error as Error).message || "Could not load your account data.",
    });
  }
});

export async function selectSyncProfile(profileId: string): Promise<void> {
  if (!authUser || !state.user) return;
  if (!state.profiles.some((profile) => profile.id === profileId)) return;
  localStorage.setItem(profileCacheKey(state.user.uid), profileId);
  await startProfileSync(authUser, state.profiles, profileId, false);
}

export async function createSyncProfile(
  name: string,
  isKids = false,
): Promise<SyncProfile | null> {
  if (!authUser || !state.user) return null;
  if (state.profiles.length >= 5) return null;
  const trimmed = name.trim() || `Profile ${state.profiles.length + 1}`;
  const id = `p_${Date.now()}_${Math.floor(Math.random() * 100000)
    .toString()
    .padStart(5, "0")}`;
  const profile: SyncProfile = {
    id,
    name: trimmed,
    createdAt: new Date().toISOString(),
    isKids,
  };
  await set(ref(rtdb, `users/${state.user.uid}/profiles/${id}`), {
    id,
    name: trimmed,
    avatar: { colorIndex: 0, iconCodePoint: 0xe4ff },
    isKids,
    createdAt: profile.createdAt,
  });
  const profiles = [...state.profiles, profile].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  setState({ profiles });
  await selectSyncProfile(id);
  return profile;
}

export async function renameSyncProfile(
  profileId: string,
  name: string,
): Promise<void> {
  if (!authUser || !state.user) return;
  const trimmed = name.trim();
  if (!trimmed) return;
  const profile = state.profiles.find((item) => item.id === profileId);
  if (!profile) return;
  await set(ref(rtdb, `users/${state.user.uid}/profiles/${profileId}/name`), trimmed);
  setState({
    profiles: state.profiles.map((item) =>
      item.id === profileId ? { ...item, name: trimmed } : item,
    ),
  });
}

export function friendlyAuthError(error: unknown): string {
  const code = (error as { code?: string })?.code || "";
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Wrong email or password.";
    case "auth/invalid-email":
      return "Enter a valid email address.";
    case "auth/email-already-in-use":
      return "This email already has an account. Sign in instead.";
    case "auth/weak-password":
      return "Password must have at least 6 characters.";
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "Google sign-in was cancelled.";
    case "auth/popup-blocked":
      return "The browser blocked the Google sign-in window. Allow pop-ups and try again.";
    case "auth/operation-not-allowed":
      return "This sign-in method is not enabled for the app.";
    case "auth/unauthorized-domain":
      return "This website domain is not allowed for Google sign-in yet. Use email sign-in or add the domain in Firebase Auth settings.";
    case "auth/network-request-failed":
      return "Network error. Check your connection and try again.";
    default:
      return (error as Error)?.message || "Sign-in failed. Try again.";
  }
}

export async function signInEmail(
  email: string,
  password: string,
): Promise<void> {
  try {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  } catch (error) {
    throw new Error(friendlyAuthError(error));
  }
}

export async function signUpEmail(
  email: string,
  password: string,
): Promise<void> {
  try {
    await createUserWithEmailAndPassword(auth, email.trim(), password);
  } catch (error) {
    throw new Error(friendlyAuthError(error));
  }
}

export async function signInGoogle(): Promise<void> {
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    await signInWithPopup(auth, provider);
  } catch (error) {
    throw new Error(friendlyAuthError(error));
  }
}

export async function signOutNow(): Promise<void> {
  try {
    await signOut(auth);
  } catch (error) {
    throw new Error(friendlyAuthError(error));
  }
}

