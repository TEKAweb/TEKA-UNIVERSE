/**
 * Typed API client (docs/API.md contract). Always live: the API server is
 * same-origin in production and proxied in dev. If the backend is unreachable
 * the UI surfaces a real error — there is no demo/mock data path anymore.
 */

import type {
  AppNotification, AuthPayload, CreditTransaction, GenerationRun, MePayload,
  Paginated, Plan, ProjectCard, ProjectFull, ProjectVersion, StatsPayload, User, Wallet, ApiErrorShape,
  AiEditResult, AgentRun, CriticApplyResult, CriticReport, PublishRecord, PublishResult,
  MarketplaceTemplate, StarGate, StarVerifyResult,
  CreditPackage, Payment, PaymentCreated, PaymentGateway, ContactChannel,
  AdminGrantResult, AdminLoginRow, AdminOverview, AdminPurchasesPage, AdminStats, AdminUserDetail, AdminUsersPage,
  ExternalDbStatus, ExternalDbSyncResult, ExternalDbTestResult,
} from "./types";
import type { Manifest } from "./manifest";
import type { UiPrefs } from "@/design-system/themes";
import { createEmptyManifest } from "./manifest";
import { getLocale } from "@/i18n";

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
/** Fired when the server rejected the stored session (401 token_invalid). */
export const TEKA_UNAUTHORIZED_EVENT = "teka:unauthorized";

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
    throw new ApiError(0, "The backend is unreachable — check your connection and try again.", "network_unreachable");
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
    /* A rejected session token signs the user out everywhere at once: the token
       is dropped and the auth store (which listens for this event) resets, so
       the app routes to sign-in instead of showing failing requests. */
    if (res.status === 401 && (code === "token_invalid" || code === "unauthenticated") && token()) {
      try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
      window.dispatchEvent(new Event(TEKA_UNAUTHORIZED_EVENT));
    }
    throw new ApiError(res.status, message, code, errors);
  }
  return (await res.json()) as T;
}

/** Cheap probe used once on boot: distinguishes "reachable but signed out" from "server down". */
export async function probeBackend(): Promise<"live" | "down"> {
  try {
    await request<{ plans: Plan[] }>("/plans", {}, 4000);
    return "live";
  } catch (err) {
    const e = err as ApiError;
    if (e.status === 0 || e.status >= 500) return "down";
    return "live";
  }
}

