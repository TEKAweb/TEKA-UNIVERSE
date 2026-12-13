import { create } from "zustand";
import { applyAppearance, readStoredMode, readStoredPresetId, type ThemeMode } from "@/design-system/tokens";
import type { UiPrefs } from "@/design-system/themes";

interface UiState {
  paletteOpen: boolean;       // command palette
  sidebarOpen: boolean;       // mobile sidebar
  notificationsOpen: boolean;
  themeMode: ThemeMode;
  themePreset: string | null; // v1.5 — personalization studio preset id
  uiPrefs: UiPrefs;           // density / font scale / motion
  setPaletteOpen: (v: boolean) => void;
  setSidebarOpen: (v: boolean) => void;
  setNotificationsOpen: (v: boolean) => void;
  setThemeMode: (m: ThemeMode) => void;
  setThemePreset: (id: string | null) => void;
  setUiPrefs: (prefs: UiPrefs) => void;
}

function readPrefs(): UiPrefs {
  try {
    const raw = localStorage.getItem("teka.uiPrefs");
    return raw ? JSON.parse(raw) as UiPrefs : {};
  } catch { return {}; }
}

export const useUi = create<UiState>((set) => ({
  paletteOpen: false,
  sidebarOpen: false,
  notificationsOpen: false,
  themeMode: readStoredMode(),
  themePreset: readStoredPresetId(),
  uiPrefs: readPrefs(),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setNotificationsOpen: (notificationsOpen) => set({ notificationsOpen }),
  setThemeMode: (themeMode) => {
    applyAppearance({ mode: themeMode });
    set({ themeMode });
  },
  setThemePreset: (themePreset) => {
    applyAppearance({ presetId: themePreset });
    set({ themePreset });
  },
  setUiPrefs: (uiPrefs) => {
    applyAppearance({ prefs: uiPrefs });
    set({ uiPrefs: { ...useUi.getState().uiPrefs, ...uiPrefs } });
  },
}));
