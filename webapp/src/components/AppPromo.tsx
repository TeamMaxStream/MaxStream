const SITE_URL = "https://maxstream.top";

export default function AppPromo() {
  return (
    <section className="app-promo" aria-label="MaxStream apps">
      <div className="app-promo-text">
        <span className="app-promo-badge">Apps</span>
        <h2>Watch on your other devices</h2>
        <p>
          MaxStream apps for Android, Android TV, and Windows are available at
          maxstream.top.
        </p>
      </div>
      <a
        className="app-promo-link"
        href={SITE_URL}
        target="_blank"
        rel="noopener noreferrer"
      >
        Get the apps
      </a>
    </section>
  );
}