export const api = {
  /* auth */
  async register(name: string, email: string, password: string): Promise<AuthPayload> {
    /* the workspace language the user chose (Persian by default) travels with
       the account from the very first request — no English default to undo */
    const p = await request<AuthPayload>("/auth/register", { method: "POST", body: JSON.stringify({ name, email, password, password_confirmation: password, locale: getLocale() }) });
    setToken(p.token);
    return p;
  },
  /* ── account recovery (v5) ── */
  async forgotPassword(email: string): Promise<{ message: string; code: string }> {
    return request("/auth/password/forgot", { method: "POST", body: JSON.stringify({ email }) });
  },
  async resetPassword(token: string, password: string): Promise<AuthPayload & { message: string }> {
    return request("/auth/password/reset", { method: "POST", body: JSON.stringify({ token, password }) });
  },
  async changePassword(currentPassword: string, newPassword: string): Promise<{ message: string }> {
    return request("/me/password", { method: "POST", body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }) });
  },
  async resendVerification(): Promise<{ message: string; email_verified: boolean; delivered?: boolean }> {
    return request("/auth/email/resend", { method: "POST" });
  },
  async verifyEmail(token: string): Promise<{ message: string; email_verified: boolean; user?: User }> {
    return request("/auth/email/verify", { method: "POST", body: JSON.stringify({ token }) });
  },
  async login(email: string, password: string): Promise<AuthPayload> {
    const p = await request<AuthPayload>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
    setToken(p.token);
    return p;
  },
  async logout(): Promise<void> {
    try { await request("/auth/logout", { method: "POST" }); } catch { /* ignore */ }
    setToken(null);
  },
  async me(): Promise<MePayload> {
    return request<MePayload>("/auth/me");
  },

  /* profile + stats */
  async updateProfile(patch: Partial<Pick<User, "name" | "locale" | "theme" | "avatar_color" | "theme_preset" | "ui_prefs">>): Promise<User> {
    return request<User>("/me", { method: "PATCH", body: JSON.stringify(patch) });
  },
  async stats(): Promise<StatsPayload> {
    const me = await request<MePayload>("/auth/me");
    const s = await request<{ stats: Omit<StatsPayload["stats"], never> }>("/me/stats");
    return { ...me, stats: s.stats };
  },

  /* plans + subscription */
  async plans(): Promise<Plan[]> {
    const r = await request<{ plans: Plan[] }>("/plans");
    return r.plans;
  },
  async changePlan(): Promise<never> {
    // honest endpoint: backend returns 501 until payment integration
    return request("/me/subscription", { method: "POST", body: JSON.stringify({ plan_code: "pro" }) }, 10000);
  },

  /* ── Iranian payments (ZarinPal) ─────────────────────────────────────
     The browser never sends an amount: it picks a package and receives a
     gateway URL. Verification happens server-side on the callback. */
  async paymentPackages(): Promise<{ data: CreditPackage[]; gateway: PaymentGateway }> {
    return request<{ data: CreditPackage[]; gateway: PaymentGateway }>("/payments/packages");
  },
  async createPayment(input: { packageId?: string; planId?: string }): Promise<PaymentCreated> {
    return request<PaymentCreated>("/payments/create", { method: "POST", body: JSON.stringify(input) }, 20000);
  },
  async payment(id: string): Promise<Payment> {
    return request<Payment>(`/payments/${encodeURIComponent(id)}`);
  },
  async payments(): Promise<Payment[]> {
    const r = await request<{ data: Payment[] }>("/payments");
    return r.data;
  },

  /* ── contact channels (Telegram bot token stored encrypted server-side) ── */
  async contactChannels(): Promise<ContactChannel[]> {
    const r = await request<{ data: ContactChannel[] }>("/contact");
    return r.data;
  },
  async createContactChannel(input: { kind: "telegram"; chatId: string; botToken: string; label?: string; projectId?: string | null }): Promise<ContactChannel> {
    return request<ContactChannel>("/contact", { method: "POST", body: JSON.stringify(input) }, 15000);
  },
  async deleteContactChannel(id: string): Promise<void> {
    await request(`/contact/${encodeURIComponent(id)}`, { method: "DELETE" });
  },

  /* GitHub Star Gate — free plan unlocks once the repository star is verified */
  async starGate(): Promise<StarGate> {
    return request<StarGate>("/me/github-star");
  },
  async verifyStar(username: string): Promise<StarVerifyResult> {
    return request<StarVerifyResult>("/me/github-star/verify", { method: "POST", body: JSON.stringify({ username }) }, 12000);
  },

  /* GitHub OAuth (v1.5) — the SPA never sees the GitHub access token; the
     one-time exchange code from the callback becomes a TEKA bearer token. */
  async githubOauthStatus(): Promise<{
    configured: boolean;
    client_id: string;
    redirect_uri: string;
    user: { linked: boolean; username: string | null; linked_at: string | null } | null;
  }> {
    return request("/auth/github/status");
  },
  async githubStartLink(): Promise<{ authorize_url: string }> {
    return request("/auth/github/start", { method: "POST" }, 10000);
  },
  async githubExchange(code: string): Promise<MePayload & { token: string }> {
    return request("/auth/github/exchange", { method: "POST", body: JSON.stringify({ code }) }, 10000);
  },
  async githubUnlink(): Promise<{ user: User; message: string }> {
    return request("/auth/github/unlink", { method: "POST" }, 10000);
  },

  /* credits */
  async credits(): Promise<Wallet> {
    return request<Wallet>("/credits");
  },
  async transactions(): Promise<CreditTransaction[]> {
    const r = await request<Paginated<CreditTransaction>>("/credits/transactions");
    return r.data;
  },

  /* projects */
  async projects(params: { search?: string; category?: string; status?: string } = {}): Promise<ProjectCard[]> {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]).toString();
    const r = await request<Paginated<ProjectCard>>(`/projects${qs ? `?${qs}` : ""}`);
    return r.data;
  },
  async setProjectPinned(id: string, pinned: boolean): Promise<ProjectFull> {
    return request<ProjectFull>(`/projects/${id}`, { method: "PATCH", body: JSON.stringify({ pinned }) }, 12000);
  },
  async project(id: string): Promise<ProjectFull> {
    return request<ProjectFull>(`/projects/${id}`);
  },
  async createProject(input: { name: string; description?: string; category?: string; manifest?: Manifest }): Promise<ProjectFull> {
    return request<ProjectFull>("/projects", { method: "POST", body: JSON.stringify(input) }, 12000);
  },
  async updateProject(id: string, patch: Partial<{ name: string; description: string; category: string; status: string; manifest: Manifest }> & { autosave?: boolean }): Promise<ProjectFull> {
    return request<ProjectFull>(`/projects/${id}`, { method: "PATCH", body: JSON.stringify(patch) }, 12000);
  },
  async deleteProject(id: string): Promise<void> {
    await request(`/projects/${id}`, { method: "DELETE" });
  },
  async duplicateProject(id: string): Promise<ProjectFull> {
    return request<ProjectFull>(`/projects/${id}/duplicate`, { method: "POST" }, 12000);
  },
  async archiveProject(id: string, archived: boolean): Promise<ProjectFull> {
    return request<ProjectFull>(`/projects/${id}/${archived ? "archive" : "unarchive"}`, { method: "POST" }, 10000);
  },
  async versions(id: string): Promise<ProjectVersion[]> {
    const r = await request<Paginated<ProjectVersion>>(`/projects/${id}/versions`);
    return r.data;
  },
  async saveVersion(id: string, manifest: Manifest, message?: string): Promise<ProjectVersion> {
    return request<ProjectVersion>(`/projects/${id}/versions`, { method: "POST", body: JSON.stringify({ manifest, message }) }, 12000);
  },
  async restoreVersion(id: string, version: number): Promise<ProjectFull> {
    return request<ProjectFull>(`/projects/${id}/versions/${version}/restore`, { method: "POST" }, 12000);
  },
  async version(id: string, version: number): Promise<ProjectVersion & { manifest: Manifest }> {
    return request<ProjectVersion & { manifest: Manifest }>(`/projects/${id}/versions/${version}`, {}, 10000);
  },

  /* generations */
  async generations(): Promise<GenerationRun[]> {
    const r = await request<Paginated<GenerationRun>>("/generations");
    return r.data;
  },
  async createGeneration(input: { mode: string; prompt: string; style_direction?: string | null; language?: "en" | "fa"; reference_image?: string }): Promise<GenerationRun> {
    return request<GenerationRun>("/generations", { method: "POST", body: JSON.stringify(input) }, 12000);
  },
  async generation(id: string): Promise<GenerationRun> {
    return request<GenerationRun>(`/generations/${id}`);
  },
  async cancelGeneration(id: string): Promise<GenerationRun> {
    // refunds queued runs immediately; running runs are refunded by the worker
    return request<GenerationRun>(`/generations/${id}/cancel`, { method: "POST" }, 10000);
  },
  async acceptGeneration(id: string, name: string, category?: string): Promise<ProjectFull> {
    return request<ProjectFull>(`/generations/${id}/accept`, { method: "POST", body: JSON.stringify({ name, category }) }, 15000);
  },

  /* AI surface — natural-language edit, design critic, agent, figma import */
  /** Previewed AI edit: the current canvas manifest is sent as the base and the
   *  proposal comes back unsaved; `rejectAiEdit` refunds a rejected proposal. */
  async aiEdit(projectId: string, instruction: string, pageId?: string | null, manifest?: Manifest | null): Promise<AiEditResult> {
    return request<AiEditResult>(`/ai/projects/${projectId}/edit`, { method: "POST", body: JSON.stringify({ instruction, page_id: pageId ?? null, preview: true, manifest }) }, 45000);
  },
  async rejectAiEdit(projectId: string, chargeKey: string): Promise<{ refunded: number; balance: number }> {
    return request(`/ai/projects/${projectId}/edit/reject`, { method: "POST", body: JSON.stringify({ charge_key: chargeKey }) });
  },
  async critic(projectId: string): Promise<CriticReport> {
    return request<CriticReport>(`/ai/projects/${projectId}/critic`, { method: "POST" }, 20000);
  },
  async criticApply(projectId: string, fixCodes: string[]): Promise<CriticApplyResult> {
    return request<CriticApplyResult>(`/ai/projects/${projectId}/critic/apply`, { method: "POST", body: JSON.stringify({ fix_codes: fixCodes }) }, 20000);
  },
  async agentStart(projectId: string): Promise<AgentRun> {
    return request<AgentRun>(`/ai/projects/${projectId}/agent`, { method: "POST" }, 30000);
  },
  async agentLatest(projectId: string): Promise<AgentRun | null> {
    return request<AgentRun | null>(`/ai/projects/${projectId}/agent`, {}, 10000);
  },
  async agentExecute(runId: string, stepIds?: string[]): Promise<AgentRun> {
    return request<AgentRun>(`/ai/agent/${runId}/execute`, { method: "POST", body: JSON.stringify({ step_ids: stepIds ?? null }) }, 30000);
  },
  async agentDismiss(runId: string): Promise<AgentRun> {
    return request<AgentRun>(`/ai/agent/${runId}/dismiss`, { method: "POST" }, 10000);
  },
  async importFigma(input: { url?: string; file_key?: string; token: string; name?: string }): Promise<ProjectFull> {
    return request<ProjectFull>("/ai/import/figma", { method: "POST", body: JSON.stringify(input) }, 30000);
  },

  /* TEKA Cloud — publish, history, rollback */
  async publish(projectId: string): Promise<PublishResult> {
    return request<PublishResult>(`/projects/${projectId}/publish`, { method: "POST" }, 20000);
  },
  async publishes(projectId: string): Promise<{ data: PublishRecord[]; current: number | null }> {
    return request<{ data: PublishRecord[]; current: number | null }>(`/projects/${projectId}/publishes`, {}, 10000);
  },
  async rollbackPublish(projectId: string, version: number): Promise<PublishResult> {
    return request<PublishResult>(`/projects/${projectId}/publishes/${version}/rollback`, { method: "POST" }, 15000);
  },
  async unpublish(projectId: string): Promise<{ state: string }> {
    return request<{ state: string }>(`/projects/${projectId}/publishes`, { method: "DELETE" }, 10000);
  },

  /* Marketplace — curated engine-generated templates (spec §11) */
  async marketplaceTemplates(lang?: string): Promise<MarketplaceTemplate[]> {
    const qs = lang ? `?lang=${encodeURIComponent(lang)}` : "";
    const r = await request<{ data: MarketplaceTemplate[]; payments_status: string }>(`/marketplace/templates${qs}`, {}, 10000);
    return r.data;
  },
  async installTemplate(templateId: string, name?: string): Promise<ProjectFull> {
    return request<ProjectFull>(`/marketplace/templates/${templateId}/install`, { method: "POST", body: JSON.stringify({ name: name ?? null }) }, 15000);
  },

  /* Admin panel (docs/ADMIN.md) — server answers 403 unless the token belongs to an is_admin account */
  async adminOverview(): Promise<AdminOverview> {
    const r = await request<{ overview: AdminOverview }>("/admin/overview");
    return r.overview;
  },
  async adminStats(days: 7 | 14 | 30): Promise<AdminStats> {
    return request<AdminStats>(`/admin/stats?days=${days}`);
  },
  async adminUsers(page = 1, search = ""): Promise<AdminUsersPage> {
    const qs = new URLSearchParams({ page: String(page), ...(search ? { search } : {}) });
    return request<AdminUsersPage>(`/admin/users?${qs.toString()}`);
  },
  async adminUser(id: string): Promise<AdminUserDetail> {
    return request<AdminUserDetail>(`/admin/users/${encodeURIComponent(id)}`);
  },
  async adminGrantCredits(id: string, amount: number, reason: string): Promise<AdminGrantResult> {
    return request<AdminGrantResult>(`/admin/users/${encodeURIComponent(id)}/credits`, {
      method: "POST", body: JSON.stringify({ amount, reason }),
    }, 10000);
  },
  async adminLogins(event: string | null, limit: number): Promise<{ data: AdminLoginRow[] }> {
    const qs = new URLSearchParams({ limit: String(limit), ...(event ? { event } : {}) });
    return request<{ data: AdminLoginRow[] }>(`/admin/logins?${qs.toString()}`);
  },
  async adminPurchases(page = 1, kind: string | null = null): Promise<AdminPurchasesPage> {
    const qs = new URLSearchParams({ page: String(page), ...(kind ? { kind } : {}) });
    return request<AdminPurchasesPage>(`/admin/purchases?${qs.toString()}`);
  },
  async adminExternalDb(): Promise<ExternalDbStatus> {
    return request<ExternalDbStatus>("/admin/external-db");
  },
  async adminExternalDbSync(): Promise<ExternalDbSyncResult> {
    return request<ExternalDbSyncResult>("/admin/external-db/sync", { method: "POST" }, 30000);
  },
  async adminExternalDbTest(): Promise<ExternalDbTestResult> {
    return request<ExternalDbTestResult>("/admin/external-db/test", { method: "POST" }, 30000);
  },

  /* notifications */
  async notifications(): Promise<AppNotification[]> {
    const r = await request<Paginated<AppNotification>>("/notifications");
    return r.data;
  },
  async markNotificationRead(id: string): Promise<void> {
    await request(`/notifications/${id}/read`, { method: "POST" });
  },
  async markAllNotificationsRead(): Promise<void> {
    await request("/notifications/read-all", { method: "POST" });
  },

  /* utility */
  defaultManifest(): Manifest {
    return createEmptyManifest();
  },
};
