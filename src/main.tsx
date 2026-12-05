import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

const webApp = window.Telegram?.WebApp;
webApp?.ready();
webApp?.expand();
document.documentElement.dataset.theme = webApp?.colorScheme === "dark" ? "dark" : "light";
webApp?.setHeaderColor?.("#091f19");
webApp?.setBackgroundColor?.("#071813");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
