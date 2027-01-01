import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import AccountModal from "./AccountModal";
import SearchPanel from "./SearchPanel";
import SplashScreen from "./SplashScreen";
import { useSyncState } from "../lib/useSyncState";
import {
  AccountIcon,
  DesktopIcon,
  DownloadIcon,
  GenreIcon,
  HomeIcon,
  LibraryIcon,
  MenuIcon,
  MobileIcon,
  SearchIcon,
  SettingsIcon,
  TvIcon,
} from "./AppIcon";

const APPS_URL = "https://maxstream.top";

const NAV_ITEMS = [
  { to: "/", label: "Home", icon: HomeIcon, end: true },
  { to: "/search", label: "Search", icon: SearchIcon },
  { to: "/series", label: "Series", icon: TvIcon },
  { to: "/genres", label: "Genres", icon: GenreIcon },
  { to: "/library", label: "Library", icon: LibraryIcon },
  { to: "/downloads", label: "Downloads", icon: DownloadIcon },
];

export default function Layout() {
  const location = useLocation();
  const sync = useSyncState();
  const [accountOpen, setAccountOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : false
  );
  const isPlayer = location.pathname.startsWith("/watch/");

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [location.pathname]);

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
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
        <div className="topbar-actions">
          <button
            type="button"
            className="topbar-search"
            aria-label="Search"
            onClick={() => setSearchOpen(true)}
          >
            <SearchIcon />
          </button>
          <a
            className="topbar-download topbar-desktop-only"
            href={APPS_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Download MaxStream apps"
          >
            <DownloadIcon width={18} height={18} />
            <span>Get apps</span>
          </a>
          <Link
            className="topbar-search topbar-desktop-only"
            to="/settings"
            aria-label="Settings"
          >
            <SettingsIcon width={18} height={18} />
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
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>
        <nav className="app-drawer-nav" aria-label="Main navigation">
          {NAV_ITEMS.filter((item) => item.to !== "/search").map((item) => {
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
          <NavLink
            to="/settings"
            className={({ isActive }) =>
              `app-drawer-link ${isActive ? "active" : ""}`
            }
            onClick={() => setDrawerOpen(false)}
          >
            <SettingsIcon />
            <span>Settings</span>
          </NavLink>
          <div className="app-drawer-section">
            <p className="app-drawer-section-title">Get apps</p>
            <a
              className="app-drawer-app"
              href="https://github.com/TeamMaxStream/MaxStream/releases/latest/download/maxstream-arm64-v8a.apk"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setDrawerOpen(false)}
            >
              <MobileIcon />
              <span>Mobile (Android)</span>
              <DownloadIcon width={16} height={16} />
            </a>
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
        </nav>
      </aside>

      <main className="page">
        <Outlet />
      </main>
      </div>

      <nav className="bottom-nav" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => (isActive ? "active" : "")}
            >
              <Icon />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <SearchPanel open={searchOpen} onClose={() => setSearchOpen(false)} />
      <AccountModal open={accountOpen} onClose={() => setAccountOpen(false)} />
    </div>
  );
}