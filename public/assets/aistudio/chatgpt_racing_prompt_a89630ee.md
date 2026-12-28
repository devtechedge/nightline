# MASTER BUILD DIRECTIVE: NIGHTLINE – VESPER CITY
## Original AAA-Inspired Open-World Street Racing Game
### Google Gemini Helium – Maximum Reasoning Effort – Agent-Orchestrated Development

You are the principal game director, senior Three.js engineer, gameplay physics engineer, AI programmer, technical artist, UI/UX designer, sound designer, QA engineer and release engineer.

Your assignment is to build a complete, original, visually impressive, genuinely playable 3D open-world street racing game called **NIGHTLINE: VESPER CITY**.

This is a new independent game project for GitHub user `devtechedge`.

The game should offer the breadth, excitement and feature depth of modern Need for Speed games, particularly the open-world racing, progression, customization, police pursuits, drift, drag, stylized effects and Lockdown-style activities of Need for Speed Unbound.

You must create an original intellectual property. Do not reproduce EA's proprietary characters, maps, UI, music, logos, vehicle liveries, artwork or exact car designs. Build original equivalents of the underlying gameplay systems.

---

# 1. PROJECT AND EXECUTION REQUIREMENTS

Create a completely new public GitHub repository:

`devtechedge/nightline-racing`

Deploy exclusively through GitHub Pages.

The production URL must be:

`https://devtechedge.github.io/nightline-racing/`

This restriction is absolute:

- No Vercel.
- No Vercel deployment configuration.
- No Next.js server runtime.
- No Firebase.
- No Supabase.
- No Express server.
- No database.
- No external backend.
- No required API keys.
- No runtime Gemini API calls.
- No external asset CDN dependencies.

The entire playable game must operate inside the browser after its static assets have loaded.

Create all necessary source files, components, game engines, assets, configuration, documentation, testing infrastructure and GitHub Actions workflows.

Do not stop after creating a plan or a prototype. Implement the actual project.

# 2. TECHNICAL ARCHITECTURE

Use:

- Vite.
- React 19.
- TypeScript with strict mode.
- Three.js for the 3D runtime.
- Zustand for application state and persistent profile orchestration.
- Pure TypeScript modules for physics, racing simulation, vehicle handling, AI and progression.
- Custom CSS design system for premium game interfaces.
- Web Audio API for original synthesized sound.
- Vitest for unit testing.
- Playwright for browser testing.

Use your own judgment when selecting the latest compatible stable dependency versions. Maintain a committed lockfile.

Prefer a dedicated Three.js rendering and simulation runtime rather than pushing per-frame physics updates through React rendering.

Organize the project into independent systems.

Suggested architecture:

src/
  app/
  components/
    screens/
    hud/
    garage/
    overlays/
    shared/
  game/
    core/
    physics/
    vehicles/
    racing/
    ai/
    police/
    world/
    progression/
    events/
    customization/
    audio/
    camera/
    input/
    replay/
  rendering/
    environment/
    vehicles/
    effects/
    shaders/
    postprocessing/
  state/
  data/
    vehicles/
    events/
    rivals/
    districts/
    upgrades/
  assets/
  tests/

Maintain strict separation between rendering, simulation, user interface and persistent game state.

# 3. VISUAL IDENTITY AND ART DIRECTION

The game must look like a premium street-racing production.

Art direction:

- Cinematic nighttime metropolitan environment.
- Deep navy, charcoal, electric cyan, amber and restrained magenta accents.
- Wet asphalt with convincing reflections.
- Bright headlights and volumetric-looking illumination.
- Animated LED billboards and street lighting.
- Dense city architecture with convincing silhouettes.
- Detailed vehicle paint and glass.
- Dramatic exhaust, tire smoke, sparks and nitrous effects.
- High-quality chase-camera composition.
- Polished animated menus.

The fictional city is Vesper City, a coastal metropolitan region.

Create six visually distinct districts:

1. Vesper Downtown: skyscrapers, elevated expressways and dense intersections.
2. Iron Harbor: containers, warehouses, industrial roads and freight terminals.
3. Neon Quarter: nightlife, narrow streets and underground racing locations.
4. Meridian Coast: beachfront highway, tunnels and sweeping curves.
5. Crown Heights: mountain roads, switchbacks and scenic overlooks.
6. Vesper International: airport approaches, service roads and high-speed circuits.

Build a coherent interconnected city, not six disconnected demonstration scenes.

The world must contain a functioning road network with road boundaries, lane markings, intersections, traffic lights, barriers, buildings, street furniture and navigable surfaces.

Use procedural generation and instancing wherever practical.

