'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Circle, Film, Pause, Play, SkipBack, SkipForward, Square, X } from 'lucide-react';
import { ReplayCameraPreset, ReplayHudState } from '@/lib/game/types';
import { formatHudTime, REPLAY_CAMS, REPLAY_SPEEDS } from '@/components/hud/hudUtils';

interface ReplayTheaterBarProps {
  replayState: ReplayHudState;
  onExitReplay?: () => void;
  onReplayControl?: (opts: {
    playing?: boolean;
    speed?: 0.25 | 0.5 | 1 | 2;
    progress?: number;
    cameraPreset?: ReplayCameraPreset;
    step?: -1 | 1;
  }) => void;
  onToast?: (msg: string, tone?: 'cyan' | 'amber' | 'emerald' | 'rose') => void;
}

export const ReplayTheaterBar = React.memo(function ReplayTheaterBar({
  replayState,
  onExitReplay,
  onReplayControl,
  onToast,
}: ReplayTheaterBarProps) {
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    return () => {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    };
  }, []);

  const canRecord =
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    'captureStream' in HTMLCanvasElement.prototype;

  const toggleRecording = () => {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }

    const canvas = document.querySelector('[data-testid="vesper-canvas-container"] canvas');
    if (!(canvas instanceof HTMLCanvasElement) || typeof canvas.captureStream !== 'function') {
      onToast?.('Canvas recording is unavailable in this browser.', 'amber');
      return;
    }

    try {
      const stream = canvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : MediaRecorder.isTypeSupported('video/webm')
          ? 'video/webm'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeType || 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `nightline-replay-${Date.now()}.webm`;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        stream.getTracks().forEach((t) => t.stop());
        onToast?.('Replay WebM clip saved!', 'emerald');
      };

      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      onReplayControl?.({ playing: true });
      onToast?.('Recording replay clip… click Stop to download WebM.', 'cyan');
    } catch {
      onToast?.('Could not start WebM capture on this device.', 'rose');
    }
  };

  return (
    <div className="pointer-events-auto mx-auto w-full max-w-2xl panel-surface-strong rounded-lg p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-display font-bold tracking-wider text-amber-300">
          <Film className="w-4 h-4" />
          REPLAY THEATER
          <span className="font-mono-num text-slate-300 font-normal">
            {formatHudTime(replayState.currentSec)} / {formatHudTime(replayState.durationSec)}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {canRecord && (
            <button
              type="button"
              onClick={toggleRecording}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                recording
                  ? 'bg-rose-500 text-white hover:bg-rose-400'
                  : 'bg-slate-800 text-slate-200 hover:text-cyan-300'
              }`}
            >
              {recording ? <Square className="w-3 h-3 fill-current" /> : <Circle className="w-3 h-3 fill-rose-400 text-rose-400" />}
              {recording ? 'Stop & Save' : 'Rec WebM'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (recording) recorderRef.current?.stop();
              setRecording(false);
              onExitReplay?.();
            }}
            className="px-2.5 py-1 rounded text-[11px] bg-slate-800 text-slate-200 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Exit Replay
          </button>
        </div>
      </div>
      <div className="relative pt-2.5">
        {replayState.markers && replayState.markers.length > 0 && (
          <div className="pointer-events-none absolute inset-x-1 top-0 h-2">
            {replayState.markers.map((m, idx) => (
              <span
                key={`${m.kind}-${idx}`}
                title={m.kind === 'nos' ? 'NOS Burst' : m.kind === 'drift' ? 'Drift' : 'Hard Brake'}
                className={`absolute top-0.5 -translate-x-1/2 w-1.5 h-1.5 rounded-full ${
                  m.kind === 'nos' ? 'bg-cyan-400' : m.kind === 'drift' ? 'bg-amber-400' : 'bg-rose-400'
                }`}
                style={{ left: `${(m.progress * 100).toFixed(1)}%` }}
              />
            ))}
          </div>
        )}
        <input
          type="range"
          min={0}
          max={1}
          step={0.002}
          value={replayState.progress}
          onChange={(e) => onReplayControl?.({ progress: Number(e.target.value) })}
          className="w-full nl-range"
          aria-label="Replay timeline scrubber"
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Previous frame"
            onClick={() => onReplayControl?.({ step: -1 })}
            className="p-1.5 rounded bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onReplayControl?.({ playing: !replayState.playing })}
            className="px-3 py-1 rounded bg-cyan-400 text-slate-950 font-semibold flex items-center gap-1 cursor-pointer"
          >
            {replayState.playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {replayState.playing ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            aria-label="Next frame"
            onClick={() => onReplayControl?.({ step: 1 })}
            className="p-1.5 rounded bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
          {REPLAY_SPEEDS.map((spd) => (
            <button
              key={spd}
              type="button"
              onClick={() => onReplayControl?.({ speed: spd })}
              className={`px-2 py-1 rounded font-mono-num cursor-pointer ${
                replayState.speed === spd
                  ? 'bg-amber-400 text-slate-950 font-bold'
                  : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              {spd}x
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {REPLAY_CAMS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onReplayControl?.({ cameraPreset: c.id })}
              className={`px-2 py-1 rounded text-[10px] cursor-pointer ${
                replayState.cameraPreset === c.id
                  ? 'bg-cyan-400/25 text-cyan-200 border border-cyan-400/50'
                  : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
});
