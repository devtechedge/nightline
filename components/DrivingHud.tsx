'use client';

import React from 'react';
import { HudSnapshot, PhotoModeState, ReplayCameraPreset } from '@/lib/game/types';
import { useGameStore } from '@/lib/state/gameStore';
import { VirtualTouchInput } from '@/lib/game/input';
import { MinimapCanvas } from '@/components/hud/MinimapCanvas';
import { SpeedometerCluster } from '@/components/hud/SpeedometerCluster';
import { PursuitOverlay } from '@/components/hud/PursuitOverlay';
import { RaceTelemetryBar } from '@/components/hud/RaceTelemetryBar';
import { DriftComboMeter } from '@/components/hud/DriftComboMeter';
import { MobileTouchControls } from '@/components/hud/MobileTouchControls';
import { PhotoModePanel } from '@/components/hud/PhotoModePanel';
import { ReplayTheaterBar } from '@/components/hud/ReplayTheaterBar';
import { QuickToolbar } from '@/components/hud/QuickToolbar';
import { WindshieldOverlay } from '@/components/hud/WindshieldOverlay';

interface DrivingHudProps {
  hud: HudSnapshot;
  onPause: () => void;
  onCycleCamera: () => void;
  onReset: () => void;
  onToggleMute: () => void;
  onOpenGarage: () => void;
  onOpenMap: () => void;
  onOpenCareer: () => void;
  onEnterNearbyEvent: (eventId: string) => void;
  onTriggerPursuit: () => void;
  onTouchChange: (partial: Partial<VirtualTouchInput>) => void;
  onCycleHudDensity?: () => void;
  onToggleRadio?: () => void;
  onEnterPhotoMode?: () => void;
  onExitPhotoMode?: () => void;
  onPhotoParams?: (partial: Partial<PhotoModeState>) => void;
  onCapturePhoto?: (watermark?: boolean) => void;
  onEnterReplay?: () => void;
  onExitReplay?: () => void;
  onReplayControl?: (opts: {
    playing?: boolean;
    speed?: 0.25 | 0.5 | 1 | 2;
    progress?: number;
    cameraPreset?: ReplayCameraPreset;
    step?: -1 | 1;
  }) => void;
}

