import { create } from "zustand";
import { api, ApiError, apiMode, decideMode, setToken, type ApiMode } from "@/lib/api";
import type { MePayload, User } from "@/lib/types";

interface AuthState {
  user: User | null;
  wallet: MePayload["wallet"] | null;
  subscription: MePayload["subscription"] | null;
  mode: ApiMode;
  loading: boolean;
  initialized: boolean;
  init: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  enterDemo: () => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  setUser: (u: Partial<User>) => Promise<void>;
}

export const useAuth = create<AuthState>((set, get) => ({
  user: null,
  wallet: null,
  subscription: null,
  mode: "live",
  loading: false,
  initialized: false,

  init: async () => {
    const mode = await decideMode();
    set({ mode });
    if (mode === "live") {
      try {
        const me = await api.me();
        set({ user: me.user, wallet: me.wallet, subscription: me.subscription, initialized: true });
        return;
      } catch (e) {
        if ((e as ApiError).status === 401) {
          set({ user: null, initialized: true });
          return;
        }
        // server died between probe and call → fall through to demo check next time
      }
    }
    set({ initialized: true });
  },

  login: async (email, password) => {
    set({ loading: true });
    try {
      const p = await api.login(email, password);
      const me = await api.me();
      set({ user: me.user, wallet: me.wallet, subscription: me.subscription, mode: "live", loading: false });
    } catch (e) {
      set({ loading: false });
      throw e;
    }
  },

  register: async (name, email, password) => {
    set({ loading: true });
    try {
      const p = await api.register(name, email, password);
      const me = await api.me();
      set({ user: me.user, wallet: me.wallet, subscription: me.subscription, mode: "live", loading: false });
    } catch (e) {
      set({ loading: false });
      throw e;
    }
  },

  /** Explicit, honest demo session (backend offline). */
  enterDemo: async () => {
    set({ mode: "demo" });
    const me = await api.me();
    set({ user: me.user, wallet: me.wallet, subscription: me.subscription, initialized: true });
  },

  logout: async () => {
    await api.logout();
    setToken(null);
    set({ user: null, wallet: null, subscription: null });
    window.location.href = "/";
  },

  refresh: async () => {
    if (apiMode() === "demo" && !get().user) return;
    try {
      const me = await api.me();
      set({ user: me.user, wallet: me.wallet, subscription: me.subscription });
    } catch { /* keep current state */ }
  },

  setUser: async (patch) => {
    const updated = await api.updateProfile(patch);
    set({ user: updated });
  },
}));
