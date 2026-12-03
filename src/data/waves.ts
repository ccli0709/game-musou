export interface WavePhase {
  startSec: number;
  endSec: number;
  targetCount: number;
  spawnInterval: number;
  batchSize: number;
  hpMult: number;
  speedMult: number;
  weights: [number, number, number]; // [normal, fast, tank]
}

/**
 * 5-minute (300s) fast-paced Web Survivors wave curve.
 */
export const WAVE_PHASES: WavePhase[] = [
  {
    startSec: 0,
    endSec: 60,
    targetCount: 120,
    spawnInterval: 0.9,
    batchSize: 12,
    hpMult: 1.0,
    speedMult: 1.0,
    weights: [0.85, 0.15, 0.0],
  },
  {
    startSec: 60,
    endSec: 150,
    targetCount: 550,
    spawnInterval: 0.65,
    batchSize: 28,
    hpMult: 1.45,
    speedMult: 1.08,
    weights: [0.6, 0.25, 0.15],
  },
  {
    startSec: 150,
    endSec: 180,
    targetCount: 1100,
    spawnInterval: 0.45,
    batchSize: 45,
    hpMult: 1.9,
    speedMult: 1.12,
    weights: [0.55, 0.25, 0.2],
  },
  {
    startSec: 180,
    endSec: 270,
    targetCount: 2200,
    spawnInterval: 0.35,
    batchSize: 70,
    hpMult: 2.5,
    speedMult: 1.18,
    weights: [0.5, 0.3, 0.2],
  },
  {
    startSec: 270,
    endSec: 300,
    targetCount: 1200,
    spawnInterval: 0.55,
    batchSize: 35,
    hpMult: 3.0,
    speedMult: 1.2,
    weights: [0.55, 0.25, 0.2],
  },
];
