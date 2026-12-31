/**
 * Session rejection (v5): when the server answers 401 token_invalid, the stored
 * token is dropped, the auth store resets and the app heads to sign-in — no
 * page keeps retrying with a dead token. Ordinary 401s on sign-in endpoints
 * (no token stored) do nothing.
 */

import { describe, test, expect, vi, afterEach } from "vitest";
import { api, ApiError, setToken, TEKA_UNAUTHORIZED_EVENT } from "@/lib/api";
import { useAuth } from "@/stores/auth";

function respond(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

afterEach(() => { vi.restoreAllMocks(); window.localStorage.clear(); });

describe("rejected sessions", () => {
  test("a stored token rejected with token_invalid signs the user out and notifies the app", async () => {
    setToken("stale-token");
    useAuth.setState({ user: { id: "u", name: "n", email: "e@x.io", locale: "fa", theme: "dark", avatar_color: "#000000", is_admin: false, created_at: "", github_username: null, github_star_verified_at: null, theme_preset: null, ui_prefs: null, email_verified_at: null } });
    const heard = vi.fn();
    window.addEventListener(TEKA_UNAUTHORIZED_EVENT, heard, { once: true });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(respond(401, { message: "Session expired or token invalid — sign in again.", code: "token_invalid" }));
    await expect(api.me()).rejects.toBeInstanceOf(ApiError);
    expect(window.localStorage.getItem("teka.token")).toBeNull();
    expect(heard).toHaveBeenCalledTimes(1);
  });

  test("an unrelated 401 while signed out leaves things alone", async () => {
    const heard = vi.fn();
    window.addEventListener(TEKA_UNAUTHORIZED_EVENT, heard);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(respond(401, { message: "Unauthenticated.", code: "unauthenticated" }));
    await expect(api.me()).rejects.toBeInstanceOf(ApiError);
    expect(heard).not.toHaveBeenCalled();
    window.removeEventListener(TEKA_UNAUTHORIZED_EVENT, heard);
  });

  test("server errors never trigger a sign-out", async () => {
    setToken("live-token");
    const heard = vi.fn();
    window.addEventListener(TEKA_UNAUTHORIZED_EVENT, heard);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(respond(503, { message: "Database unavailable.", code: "database_unavailable" }));
    await expect(api.me()).rejects.toBeInstanceOf(ApiError);
    expect(heard).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("teka.token")).toBe("live-token");
    window.removeEventListener(TEKA_UNAUTHORIZED_EVENT, heard);
  });
});
