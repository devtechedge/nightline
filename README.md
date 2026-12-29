# NIGHTLINE: VESPER CITY

Browser-based 3D open-world street racing game set across six interconnected districts of Vesper City, with sunny day, sunset, clear night, and rain modes, custom arcade-sim driving physics, police pursuits, and full garage tuning.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Vercel-black?logo=vercel)](https://nightline-vesper-city.vercel.app)
[![CI](https://github.com/devtechedge/nightline-vesper-city/actions/workflows/ci.yml/badge.svg)](https://github.com/devtechedge/nightline-vesper-city/actions/workflows/ci.yml)
[![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=next.js)](https://nextjs.org/)
[![Three.js](https://img.shields.io/badge/Three.js-0.188-black?logo=threedotjs)](https://threejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?logo=typescript)](https://www.typescriptlang.org/)
[![License](https://img.shields.io/badge/License-MIT-green)](LICENSE)

---

## Live Demo

**https://nightline-vesper-city.vercel.app**

> **Status:** Pure client-side browser application with zero backend database, authentication, or API keys required. All cash, reputation, vehicles, vinyl liveries, upgrades, and settings persist locally in browser `localStorage` with JSON export/import validation. Replace the demo URL above if your Vercel project assigns a different production alias after connecting this repository.

---

## Screenshots

| Sunny Day Title | Open-World Driving |
|-----------------|--------------------|
| ![Sunny day title screen](docs/screenshots/01-title-day.png) | ![Open-world driving HUD in Vesper Downtown](docs/screenshots/02-driving-city.png) |

| Garage Showroom | Night Mode Title |
|-----------------|------------------|
| ![3D garage showroom and tuning dock](docs/screenshots/03-garage-showroom.png) | ![Night mode title showcase in Neon Quarter](docs/screenshots/04-title-night.png) |

---

## Features

- **1440m x 1440m Open City**: Explore six interconnected districts - Vesper Downtown, Neon Quarter, Iron Harbor, Meridian Coast, Crown Heights, and Vesper International - with traffic, street furniture, landmarks, and district arches.
- **Day, Sunset, Night, and Rain**: Starts in bright sunny daylight by default with an instant Sun/Moon toggle that syncs both the 3D sky lighting and cool titanium silver / cool slate UI chrome (saved before first paint with zero flash).
- **9 Playable Vehicles**: Kuro RS-200, Veloce Solis, Arashi R-8, Ironclad Dominator, Nordkapp GT9, Valkyrie Strada, Spectre Apex-01, Solstice Hyperion, and the Vortex R-9 superbike.
- **14 Events & 4-Week Career**: Circuit sprints, drift runs, runway quarter-mile drag racing, highway velocity traps, bayfront time trials, pursuit interceptions, ridge jumps, lockup extractions, bike courier runs, and the Vesper Grand Championship against 6 named rivals.
- **Heat & Police Pursuits**: Escalating heat levels, active intercept units, cooldown escape progress, busted meters, and reward multipliers.
- **3D Garage & Vinyl Editor**: Orbitable showroom turntable with paint finishes, body kits, spoilers, hoods, rims, exhaust tips, ride height, underglow, custom license plates, multi-layer vinyl decals, and multi-tier performance upgrades.
- **Custom Physics & Procedural Audio**: Gear shifts, turbo spool, nitrous boost, handbrake drift scoring, wet-asphalt grip scaling, AABB building collisions, vehicle damage, and Web Audio synthesis.
- **Desktop & Touch Controls**: Keyboard controls (`WASD` / Arrows, `Space` handbrake, `Shift` nitrous, `C` camera, `R` reset, `E` enter event, `M` mute, `P` pause) plus responsive mobile HUD and touch buttons down to 390px width.

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| Framework | Next.js 15 (App Router), React 19, TypeScript 5 |
| 3D Engine | Three.js 0.188 (procedural textures, lighting, weather, shadows) |
| State & Storage | Zustand 5 + validated browser `localStorage` (JSON import/export) |
| Audio | Web Audio API procedural engine, turbo, drift, and UI synthesis |
| Styling | Tailwind CSS 4, Lucide React, CSS theme tokens, hover-reveal scrollbars |
| Tests & CI | `bun test` (physics, AI, police, career, save validation), GitHub Actions (Node 22 + Bun) |
| Hosting | Vercel (`vercel.json` security headers & CSP) |
| Security | See [SECURITY.md](SECURITY.md) |

---

## Quick Start

```bash
bun install --frozen-lockfile
bun run dev
```

Open `http://localhost:3000`.

### Scripts

```bash
bun run typecheck   # TypeScript strict check
bun test            # Unit tests for physics, AI, police, career, and saves
bun run lint        # ESLint check
bun run build       # Production build
```

---

## License

MIT. See [LICENSE](LICENSE).
