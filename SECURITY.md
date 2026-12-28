# Security

## Scope and threat model

NIGHTLINE: VESPER CITY is a client-only 3D browser game. There is no server, user account system, authentication, database, or payment flow. Career progress, garage state, and settings are saved in the player's own `localStorage`; no player data leaves the browser.

| Surface | Assessment |
|---------|-----------|
| Authentication | Not applicable. No login or session tokens exist. |
| Injection | No SQL, shell, or template injection surface. Imported save JSON is parsed defensively, validated, and migrated with safe defaults for missing or malformed fields. |
| XSS | React renders all text; the UI does not use `dangerouslySetInnerHTML`. Three.js meshes and canvas textures consume only local constants and validated numeric or enumerated fields. |
| CORS and remote calls | Zero runtime API calls. Google Fonts are fetched at build time for static CSS bundles, not at runtime. |
| Secrets | No API keys are embedded or required. The legacy Gemini key placeholder is not used by the game and was removed. |
| Payments | Not applicable. |

## Browser hardening

Production is served over HTTPS on Vercel with a Content Security Policy set in the deployment configuration: `default-src 'self'`, `script-src 'self' 'unsafe-inline'` (required by the Next.js runtime), `style-src 'self' 'unsafe-inline'` (React inline styles), `object-src 'none'`, `base-uri 'self'`, and `frame-ancestors 'none'`. Additional headers set `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and HSTS.

## Residual risks

- Client-side save data can be edited by the player. That is inherent to an offline single-player game; there is no competitive server authority.
- Clearing browser storage resets progress. There is no account recovery path.
- WebGL2 and Web Audio depend on browser support and device graphics drivers. A WebGL error boundary reports unsupported contexts instead of crashing the page.
- `npm audit --omit=dev` reports transitive advisories in the Next.js 15 and PostCSS chain as of 29 Dec 2026. Upgrading Next.js to 16 is intentionally avoided because it is a major version change; track upstream patches.

## Reporting

Open a GitHub issue with reproduction steps and the browser and OS version. Do not include private keys or personal data.
