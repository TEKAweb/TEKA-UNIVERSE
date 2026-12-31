import { create } from "zustand";
import { api, ApiError, setToken, TEKA_UNAUTHORIZED_EVENT } from "@/lib/api";
import type { MePayload, User } from "@/lib/types";
import { applyAppearance } from "@/design-system/tokens";
import { setLocale } from "@/i18n";
import { applyRemoteStudioPrefs } from "@/features/studio/studioPrefs";
import { useEditor } from "@/stores/editor";

/** Applies the user's saved appearance (mode + color preset + ui prefs) so a
 *  signed-in workspace looks exactly like the user left it on any device. */
function applyFromProfile(user: User): void {
  applyAppearance({ mode: user.theme, presetId: user.theme_preset, prefs: user.ui_prefs ?? {} });
  /* the account language is authoritative once signed in: the whole product
     (chrome, direction, validation messages) follows the saved locale */
  if (user.locale === "fa" || user.locale === "en") setLocale(user.locale);
  /* the Studio workspace saved on the account wins over this browser's copy */
  if (user.ui_prefs?.studio) {
    useEditor.getState().applyStudioPrefs(applyRemoteStudioPrefs(user.ui_prefs.studio));
  }
}

interface AuthState {
  user: User | null;
  wallet: MePayload["wallet"] | null;
  subscription: MePayload["subscription"] | null;
  backendDown: boolean;
  loading: boolean;
  initialized: boolean;
  init: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  completeGithub: (code: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  setUser: (u: Partial<User>) => Promise<void>;
  /** v5 · the server rejected the session: drop everything (router shows sign-in). */
  onUnauthorized: () => void;
}

export const useAuth = create<AuthState>((set, get) => ({
  user: null,
  wallet: null,
  subscription: null,
  backendDown: false,
  loading: false,
  initialized: false,
  onUnauthorized: () => set({ user: null, wallet: null, subscription: null, loading: false }),

  init: async () => {
    try {
      const me = await api.me();
      applyFromProfile(me.user);
      set({ user: me.user, wallet: me.wallet, subscription: me.subscription, initialized: true, backendDown: false });
      return;
    } catch (e) {
      if ((e as ApiError).status === 401 || (e as ApiError).code === "network_unreachable") {
        // signed out, or the server answered and rejected us — both are fine states
        set({ user: null, initialized: true, backendDown: (e as ApiError).status === 0 });
        return;
      }
      set({ user: null, initialized: true, backendDown: (e as ApiError).status === 0 });
    }
  },

  login: async (email, password) => {
    set({ loading: true });
    try {
      await api.login(email, password);
      const me = await api.me();
      applyFromProfile(me.user);
      set({ user: me.user, wallet: me.wallet, subscription: me.subscription, loading: false, backendDown: false });
    } catch (e) {
      set({ loading: false });
      throw e;
    }
  },

  register: async (name, email, password) => {
    set({ loading: true });
    try {
      await api.register(name, email, password);
      const me = await api.me();
      applyFromProfile(me.user);
      set({ user: me.user, wallet: me.wallet, subscription: me.subscription, loading: false, backendDown: false });
    } catch (e) {
      set({ loading: false });
      throw e;
    }
  },

  /** GitHub OAuth completion — swaps the one-time code for a TEKA session. */
  completeGithub: async (code: string) => {
    set({ loading: true });
    try {
      const payload = await api.githubExchange(code);
      setToken(payload.token);
      const me = await api.me();
      applyFromProfile(me.user);
      set({ user: me.user, wallet: me.wallet, subscription: me.subscription, loading: false, backendDown: false });
    } catch (e) {
      set({ loading: false });
      throw e;
    }
  },

  logout: async () => {
    await api.logout();
    setToken(null);
    set({ user: null, wallet: null, subscription: null });
    window.location.href = "/";
  },

  refresh: async () => {
    if (!get().user) return;
    try {
      const me = await api.me();
      set({ user: me.user, wallet: me.wallet, subscription: me.subscription });
      applyFromProfile(me.user);
    } catch { /* keep current state */ }
  },

  setUser: async (patch) => {
    const updated = await api.updateProfile(patch);
    set({ user: updated });
  },
}));

/* The API layer reports rejected sessions through an event (it cannot import the
   store without a cycle); signing out here sends the user back to /auth. */
if (typeof window !== "undefined") {
  window.addEventListener(TEKA_UNAUTHORIZED_EVENT, () => {
    useAuth.setState({ user: null, wallet: null, subscription: null, loading: false });
    const current = window.location.pathname;
    if (!current.startsWith("/auth")) window.location.assign("/auth");
  });
}
