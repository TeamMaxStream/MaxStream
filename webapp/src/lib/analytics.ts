import { ref, update } from "firebase/database";
import { rtdb } from "./firebase";

const GEO_URL = "https://maxstream-extractor.maxstream123.workers.dev/v1/geo";
const COUNTRY_KEY = "maxstream_analytics_country";

function dateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

async function getCountry(): Promise<string> {
  try {
    const cached = localStorage.getItem(COUNTRY_KEY);
    if (cached) return cached;
  } catch {
    // ignore storage failures
  }
  try {
    const res = await fetch(GEO_URL, { cache: "no-store" });
    if (!res.ok) return "";
    const data = (await res.json()) as { country?: string };
    const country = (data.country || "").trim();
    if (country) {
      try {
        localStorage.setItem(COUNTRY_KEY, country);
      } catch {
        // ignore
      }
    }
    return country;
  } catch {
    return "";
  }
}

let inFlightKey = "";

/**
 * Records today's activity for the signed-in account, once per day per
 * platform. Same RTDB schema as the phone, TV and desktop apps so one account
 * is counted once across all apps.
 */
export async function recordWebActivity(uid: string, email: string): Promise<void> {
  try {
    const date = dateKey();
    const key = `${uid}_web_${date}`;
    if (inFlightKey === key) return;
    try {
      if (localStorage.getItem("maxstream_analytics_last_web") === key) return;
    } catch {
      // ignore
    }
    inFlightKey = key;
    const country = await getCountry();
    await update(ref(rtdb, `analytics/activity/${date}/${uid}`), {
      email: email || "",
      country,
      lastSeen: Date.now(),
      "platforms/web": true,
    });
    try {
      localStorage.setItem("maxstream_analytics_last_web", key);
    } catch {
      // ignore
    }
  } catch (error) {
    inFlightKey = "";
    console.warn("Analytics: recordWebActivity failed", error);
  }
}
