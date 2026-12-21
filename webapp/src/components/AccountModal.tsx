import { useEffect, useState, type FormEvent } from "react";
import { CloseIcon } from "./AppIcon";
import { useSyncState } from "../lib/useSyncState";
import {
  createSyncProfile,
  renameSyncProfile,
  selectSyncProfile,
  signInEmail,
  signInGoogle,
  signOutNow,
  signUpEmail,
} from "../lib/sync";
import { SERVERS } from "../lib/worker";
import {
  getSettings,
  saveSettings,
  type WebSettings,
} from "../lib/settings";
import { subscribeStorage } from "../lib/storage";

interface Props {
  open: boolean;
  onClose: () => void;
}

const SUBTITLE_LANGUAGES = [
  { value: "", label: "Auto" },
  { value: "english", label: "English" },
  { value: "french", label: "French" },
  { value: "spanish", label: "Spanish" },
  { value: "portuguese", label: "Portuguese" },
  { value: "arabic", label: "Arabic" },
  { value: "hindi", label: "Hindi" },
  { value: "chinese", label: "Chinese" },
  { value: "german", label: "German" },
];

export default function AccountModal({ open, onClose }: Props) {
  const sync = useSyncState();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [settings, setSettings] = useState<WebSettings>(() => getSettings());
  const [newProfileName, setNewProfileName] = useState("");
  const [newProfileKids, setNewProfileKids] = useState(false);
  const [renameProfileName, setRenameProfileName] = useState("");
  const activeProfile = sync.profiles.find(
    (profile) => profile.id === sync.profileId,
  );
  useEffect(() => {
    setRenameProfileName(activeProfile?.name || "");
  }, [activeProfile?.id, activeProfile?.name]);

  useEffect(() => {
    if (!open) return;
    setFormError("");
    setPassword("");
    const unsubscribe = subscribeStorage(() => setSettings(getSettings()));
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      unsubscribe();
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const run = async (task: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setFormError("");
    try {
      await task();
    } catch (error) {
      setFormError((error as Error).message || "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!email.trim() || !password) {
      setFormError("Enter your email and password.");
      return;
    }
    void run(() =>
      mode === "signin"
        ? signInEmail(email, password)
        : signUpEmail(email, password),
    );
  };

  const updateSetting = (patch: Partial<WebSettings>) => {
    setSettings(saveSettings(patch));
  };

  const user = sync.user;

  return (
    <div
      className="modal-backdrop account-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="MaxStream account"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="account-modal">
        <button
          type="button"
          className="icon-button account-close"
          onClick={onClose}
          aria-label="Close account window"
        >
          <CloseIcon width={18} height={18} />
        </button>

        {user ? (
          <>
            <div className="account-head">
              <div className="account-avatar">
                {user.photoURL ? (
                  <img src={user.photoURL} alt="" />
                ) : (
                  (user.displayName || user.email || "M")
                    .slice(0, 1)
                    .toUpperCase()
                )}
              </div>
              <div className="account-identity">
                <h2>{user.displayName || "MaxStream account"}</h2>
                <p>{user.email}</p>
              </div>
            </div>

            <p className="account-status">
              {sync.syncing
                ? "Syncing your list and progress…"
                : sync.error
                  ? sync.error
                  : sync.lastSyncedAt
                    ? "Synced. Your watchlist, history and settings are up to date."
                    : "Signed in and ready to sync."}
            </p>

            {sync.profiles.length > 1 && (
              <label className="account-field">
                Profile
                <select
                  className="select"
                  value={sync.profileId || ""}
                  onChange={(event) => {
                    void run(() => selectSyncProfile(event.target.value));
                  }}
                >
                  {sync.profiles.map((profile) => (
                    <option key={profile.id} value={profile.id}>
                      {profile.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="account-profile-tools">
              <h3>Profiles</h3>
              {sync.profileId && (
                <label className="account-field">
                  Rename selected profile
                  <div className="account-inline">
                    <input
                      type="text"
                      value={renameProfileName}
                      onChange={(event) => setRenameProfileName(event.target.value)}
                      disabled={busy}
                    />
                    <button
                      type="button"
                      className="button secondary small"
                      disabled={busy || !renameProfileName.trim()}
                      onClick={() =>
                        void run(() =>
                          renameSyncProfile(sync.profileId!, renameProfileName),
                        )
                      }
                    >
                      Rename
                    </button>
                  </div>
                </label>
              )}
              <label className="account-field">
                New profile name
                <input
                  type="text"
                  value={newProfileName}
                  onChange={(event) => setNewProfileName(event.target.value)}
                  placeholder="Profile name"
                  disabled={busy}
                />
              </label>
              <label className="account-field account-checkbox">
                <input
                  type="checkbox"
                  checked={newProfileKids}
                  onChange={(event) => setNewProfileKids(event.target.checked)}
                  disabled={busy}
                />
                Kids profile
              </label>
              <button
                type="button"
                className="button secondary account-action"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await createSyncProfile(newProfileName, newProfileKids);
                    setNewProfileName("");
                    setNewProfileKids(false);
                  })
                }
              >
                Create profile
              </button>
            </div>

            <div className="account-settings">
              <h3>Playback settings</h3>
              <label className="account-field">
                Preferred server
                <select
                  className="select"
                  value={settings.preferredServer}
                  onChange={(event) =>
                    updateSetting({ preferredServer: event.target.value })
                  }
                >
                  <option value="">Auto (try all servers)</option>
                  {SERVERS.map((server) => (
                    <option key={server.id} value={server.id}>
                      {server.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="account-field">
                Preferred subtitle language
                <select
                  className="select"
                  value={settings.subtitleLanguage}
                  onChange={(event) =>
                    updateSetting({ subtitleLanguage: event.target.value })
                  }
                >
                  {SUBTITLE_LANGUAGES.map((language) => (
                    <option key={language.value} value={language.value}>
                      {language.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <button
              type="button"
              className="button secondary account-action"
              disabled={busy}
              onClick={() => void run(signOutNow)}
            >
              Sign out
            </button>
          </>
        ) : (
          <>
            <div className="account-head">
              <div className="account-avatar account-avatar-logo">M</div>
              <div className="account-identity">
                <h2>{mode === "signin" ? "Sign in to sync" : "Create an account"}</h2>
                <p>Optional. Without an account, data stays on this device.</p>
              </div>
            </div>

            <button
              type="button"
              className="google-button"
              disabled={busy}
              onClick={() => void run(signInGoogle)}
            >
              <span className="google-mark">G</span>
              Continue with Google
            </button>

            <div className="account-divider">or use email</div>

            <form className="account-form" onSubmit={handleSubmit}>
              <label className="account-field">
                Email
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@gmail.com"
                  disabled={busy}
                />
              </label>
              <label className="account-field">
                Password
                <input
                  type="password"
                  autoComplete={
                    mode === "signin" ? "current-password" : "new-password"
                  }
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="At least 6 characters"
                  disabled={busy}
                />
              </label>
              {(formError || sync.error) && (
                <p className="account-error">{formError || sync.error}</p>
              )}
              <button
                type="submit"
                className="button primary account-action"
                disabled={busy}
              >
                {busy
                  ? "Please wait…"
                  : mode === "signin"
                    ? "Sign in"
                    : "Create account"}
              </button>
            </form>

            <button
              type="button"
              className="account-switch"
              onClick={() => {
                setMode(mode === "signin" ? "signup" : "signin");
                setFormError("");
              }}
            >
              {mode === "signin"
                ? "New to MaxStream? Create an account"
                : "Already have an account? Sign in"}
            </button>

            <div className="account-settings">
              <h3>Playback settings</h3>
              <label className="account-field">
                Preferred server
                <select
                  className="select"
                  value={settings.preferredServer}
                  onChange={(event) =>
                    updateSetting({ preferredServer: event.target.value })
                  }
                >
                  <option value="">Auto (try all servers)</option>
                  {SERVERS.map((server) => (
                    <option key={server.id} value={server.id}>
                      {server.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="account-field">
                Preferred subtitle language
                <select
                  className="select"
                  value={settings.subtitleLanguage}
                  onChange={(event) =>
                    updateSetting({ subtitleLanguage: event.target.value })
                  }
                >
                  {SUBTITLE_LANGUAGES.map((language) => (
                    <option key={language.value} value={language.value}>
                      {language.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