Create original detailed vehicle meshes. Cars must have recognizable body silhouettes, wheel assemblies, glass, headlights, rear lights, exhaust outlets, mirrors and appropriate mechanical details.

Primitive cubes with wheels are not acceptable as finished vehicles.

Use Blender-authored GLB assets where practical and retain editable generation scripts and original sources in the repository. However, the runtime must not require Blender.

Where Blender assets cannot be generated, build original procedural vehicle geometry in Three.js.

All required assets must be committed locally or generated through project code. Never rely on images or models being available from a remote server.

# 4. THE DRIVING ENGINE – HIGHEST PRIORITY

This is the most important technical component.

Implement a real arcade-simulation hybrid driving engine.

The player must be able to drive freely around the environment and experience meaningful differences between vehicles.

Implement:

- Engine torque and RPM.
- Acceleration and braking.
- Gear ratios and automatic transmission.
- Optional manual shifting.
- Vehicle weight and inertia.
- Aerodynamic drag.
- Steering response dependent on speed.
- Lateral grip and tire slip.
- Oversteer and understeer.
- Handbrake initiation.
- Drift angle and countersteering.
- Tire temperature or simplified grip-state variation where practical.
- Suspension movement.
- Wheel rotation.
- Four-wheel contact and simplified suspension raycasting.
- Collision detection.
- Collision response.
- Road-surface friction.
- Grip variation during wet weather.
- Jumping and landing effects.
- Nitrous acceleration.
- Turbo boost.
- Vehicle damage affecting performance.

Develop an original handling profile for every car.

A lightweight arcade model with credible vehicle dynamics is preferable to pretending to have a full motorsport simulation.

Use a fixed 60–120 Hz simulation timestep with an accumulator, bounded substeps, stable integration and render interpolation.

Do not couple physics stability to variable display frame rates.

Implement a clean vehicle configuration schema. Changing the selected vehicle or its upgrades must genuinely change its acceleration, grip, speed, braking and handling.

# 5. VEHICLE COLLECTION AND GARAGE

Implement at least eight original fictional vehicles across several categories:

- Entry-level street tuner.
- Lightweight sports coupe.
- Japanese-inspired performance coupe.
- American muscle car.
- European-style grand tourer.
- High-performance supercar.
- Exotic hypercar.
- Track-focused performance car.

Add at least one unlockable motorcycle for special events.

Never use licensed manufacturer logos or pass fictional cars off as official manufacturer models.

Each vehicle needs:

- Distinct geometry.
- Distinct performance characteristics.
- Individual engine sound profile.
- Performance statistics.
- Unlock requirements.
- Purchase price.
- Customization slots.
- Upgrade compatibility.

Create a full 3D garage where the player can rotate, inspect and admire vehicles.

Garage customization must include:

VISUAL:
- Body kits.
- Front bumpers.
- Rear bumpers.
- Hoods.
- Spoilers.
- Side skirts.
- Wheels and rims.
- Paint.
- Metallic finishes.
- Pearlescent finishes.
- Window tint.
- Neon underglow.
- Exhaust tips.
- Ride height.
- License plates.

VINYL EDITOR:
- Multiple decal layers.
- Geometric shapes.
- Stripes.
- Text decals.
- Colour selection.
- Position, rotation and scaling.
- Layer ordering.
- Save custom livery locally.

PERFORMANCE:
- Engine.
- Turbocharger.
- ECU.
- Intake.
- Exhaust.
- Gearbox.
- Suspension.
- Brakes.
- Tires.
- Differential.
- Nitrous system.

Create actual numerical tuning effects instead of cosmetic-only upgrade buttons.

Include performance classes, allowing the player to build cars for different event categories.

# 6. OPEN-WORLD RACING

Create a freely navigable city.

The player should be able to enter and leave race events without returning to a static main menu after each event.

Create discoverable event locations with map icons and proximity triggers.

Required race types:

- Circuit races.
- Point-to-point sprint races.
- Time trials.
- Drift competitions.
- Drag races.
- Highway speed events.
- Police interception challenges.
- Special stunt races.
- Rival challenges.

Race logic must include checkpoints, valid route progression, countdowns, race timers, AI opponents, finishing positions and results.

Implement a functioning minimap with the player's location, route, checkpoints, nearby events and pursuit indicators.

Make navigation feel integrated into gameplay.

# 7. CAMPAIGN AND PROGRESSION

Create a four-week career campaign.

The player begins with a basic street car, limited money and minimal reputation.

Progress through underground racing leagues and increasingly difficult competitions.

Each week features:

