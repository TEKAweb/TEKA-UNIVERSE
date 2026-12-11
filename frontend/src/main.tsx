import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { useAuth } from "@/stores/auth";
import "./styles/global.css";

// Resolve the session before the first paint of guarded routes.
void useAuth.getState().init().then(() => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
