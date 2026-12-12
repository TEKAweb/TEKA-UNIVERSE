# TEKA UNIVERSE — Extensions & Developer Platform (foundation)

Status: **contract shipped, execution sandboxed by design.** This document is the
public developer contract for extending TEKA. The validator is live in code and
tested; untrusted extension code never runs with server privileges.

## What exists today

| Piece | Where | Notes |
| --- | --- | --- |
| Extension manifest schema | `server/src/extensions.js` | validated by `validateExtensionManifest()` — pure function, never throws, never executes |
| Permission model | `server/src/extensions.js` | closed enum of 4 scopes (see below) |
| Public REST contract | `docs/API.md` | the surface extensions may call **on behalf of an installing user** |
| Compatibility declaration | `engine` field | semver range against the TEKA API version |

## Extension manifest

```json
{
  "id": "com.example.tool",
  "name": "Example Tool",
  "version": "1.2.0",
  "engine": ">=1.0.0 <2.0.0",
  "permissions": ["projects:read", "manifest:write"],
  "entrypoints": [
    { "type": "panel", "id": "main" },
    { "type": "webhook", "id": "sync", "url": "https://example.com/hook" }
  ]
}
```

Rules enforced by the validator:

- `id` — reverse-DNS style (`com.vendor.product`), globally unique
- `version` — strict semver
- `engine` — `*` or a `>=x.y.z <x.y.z` range
- `permissions` — non-empty, unique, **from the closed enum below**; anything
  outside it is rejected (`server:root` grants nothing, ever)
- `entrypoints` — `panel | command | webhook`; webhooks must be **https**

## Permission scopes (closed set)

| Scope | Grants |
| --- | --- |
| `projects:read` | List and read projects owned by the installing user. |
| `manifest:write` | Propose manifest edits — always saved as reviewable versions, never silent. |
| `generations:use` | Start AI generation runs billed to the installing user's credits. |
| `cloud:read` | Read publish history for the installing user's projects. |

## Execution model (deliberate limits)

1. **No arbitrary code execution on the server.** TEKA never evaluates, spawns
   or imports third-party code inside its runtime. Panels run in the browser
   sandbox; webhooks are outbound HTTPS calls the *user* triggers.
2. **Every mutation is versioned.** Anything that touches a project manifest
   lands as a new project version the user can diff and restore.
3. **Every action is attributable.** Activity log entries record the actor.
4. **Least privilege by default.** An extension requesting no explicit scope
   gets read-only access to nothing.

## Roadmap

- Loader for approved first-party extensions (panel registration endpoint)
- Marketplace listing hand-off (`docs/ROADMAP.md` — Phase 7)
- Signed manifests + publisher identity
- Scoped extension tokens (short-lived, per-scope, revocable)
