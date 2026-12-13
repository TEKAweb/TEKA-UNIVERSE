/**
 * Test-only helper — PostgreSQL test isolation.
 *
 * Two layers, both no-ops on SQLite (where per-test TEKA_DATA_DIR scratch
 * dirs already provide isolation):
 *   1. Side-effect import: gives the TEST FILE its own schema for in-process
 *      database access (features/local-engine suites).
 *   2. `childDbEnv()`: every spawned child server gets its OWN schema via its
 *      DATABASE_URL, exactly like its own scratch data dir — durable state
 *      (rate-limit counters, sessions, users) never leaks between suites.
 *
 * The store provisions an empty schema on first connect (see initStore), so
 * no pre-creation is needed here.
 */

const FILE_URL = process.env.DATABASE_URL ?? "";
if (/^(postgres|postgresql):\/\//.test(FILE_URL)) {
  const schema = `teka_t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const joiner = FILE_URL.includes("?") ? "&" : "?";
  process.env.DATABASE_URL = `${FILE_URL}${joiner}options=-c%20search_path%3D${schema}%2Cpublic`;
}

export function childDbEnv() {
  const url = process.env.DATABASE_URL ?? "";
  if (!/^(postgres|postgresql):\/\//.test(url)) return {};
  const schema = `teka_c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const joiner = url.includes("?") ? "&" : "?";
  return { DATABASE_URL: `${url}${joiner}options=-c%20search_path%3D${schema}%2Cpublic` };
}
