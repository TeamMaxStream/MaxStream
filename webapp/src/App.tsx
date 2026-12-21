import { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";

const HomePage = lazy(() => import("./pages/HomePage"));
const SearchPage = lazy(() => import("./pages/SearchPage"));
const SeriesPage = lazy(() => import("./pages/SeriesPage"));
const LibraryPage = lazy(() => import("./pages/LibraryPage"));
const DetailsPage = lazy(() => import("./pages/DetailsPage"));
const PlayerPage = lazy(() => import("./pages/PlayerPage"));
const ListPage = lazy(() => import("./pages/ListPage"));
const GenrePage = lazy(() => import("./pages/GenrePage"));
const ProviderPage = lazy(() => import("./pages/ProviderPage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));
const HistoryPage = lazy(() => import("./pages/HistoryPage"));
const DownloadsPage = lazy(() => import("./pages/DownloadsPage"));
const StatusPage = lazy(() => import("./pages/StatusPage"));
const AboutPage = lazy(() => import("./pages/AboutPage"));

function PageFallback() {
  return (
    <div className="page-loading">
      <div className="spinner" />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route
            index
            element={
              <Suspense fallback={<PageFallback />}>
                <HomePage />
              </Suspense>
            }
          />
          <Route
            path="search"
            element={
              <Suspense fallback={<PageFallback />}>
                <SearchPage />
              </Suspense>
            }
          />
          <Route
            path="series"
            element={
              <Suspense fallback={<PageFallback />}>
                <SeriesPage />
              </Suspense>
            }
          />
          <Route
            path="library"
            element={
              <Suspense fallback={<PageFallback />}>
                <LibraryPage />
              </Suspense>
            }
          />
          <Route
            path="list/:listId"
            element={
              <Suspense fallback={<PageFallback />}>
                <ListPage />
              </Suspense>
            }
          />
          <Route
            path="genres"
            element={
              <Suspense fallback={<PageFallback />}>
                <GenrePage />
              </Suspense>
            }
          />
          <Route
            path="provider/:providerId"
            element={
              <Suspense fallback={<PageFallback />}>
                <ProviderPage />
              </Suspense>
            }
          />
          <Route
            path="title/:mediaType/:id"
            element={
              <Suspense fallback={<PageFallback />}>
                <DetailsPage />
              </Suspense>
            }
          />
          <Route
            path="watch/:mediaType/:id"
            element={
              <Suspense fallback={<PageFallback />}>
                <PlayerPage />
              </Suspense>
            }
          />
          <Route
            path="settings"
            element={
              <Suspense fallback={<PageFallback />}>
                <SettingsPage />
              </Suspense>
            }
          />
          <Route
            path="history"
            element={
              <Suspense fallback={<PageFallback />}>
                <HistoryPage />
              </Suspense>
            }
          />
          <Route
            path="downloads"
            element={
              <Suspense fallback={<PageFallback />}>
                <DownloadsPage />
              </Suspense>
            }
          />
          <Route
            path="status"
            element={
              <Suspense fallback={<PageFallback />}>
                <StatusPage />
              </Suspense>
            }
          />
          <Route
            path="about"
            element={
              <Suspense fallback={<PageFallback />}>
                <AboutPage />
              </Suspense>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}