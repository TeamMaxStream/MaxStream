import { createRoot } from "react-dom/client";
import App from "./App";
import "./lib/sync";
import "./styles.css";

createRoot(document.getElementById("root")!).render(<App />);