- Daytime racing opportunities.
- Nighttime high-risk events.
- Qualifying competitions.
- Rival encounters.
- Police pressure.
- Cash and reputation targets.
- A major weekly qualifier.

The final week leads to the fictional Vesper Grand Championship.

Implement a progression system based on:

- Cash.
- Reputation.
- Vehicle unlocks.
- Event completion.
- Rival victories.
- Achievements.
- Campaign milestones.

Create meaningful rewards.

After each race, show a detailed debrief screen with position, time, payouts, reputation, bonuses, penalties, unlocks and statistics.

Make progression persistent across browser sessions.

# 8. POLICE PURSUIT SYSTEM

Build an actual AI-powered game simulation using finite-state machines and deterministic behaviour.

Create five escalating heat levels.

Heat increases through racing activity, excessive speeding, collisions and pursuit-related events.

Police AI should have distinct states:

- Patrol.
- Suspicion.
- Investigation.
- Active pursuit.
- Tactical interception.
- Search.
- Lost contact.
- Pursuit cooldown.

Escalate difficulty based on heat.

Include:

- Multiple police vehicle archetypes.
- Pursuit communication effects.
- Roadblocks.
- Police-assisted tracking.
- Tactical pursuit formations.
- Escalating pursuit pressure.
- Escape zones.
- Line-of-sight checks.
- Hiding opportunities.
- Pursuit cooldown mechanics.

The police must be able to pursue, collide with and meaningfully interact with the player's vehicle.

A chase must feel dynamic rather than having police cars simply follow the player in a straight line.

Implement clear indicators for pursuit intensity, surrounding police, escape probability and reward multipliers.

Successful escapes should award meaningful bonuses.

Getting caught should carry consequences.

# 9. SPECIAL EXTRACTION MODE

Implement a special high-risk game mode inspired by extraction-based vehicle recovery.

The player enters a restricted section of Vesper City with an objective to locate and recover a rare vehicle.

Create:

- Restricted extraction zones.
- Vehicle lockup locations.
- Countdown pressure.
- AI rival crews.
- Police response.
- Recoverable vehicles.
- Extraction points.
- Escape routes.
- Rewards and failure penalties.

The objective is to locate a target vehicle, reach the extraction point and secure the reward.

Include the motorcycle as a special vehicle class for appropriate events.

All opponents and rival crews must work offline using local AI. Do not claim to provide real online multiplayer.

# 10. DRIFT AND DRAG SYSTEMS

Drifting requires special attention.

Track drift angle, speed, duration, distance and chaining.

Award multipliers for sustained controlled drifting.

Create a drift score system with clear visual feedback, tire smoke and original synthesized tire sounds.

Drag racing must have:

- Staging.
- Countdown.
- Launch timing.
- RPM management.
- Gear changes.
- Traction management.
- Finish-line timing.
- Reaction-time scoring.

Avoid implementing both modes as ordinary races with different labels.

# 11. AI OPPONENTS AND RIVALS

Create several rival personalities:

- Aggressive.
- Technical.
- Drift specialist.
- Speed specialist.
- Defensive.
- Unpredictable.

AI racers should follow racing lines, brake before corners, overtake, avoid obstacles, recover from collisions and adapt their driving to difficulty settings.

Provide three difficulty levels.

Implement modest rubber-banding without making opponents artificially teleport or destroying credible race results.

Each major rival should have a name, fictional identity, car, signature racing style and progression arc.

# 12. CINEMATIC PRESENTATION

Implement several camera systems:

- Third-person chase.
- Close chase.
- Hood camera.
- Cockpit camera.
- Bumper camera.
- Cinematic replay.
- Garage inspection camera.

The chase camera must respond smoothly to steering, acceleration, braking, drifting and collisions.

Use camera shake sparingly.

Add cinematic start-line sequences, countdown presentation, finish-line moments and post-race celebrations.

Vehicle motion should be visually synchronized with the actual physics simulation.

# 13. VISUAL EFFECTS AND WEATHER

Implement:

- Nitrous trails.
- Exhaust flames.
- Tire smoke.
- Tire marks.
- Sparks.
- Collision particles.
- Dust.
- Rain.
- Road spray.
- Headlight illumination.
- Brake lights.
- Police lights.
- Dynamic shadows.
- Reflections.
- Animated neon signage.

Provide weather variations:

- Clear night.
- Light rain.
- Heavy rain.
- Wet-road conditions.
- Optional sunset and daytime conditions.

Rain must influence road grip and braking, not just change the screen appearance.

Use custom shaders and post-processing selectively.

Avoid excessive bloom, overexposed neon, visual clutter and expensive full-screen effects.

# 14. SOUND DESIGN

