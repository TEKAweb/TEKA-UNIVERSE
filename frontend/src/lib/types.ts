/** TEKA UNIVERSE — API contracts (mirrors backend FormRequests / Resources, docs/API.md). */

import type { UiPrefs } from "@/design-system/themes";

export type Locale = "en" | "fa";
export type ThemeMode = "dark" | "light" | "system";

export interface User {
  id: string;
  name: string;
  email: string;
  locale: Locale;
  theme: ThemeMode;
  avatar_color: string;
  is_admin: boolean;
  created_at: string;
  github_username: string | null;
  github_star_verified_at: string | null;
  /* v1.5 — personalization studio (ui_prefs object; access token never leaves the server) */
  theme_preset: string | null;
  ui_prefs: UiPrefs | null;
  /** v5 · when the email was confirmed (null = not yet). */
  email_verified_at: string | null;
}

export interface Wallet {
  balance: number;
  monthly_allowance: number;
  allowance_reset_at: string | null;
}

export interface Plan {
  id: string;
  code: "free" | "pro" | "business";
  name: string;
  description: string | null;
  price_monthly: number | null; // legacy USD column, kept for backwards compatibility
  pricing_status: "pending_integration" | "active";
  credits_monthly: number;
  max_projects: number;
  features: Record<string, boolean>;
  /* v4 — Iran-first pricing: the checkout charges Tomans, never this USD column */
  price_tomans: number;
  price_tomans_label: string;
}

/* ── contact channels for generated sites ──────────────────────────────── */
export interface ContactChannel {
  id: string;
  kind: "telegram";
  label: string | null;
  chat_id: string | null;
  project_id: string | null;
  created_at: string;
  /* the bot token is never serialized — this only says it exists */
  configured: boolean;
}

/* ── Iranian payments (ZarinPal) ───────────────────────────────────────── */

export type PaymentStatus = "pending" | "paid" | "failed" | "canceled";

export interface CreditPackage {
  id: string;
  credits: number;
  amountTomans: number;
  popular: boolean;
  badge: string | null;
}

export interface PaymentGateway {
  gateway: "zarinpal";
  configured: boolean;
  sandbox: boolean;
  currency: "IRT";
  currency_label: string;
}

export interface Payment {
  id: string;
  amount_tomans: number;
  credits: number;
  plan_code: string | null;
  gateway: "zarinpal";
  status: PaymentStatus;
  authority: string | null;
  ref_id: string | null;
  description: string | null;
  created_at: string;
  verified_at: string | null;
  gateway_code: number | null;
}

export interface PaymentCreated {
  paymentId: string;
  amountTomans: number;
  credits: number;
  planCode: string | null;
  gateway: "zarinpal";
  paymentUrl: string;
}

export interface Subscription {
  status: "active" | "pending_star" | "pending_payment" | "canceled" | "past_due";
  current_period_start: string | null;
  current_period_end: string | null;
  plan: Plan;
}

/** GitHub Star Gate status (GET /me/github-star). */
export interface StarGate {
  repo: string;
  repo_url: string;
  required: boolean;
  verified: boolean;
  username: string | null;
  verified_at: string | null;
}

export interface StarVerifyResult {
  verified: boolean;
  newly_unlocked?: boolean;
  already_unlocked?: boolean;
  credits_granted?: number;
  username: string;
  wallet: Wallet;
  subscription: Subscription;
  user?: User;
}

export interface CreditTransaction {
  id: number;
  amount: number;
  balance_after: number;
  reason: string;
  meta: Record<string, unknown> | null;
  created_at: string;
}

export interface WorkspaceStats {
  projects_count: number;
  /* metric definition (docs/API.md): every generation run created in the
     window — an attempt, any status (queued/running/succeeded/failed/canceled) */
  generations_this_month: number;
  status_breakdown: {
    queued: number;
    running: number;
    succeeded: number;
    failed: number;
    canceled: number;
  };
  credits_balance: number;
  storage_used_kb: number;
  recent_activity: ActivityItem[];
  generations_last_14_days: { date: string; count: number }[];
}

export interface ActivityItem {
  id: number;
  action: string;
  subject_type: string | null;
  subject_id: string | null;
  meta: Record<string, unknown> | null;
  created_at: string;
}

export type ProjectCategory = "website" | "landing" | "portfolio" | "shop" | "dashboard" | "blog" | "other";
export type ProjectStatus = "draft" | "published" | "archived";

export interface ProjectCard {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  category: ProjectCategory;
  status: ProjectStatus;
  pinned?: boolean;
  tech_stack: Record<string, string>;
  updated_at: string;
  last_opened_at: string | null;
  preview_url: string | null;
  theme_direction: string | null;
  page_count: number;
}

