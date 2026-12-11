/**
 * Typed API client (docs/API.md contract) with an honest offline strategy:
 * when the backend is unreachable, the SAME repository interface is served by
 * a clearly-labelled demo backend (localStorage) — UI always shows a
 * "demo data" badge in that mode. Never pretends to be a live server.
 */

import type {
  AppNotification, AuthPayload, CreditTransaction, GenerationRun, MePayload,
  Paginated, Plan, ProjectCard, ProjectFull, ProjectVersion, StatsPayload, User, Wallet, ApiErrorShape,
} from "./types";
import type { Manifest } from "./manifest";
import { createEmptyManifest } from "./manifest";
import { demoBackend } from "./demoBackend";

export type ApiMode = "live" | "demo";

export class ApiError extends Error implements ApiErrorShape {
  status: number;
  code?: string;
  errors?: Record<string, string[]>;
  constructor(status: number, message: string, code?: string, errors?: Record<string, string[]>) {
    super(message);
    this.status = status;
    this.code = code;
    this.errors = errors;
  }
}

const BASE = (import.meta.env?.VITE_API_URL as string | undefined) ?? "/api/v1";
const TOKEN_KEY = "teka.token";

function token(): string | null {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}
export function setToken(t: string | null): void {
  try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
}

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 8000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        "Accept": "application/json",
        "Content-Type": "application/json",
        ...(token() ? { Authorization: `Bearer ${token()}` } : {}),
        ...(init.headers ?? {}),
      },
    });
  } catch {
    clearTimeout(timer);
    throw new ApiError(0, "network-unreachable", "network_unreachable");
  }
  clearTimeout(timer);
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    let code: string | undefined;
    let errors: Record<string, string[]> | undefined;
    try {
      const body = (await res.json()) as { message?: string; code?: string; errors?: Record<string, string[]> };
      message = body.message ?? message;
      code = body.code;
      errors = body.errors;
    } catch { /* keep defaults */ }
    throw new ApiError(res.status, message, code, errors);
  }
  return (await res.json()) as T;
}

/* ─────────────────────────── demo detection ─────────────────────────── */

let mode: ApiMode = "live";
let modeDecided = false;

export function apiMode(): ApiMode {
  return mode;
}

/** Try a cheap authenticated probe once per page load; decide live vs demo. */
export async function decideMode(): Promise<ApiMode> {
  if (modeDecided) return mode;
  modeDecided = true;
  if (token()) {
    try {
      await request<MePayload>("/auth/me", {}, 4000);
      mode = "live";
      return mode;
    } catch (err) {
      const e = err as ApiError;
      if (e.status === 401) {
        setToken(null);
        mode = "live"; // server IS reachable, just unauthenticated
        return mode;
      }
      // network-unreachable or 5xx → demo
      mode = "demo";
      return mode;
    }
  }
  // no token: ping plans (public endpoint)
  try {
    await request<{ plans: Plan[] }>("/plans", {}, 4000);
    mode = "live";
  } catch {
    mode = "demo";
  }
  return mode;
}

/* ─────────────────────────── repository ─────────────────────────── */

