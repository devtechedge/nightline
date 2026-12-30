'use client';

import React from 'react';
import { MinimapBlip, Vector2 } from '@/lib/game/types';
import { ROAD_GRID_LINES, WORLD_HALF_SIZE } from '@/lib/data/districts';

interface MinimapCanvasProps {
  playerX: number;
  playerZ: number;
  playerHeading: number;
  checkpointPath: Vector2[];
  blips: MinimapBlip[];
  rotateMap: boolean;
}

export const MinimapCanvas = React.memo(function MinimapCanvas({
  playerX,
  playerZ,
  playerHeading,
  checkpointPath,
  blips,
  rotateMap,
}: MinimapCanvasProps) {
  const mapSize = 152;
  const mapRange = 460;
  const toMapX = (wx: number) => mapSize / 2 + ((wx - playerX) / mapRange) * (mapSize / 2);
  const toMapY = (wz: number) => mapSize / 2 + ((wz - playerZ) / mapRange) * (mapSize / 2);

  return (
    <div
      className="panel-surface rounded overflow-hidden hidden sm:block relative"
      style={{ width: mapSize, height: mapSize }}
    >
      <svg width={mapSize} height={mapSize} viewBox={`0 0 ${mapSize} ${mapSize}`} aria-label="Minimap">
        <rect width={mapSize} height={mapSize} fill="#070c17" />
        <g
          transform={
            rotateMap
              ? `translate(${mapSize / 2}, ${mapSize / 2}) rotate(${(playerHeading * 180) / Math.PI}) translate(${-mapSize / 2}, ${-mapSize / 2})`
              : undefined
          }
        >
          <rect
            x={toMapX(-WORLD_HALF_SIZE)}
            y={toMapY(-WORLD_HALF_SIZE)}
            width={((WORLD_HALF_SIZE * 2) / mapRange) * (mapSize / 2)}
            height={((WORLD_HALF_SIZE * 2) / mapRange) * (mapSize / 2)}
            fill="none"
            stroke="rgba(148,163,184,0.22)"
            strokeWidth="1"
          />
          {ROAD_GRID_LINES.map((line) => (
            <React.Fragment key={line}>
              <line
                x1={toMapX(line)}
                y1={toMapY(-WORLD_HALF_SIZE)}
                x2={toMapX(line)}
                y2={toMapY(WORLD_HALF_SIZE)}
                stroke="rgba(148,163,184,0.34)"
                strokeWidth="3"
              />
              <line
                x1={toMapX(-WORLD_HALF_SIZE)}
                y1={toMapY(line)}
                x2={toMapX(WORLD_HALF_SIZE)}
                y2={toMapY(line)}
                stroke="rgba(148,163,184,0.34)"
                strokeWidth="3"
              />
            </React.Fragment>
          ))}
          {checkpointPath.length > 1 && (
            <polyline
              fill="none"
              stroke="#22d3ee"
              strokeWidth="2"
              strokeOpacity="0.65"
              points={checkpointPath.map((p) => `${toMapX(p.x)},${toMapY(p.z)}`).join(' ')}
            />
          )}
          {blips.map((b, i) => {
            const bx = toMapX(b.x);
            const bz = toMapY(b.z);
            if (b.type === 'chopper') {
              return (
                <g key={`chop-${i}`} transform={`translate(${bx}, ${bz})`}>
                  <circle r={6} fill="none" stroke="#f43f5e" strokeWidth="1.2" />
                  <line x1={-5} y1={0} x2={5} y2={0} stroke="#f43f5e" strokeWidth="1.2" />
                  <line x1={0} y1={-5} x2={0} y2={5} stroke="#f43f5e" strokeWidth="1.2" />
                </g>
              );
            }
            if (b.type === 'breaker' || b.type === 'repair') {
              return (
                <rect
                  key={`${b.type}-${i}`}
                  x={bx - 3.2}
                  y={bz - 3.2}
                  width={6.4}
                  height={6.4}
                  fill={b.color}
                  stroke="#020617"
                  strokeWidth="0.6"
                />
              );
            }
            if (b.type === 'spike') {
              return (
                <polygon
                  key={`sp-${i}`}
                  points={`${bx},${bz - 4} ${bx + 4},${bz + 3} ${bx - 4},${bz + 3}`}
                  fill="#f43f5e"
                />
              );
            }
            return (
              <circle
                key={`${b.type}-${i}`}
                cx={bx}
                cy={bz}
                r={b.active ? 4.8 : b.type === 'police' ? 3.5 : b.type === 'trap' ? 3.2 : 2.8}
                fill={b.color}
              />
            );
          })}
        </g>
        <g
          transform={`translate(${mapSize / 2}, ${mapSize / 2}) rotate(${
            rotateMap ? 0 : (-playerHeading * 180) / Math.PI
          })`}
        >
          <polygon points="0,-6 4.5,5 0,2.5 -4.5,5" fill="#f8fafc" />
        </g>
      </svg>
    </div>
  );
});
