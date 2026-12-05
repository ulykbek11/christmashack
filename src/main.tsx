import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

const webApp = window.Telegram?.WebApp;
webApp?.ready();
webApp?.expand();
const dark = webApp?.colorScheme === "dark";
document.documentElement.dataset.theme = dark ? "dark" : "light";
const header = dark ? "#0b1915" : "#1a3c32";
webApp?.setHeaderColor?.(header);
webApp?.setBackgroundColor?.(dark ? "#10241e" : "#f4efe6");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
