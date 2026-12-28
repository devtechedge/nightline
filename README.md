# NIGHTLINE: VESPER CITY

A client-side 3D open-world street racing game set across six neon-lit districts of Vesper City, with a four-week career campaign, deep garage customization, and police Heat pursuits that run entirely in the browser.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Vercel-black?logo=vercel)](https://nightline-vesper-city.vercel.app)
[![CI](https://github.com/devtechedge/nightline/actions/workflows/ci.yml/badge.svg)](https://github.com/devtechedge/nightline/actions/workflows/ci.yml)
[![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=next.js)](https://nextjs.org/)
[![Three.js](https://img.shields.io/badge/Three.js-0.188-black?logo=three.js)](https://threejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?logo=typescript)](https://www.typescriptlang.org/)
[![License](https://img.shields.io/badge/License-MIT-green)](LICENSE)

---

## Live Demo

**https://nightline-vesper-city.vercel.app**

> **Status:** Fully playable client-side build hosted on Vercel. Career progress, rep, cash, garage upgrades, and settings are stored in your browser's `localStorage` and reset if you clear site data. There is no account system and no backend. The game uses a fixed dark neon UI palette suited to night driving, with hover-reveal overlay scrollbars on panels.

---

## Screenshots

| Night street driving | Daylight street racing |
|------------------------|------------------------|
| ![Night street driving](docs/screenshots/02-night-driving.png) | ![Daylight street racing](docs/screenshots/03-daylight-driving.png) |

| Garage showroom turntable | Four-week career campaign |
|---------------------------|---------------------------|
| ![Garage showroom turntable](docs/screenshots/04-garage.png) | ![Four-week career campaign](docs/screenshots/05-career.png) |

---

## Features

- **Six interconnected districts:** Downtown, Harbor, Neon Quarter, Meridian Coast, Crown Heights, and Airport with custom driving physics, manual or automatic transmission, and multiple camera views.
- **Four-week career campaign:** 21 events spanning circuit, sprint, time trial, drift, drag, highway speed, rival, interception, stunt, and extraction formats, gated by reputation.
- **Nine cars across six performance classes:** Kuro, Veloce, Arashi, Ironclad, Nordkapp, and more from Class D through S+, with a live 3D garage turntable.
- **Garage tuning and customization:** Vehicle upgrades across speed, acceleration, grip, braking, and nitrous, plus paint finishes, vinyls, and visual tweaks.
- **Police Heat and day/night lighting:** Pursuit state machine with Heat levels, plus one-click switching between clear night, rain, sunset, and daylight environments.
- **Procedural world and audio:** Three.js city builder, procedural road and facade textures, synthesized engine and siren audio via Web Audio, and Zustand state management.
- **Controls:** `WASD` / arrow keys to drive, `Space` handbrake, `Shift` nitrous, `C` camera, `E` interact / enter event, `P` pause.

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| UI | React 19, Tailwind CSS v4, Zustand 5, Lucide React |
| 3D rendering | Three.js 0.188 on WebGL2 with procedural city, building, and vehicle meshes |
| Simulation | Pure TypeScript physics, AI, police, and progression modules |
| Persistence | Browser `localStorage` with defensive validation and migration |
| Build | Next.js 15 App Router (self-hosted system font stack, zero external runtime requests) |
| Hosting | Vercel |
| CI | GitHub Actions on Node 22: lint, typecheck, unit tests, production build, Playwright smokes |
| License | MIT |

---

## Quick Start

Requires Node 22+.

1. Install exact dependencies from the committed lockfile:
   ```bash
   npm ci
   ```
2. Start the Next.js dev server at `http://localhost:3000`:
   ```bash
   npm run dev
   ```
3. Run the simulation unit tests (physics, drag, police, AI, progression, and save migration):
   ```bash
   npm test
   ```
4. Run the TypeScript strict check and linter:
   ```bash
   npm run typecheck
   npm run lint
   ```
5. Run the Playwright smoke tests against a local production server (install Chromium once first):
   ```bash
   npm run build
   npx playwright install chromium
   npm run test:e2e
   ```

---

## Security

See [SECURITY.md](SECURITY.md) for the threat model and browser security headers.

## License

MIT. See [LICENSE](LICENSE).
