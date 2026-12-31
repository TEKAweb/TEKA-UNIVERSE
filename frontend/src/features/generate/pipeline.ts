import type { GenerationMode } from "@/lib/types";
import type { MessageKey } from "@/i18n";

export interface ModeOption {
  value: GenerationMode;
  labelKey: MessageKey;
}

export const MODE_OPTIONS: ModeOption[] = [
  { value: "prompt_to_website", labelKey: "generate.mode.prompt_to_website" },
  { value: "screenshot_to_website", labelKey: "generate.mode.screenshot_to_website" },
  { value: "prompt_to_component", labelKey: "generate.mode.prompt_to_component" },
  { value: "prompt_to_section", labelKey: "generate.mode.prompt_to_section" },
  { value: "prompt_to_layout", labelKey: "generate.mode.prompt_to_layout" },
  { value: "ai_redesign", labelKey: "generate.mode.ai_redesign" },
  { value: "ai_refactor", labelKey: "generate.mode.ai_refactor" },
  { value: "ai_bug_fix", labelKey: "generate.mode.ai_bug_fix" },
  { value: "content_generation", labelKey: "generate.mode.content_generation" },
];

/** Credit costs mirror the backend wallet rules and the demo backend map exactly
 *  (prompt_to_layout is unmapped there too, so it uses the same 25-credit default). */
export const MODE_COSTS: Record<GenerationMode, number> = {
  prompt_to_website: 25,
  prompt_to_layout: 25,
  screenshot_to_website: 25,
  ai_redesign: 15,
  ai_refactor: 12,
  ai_bug_fix: 10,
  prompt_to_component: 8,
  prompt_to_section: 5,
  content_generation: 4,
};

export const STAGE_ORDER = [
  "intent", "requirements", "page_plan", "design_system", "components",
  "codegen", "dependency_validation", "compile", "error_detection", "refinement",
] as const;

const STAGE_KEYS = {
  intent: "generate.stage.intent",
  requirements: "generate.stage.requirements",
  page_plan: "generate.stage.page_plan",
  design_system: "generate.stage.design_system",
  components: "generate.stage.components",
  codegen: "generate.stage.codegen",
  dependency_validation: "generate.stage.dependency_validation",
  compile: "generate.stage.compile",
  error_detection: "generate.stage.error_detection",
  refinement: "generate.stage.refinement",
} as const;

export type StageStatus = "pending" | "running" | "done" | "failed";

export interface StageUi {
  key: string;
  status: StageStatus;
  ms: number | null;
}

export function initialStages(): StageUi[] {
  return STAGE_ORDER.map((key) => ({ key, status: "pending" as StageStatus, ms: null }));
}

function normalizeStatus(status: string): StageStatus {
  if (status === "done" || status === "succeeded") return "done";
  if (status === "running") return "running";
  if (status === "failed" || status === "error") return "failed";
  return "pending";
}

const ORDER_STRINGS = STAGE_ORDER as readonly string[];

/** Merge reported run stages into canonical order; unknown keys are appended as-is. */
export function mergeStages(reported: { key: string; status: string; ms: number }[]): StageUi[] {
  const byKey = new Map(reported.map((s) => [s.key, s]));
  const known = STAGE_ORDER.filter((key) => byKey.has(key)).map((key) => {
    const s = byKey.get(key);
    const status = s ? normalizeStatus(s.status) : "pending";
    const ms = s && (s.status === "done" || s.status === "succeeded") ? s.ms : null;
    return { key, status: status as StageStatus, ms };
  });
  const extra = reported
    .filter((s) => !ORDER_STRINGS.includes(s.key))
    .map((s) => ({ key: s.key, status: normalizeStatus(s.status), ms: normalizeStatus(s.status) === "done" ? s.ms : null }));
  return [...known, ...extra];
}

/** Localized stage label; unknown keys keep a humanized raw key. */
export function stageLabel(key: string, t: (key: MessageKey) => string): string {
  const known = (STAGE_KEYS as Record<string, MessageKey>)[key];
  return known ? t(known) : key.split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

export const EXAMPLE_PROMPTS: { text: string; tag: string }[] = [
  { text: "یک وبسایت رستوران لوکس به نام رامینه، تیره و شیک، با رزرو آنلاین", tag: "فارسی · رستوران" },
  { text: "یک لندینگ مینیمال برای استارتاپ نرم‌افزاری به نام کایت", tag: "فارسی · استارتاپ" },
  { text: "A luxury restaurant website for Ramine with online reservations, dark and elegant", tag: "EN · restaurant" },
  { text: "A minimal SaaS landing for a developer tool called Kite", tag: "EN · SaaS" },
];

export interface Panel {
  kind: "error" | "credits" | "quota" | "star";
  title: string;
  message: string;
}

export function prettyKey(key: string): string {
  return key.split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}
