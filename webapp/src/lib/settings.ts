import { notifySettingsChanged } from "./syncHooks";

export interface WebSettings {
  preferredServer: string;
  subtitleLanguage: string;
}

const SETTINGS_KEY = "maxstream_settings_v1";

export const DEFAULT_SETTINGS: WebSettings = {
  preferredServer: "",
  subtitleLanguage: "",
};

export function getSettings(): WebSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<WebSettings>;
    return {
      preferredServer:
        typeof parsed.preferredServer === "string" ? parsed.preferredServer : "",
      subtitleLanguage:
        typeof parsed.subtitleLanguage === "string"
          ? parsed.subtitleLanguage
          : "",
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
