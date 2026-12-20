import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { SERVERS } from "../lib/worker";
import {
  getSettings,
  saveSettings,
  type SubtitleSize,
  type WebSettings,
} from "../lib/settings";
import { subscribeStorage } from "../lib/storage";
import {
  canInstall,
  isIos,
  isStandalone,
  promptInstall,
  subscribeInstall,
} from "../lib/pwa";
import { SITE_URL, WEB_VERSION } from "../lib/version";
import {
  DownloadIcon,
  HistoryIcon,
  InfoIcon,
  ServerIcon,
  SettingsIcon,
} from "../components/AppIcon";

const SUBTITLE_LANGUAGES = [
  "English",
  "Spanish",
  "French",
  "German",
  "Portuguese",
  "Arabic",
  "Hindi",
  "Italian",
  "Japanese",
  "Korean",
  "Chinese",
  "Russian",
];

export default function SettingsPage() {
  const [settings, setSettings] = useState<WebSettings>(() => getSettings());
  const [installable, setInstallable] = useState(() => canInstall());
  const [standalone, setStandalone] = useState(() => isStandalone());
  const [installMessage, setInstallMessage] = useState("");

  useEffect(() => {
    const refresh = () => {
      setSettings(getSettings());
      setInstallable(canInstall());
      setStandalone(isStandalone());
    };
    const unsubscribeStorage = subscribeStorage(refresh);
    const unsubscribeInstall = subscribeInstall(refresh);
    return () => {
      unsubscribeStorage();
      unsubscribeInstall();
    };
  }, []);

  const update = (patch: Partial<WebSettings>) => {
    setSettings(saveSettings(patch));
  };

  const handleInstall = async () => {
    const result = await promptInstall();
    if (result === "unavailable") {
      setInstallMessage(
        "Use your browser menu and choose “Install app” or “Add to Home Screen”.",
      );
    } else if (result === "dismissed") {
      setInstallMessage("Install was dismissed. You can try again anytime.");
    } else {
      setInstallMessage("MaxStream is installed.");
    }
  };

  return (
    <div className="settings-page">
      <div className="page-heading">
        <h1>Settings</h1>
        <p>Changes save automatically and sync to your MaxStream account.</p>
      </div>

      <section className="settings-section">
        <h2>
          <SettingsIcon width={18} height={18} />
          Playback
        </h2>

        <label className="settings-row">
          <span>
            Preferred server
            <small>Used first when a title starts. Other servers are still tried.</small>
          </span>
          <select
            className="select"
            value={settings.preferredServer}
            onChange={(event) => update({ preferredServer: event.target.value })}
          >
            <option value="">Automatic</option>
            {SERVERS.map((server) => (
              <option key={server.id} value={server.id}>
                {server.label}
              </option>
            ))}
          </select>
        </label>

        <label className="settings-row">
          <span>
            Preferred quality
            <small>Picked when the stream offers this quality.</small>
          </span>
          <select
            className="select"
            value={settings.preferredQuality}
            onChange={(event) => update({ preferredQuality: event.target.value })}
          >
            <option value="">Auto (best)</option>
            <option value="1080p">1080p</option>
            <option value="720p">720p</option>
            <option value="480p">480p</option>
            <option value="360p">360p</option>
          </select>
        </label>

        <div className="settings-row">
          <label htmlFor="subtitle-language">
            Subtitle language
            <small>Selects this language on start. Leave empty for none.</small>
          </label>
          <input
            id="subtitle-language"
            className="input"
            type="text"
            list="subtitle-languages"
            placeholder="e.g. English"
            value={settings.subtitleLanguage}
            onChange={(event) => update({ subtitleLanguage: event.target.value })}
          />
          <datalist id="subtitle-languages">
            {SUBTITLE_LANGUAGES.map((language) => (
              <option key={language} value={language} />
            ))}
          </datalist>
        </div>

        <label className="settings-row">
          <span>
            Subtitle size
            <small>Size of subtitle text on the player.</small>
          </span>
          <select
            className="select"
            value={settings.subtitleSize}
            onChange={(event) =>
              update({ subtitleSize: event.target.value as SubtitleSize })
            }
          >
            <option value="small">Small</option>
            <option value="normal">Normal</option>
            <option value="large">Large</option>
            <option value="xlarge">Extra large</option>
          </select>
        </label>
      </section>

      <section className="settings-section">
        <h2>
          <DownloadIcon width={18} height={18} />
          App
        </h2>

        <div className="settings-row">
          <span>
            Install MaxStream
            <small>Add MaxStream to your home screen and use it like an app.</small>
          </span>
          {standalone ? (
            <span className="settings-badge">Installed</span>
          ) : installable ? (
            <button type="button" className="button primary small" onClick={handleInstall}>
              Install
            </button>
          ) : (
            <span className="settings-hint">
              {isIos()
                ? "Tap Share, then “Add to Home Screen”."
                : "Open the browser menu and choose Install app."}
            </span>
          )}
        </div>
        {installMessage && <p className="settings-note">{installMessage}</p>}

        <div className="settings-row">
          <span>
            Android, Android TV and Windows apps
            <small>Download the other MaxStream apps from the website.</small>
          </span>
          <a
            className="button secondary small"
            href={SITE_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            Download apps
          </a>
        </div>
      </section>

      <section className="settings-section">
        <h2>
          <InfoIcon width={18} height={18} />
          More
        </h2>
        <div className="settings-links">
          <Link className="settings-link" to="/history">
            <HistoryIcon width={18} height={18} />
            <span>Watch history</span>
          </Link>
          <Link className="settings-link" to="/status">
            <ServerIcon width={18} height={18} />
            <span>Server status</span>
          </Link>
          <Link className="settings-link" to="/about">
            <InfoIcon width={18} height={18} />
            <span>About &amp; what&apos;s new</span>
          </Link>
        </div>
        <p className="settings-note">MaxStream Web version {WEB_VERSION}</p>
      </section>
    </div>
  );
}