export function DrivingHud({
  hud,
  onPause,
  onCycleCamera,
  onReset,
  onToggleMute,
  onOpenGarage,
  onOpenMap,
  onOpenCareer,
  onEnterNearbyEvent,
  onTriggerPursuit,
  onTouchChange,
  onCycleHudDensity,
  onToggleRadio,
  onEnterPhotoMode,
  onExitPhotoMode,
  onPhotoParams,
  onCapturePhoto,
  onEnterReplay,
  onExitReplay,
  onReplayControl,
}: DrivingHudProps) {
  const save = useGameStore((s) => s.save);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const showToast = useGameStore((s) => s.showToast);

  const isDay = save.settings.weather === 'day';
  const radioEnabled = save.settings.radioEnabled ?? true;
  const density = hud.hudDensity ?? save.settings.hudDensity ?? 'standard';
  const photoMode = hud.photoMode?.active ? hud.photoMode : null;
  const replayState = hud.replayState?.active ? hud.replayState : null;
  const hideHudForPhoto = Boolean(photoMode?.hideHud);

  const isTouchDevice = React.useSyncExternalStore(
    () => () => {},
    () => 'ontouchstart' in window || navigator.maxTouchPoints > 0,
    () => false,
  );

  const showMobileControls =
    !photoMode &&
    !replayState &&
    (save.settings.mobileControlsMode === 'on' ||
      (save.settings.mobileControlsMode === 'auto' && isTouchDevice));

  const lutClass = photoMode && photoMode.lut !== 'none' ? `photo-lut-${photoMode.lut}` : '';
  const tireTempPct = Math.round(Math.max(0, Math.min(1, hud.tireTemp)) * 100);

  return (
    <>
      {photoMode && (photoMode.lut !== 'none' || photoMode.dofBlur > 0.2) && (
        <div
          className={`fixed inset-0 z-[5] pointer-events-none ${lutClass}`}
          style={
            photoMode.dofBlur > 0.2
              ? {
                  boxShadow: `inset 0 0 ${Math.round(photoMode.dofBlur * 18)}px rgba(2, 6, 23, 0.72)`,
                  outline: `${Math.round(photoMode.dofBlur)}px solid rgba(15, 23, 42, 0.08)`,
                }
              : undefined
          }
        />
      )}

      <WindshieldOverlay
        cameraMode={hud.cameraMode}
        weather={save.settings.weather}
        speedKmh={hud.speedKmh}
        nitrousActive={hud.nitrousActive}
        active={!photoMode && !replayState}
      />

      <div
        className={`fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 sm:p-5 ${
          hud.repairFlash
            ? 'repair-vignette'
            : hud.nitrousActive
              ? 'boost-vignette'
              : hud.heatLevel >= 1 && hud.policeState !== 'cooldown'
                ? 'pursuit-vignette'
                : ''
        }`}
      >
        {/* TOP PERIMETER */}
        <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-2 sm:gap-4">
          {!hideHudForPhoto && !photoMode ? (
            <RaceTelemetryBar
              hud={hud}
              cash={save.cash}
              reputation={save.reputation}
              density={density}
              isDay={isDay}
            />
          ) : (
            <div />
          )}

          {!hideHudForPhoto && !photoMode && !replayState && density !== 'minimal' && (
            <div className="hidden md:flex flex-col items-center gap-2">
              <PursuitOverlay
                heatLevel={hud.heatLevel}
                policeState={hud.policeState}
                rewardMultiplier={hud.rewardMultiplier}
                chopperActive={Boolean(hud.chopperActive)}
                pursuitCallout={hud.pursuitCallout}
                policeUnitsNearby={hud.policeUnitsNearby}
                escapeProbability={hud.escapeProbability}
                pursuitBonusCash={hud.pursuitBonusCash}
                cooldownProgress={hud.cooldownProgress}
                bustedProgress={hud.bustedProgress}
                spikeStripWarning={Boolean(hud.spikeStripWarning)}
              />
              <DriftComboMeter
                isDrifting={hud.isDrifting}
                driftCurrent={hud.driftCurrent}
                driftMultiplier={hud.driftMultiplier}
                driftTotal={hud.driftTotal}
                driftAngleDeg={hud.driftAngleDeg}
                activeEventIsDrift={hud.activeEventType === 'drift'}
                drafting={hud.drafting ?? 0}
                tirePuncture={Boolean(hud.tirePuncture)}
              />
            </div>
          )}

          {!photoMode && !replayState && (
            <QuickToolbar
              density={density}
              radioEnabled={radioEnabled}
              muted={save.settings.muted}
              isDay={isDay}
              onPause={onPause}
              onCycleCamera={onCycleCamera}
              onReset={onReset}
              onToggleMute={onToggleMute}
              onOpenGarage={onOpenGarage}
              onOpenMap={onOpenMap}
              onOpenCareer={onOpenCareer}
              onTriggerPursuit={onTriggerPursuit}
              onCycleHudDensity={onCycleHudDensity}
              onToggleRadio={onToggleRadio}
              onEnterReplay={onEnterReplay}
              onEnterPhotoMode={onEnterPhotoMode}
              onToggleTheme={() => updateSettings({ weather: isDay ? 'clear-night' : 'day' })}
            />
          )}
        </div>

        {/* CENTER: Countdown, Drag Tree, Activity Callouts & Radio Banner */}
        <div className="flex flex-col items-center justify-center gap-3">
          {!photoMode && !replayState && hud.countdown > 0 && (
            <div className="font-display text-7xl font-bold text-cyan-300 hud-text-shadow tabular-nums">
              {Math.ceil(hud.countdown)}
            </div>
          )}

          {!photoMode && !replayState && hud.activityCallout && (
            <div className="panel-surface-strong rounded px-5 py-2 border-cyan-400/60 text-center">
              <div className="font-display text-base sm:text-lg font-bold tracking-wide text-cyan-200">
                {hud.activityCallout}
              </div>
            </div>
          )}

          {!photoMode && !replayState && hud.radioBanner && (
            <div className="panel-surface rounded px-4 py-1.5 border-fuchsia-400/40 max-w-md text-center">
              <span className="text-[10px] font-bold tracking-widest text-fuchsia-300 uppercase mr-2">SPOTTER</span>
              <span className="text-xs text-slate-100">{hud.radioBanner}</span>
            </div>
          )}

          {!photoMode && !replayState && hud.dragState && (
            <div className="panel-surface rounded-lg px-5 py-3 text-center space-y-2">
              <div className="text-[11px] font-semibold tracking-widest text-slate-300 uppercase">
                {hud.dragState.phase === 'staging'
                  ? 'Hold Revs · Staging'
                  : hud.dragState.phase === 'countdown'
                    ? 'Watch the Lights'
                    : hud.dragState.perfectLaunch
                      ? 'Perfect Launch!'
                      : 'Launch!'}
              </div>
              <div className="flex items-center justify-center gap-3">
                {[0, 1, 2].map((idx) => (
                  <div
                    key={idx}
                    className="w-5 h-5 rounded-full border border-slate-700"
                    style={{
                      backgroundColor:
                        hud.dragState && hud.dragState.treeStage >= idx ? '#f59e0b' : 'rgba(15,23,42,0.7)',
                    }}
                  />
                ))}
                <div
                  className="w-6 h-6 rounded-full border border-slate-700"
                  style={{
                    backgroundColor: hud.dragState.treeStage >= 3 ? '#10b981' : 'rgba(15,23,42,0.7)',
                  }}
                />
              </div>
              {hud.dragState.reactionTimeMs !== null && (
                <div className="text-xs font-mono-num text-cyan-300">
                  Reaction: {hud.dragState.reactionTimeMs}ms
                </div>
              )}
              <div className="w-48 h-1.5 bg-slate-800 rounded overflow-hidden mx-auto">
                <div
                  className="h-full bg-emerald-400"
                  style={{ width: `${Math.round(hud.dragState.playerProgress * 100)}%` }}
                />
              </div>
            </div>
          )}

          {!photoMode && !replayState && hud.nearbyEventId && !hud.activeEventName && (
            <button
              type="button"
              onClick={() => hud.nearbyEventId && onEnterNearbyEvent(hud.nearbyEventId)}
              className="pointer-events-auto panel-surface px-5 py-2.5 rounded border-cyan-400/70 text-sm font-semibold text-white hover:bg-cyan-500/20 transition-colors cursor-pointer"
            >
              Enter {hud.nearbyEventName} <span className="text-cyan-300 font-mono-num ml-1">[E]</span>
            </button>
          )}
        </div>

        {/* BOTTOM PERIMETER */}
        {photoMode ? (
          <PhotoModePanel
            photoMode={photoMode}
            onPhotoParams={onPhotoParams}
            onCapturePhoto={onCapturePhoto}
            onExitPhotoMode={onExitPhotoMode}
          />
        ) : replayState ? (
          <ReplayTheaterBar
            replayState={replayState}
            onExitReplay={onExitReplay}
            onReplayControl={onReplayControl}
            onToast={showToast}
          />
        ) : (
          <div className="flex items-end justify-between gap-4">
            {density !== 'minimal' && save.settings.showMinimap ? (
              <MinimapCanvas
                playerX={hud.playerX}
                playerZ={hud.playerZ}
                playerHeading={hud.playerHeading}
                checkpointPath={hud.checkpointPath}
                blips={hud.blips}
                rotateMap={density === 'telemetry'}
              />
            ) : (
              <div />
            )}

            {density !== 'minimal' && save.settings.showDevDiagnostics && (
              <div className="panel-surface rounded px-3 py-1.5 text-[11px] font-mono-num text-slate-300 hidden md:block">
                FPS {hud.fps} · X {Math.round(hud.playerX)} · Z {Math.round(hud.playerZ)} · DMG{' '}
                {Math.round(hud.damage * 100)}% · Tire {tireTempPct}%
              </div>
            )}

            <SpeedometerCluster
              speedKmh={hud.speedKmh}
              speedUnit={save.settings.speedUnit}
              rpm={hud.rpm}
              redlineRpm={hud.redlineRpm}
              gear={hud.gear}
              nitrous={hud.nitrous}
              nitrousActive={hud.nitrousActive}
              turboSpool={hud.turboSpool}
              tireTemp={hud.tireTemp}
              latG={hud.latG ?? 0}
              longG={hud.longG ?? 0}
              slipAngleDeg={hud.slipAngleDeg ?? 0}
              shiftLight={Boolean(hud.shiftLight)}
              surface={hud.surface ?? 'dry-asphalt'}
              density={density}
              isDay={isDay}
              compactForCockpit={hud.cameraMode === 'cockpit'}
            />
          </div>
        )}

        {showMobileControls && <MobileTouchControls onTouchChange={onTouchChange} />}
      </div>
    </>
  );
}
