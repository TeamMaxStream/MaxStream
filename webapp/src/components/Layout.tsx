import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import AccountModal from "./AccountModal";
import SplashScreen from "./SplashScreen";
import { useSyncState } from "../lib/useSyncState";
import {
  AccountIcon,
  DownloadIcon,
  GenreIcon,
  HomeIcon,
  LibraryIcon,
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
  const isPlayer = location.pathname.startsWith("/watch/");

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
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
    <div className="app-shell">
      <SplashScreen />
      <header className="topbar">
        <Link className="brand" to="/" aria-label="MaxStream home">
          <img src="/maxstream-logo.png" alt="" />
          <span>MaxStream</span>
        </Link>
        <nav className="desktop-nav" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => (isActive ? "active" : "")}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="topbar-actions">
          <a
            className="topbar-download"
            href={APPS_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Download MaxStream apps"
          >
            <DownloadIcon width={18} height={18} />
            <span>Get apps</span>
          </a>
          <Link className="topbar-search" to="/search" aria-label="Search">
            <SearchIcon />
          </Link>
          <Link className="topbar-search" to="/settings" aria-label="Settings">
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

      <main className="page">
        <Outlet />
      </main>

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

      <AccountModal open={accountOpen} onClose={() => setAccountOpen(false)} />
    </div>
  );
}
