import { useEffect, useState } from "react";
import { useSyncState } from "../lib/useSyncState";
import { selectSyncProfile } from "../lib/sync";

export default function SplashScreen() {
  const sync = useSyncState();
  const [minElapsed, setMinElapsed] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setMinElapsed(true), 900);
    return () => window.clearTimeout(timer);
  }, []);

  const ready = sync.ready && !sync.syncing;
  const needsProfilePick =
    ready && Boolean(sync.user) && sync.profiles.length > 1;

  useEffect(() => {
    if (ready && !needsProfilePick && minElapsed) {
      setDone(true);
    }
  }, [ready, needsProfilePick, minElapsed]);

  if (done) return null;

  return (
    <div className="splash-screen" role="dialog" aria-label="Loading MaxStream">
      <div className="splash-card">
        <img className="splash-logo" src="/maxstream-logo.png" alt="MaxStream" />
        <p className="splash-title">MaxStream</p>
        {!ready || needsProfilePick ? (
          <div className="splash-spinner" aria-hidden="true" />
        ) : null}
        {needsProfilePick && (
          <div className="splash-profiles">
            <h2>Who is watching?</h2>
            <div className="splash-profile-list">
              {sync.profiles.map((profile) => (
                <button
                  key={profile.id}
                  type="button"
                  className="splash-profile-button"
                  onClick={() => {
                    void selectSyncProfile(profile.id).then(() => setDone(true));
                  }}
                >
                  {profile.name}
                  {profile.isKids ? " (Kids)" : ""}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}