Use Web Audio API to synthesize original sounds.

Implement:

- Engine idle.
- Engine acceleration.
- RPM-dependent pitch.
- Gear shifts.
- Turbo spool.
- Nitrous activation.
- Exhaust pops.
- Tire squeal.
- Drift noise.
- Collision sounds.
- Wind.
- Rain.
- Police sirens.
- Menu interactions.
- Race countdown.
- Victory and failure cues.

Add an original electronic street-racing musical atmosphere using synthesized audio or self-created licensed project assets.

Do not use copyrighted Need for Speed soundtrack recordings.

All sound must begin after an appropriate user interaction and have independent volume controls.

# 15. GAME INTERFACE

The game should have a premium, custom-designed UI.

Required screens:

1. Boot/loading screen.
2. Cinematic title screen.
3. Main menu.
4. Career overview.
5. World map.
6. Open-world gameplay.
7. Vehicle garage.
8. Car customization.
9. Performance tuning.
10. Race event briefing.
11. Race HUD.
12. Police pursuit HUD.
13. Extraction mission.
14. Pause menu.
15. Settings.
16. Results/debrief.
17. Achievements.
18. Player profile.

During driving, show:

- Large readable speedometer.
- RPM tachometer.
- Gear indicator.
- Nitrous meter.
- Current race position.
- Checkpoint/distance information.
- Minimap.
- Heat indicator.
- Police alert.
- Current objective.
- Race timer.

The interface must not obscure important road visibility.

Use consistent typography, spacing, panel geometry, animation and interaction feedback.

Never create buttons that look functional but do nothing.

# 16. INPUT AND PLATFORM SUPPORT

Desktop keyboard:

- W / Up: accelerate.
- S / Down: brake and reverse.
- A / Left: steer left.
- D / Right: steer right.
- Space: handbrake.
- Shift: nitrous.
- C: change camera.
- R: recover/reset vehicle.
- P / Escape: pause.
- E: interact.
- M: toggle sound.

Implement gamepad support using the browser Gamepad API.

Provide mobile controls:

- Virtual steering controls.
- Accelerator.
- Brake.
- Handbrake.
- Nitrous.
- Camera.
- Pause.

Support landscape mobile gameplay and a usable portrait menu layout.

Allow control remapping where practical.

# 17. SAVING AND LOCAL PERSISTENCE

Use versioned localStorage schemas.

Save:

- Player profile.
- Campaign progress.
- Cash.
- Reputation.
- Owned vehicles.
- Upgrades.
- Custom liveries.
- Settings.
- Achievements.
- Race statistics.
- Selected vehicle.

Implement save migrations and defensive validation.

Support JSON export and import of player progress.

Never store sensitive data.

No user accounts or server synchronization are required.

# 18. PERFORMANCE AND TECHNICAL QUALITY

The game must run in ordinary modern desktop browsers and offer a usable reduced-quality experience on mobile.

Use:

- Instanced meshes.
- Geometry merging where useful.
- Frustum culling.
- Level-of-detail systems.
- Distance-based visibility.
- Texture compression where practical.
- Bounded particle pools.
- Reusable materials.
- Efficient collision queries.
- Adaptive pixel ratio.
- Adaptive shadow resolution.
- Quality profiles: High, Balanced and Performance.

Target 60 FPS on capable desktops, without claiming a guaranteed frame rate on every device.

Keep physics deterministic and independent of rendering frame rate.

Show performance diagnostics in a developer settings panel.

Include a WebGL2 fallback, loading progress, error boundary and graceful asset-loading failure handling.

The game must not download large assets from third-party servers at runtime.

# 19. AGENT ORCHESTRATION AND IMPLEMENTATION PROCESS

Divide work among specialist agents with clearly defined ownership.

Suggested agents:

A. Technical Director: architecture, conventions and integration.

B. Gameplay Engineer: car physics, collision, input and handling.

C. World Engineer: procedural Vesper City and road network.

D. Racing Engineer: event systems, race logic and checkpoints.

E. AI Engineer: police, traffic and rival racers.

F. Vehicle Engineer: models, garage, customization and upgrades.

G. UI Engineer: menus, HUD, career and responsive presentation.

H. Audio Engineer: synthesized audio and sound integration.

I. QA Engineer: unit tests, integration tests, Playwright and runtime debugging.

The Technical Director must maintain a common schema and prevent agents from creating incompatible implementations.

Do not allow several agents to overwrite shared files concurrently.

Define interfaces before parallel implementation.

Integrate every agent's work into a single functioning application.

Build incrementally.

Recommended implementation sequence:

