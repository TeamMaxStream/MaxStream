import { notifySettingsChanged } from "./syncHooks";

export type SubtitleSize = "small" | "normal" | "large" | "xlarge";

export interface WebSettings {
  preferredServer: string;
  preferredQuality: string;
  subtitleLanguage: string;
  subtitleSize: SubtitleSize;
}

const SETTINGS_KEY = "maxstream_settings_v1";

export const DEFAULT_SETTINGS: WebSettings = {
  preferredServer: "",
  preferredQuality: "",
  subtitleLanguage: "",
  subtitleSize: "normal",
};

const SUBTITLE_SIZES: SubtitleSize[] = ["small", "normal", "large", "xlarge"];

export function subtitleSizePercent(size: SubtitleSize): number {
  switch (size) {
    case "small":
      return 80;
    case "large":
      return 130;
    case "xlarge":
      return 160;
    default:
      return 100;
  }
}

export function getSettings(): WebSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<WebSettings>;
    return {
      preferredServer:
        typeof parsed.preferredServer === "string" ? parsed.preferredServer : "",
      preferredQuality:
        typeof parsed.preferredQuality === "string" ? parsed.preferredQuality : "",
      subtitleLanguage:
        typeof parsed.subtitleLanguage === "string"
          ? parsed.subtitleLanguage
          : "",
      subtitleSize: SUBTITLE_SIZES.includes(parsed.subtitleSize as SubtitleSize)
        ? (parsed.subtitleSize as SubtitleSize)
        : "normal",
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** Writes local settings and optionally pushes them to the signed-in account. */
export function saveSettings(
  patch: Partial<WebSettings>,
  pushToCloud = true,
): WebSettings {
  const next = { ...getSettings(), ...patch };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // Storage may be blocked; settings still apply for this session.
  }
  window.dispatchEvent(new Event("maxstream-storage"));
  if (pushToCloud) notifySettingsChanged(next);
  return next;
}

export function setSettingsLocal(next: WebSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  window.dispatchEvent(new Event("maxstream-storage"));
}
