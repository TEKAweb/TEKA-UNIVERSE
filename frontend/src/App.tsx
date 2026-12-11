import { useState } from "react";
import { BrowserRouter } from "react-router-dom";
import { AppRoutes } from "@/router";
import { Toaster } from "@/components/ui/Toaster";
import { BootScreen } from "@/components/BootScreen";

export default function App() {
  const [booted, setBooted] = useState(false);
  return (
    <BrowserRouter>
      {!booted ? <BootScreen onDone={() => setBooted(true)} /> : null}
      <AppRoutes />
      <Toaster />
    </BrowserRouter>
  );
}
