import { useEffect, useState } from "react";
import { BrowserRouter } from "react-router-dom";
import { AppRoutes } from "@/router";
import { Toaster } from "@/components/ui/Toaster";
import { BootScreen } from "@/components/BootScreen";
import { applyAppearance } from "@/design-system/tokens";

export default function App() {
  const [booted, setBooted] = useState(false);
  // personalization first paint: mode + color preset + density/motion prefs
  useEffect(() => { applyAppearance(); }, []);
  return (
    <BrowserRouter>
      {!booted ? <BootScreen onDone={() => setBooted(true)} /> : null}
      <AppRoutes />
      <Toaster />
    </BrowserRouter>
  );
}
