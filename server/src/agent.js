/**
 * TEKA UNIVERSE — TEKA Agent: analyze → propose → await approval → execute → report.
 *
 * A real multi-step local agent over the actual project:
 *   1. audit  — the deterministic design critic + render integrity + link checks
 *   2. plan   — ordered, risk-rated fix steps derived from the findings
 *   3. the user approves (or dismisses) — nothing is applied behind their back
 *   4. execute — approved ops land as a new versioned manifest snapshot
 *   5. report — the executed diff is recorded on the run
 * The plan only contains mechanically verifiable ops from intelligence.js.
 */

import { db, pushActivity, pushNotification } from "./db.js";
import { newId, nowIso } from "./util.js";
import { critiqueManifest, applyCriticFixes, saveManifestVersion } from "./intelligence.js";
import { manifestToHtml, validateManifest } from "../dist/shared.mjs";

/** Runs the audit + planning steps and stores an agent run awaiting approval. */
export async function startAgentRun(project, userId) {
  const manifest = JSON.parse(project.manifest);
  const t0 = Date.now();
  const steps = [];

  // step 1 — audit
  const s0 = Date.now();
  const critic = critiqueManifest(manifest);
  steps.push({ key: "audit", ms: Date.now() - s0, detail: `${critic.findings.length} finding(s), score ${critic.score}` });

  // step 2 — integrity: every page renders + structural gate
  const s1 = Date.now();
  let rendered = 0;
  for (const page of manifest.pages) {
    try {
      const html = manifestToHtml(manifest, page.id, { mode: "static" });
      if (/<\/html>\s*$/i.test(html.trim())) rendered++;
    } catch { /* recorded in findings by the critic */ }
  }
  const structureErrors = validateManifest(manifest);
  steps.push({ key: "integrity", ms: Date.now() - s1, detail: `${rendered}/${manifest.pages.length} page(s) render clean, ${structureErrors.length} structural error(s)` });

  // step 3 — plan: only mechanically verifiable fixes, ordered by severity
  const s2 = Date.now();
  const severityRank = { critical: 0, warning: 1, info: 2 };
  const fixFindings = critic.findings.filter((f) => f.fix);
  const orderedCodes = [...new Set(fixFindings
    .sort((a, b) => (severityRank[a.severity] ?? 9) - (severityRank[b.severity] ?? 9))
    .map((f) => f.fix))];
  const plan = orderedCodes.map((code, i) => ({
    id: `st_${i + 1}`,
    code,
    risk: code === "drop_empty_blocks" || code === "dedupe_hero" ? "review" : "safe",
    label: FIX_LABELS[code] ?? code,
    affects: fixFindings.filter((f) => f.fix === code).length,
  }));
  steps.push({ key: "plan", ms: Date.now() - s2, detail: `${plan.length} step(s) proposed` });

  const id = newId("ag");
  await db.run(
    `INSERT INTO agent_runs (id, project_id, user_id, status, findings, plan, steps, created_at)
     VALUES (?, ?, ?, 'awaiting_approval', ?, ?, ?, ?)`,
    [id, project.id, userId, JSON.stringify(critic.findings), JSON.stringify(plan), JSON.stringify(steps), nowIso()],
  );

  await pushActivity(userId, "agent.started", "project", project.id, { run: id, findings: critic.findings.length });
  return {
    id, project_id: project.id, status: "awaiting_approval",
    findings: critic.findings, plan, steps,
    score: critic.score, compile_ok: critic.compile_ok,
    created_at: nowIso(), finished_at: null, executed: null,
  };
}

