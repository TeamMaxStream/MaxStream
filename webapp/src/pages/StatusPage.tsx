import { useCallback, useEffect, useState } from "react";
import { fetchHealth, type HealthResponse } from "../lib/worker";
import { RefreshIcon, ServerIcon } from "../components/AppIcon";
import { RELEASES_URL } from "../lib/version";

const REFRESH_SECONDS = 30;

export default function StatusPage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [countdown, setCountdown] = useState(REFRESH_SECONDS);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchHealth(AbortSignal.timeout(20000));
      setHealth(result);
      setCheckedAt(Date.now());
      setError("");
      setCountdown(REFRESH_SECONDS);
    } catch (err) {
      setError((err as Error).message || "Could not check server status.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const interval = window.setInterval(() => void load(), REFRESH_SECONDS * 1000);
    return () => window.clearInterval(interval);
  }, [load]);

  useEffect(() => {
    const timer = window.setInterval(
      () => setCountdown((value) => (value > 0 ? value - 1 : 0)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, []);

  const healthyCount =
    health?.summary?.healthy ??
    (health?.providers || []).filter((provider) => provider.healthy).length;
  const totalCount = health?.summary?.total ?? (health?.providers || []).length;
  const allHealthy = totalCount > 0 && healthyCount === totalCount;

  return (
    <div className="status-page">
      <div className="page-heading">
        <h1>Server Status</h1>
        <p>
          Live check of every streaming provider. Refreshes every {REFRESH_SECONDS} seconds.
        </p>
      </div>

      {error && (
        <div className="notice error">
          <p>{error}</p>
        </div>
      )}

      {health && (
        <div className={`status-summary ${allHealthy ? "ok" : "partial"}`}>
          <span className="status-dot" />
          <div>
            <strong>
              {allHealthy
                ? "All servers are online"
                : `${healthyCount} of ${totalCount} servers are online`}
            </strong>
            <p>
              MaxStream API tries servers in order and uses the first one that works.
            </p>
          </div>
        </div>
      )}

      <div className="row-head">
        <h2>
          <ServerIcon width={18} height={18} /> Providers
        </h2>
        <button
          type="button"
          className="button secondary small"
          onClick={() => void load()}
          disabled={loading}
        >
          <RefreshIcon width={16} height={16} />
          {loading ? "Checking…" : "Check now"}
        </button>
      </div>

      {!health && loading ? (
        <div className="status-list">
          {Array.from({ length: 5 }).map((_, index) => (
            <div className="status-card" key={index}>
              <div className="skeleton-line" />
            </div>
          ))}
        </div>
      ) : health ? (
        <div className="status-list">
          {health.providers.map((provider) => (
            <div className="status-card" key={provider.id}>
              <span
                className={`status-dot ${provider.healthy ? "ok" : "bad"}`}
                aria-hidden
              />
              <div className="status-info">
                <strong>{provider.label || provider.id}</strong>
                <span className="status-sub">
                  {provider.healthy ? "Online" : "Offline"}
                  {provider.healthy && provider.responseMs
                    ? ` · ${provider.responseMs} ms`
                    : ""}
                </span>
              </div>
              <span className={`status-badge ${provider.healthy ? "ok" : "bad"}`}>
                {provider.healthy ? "Working" : "Down"}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      <p className="settings-note">
        {checkedAt
          ? `Last checked ${new Date(checkedAt).toLocaleTimeString()}. Next check in ${countdown}s.`
          : "Waiting for the first check."}
        {" "}
        <a className="text-link" href={RELEASES_URL} target="_blank" rel="noopener noreferrer">
          Release notes
        </a>
      </p>
    </div>
  );
}
