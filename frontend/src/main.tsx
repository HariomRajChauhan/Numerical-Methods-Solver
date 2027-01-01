import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import App from "./App";
import "./index.css";
import { keepOfflineCopy } from "./offline/offlineCopy";
import { applyDisplaySize, useDisplayStore } from "./store/display";
import { applyTheme, initThemeListener, useThemeStore } from "./store/theme";

applyTheme(useThemeStore.getState().mode);
initThemeListener();
applyDisplaySize(useDisplayStore.getState().size);

keepOfflineCopy();

const container = document.getElementById("root");
if (!container) {
  throw new Error("Root element #root not found");
}

createRoot(container).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