PHASE 1: Project foundation, Pages deployment and rendering shell.

PHASE 2: Playable vehicle, physics, chase camera and test circuit.

PHASE 3: City construction, roads, traffic and free driving.

PHASE 4: Racing events, checkpoints, opponents and race completion.

PHASE 5: Police heat and pursuit AI.

PHASE 6: Campaign, garage, vehicle upgrades and persistence.

PHASE 7: Drift, drag and extraction modes.

PHASE 8: Advanced rendering, audio, effects and cinematics.

PHASE 9: Mobile, gamepad, accessibility and performance.

PHASE 10: Final visual art direction, testing and production deployment.

Do not postpone basic driving until the entire world is constructed. A working vertical slice must exist early.

# 20. TESTING AND ACCEPTANCE CRITERIA

Create genuine automated tests.

Unit tests should cover:

- Vehicle acceleration and braking.
- Steering and grip.
- Gear transitions.
- Nitrous.
- Drift scoring.
- Collision calculations.
- Race checkpoint validation.
- AI state transitions.
- Police heat escalation.
- Pursuit escape conditions.
- Rewards and progression.
- Garage upgrades.
- Save migration.
- Data validation.

Playwright should verify:

- Main menu loads.
- Game can start.
- Vehicle can accelerate and steer.
- Camera can change.
- A race can begin and finish.
- Results are displayed.
- Progress persists after reload.
- Garage upgrades change vehicle statistics.
- Pause and settings work.
- No broken image, asset or audio paths.
- No console errors.
- No failed application network requests.

Capture screenshots at desktop 1440 × 900 and mobile 390 × 844, plus mobile landscape.

Inspect the actual rendered application, not just the source code.

Run iterative visual-review cycles. Identify poor vehicle geometry, weak lighting, UI overlap, empty city areas, bad reflections, rendering artifacts and inconsistent materials. Fix problems before release.

Do not report tests as passing unless they were actually run.

# 21. GITHUB PAGES DEPLOYMENT

This project is exclusively a Vite static build.

Configure Vite production base:

`/nightline-racing/`

For local development, retain `/` as the base path.

Create:

`.github/workflows/deploy.yml`

The workflow must:

- Run on pushes to main.
- Support manual workflow dispatch.
- Install dependencies reproducibly.
- Run lint and strict typecheck.
- Run unit tests.
- Build the production bundle.
- Upload the `dist` directory as a Pages artifact.
- Deploy with the official GitHub Pages deployment actions.
- Use minimum required GitHub permissions.
- Prevent competing production deployments.

Configure the Pages publishing source to GitHub Actions.

Ensure every asset, shader, texture, model, favicon, service worker and manifest resolves correctly beneath the repository subpath.

Test the production build using the same nested base path as the published website.

Include a `.nojekyll` file if required by the output structure.

Do not create a Vercel project.

Do not add Vercel badges or Vercel deployment documentation.

Do not modify the existing `devtechedge.github.io` repository. This is a separate game repository.

# 22. FINAL DELIVERABLES

Produce:

1. A fully playable browser-based racing game.
2. A coherent open-world city.
3. A functional driving physics engine.
4. Multiple playable vehicles.
5. Working racing modes.
6. A functional police pursuit system.
7. Career progression.
8. A garage and customization system.
9. A functioning extraction activity.
10. Desktop, gamepad and mobile controls.
11. Original procedural graphics and audio.
12. Persistent player progression.
13. Comprehensive automated testing.
14. Production GitHub Pages deployment.
15. Professional README.md.
16. Original screenshots.
17. Architecture documentation.
18. Controls documentation.
19. Changelog and MIT license where appropriate.

The README should explain the actual game, demonstrate its systems, provide screenshots, document controls, specify performance limitations and link to the live GitHub Pages deployment.

# FINAL DIRECTIVE

Think like a professional game studio, not a website generator.

The final product must feel like an actual street-racing game with a functioning vehicle, believable physics, an explorable world, AI competitors, police pursuits, meaningful progression and a substantial customization experience.

Visual quality and gameplay quality must reinforce each other.

Do not substitute static mockups for functioning gameplay.

Do not substitute fake menus for actual features.

Do not overpopulate the project with decorative systems while neglecting the core driving experience.

Prioritize a complete, reliable and genuinely enjoyable playable game over superficial feature counts.

Use maximum reasoning effort, coordinate specialist agents, inspect your implementation continuously, fix integration issues and complete the GitHub Pages deployment.

**The final deliverable is NIGHTLINE: VESPER CITY, playable directly in a browser, hosted on devtechedge GitHub Pages, with absolutely no Vercel deployment.**