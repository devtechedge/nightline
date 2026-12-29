# Security Policy

## Scope

**NIGHTLINE: VESPER CITY** is a pure client-side 3D street racing game built with Next.js App Router, React, TypeScript, and Three.js. It runs entirely in the browser:

- No backend database, server API routes, or external data collection endpoints
- No user accounts, authentication flows, cookies, or session tokens
- No server-side secrets, API keys, or third-party analytics scripts required at runtime
- All player progress, vehicles, upgrades, vinyl liveries, and settings are stored locally in browser `localStorage`

## Controls in Place

### Save Import Validation
Players can export and import JSON save files from the Settings modal. Imported data passes through `importSaveJson` and `validateAndMigrateSave` in `lib/game/storage.ts`:

- Rejects malformed JSON without crashing or overwriting the active save
- Clamps numeric fields (`cash`, `reputation`, `career.week`, vehicle `wins`, and `distanceKm`) to finite, non-negative bounds
- Restricts `ownedVehicles` keys to known vehicle IDs defined in `lib/data/vehicles.ts`
- Guarantees a valid starter vehicle fallback so corrupted saves never leave the app in an unplayable state
- Caps imported vinyl decal arrays to 12 entries and truncates `playerName` to 28 characters

### Browser Security Headers
Deployment configuration in `vercel.json` sends strict HTTP response headers:

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
- `Content-Security-Policy` restricting scripts, styles, fonts, images, and connections to same-origin (`'self'`) plus `data:` / `blob:` assets needed by WebGL procedural textures and audio synthesis (`'unsafe-inline'` is retained where required by Next.js App Router hydration scripts and inline style attributes)

### Dependency and Supply-Chain Hygiene
- Automated weekly dependency updates are configured in `.github/dependabot.yml` for both `bun` and `github-actions`, grouping patch and minor updates while ignoring major version bumps for deliberate manual upgrades.
- Continuous integration in `.github/workflows/ci.yml` installs with `--frozen-lockfile` and runs typecheck, unit tests, lint, and production build checks.

## Accepted Residual Risks

- **Local Save Integrity**: Because saves live in browser `localStorage`, users can manually edit their own cash, reputation, or unlocked vehicles in DevTools. There is no multiplayer mode, shared leaderboard, or monetary value tied to local saves.
- **No Automated Runtime CSP Nonces**: Using a static `vercel.json` CSP with `'unsafe-inline'` avoids dynamic middleware latency for a pure client-side app; introducing user-generated HTML or remote scripts in the future would require moving to nonce-based CSP and strict HTML sanitization.
- **Template Dependencies**: Starter workspace dependencies that are not imported by the game remain pinned in the lockfile until pruned in a dedicated maintenance PR.

## Reporting a Vulnerability

If you discover a security issue in this repository (such as an XSS vector, unsafe save-import handling, or a vulnerable transitive dependency), please open a private security advisory through GitHub Security Advisories on the repository rather than filing a public issue.

Please include:

1. A clear description of the issue and affected area
2. Steps to reproduce or a minimal proof of concept
3. Any suggested mitigation if known

Reports will be reviewed and addressed on a best-effort basis.
