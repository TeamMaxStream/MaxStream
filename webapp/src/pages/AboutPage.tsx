import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { GITHUB_REPO, RELEASES_URL, SITE_URL, WEB_VERSION } from "../lib/version";
import { DownloadIcon, InfoIcon } from "../components/AppIcon";
import ReleaseNotes from "../components/ReleaseNotes";

interface LatestRelease {
  tag_name?: string;
  name?: string;
  published_at?: string;
  html_url?: string;
  body?: string;
}

export default function AboutPage() {
  const [release, setRelease] = useState<LatestRelease | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch("https://api.github.com/repos/TeamMaxStream/MaxStream/releases/latest", {
      headers: { Accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(12000),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}`);
        return (await response.json()) as LatestRelease;
      })
      .then((data) => {
        if (!cancelled) {
          setRelease(data);
          setError("");
        }
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message || "Could not load release notes.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const notes = (release?.body || "")
    .replace(/\r\n/g, "\n")
    .slice(0, 6000);

  return (
    <div className="about-page">
      <div className="page-heading">
        <h1>About MaxStream</h1>
        <p>Free, open-source streaming for phones, TV, desktop and the web.</p>
      </div>

      <section className="about-card">
        <div className="about-brand">
          <img src="/maxstream-logo.png" alt="" />
          <div>
            <strong>MaxStream</strong>
            <p>Web version {WEB_VERSION}</p>
          </div>
        </div>
        <div className="row-actions">
          <a
            className="button primary"
            href={SITE_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            <DownloadIcon width={16} height={16} />
            Download apps
          </a>
          <a
            className="button secondary"
            href={GITHUB_REPO}
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub
          </a>
          <Link className="button secondary" to="/settings">
            Settings
          </Link>
        </div>
      </section>

      <section className="about-release">
        <div className="row-head">
          <h2>
            <InfoIcon width={18} height={18} /> What&apos;s new
          </h2>
          {release?.tag_name && (
            <span className="settings-badge">{release.tag_name}</span>
          )}
        </div>

        {loading && (
          <div className="about-notes">
            <div className="skeleton-line wide" />
            <div className="skeleton-line" />
            <div className="skeleton-line short" />
          </div>
        )}

        {!loading && error && (
          <div className="notice error">
            <p>{error}</p>
            <a
              className="text-link"
              href={RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              View releases on GitHub
            </a>
          </div>
        )}

        {!loading && !error && release && (
          <>
            <p className="about-release-meta">
              {release.name || release.tag_name}
              {release.published_at
                ? ` · ${new Date(release.published_at).toLocaleDateString()}`
                : ""}
            </p>
            <div className="about-notes">
              {notes ? <ReleaseNotes text={notes} /> : "No release notes."}
            </div>
            <a
              className="text-link"
              href={release.html_url || RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              Read the full release on GitHub
            </a>
          </>
        )}

        {!loading && !error && !release && (
          <p className="settings-note">No release information is available.</p>
        )}
      </section>
    </div>
  );
}
