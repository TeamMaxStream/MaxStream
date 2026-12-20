import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import HomePage from "./pages/HomePage";
import SearchPage from "./pages/SearchPage";
import SeriesPage from "./pages/SeriesPage";
import LibraryPage from "./pages/LibraryPage";
import DetailsPage from "./pages/DetailsPage";
import PlayerPage from "./pages/PlayerPage";
import ListPage from "./pages/ListPage";
import ProviderPage from "./pages/ProviderPage";
import SettingsPage from "./pages/SettingsPage";
import HistoryPage from "./pages/HistoryPage";
import StatusPage from "./pages/StatusPage";
import AboutPage from "./pages/AboutPage";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<HomePage />} />
          <Route path="search" element={<SearchPage />} />
          <Route path="series" element={<SeriesPage />} />
          <Route path="library" element={<LibraryPage />} />
          <Route path="list/:listId" element={<ListPage />} />
          <Route path="provider/:providerId" element={<ProviderPage />} />
          <Route path="title/:mediaType/:id" element={<DetailsPage />} />
          <Route path="watch/:mediaType/:id" element={<PlayerPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="status" element={<StatusPage />} />
          <Route path="about" element={<AboutPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
