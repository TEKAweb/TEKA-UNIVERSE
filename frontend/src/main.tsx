import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { useAuth } from "@/stores/auth";
import "./styles/global.css";

// Decide live vs demo mode before the first paint of guarded routes.
void useAuth.getState().init().then(() => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
