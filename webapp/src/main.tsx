import { createRoot } from "react-dom/client";
import App from "./App";
import "./lib/pwa";
import "./lib/sync";
import "./styles.css";

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Install prompt still works without offline caching.
    });
  });
}

createRoot(document.getElementById("root")!).render(<App />);
