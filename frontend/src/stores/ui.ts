import { create } from "zustand";
import type { ThemeMode } from "@/design-system/tokens";

interface UiState {
  paletteOpen: boolean;       // command palette
  sidebarOpen: boolean;       // mobile sidebar
  notificationsOpen: boolean;
  themeMode: ThemeMode;
  setPaletteOpen: (v: boolean) => void;
  setSidebarOpen: (v: boolean) => void;
  setNotificationsOpen: (v: boolean) => void;
  setThemeMode: (m: ThemeMode) => void;
}

export const useUi = create<UiState>((set) => ({
  paletteOpen: false,
  sidebarOpen: false,
  notificationsOpen: false,
  themeMode: ((): ThemeMode => {
    try { return (localStorage.getItem("teka.theme") as ThemeMode) ?? "dark"; } catch { return "dark"; }
  })(),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setNotificationsOpen: (notificationsOpen) => set({ notificationsOpen }),
  setThemeMode: (themeMode) => {
    try { localStorage.setItem("teka.theme", themeMode); } catch { /* ignore */ }
    set({ themeMode });
  },
}));