export const api = {
  /* auth */
  async register(name: string, email: string, password: string): Promise<AuthPayload> {
    if (mode === "demo") throw new ApiError(0, "demo-mode", "demo_mode");
    const p = await request<AuthPayload>("/auth/register", { method: "POST", body: JSON.stringify({ name, email, password, password_confirmation: password }) });
    setToken(p.token);
    return p;
  },
  async login(email: string, password: string): Promise<AuthPayload> {
    if (mode === "demo") throw new ApiError(0, "demo-mode", "demo_mode");
    const p = await request<AuthPayload>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
    setToken(p.token);
    return p;
  },
  async logout(): Promise<void> {
    if (mode === "live") { try { await request("/auth/logout", { method: "POST" }); } catch { /* ignore */ } }
    setToken(null);
  },
  async me(): Promise<MePayload> {
    if (mode === "demo") return demoBackend.me();
    return request<MePayload>("/auth/me");
  },

  /* profile + stats */
  async updateProfile(patch: Partial<Pick<User, "name" | "locale" | "theme" | "avatar_color">>): Promise<User> {
    if (mode === "demo") return demoBackend.updateProfile(patch);
    return request<User>("/me", { method: "PATCH", body: JSON.stringify(patch) });
  },
  async stats(): Promise<StatsPayload> {
    if (mode === "demo") return demoBackend.stats();
    const me = await request<MePayload>("/auth/me");
    const s = await request<{ stats: Omit<StatsPayload["stats"], never> }>("/me/stats");
    return { ...me, stats: s.stats };
  },

  /* plans + subscription */
  async plans(): Promise<Plan[]> {
    if (mode === "demo") return demoBackend.plans();
    const r = await request<{ plans: Plan[] }>("/plans");
    return r.plans;
  },
  async changePlan(): Promise<never> {
    // honest endpoint: backend returns 501 until payment integration
    if (mode === "demo") throw new ApiError(501, "Payment integration is pending — demo wallet stays as-is.", "payments_pending_integration");
    return request("/me/subscription", { method: "POST", body: JSON.stringify({ plan_code: "pro" }) }, 10000);
  },

  /* credits */
  async credits(): Promise<Wallet> {
    if (mode === "demo") return demoBackend.credits();
    return request<Wallet>("/credits");
  },
  async transactions(): Promise<CreditTransaction[]> {
    if (mode === "demo") return demoBackend.transactions();
    const r = await request<Paginated<CreditTransaction>>("/credits/transactions");
    return r.data;
  },

  /* projects */
  async projects(params: { search?: string; category?: string; status?: string } = {}): Promise<ProjectCard[]> {
    if (mode === "demo") return demoBackend.projects(params);
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]).toString();
    const r = await request<Paginated<ProjectCard>>(`/projects${qs ? `?${qs}` : ""}`);
    return r.data;
  },
  async project(id: string): Promise<ProjectFull> {
    if (mode === "demo") return demoBackend.project(id);
    return request<ProjectFull>(`/projects/${id}`);
  },
  async createProject(input: { name: string; description?: string; category?: string; manifest?: Manifest }): Promise<ProjectFull> {
    if (mode === "demo") return demoBackend.createProject(input);
    return request<ProjectFull>("/projects", { method: "POST", body: JSON.stringify(input) }, 12000);
  },
  async updateProject(id: string, patch: Partial<{ name: string; description: string; category: string; status: string; manifest: Manifest }>): Promise<ProjectFull> {
    if (mode === "demo") return demoBackend.updateProject(id, patch);
    return request<ProjectFull>(`/projects/${id}`, { method: "PATCH", body: JSON.stringify(patch) }, 12000);
  },
  async deleteProject(id: string): Promise<void> {
    if (mode === "demo") return demoBackend.deleteProject(id);
    await request(`/projects/${id}`, { method: "DELETE" });
  },
  async duplicateProject(id: string): Promise<ProjectFull> {
    if (mode === "demo") return demoBackend.duplicateProject(id);
    return request<ProjectFull>(`/projects/${id}/duplicate`, { method: "POST" }, 12000);
  },
  async archiveProject(id: string, archived: boolean): Promise<ProjectFull> {
    if (mode === "demo") return demoBackend.archiveProject(id, archived);
    return request<ProjectFull>(`/projects/${id}/${archived ? "archive" : "unarchive"}`, { method: "POST" }, 10000);
  },
  async versions(id: string): Promise<ProjectVersion[]> {
    if (mode === "demo") return demoBackend.versions(id);
    const r = await request<Paginated<ProjectVersion>>(`/projects/${id}/versions`);
    return r.data;
  },
  async saveVersion(id: string, manifest: Manifest, message?: string): Promise<ProjectVersion> {
    if (mode === "demo") return demoBackend.saveVersion(id, manifest, message);
    return request<ProjectVersion>(`/projects/${id}/versions`, { method: "POST", body: JSON.stringify({ manifest, message }) }, 12000);
  },
  async restoreVersion(id: string, version: number): Promise<ProjectFull> {
    if (mode === "demo") return demoBackend.restoreVersion(id, version);
    return request<ProjectFull>(`/projects/${id}/versions/${version}/restore`, { method: "POST" }, 12000);
  },

  /* generations */
  async generations(): Promise<GenerationRun[]> {
    if (mode === "demo") return demoBackend.generations();
    const r = await request<Paginated<GenerationRun>>("/generations");
    return r.data;
  },
  async createGeneration(input: { mode: string; prompt: string; style_direction?: string | null; language?: "en" | "fa" }): Promise<GenerationRun> {
    if (mode === "demo") return demoBackend.createGeneration(input);
    return request<GenerationRun>("/generations", { method: "POST", body: JSON.stringify(input) }, 12000);
  },
  async generation(id: string): Promise<GenerationRun> {
    if (mode === "demo") return demoBackend.generation(id);
    return request<GenerationRun>(`/generations/${id}`);
  },
  async acceptGeneration(id: string, name: string, category?: string): Promise<ProjectFull> {
    if (mode === "demo") return demoBackend.acceptGeneration(id, name, category);
    return request<ProjectFull>(`/generations/${id}/accept`, { method: "POST", body: JSON.stringify({ name, category }) }, 15000);
  },

  /* notifications */
  async notifications(): Promise<AppNotification[]> {
    if (mode === "demo") return demoBackend.notifications();
    const r = await request<Paginated<AppNotification>>("/notifications");
    return r.data;
  },
  async markNotificationRead(id: string): Promise<void> {
    if (mode === "demo") return demoBackend.markNotificationRead(id);
    await request(`/notifications/${id}/read`, { method: "POST" });
  },
  async markAllNotificationsRead(): Promise<void> {
    if (mode === "demo") return demoBackend.markAllNotificationsRead();
    await request("/notifications/read-all", { method: "POST" });
  },

  /* utility */
  defaultManifest(): Manifest {
    return createEmptyManifest();
  },
};
