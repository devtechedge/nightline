'use client';

import React, { useEffect, useRef, useState } from 'react';
import { NightlineEngine } from '@/lib/game/engine';
import { useGameStore } from '@/lib/state/gameStore';
import { HudSnapshot, VehicleCustomization } from '@/lib/game/types';
import { getEventById } from '@/lib/data/events';
import { WebGLErrorBoundary, WebGLRecoveryBanner } from '@/components/WebGLErrorBoundary';
import { OfflineIndicator } from '@/components/OfflineIndicator';
import { TitleScreen } from '@/components/TitleScreen';
import { DrivingHud } from '@/components/DrivingHud';
import { GarageScreen } from '@/components/GarageScreen';
import { WorldMapScreen } from '@/components/WorldMapScreen';
import { CareerScreen } from '@/components/CareerScreen';
import {
  BriefingModal,
  PauseModal,
  ProfileAchievementsModal,
  ResultsModal,
  SettingsModal,
} from '@/components/Modals';

const INITIAL_HUD: HudSnapshot = {
  speedKmh: 0,
  rpm: 950,
  redlineRpm: 7600,
  gear: 1,
  nitrous: 1,
  nitrousActive: false,
  turboSpool: 0,
  damage: 0,
  tireTemp: 0.45,
  driftAngleDeg: 0,
  isDrifting: false,
  driftCurrent: 0,
  driftMultiplier: 1,
  driftTotal: 0,
  districtName: 'Vesper Downtown',
  districtAccent: '#22d3ee',
  playerX: 0,
  playerZ: -18,
  playerHeading: 0,
  cameraMode: 'chase',
  fps: 60,
  heatLevel: 0,
  policeState: 'patrol',
  policeUnitsNearby: 0,
  cooldownProgress: 0,
  bustedProgress: 0,
  escapeProbability: 100,
  rewardMultiplier: 1,
  pursuitCallout: '',
  pursuitBonusCash: 0,
  activeEventName: null,
  activeEventType: null,
  countdown: 0,
  raceTimer: 0,
  racePosition: 1,
  raceTotal: 1,
  lap: 1,
  totalLaps: 1,
  checkpointIndex: 0,
  totalCheckpoints: 0,
  distanceToNextM: 0,
  nearbyEventId: null,
  nearbyEventName: null,
  dragState: null,
  extractionState: null,
  blips: [],
  checkpointPath: [],
  speedTrapPeak: 0,
  speedTrapTarget: 0,
};