export interface ProjectFull extends ProjectCard {
  manifest: import("./manifest").Manifest;
  created_at: string;
  capabilities?: ProjectCapabilities;
}

/* spec §4 — honest record of what the generated product supports (server-computed) */
export interface ProjectCapabilities {
  product_type: string;
  generated_with: string;
  pages: number;
  page_paths: string[];
  structure: { hero: boolean; footer: boolean; sections: number };
  navigation: { supported: boolean; kind: string; entries: number };
  interactions: { anchor_navigation: boolean; hover_states: boolean; scroll_animations: boolean; animation_blocks: number };
  responsive: { supported: boolean; preview_devices: string[] };
  i18n: { language: string; direction: string; rtl_ready: boolean; note: string };
  backend_features: Record<string, { supported: boolean; note: string }>;
  hosting: { supported: boolean; target: string; kind: string; url_kind: string };
  export: { supported: boolean; format: string; external_dependencies: string };
  computed_at: string;
}

export interface ProjectVersion {
  id: number;
  version: number;
  message: string | null;
  created_at: string;
}

export type GenerationMode =
  | "prompt_to_website"
  | "prompt_to_component"
  | "prompt_to_section"
  | "prompt_to_layout"
  | "screenshot_to_website"
  | "ai_redesign"
  | "ai_refactor"
  | "ai_bug_fix"
  | "content_generation";

export type GenerationStatus = "queued" | "running" | "succeeded" | "failed" | "canceled";

export interface GenerationEvent {
  id: number;
  stage: string;
  message: string;
  level: "info" | "warning" | "error";
  payload: Record<string, unknown> | null;
  created_at: string;
}

export interface GenerationRun {
  id: string;
  mode: GenerationMode;
  prompt: string;
  style_direction: string | null;
  language: Locale;
  status: GenerationStatus;
  driver: string | null;
  stages: { key: string; status: string; ms: number }[];
  result_manifest: import("./manifest").Manifest | null;
  result_pages: string[] | null;
  tokens_in: number;
  tokens_out: number;
  credits_spent: number;
  error: string | null;
  preview_url: string | null;
  created_at: string;
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown> | null;
  read_at: string | null;
  created_at: string;
}

/* ── Design Intelligence ── */
export interface CriticFinding {
  code: string;
  severity: "critical" | "warning" | "info";
  message: string;
  pageId?: string;
  blockId?: string;
  fix?: string;
  ratio?: number;
}

export interface CriticFix {
  code: string;
  label: string;
}

export interface CriticReport {
  score: number;
  findings: CriticFinding[];
  fixes: CriticFix[];
  compile_ok: boolean;
  audited_at: string;
}

export interface AiEditResult {
  manifest: import("./manifest").Manifest;
  /** Absent for previewed edits (nothing is saved until the user applies). */
  version?: number;
  driver: string;
  applied: string[];
  skipped: string[];
  credits_spent: number;
  preview?: boolean;
  /** Identifies the preview charge so a rejection can refund it exactly once. */
  charge_key?: string;
}

export interface CriticApplyResult {
  manifest: import("./manifest").Manifest;
  applied: string[];
  changes: string[];
  version: number;
  critique: CriticReport;
}

/* ── TEKA Agent ── */
export interface AgentPlanStep {
  id: string;
  code: string;
  risk: "safe" | "review";
  label: string;
  affects: number;
}

export interface AgentRun {
  id: string;
  project_id: string;
  status: "awaiting_approval" | "completed" | "dismissed";
  findings: CriticFinding[];
  plan: AgentPlanStep[];
  steps: { key: string; ms: number; detail: string }[];
  executed: {
    applied: string[]; changes: string[]; version?: number; note?: string;
    verification?: AgentVerification | null;
  } | null;
  created_at: string;
  finished_at: string | null;
}

/* post-execution re-validation the agent runs against its own result (§7) */
export interface AgentVerification {
  score_before: number;
  score_after: number;
  structural_errors_before: number;
  structural_errors_after: number;
  pages_rendered: string;
  regression: boolean;
}

/* ── TEKA Cloud ── */
export interface PublishDiagnostics {
  checked_at: string;
  manifest_valid: boolean;
  structural_errors: number;
  pages: { page: string; ok: boolean; bytes: number }[];
  design_score: number;
  critical_findings: number;
  duration_ms: number;
}

export interface PublishRecord {
  id: string;
  version: number;
  token: string;
  active: boolean;
  publish_url: string;
  published_at: string;
  diagnostics: PublishDiagnostics | null;
}

export interface PublishResult {
  publish_url: string;
  version: number;
  published_at: string;
  state: string;
  diagnostics?: PublishDiagnostics;
}

