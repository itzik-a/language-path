import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { initStore } from "./state/store";
import { startSync } from "./state/sync";
import { startJobWatcher } from "./state/serverJobs";
import { checkSignUp, listenForTaps } from "./lib/push";
import "./lib/theme";
import "./styles.css";

// Offline launch from the Home Screen. Production only, so dev reloads stay fresh.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => { navigator.serviceWorker.register("./sw.js").catch(() => {}); });
}

void initStore().then(() => {
  startSync();
  startJobWatcher();
  listenForTaps();
  void checkSignUp();
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