/** Executes the approved plan steps on the project (versioned, exactly once). */
export async function executeAgentRun(run, project, userId, approvedStepIds) {
  if (run.status !== "awaiting_approval") {
    return { ok: false, error: `Run is already ${run.status}.` };
  }
  const plan = typeof run.plan === "string" ? JSON.parse(run.plan) : run.plan;
  const findings = typeof run.findings === "string" ? JSON.parse(run.findings) : run.findings;
  const steps = typeof run.steps === "string" ? JSON.parse(run.steps) : run.steps;
  const t0 = Date.now();
  steps.push({ key: "execute", ms: 0, detail: "applying approved steps" });

  const wanted = Array.isArray(approvedStepIds) && approvedStepIds.length
    ? plan.filter((p) => approvedStepIds.includes(p.id))
    : plan.filter((p) => p.risk === "safe");
  if (wanted.length === 0) {
    await db.run(
      "UPDATE agent_runs SET status = 'completed', finished_at = ?, executed = ? WHERE id = ?",
      [nowIso(), JSON.stringify({ applied: [], changes: [], note: "nothing approved" }), run.id],
    );
    return { ok: true, applied: [], changes: [], note: "No steps were approved — the project was not modified." };
  }

  const manifest = JSON.parse(project.manifest);

  // pre-execution baseline — the verification stage measures against this
  const before = critiqueManifest(manifest);
  const structureBefore = validateManifest(manifest).length;

  const { manifest: next, applied, changes } = applyCriticFixes(manifest, wanted.map((p) => p.code), findings);
  const version = await saveManifestVersion(project, next, `TEKA Agent: ${changes.slice(0, 2).join(", ")}${changes.length > 2 ? ` +${changes.length - 2}` : ""}`, userId);

  // step — verify: re-run the critic + structural gate on the result (the agent's "test" stage)
  const s3 = Date.now();
  const after = critiqueManifest(next);
  const structureAfter = validateManifest(next).length;
  let renderedAfter = 0;
  for (const page of next.pages) {
    try {
      const html = manifestToHtml(next, page.id, { mode: "static" });
      if (/<\/html>\s*$/i.test(html.trim())) renderedAfter++;
    } catch { /* counted in findings */ }
  }
  const regression = after.score < before.score || structureAfter > structureBefore;
  const verification = {
    score_before: before.score,
    score_after: after.score,
    structural_errors_before: structureBefore,
    structural_errors_after: structureAfter,
    pages_rendered: `${renderedAfter}/${next.pages.length}`,
    regression,
  };
  const verifyDetail = regression
    ? `REGRESSION: score ${before.score}→${after.score}, structural ${structureBefore}→${structureAfter} — restore version ${version} or re-run the agent`
    : `verified: score ${before.score}→${after.score}, structural ${structureBefore}→${structureAfter}, ${renderedAfter}/${next.pages.length} pages render`;

  const execSteps = [...steps];
  execSteps[execSteps.length - 1] = { key: "execute", ms: Date.now() - t0, detail: `${applied.length} step(s) applied as version ${version}` };
  execSteps.push({ key: "verify", ms: Date.now() - s3, detail: verifyDetail });
  execSteps.push({ key: "report", ms: 0, detail: changes.join(" · ") || "no changes" });

  await db.run(
    "UPDATE agent_runs SET status = 'completed', finished_at = ?, executed = ?, steps = ? WHERE id = ?",
    [nowIso(), JSON.stringify({ applied, changes, version, verification }), JSON.stringify(execSteps), run.id],
  );

  await pushActivity(userId, "agent.executed", "project", project.id, { run: run.id, version, applied, regression });
  await pushNotification(userId, "agent_completed", regression
    ? "TEKA Agent finished — regression detected"
    : "TEKA Agent finished",
    regression
      ? `The applied fixes regressed "${project.name}" (score ${before.score}→${after.score}). Version ${version} is saved — restore it in the Visual Studio.`
      : `${applied.length} fix(es) applied to "${project.name}" as version ${version} (verified: score ${before.score}→${after.score}). Review the diff in the Visual Studio.`);

  return { ok: true, applied, changes, version, verification, steps: execSteps };
}

export function agentRunShape(row) {
  return {
    id: row.id,
    project_id: row.project_id,
    status: row.status,
    findings: JSON.parse(row.findings ?? "[]"),
    plan: JSON.parse(row.plan ?? "[]"),
    steps: JSON.parse(row.steps ?? "[]"),
    executed: row.executed ? JSON.parse(row.executed) : null,
    created_at: row.created_at,
    finished_at: row.finished_at,
  };
}

const FIX_LABELS = {
  add_footer: "Add the missing footer",
  add_hero: "Add a hero section",
  dedupe_hero: "Keep a single hero per page",
  drop_empty_blocks: "Remove empty blocks",
  fix_placeholder: "Regenerate placeholder copy",
  fix_nav_links: "Point nav links at real pages",
  fix_rtl_fonts: "Switch to Vazirmatn + RTL",
  fix_duplicate_paths: "Make page paths unique",
};