export interface Paginated<T> {
  data: T[];
  meta?: { current_page: number; last_page: number; per_page: number; total: number };
}

export interface AuthPayload {
  user: User;
  token: string;
}

export interface MePayload {
  user: User;
  wallet: Wallet;
  subscription: Subscription;
}

export interface StatsPayload {
  user: User;
  wallet: Wallet;
  subscription: Subscription;
  stats: WorkspaceStats;
}

export interface ApiErrorShape {
  message: string;
  code?: string;
  errors?: Record<string, string[]>;
  status: number;
}

/* ── Marketplace (spec §11) ── */
export interface MarketplaceTemplate {
  name_en?: string;
  featured_iran?: boolean;
  badge?: string | null;
  language?: "fa" | "en";
  id: string;
  name: string;
  description: string;
  category: string;
  style_direction: string;
  page_count: number;
  block_count: number;
  preview: {
    palette: { bg: string; text: string; accent: string; muted: string; mode: string };
    fonts: { display: string; body: string };
    radius: number;
    direction: "ltr" | "rtl";
    pages: { name: string; blocks: string[] }[];
  };
}

/* ── Admin panel (v1.4, docs/ADMIN.md) — every value is a real server-side
      aggregate over the live database; the panel never simulates data. ── */
export interface AdminOverview {
  users_total: number;
  users_today: number;
  users_7d: number;
  admins_total: number;
  star_pending: number;
  projects_total: number;
  generations_total: number;
  generations_24h: number;
  generations_active: number;
  credits_outstanding: number;
  credits_spent_total: number;
  logins_today: number;
  logins_7d: number;
  failed_logins_24h: number;
  publishes_total: number;
  installs_total: number;
  external_db: "connected" | "not_configured";
  generated_at: string;
}

export interface AdminStatsPoint {
  date: string;
  signups: number;
  logins: number;
  failed_logins: number;
  generations: number;
  credits_granted: number;
}

export interface AdminStats {
  days: number;
  series: AdminStatsPoint[];
}

export interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  locale: Locale;
  theme: ThemeMode;
  is_admin: boolean;
  plan_code: string;
  sub_status: string;
  balance: number;
  projects_count: number;
  github_username: string | null;
  star_verified: boolean;
  created_at: string;
  last_login_at: string | null;
}

export interface AdminUsersPage {
  data: AdminUserRow[];
  total: number;
  page: number;
  pages: number;
}

export interface AdminUserProject {
  id: string;
  name: string;
  status: string;
  category: string;
  created_at: string;
  updated_at: string;
}

export interface AdminUserRun {
  id: string;
  mode: string;
  status: string;
  credits_spent: number;
  error: string | null;
  created_at: string;
  finished_at: string | null;
}

export interface AdminLoginRow {
  id: number;
  user_id: string | null;
  email: string;
  event: "register" | "login" | "login_failed" | "logout";
  ip: string | null;
  user_agent: string | null;
  created_at: string;
  name?: string | null;
}

export interface AdminPurchaseRow {
  id: number;
  user_id: string;
  amount: number;
  balance_after: number;
  reason: string;
  meta: Record<string, unknown> | null;
  created_at: string;
  email?: string | null;
  name?: string | null;
  kind: "grant" | "spend" | "refund";
}

export interface AdminPurchasesPage {
  data: AdminPurchaseRow[];
  total: number;
  page: number;
  pages: number;
  totals: { granted: number; spent: number; refunds: number; transactions: number };
  payments_status: string;
}

export interface AdminGrantResult {
  granted: number;
  balance: number;
  user_id: string;
}

export interface AdminUserDetail {
  user: User;
  wallet: Wallet;
  subscription: Subscription;
  projects: AdminUserProject[];
  generations: AdminUserRun[];
  logins: AdminLoginRow[];
  activity: ActivityItem[];
}

export interface ExternalDbStatus {
  configured: boolean;
  provider: string;
  base: string | null;
  mirrored_tables: string[];
  interval_seconds: number;
  last_sync_at?: string | null;
  last_error?: string | null;
  consecutive_failures?: number;
  watermarks: Record<string, { watermark: string; synced_rows: number; updated_at: string | null }>;
  checked_at: string;
}

export interface ExternalDbSyncResult {
  configured: boolean;
  ok?: boolean;
  duration_ms?: number;
  tables?: Record<string, { ok: boolean; rows: number; error?: string }>;
  error?: string;
  message?: string;
}

export interface ExternalDbTestResult {
  configured: boolean;
  reachable: boolean;
  base?: string;
  root_status?: number;
  tables?: Record<string, string>;
  all_tables_ok?: boolean;
  checked_at?: string;
  message?: string;
  root_error?: string;
}
