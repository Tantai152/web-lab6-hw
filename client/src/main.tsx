import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { initSentry } from "./config/sentry";
import "./index.css";

// Initialise Sentry RUM before the first render so browserTracingIntegration
// can capture page load / navigation spans. A missing VITE_SENTRY_DSN disables
// cloud reporting safely while the local RUM overlay keeps working.
initSentry();

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Root element #root was not found in index.html");
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