export function NightlineApp() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<NightlineEngine | null>(null);
  const photoWatermarkRef = useRef(true);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const hydrated = useGameStore((s) => s.hydrated);
  const save = useGameStore((s) => s.save);
  const screen = useGameStore((s) => s.screen);
  const previousScreen = useGameStore((s) => s.previousScreen);
  const toastMessage = useGameStore((s) => s.toastMessage);
  const toastTone = useGameStore((s) => s.toastTone);
  const hydrate = useGameStore((s) => s.hydrate);
  const setScreen = useGameStore((s) => s.setScreen);
  const openBriefing = useGameStore((s) => s.openBriefing);
  const clearToast = useGameStore((s) => s.clearToast);
  const updateSettings = useGameStore((s) => s.updateSettings);

  // Hydrate persistent save once
  useEffect(() => {
    hydrate();
  }, [hydrate]);

  // Mount Three.js engine once hydrated (isolated sibling outside React HUD trees)
  useEffect(() => {
    if (!hydrated || !mountRef.current || engineRef.current) return;
    const storeState = useGameStore.getState();

    const engine = new NightlineEngine(mountRef.current, storeState.save, {
      onHudUpdate: (snap) => setHud(snap),
      onRaceFinished: (event, result) => {
        useGameStore.getState().recordRaceResult(event, result);
      },
      onPauseRequest: () => {
        const curr = useGameStore.getState().screen;
        if (curr === 'driving') useGameStore.getState().setScreen('pause');
        else if (curr === 'pause') useGameStore.getState().setScreen('driving');
      },
      onNearbyEventInteract: (eventId) => {
        useGameStore.getState().openBriefing(eventId);
      },
      onPursuitEscaped: (bonusCash) => {
        useGameStore.getState().recordPursuitEscape(bonusCash);
      },
      onFreeRoamBusted: (penalty) => {
        useGameStore.getState().recordFreeRoamBust(penalty);
      },
      onDistanceTick: (deltaKm, topSpeed) => {
        useGameStore.getState().recordDistance(deltaKm, topSpeed);
      },
      onMuteToggle: () => {
        const s = useGameStore.getState().save.settings;
        useGameStore.getState().updateSettings({ muted: !s.muted });
      },
      onWebglError: (msg) => setWebglError(msg),
      onContextLost: () => setContextLost(true),
      onContextRestored: () => setContextLost(false),
      onWorldActivityBonus: (cash, label, rep) => {
        useGameStore.getState().recordWorldBonus(cash, label, rep);
      },
      onWorldProgress: (kind, id) => {
        useGameStore.getState().recordWorldProgress(kind, id);
      },
      onRadioEvent: (reason, context) => {
        if (!useGameStore.getState().save.settings.aiRadioEnabled) return;
        fetch('/api/copilot', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason, context }),
        })
          .then((r) => r.json())
          .then((data: { text?: string }) => {
            if (data.text) engineRef.current?.showExternalRadioBanner(data.text);
          })
          .catch(() => {});
      },
      onPhotoCapture: (dataUrl) => {
        const downloadUrl = (href: string) => {
          const a = document.createElement('a');
          a.href = href;
          a.download = `nightline-vesper-${Date.now()}.png`;
          a.click();
          useGameStore.getState().showToast('Photo saved!', 'emerald');
        };
        try {
          if (!photoWatermarkRef.current) {
            downloadUrl(dataUrl);
            return;
          }
          const img = new Image();
          img.onload = () => {
            const c = document.createElement('canvas');
            c.width = img.width;
            c.height = img.height;
            const ctx = c.getContext('2d');
            if (!ctx) {
              downloadUrl(dataUrl);
              return;
            }
            ctx.drawImage(img, 0, 0);
            const pad = Math.round(Math.max(18, c.width * 0.022));
            const fontSize = Math.round(Math.max(16, c.width * 0.018));
            ctx.font = `700 ${fontSize}px sans-serif`;
            ctx.textAlign = 'right';
            ctx.textBaseline = 'bottom';
            ctx.fillStyle = 'rgba(2, 6, 23, 0.52)';
            ctx.fillText('NIGHTLINE: VESPER CITY', c.width - pad + 1.5, c.height - pad + 1.5);
            ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
            ctx.fillText('NIGHTLINE: VESPER CITY', c.width - pad, c.height - pad);
            downloadUrl(c.toDataURL('image/png'));
          };
          img.onerror = () => downloadUrl(dataUrl);
          img.src = dataUrl;
        } catch {
          useGameStore.getState().showToast('Screenshot captured.', 'cyan');
        }
      },
    });

    engineRef.current = engine;

    // Support ?autostart=1 to jump directly into driving
    if (typeof window !== 'undefined' && window.location.search.includes('autostart=1')) {
      engine.setMode('driving');
      useGameStore.getState().setScreen('driving');
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [hydrated]);

  // Sync engine mode & document body dataset.state whenever screen changes
  useEffect(() => {
    const bodyState =
      screen === 'title'
        ? 'title'
        : screen === 'driving'
          ? 'playing'
          : screen === 'results'
            ? 'gameover'
            : 'paused';
    document.body.dataset.state = bodyState;

    const engine = engineRef.current;
    if (!engine) return;
    if (screen === 'title') engine.setMode('title');
    else if (screen === 'driving') engine.setMode('driving');
    else if (screen === 'garage') engine.setMode('garage');
    else engine.setMode('paused');
  }, [screen]);

  // Sync save changes (vehicle swaps, upgrades, weather, audio settings) to Three.js engine & theme chrome
  useEffect(() => {
    engineRef.current?.syncSave(save, true);
    const w = save.settings.weather;
    const theme = w === 'clear-night' || w === 'light-rain' || w === 'heavy-rain' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#050811' : '#dce6f2');
    }
  }, [save]);

  // Enter / Space handshake on Title Screen
  useEffect(() => {
    if (screen !== 'title') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        engineRef.current?.unlockAudio();
        setScreen('driving');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, setScreen]);

  // Auto-dismiss transient toast notifications
  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(clearToast, 3400);
    return () => window.clearTimeout(t);
  }, [toastMessage, clearToast]);

  const handleStartEvent = (eventId: string) => {
    const ev = getEventById(eventId);
    if (!ev) return;
    engineRef.current?.startEvent(ev);
    setScreen('driving');
  };

  const handleGaragePreview = (vehicleId: string, custom: VehicleCustomization) => {
    engineRef.current?.previewGarageVehicle(vehicleId, custom);
  };

  const toastClasses =
    toastTone === 'emerald'
      ? 'border-emerald-400/60 text-emerald-200'
      : toastTone === 'rose'
        ? 'border-rose-400/60 text-rose-200'
        : toastTone === 'amber'
          ? 'border-amber-400/60 text-amber-200'
          : 'border-cyan-400/60 text-cyan-200';

  return (
    <WebGLErrorBoundary>
      <main className="relative w-screen h-screen overflow-hidden bg-[var(--nl-bg)]">
        {/* Isolated full-bleed WebGL Canvas container */}
        <div
          ref={mountRef}
          data-testid="vesper-canvas-container"
          className="fixed inset-0 w-full h-full"
        />

        {webglError && (
          <div className="fixed inset-0 z-50 bg-[#050811] flex items-center justify-center p-6">
            <div className="panel-surface-strong max-w-md rounded-lg p-6 text-center space-y-3">
              <h1 className="font-display text-2xl font-bold text-rose-400">WebGL Error</h1>
              <p className="text-sm text-slate-300">{webglError}</p>
            </div>
          </div>
        )}

        <WebGLRecoveryBanner visible={contextLost && !webglError} />
        <OfflineIndicator />

        {/* Active Screen Overlays */}
        {screen === 'title' && (
          <TitleScreen
            onStartDriving={() => {
              engineRef.current?.unlockAudio();
              setScreen('driving');
            }}
            onOpenGarage={() => setScreen('garage')}
          />
        )}

        {screen === 'driving' && (
          <DrivingHud
            hud={hud}
            onPause={() => setScreen('pause')}
            onCycleCamera={() => engineRef.current?.cycleCamera()}
            onReset={() => engineRef.current?.resetPlayerVehicle()}
            onToggleMute={() => updateSettings({ muted: !save.settings.muted })}
            onOpenGarage={() => setScreen('garage')}
            onOpenMap={() => setScreen('map')}
            onOpenCareer={() => setScreen('career')}
            onEnterNearbyEvent={openBriefing}
            onTriggerPursuit={() => engineRef.current?.triggerPursuitDemo()}
            onTouchChange={(partial) => engineRef.current?.setTouchInput(partial)}
            onCycleHudDensity={() => {
              const order: Array<'minimal' | 'standard' | 'telemetry'> = ['minimal', 'standard', 'telemetry'];
              const curr = save.settings.hudDensity ?? 'standard';
              const next = order[(order.indexOf(curr) + 1) % order.length];
              updateSettings({ hudDensity: next });
              engineRef.current?.setHudDensity(next);
            }}
            onToggleRadio={() => {
              const next = !(save.settings.radioEnabled ?? true);
              updateSettings({ radioEnabled: next });
              engineRef.current?.setRadioEnabled(next);
            }}
            onEnterPhotoMode={() => engineRef.current?.enterPhotoMode()}
            onExitPhotoMode={() => engineRef.current?.exitPhotoMode()}
            onPhotoParams={(p) => engineRef.current?.setPhotoModeParams(p)}
            onCapturePhoto={(watermark = true) => {
              photoWatermarkRef.current = watermark;
              engineRef.current?.capturePhotoDataUrl();
            }}
            onEnterReplay={() => engineRef.current?.enterReplayMode()}
            onExitReplay={() => engineRef.current?.exitReplayMode()}
            onReplayControl={(o) => engineRef.current?.setReplayControl(o)}
          />
        )}

        {screen === 'garage' && (
          <GarageScreen
            onExit={() => setScreen('driving')}
            onPreviewChange={handleGaragePreview}
            onCameraPreset={(p) => engineRef.current?.setGarageCameraPreset(p)}
          />
        )}

        {screen === 'map' && (
          <WorldMapScreen
            onClose={() => setScreen(previousScreen === 'map' ? 'driving' : previousScreen)}
            onStartEvent={openBriefing}
            onTeleport={(x, z) => {
              engineRef.current?.teleportTo(x, z, 0);
              setScreen('driving');
            }}
            playerX={hud.playerX}
            playerZ={hud.playerZ}
          />
        )}

        {screen === 'career' && (
          <CareerScreen
            onClose={() => setScreen(previousScreen === 'career' ? 'title' : previousScreen)}
            onStartEvent={openBriefing}
          />
        )}

        {screen === 'briefing' && (
          <BriefingModal
            onCancel={() => setScreen(previousScreen === 'briefing' ? 'driving' : previousScreen)}
            onStart={handleStartEvent}
          />
        )}

        {screen === 'pause' && (
          <PauseModal
            inEvent={Boolean(hud.activeEventName)}
            onResume={() => setScreen('driving')}
            onRestart={() => {
              engineRef.current?.resetPlayerVehicle();
              setScreen('driving');
            }}
            onAbortEvent={() => {
              engineRef.current?.abortEvent();
              setScreen('driving');
            }}
            onGarage={() => setScreen('garage')}
            onSettings={() => setScreen('settings')}
            onTitle={() => {
              engineRef.current?.abortEvent();
              setScreen('title');
            }}
          />
        )}

        {screen === 'settings' && (
          <SettingsModal onClose={() => setScreen(previousScreen === 'settings' ? 'title' : previousScreen)} />
        )}

        {screen === 'results' && (
          <ResultsModal
            onContinue={() => setScreen('driving')}
            onRetry={handleStartEvent}
          />
        )}

        {(screen === 'profile' || screen === 'achievements') && (
          <ProfileAchievementsModal
            mode={screen}
            onSwitchMode={(m) => setScreen(m)}
            onClose={() => setScreen(previousScreen === 'profile' || previousScreen === 'achievements' ? 'title' : previousScreen)}
          />
        )}

        {/* Transient Toast Feedback */}
        {toastMessage && (
          <div
            role="status"
            className={`fixed top-16 left-1/2 -translate-x-1/2 z-50 panel-surface-strong px-4 py-2 rounded text-xs font-semibold ${toastClasses}`}
          >
            {toastMessage}
          </div>
        )}
      </main>
    </WebGLErrorBoundary>
  );
}
