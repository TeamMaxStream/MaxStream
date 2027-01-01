import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import AccountModal from "./AccountModal";
import SearchPanel from "./SearchPanel";
import SplashScreen from "./SplashScreen";
import { useSyncState } from "../lib/useSyncState";
import {
  AccountIcon,
  CloseIcon,
  DesktopIcon,
  DownloadIcon,
  GenreIcon,
  HistoryIcon,
  HomeIcon,
  LibraryIcon,
  MenuIcon,
  MobileIcon,
  SearchIcon,
  SettingsIcon,
  StarIcon,
  TvIcon,
} from "./AppIcon";

const NAV_ITEMS = [
  { to: "/", label: "Home", icon: HomeIcon, end: true },
  { to: "/list/popular-movies", label: "Movies", icon: StarIcon },
  { to: "/series", label: "TV Shows", icon: TvIcon },
  { to: "/genres", label: "Genres", icon: GenreIcon },
  { to: "/library", label: "Library", icon: LibraryIcon },
  { to: "/history", label: "History", icon: HistoryIcon },
  { to: "/downloads", label: "Downloads", icon: DownloadIcon },
  { to: "/settings", label: "Settings", icon: SettingsIcon },
];

export default function Layout() {
  const location = useLocation();
  const sync = useSyncState();
  const [accountOpen, setAccountOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 768 : false,
  );
  const [mobileAppsOpen, setMobileAppsOpen] = useState(false);
  const isPlayer = location.pathname.startsWith("/watch/");

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [location.pathname]);

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setDrawerOpen(false);
    }
  }, [location.pathname]);

  if (isPlayer) {
    return (
      <div className="player-route">
        <SplashScreen />
        <Outlet />
      </div>
    );
  }

  const initial = (sync.user?.displayName || sync.user?.email || "M")
    .slice(0, 1)
    .toUpperCase();

  return (
    <div className={`app-shell ${drawerOpen ? "drawer-open" : ""}`}>
      <SplashScreen />

      <header className="topbar">
        <button
          type="button"
          className="topbar-menu"
          aria-label="Open navigation menu"
          aria-expanded={drawerOpen}
          onClick={() => setDrawerOpen(true)}
        >
          <MenuIcon />
        </button>
        <Link className="brand" to="/" aria-label="MaxStream home">
          <img src="/maxstream-logo.png" alt="" />
          <span>MaxStream</span>
        </Link>
        <button
          type="button"
          className="topbar-searchbox"
          onClick={() => setSearchOpen(true)}
          aria-label="Search movies and TV shows"
        >
          <SearchIcon />
          <span>Search movies / TV Shows</span>
        </button>
        <div className="topbar-actions">
          <Link className="topbar-history" to="/history" aria-label="Watch history">
            <HistoryIcon width={18} height={18} />
            <span>Watch history</span>
          </Link>
          <Link className="topbar-download topbar-desktop-only" to="/downloads">
            <DownloadIcon width={18} height={18} />
            <span>Downloads</span>
          </Link>
          <button
            type="button"
            className={`topbar-account ${sync.user ? "signed-in" : ""}`}
            onClick={() => setAccountOpen(true)}
            aria-label={sync.user ? "Account and sync" : "Sign in to sync"}
          >
            {sync.user ? (
              sync.user.photoURL ? (
                <img src={sync.user.photoURL} alt="" />
              ) : (
                <span className="topbar-avatar">{initial}</span>
              )
            ) : (
              <>
                <AccountIcon width={18} height={18} />
                <span className="account-label">Sign in</span>
              </>
            )}
          </button>
        </div>
      </header>

      <div className="app-body">
        {drawerOpen && (
          <div
            className="drawer-backdrop"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
        )}
        <aside
          className={`app-drawer ${drawerOpen ? "open" : ""}`}
          aria-label="Navigation menu"
        >
          <div className="app-drawer-header">
            <Link
              className="brand"
              to="/"
              aria-label="MaxStream home"
              onClick={() => setDrawerOpen(false)}
            >
              <img src="/maxstream-logo.png" alt="" />
              <span>MaxStream</span>
            </Link>
            <button
              type="button"
              className="topbar-search"
              aria-label="Close menu"
              onClick={() => setDrawerOpen(false)}
            >
              <CloseIcon />
            </button>
          </div>
          <nav className="app-drawer-nav" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `app-drawer-link ${isActive ? "active" : ""}`
                  }
                  onClick={() => setDrawerOpen(false)}
                >
                  <Icon />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="app-drawer-section">
            <p className="app-drawer-section-title">Get apps</p>
            <button
              type="button"
              className="app-drawer-app"
              onClick={() => setMobileAppsOpen((open) => !open)}
              aria-expanded={mobileAppsOpen}
            >
              <MobileIcon />
              <span>Mobile (Android)</span>
              <DownloadIcon width={16} height={16} />
            </button>
            {mobileAppsOpen && (
              <div className="app-drawer-arches">
                <a
                  className="app-drawer-arch"
                  href="https://github.com/TeamMaxStream/MaxStream/releases/latest/download/maxstream-arm64-v8a.apk"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setDrawerOpen(false)}
                >
                  <span>arm64-v8a</span>
                  <DownloadIcon width={14} height={14} />
                </a>
                <a
                  className="app-drawer-arch"
                  href="https://github.com/TeamMaxStream/MaxStream/releases/latest/download/maxstream-armeabi-v7a.apk"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setDrawerOpen(false)}
                >
                  <span>armeabi-v7a</span>
                  <DownloadIcon width={14} height={14} />
                </a>
                <a
                  className="app-drawer-arch"
                  href="https://github.com/TeamMaxStream/MaxStream/releases/latest/download/maxstream-x86_64.apk"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setDrawerOpen(false)}
                >
                  <span>x86_64</span>
                  <DownloadIcon width={14} height={14} />
                </a>
              </div>
            )}
            <a
              className="app-drawer-app"
              href="https://github.com/TeamMaxStream/MaxStream/releases/latest/download/maxstream-tv.apk"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setDrawerOpen(false)}
            >
              <TvIcon />
              <span>Android TV</span>
              <DownloadIcon width={16} height={16} />
            </a>
            <a
              className="app-drawer-app"
              href="https://github.com/TeamMaxStream/MaxStream/releases/latest/download/MaxStream-Desktop.msi"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setDrawerOpen(false)}
            >
              <DesktopIcon />
              <span>Desktop (Windows)</span>
              <DownloadIcon width={16} height={16} />
            </a>
          </div>
        </aside>

        <main className="page">
          <Outlet />
        </main>
      </div>

      <nav className="bottom-nav" aria-label="Main navigation">
        <NavLink to="/" end>
          <HomeIcon />
          <span>Home</span>
        </NavLink>
        <NavLink to="/list/popular-movies">
          <StarIcon />
          <span>Movie</span>
        </NavLink>
        <NavLink to="/series">
          <TvIcon />
          <span>TV</span>
        </NavLink>
        <NavLink to="/search">
          <SearchIcon />
          <span>Search</span>
        </NavLink>
        <NavLink to="/library">
          <LibraryIcon />
          <span>Library</span>
        </NavLink>
      </nav>

      <SearchPanel open={searchOpen} onClose={() => setSearchOpen(false)} />
      <AccountModal open={accountOpen} onClose={() => setAccountOpen(false)} />
    </div>
  );
}
