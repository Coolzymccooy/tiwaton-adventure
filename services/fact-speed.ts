// services/fact-speed.ts
// Times-table speed tracking for Speed Trail.
//
// Each fact (3×7 and 7×3 count as the same fact) remembers how fast and how
// reliably the child answers it. The question picker leans towards slow,
// shaky and unseen facts, so practice goes where it's needed. The child's rank
// comes from their recent average answer time, and their best 60-second run is
// kept as a "ghost" to race next time. All of it lives in gameStats.speed, so it
// syncs with the rest of their progress.

import type { GameStat } from '../types';
import { StorageService } from './storage';
import { updateStats } from './progress';

export const ROUND_SECONDS = 60;
/** A wrong answer counts as this slow when working out the rank. */
const WRONG_PENALTY_MS = 10_000;
/** Answers needed before a rank above the first is given. */
export const ANSWERS_TO_RANK = 20;
const RECENT_WINDOW = 40;

export type FactRecord = [emaMs: number, right: number, wrong: number, lastDay: number];

export interface SpeedState {
  facts: Record<string, FactRecord>;
  recent: number[];
  best?: { score: number; times: number[]; day: number };
  rank?: string;
  tables?: number[];
}

export interface SpeedRank {
  id: string;
  name: { en: string; de: string };
  icon: string;
  /** Average seconds per answer needed. */
  maxSeconds: number;
}

export const RANKS: SpeedRank[] = [
  { id: 'scout', name: { en: 'Trail Scout', de: 'Pfad-Späher' }, icon: '🥾', maxSeconds: Infinity },
  { id: 'pathfinder', name: { en: 'Path Finder', de: 'Wegfinder' }, icon: '🧭', maxSeconds: 8 },
  { id: 'ridge', name: { en: 'Ridge Runner', de: 'Gratläufer' }, icon: '🏃', maxSeconds: 6 },
  { id: 'cliff', name: { en: 'Cliff Climber', de: 'Felskletterer' }, icon: '🧗', maxSeconds: 4.5 },
  { id: 'peak', name: { en: 'Peak Racer', de: 'Gipfelrenner' }, icon: '⛰️', maxSeconds: 3.5 },
  { id: 'summit', name: { en: 'Summit Sprinter', de: 'Gipfelsprinter' }, icon: '🏔️', maxSeconds: 2.5 },
  { id: 'sky', name: { en: 'Sky Explorer', de: 'Himmelsentdecker' }, icon: '🦅', maxSeconds: 1.8 },
  { id: 'legend', name: { en: 'Legend Explorer', de: 'Legenden-Entdecker' }, icon: '👑', maxSeconds: 1.2 },
];

export const ALL_TABLES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export const factKey = (a: number, b: number) => (a <= b ? `${a}x${b}` : `${b}x${a}`);
const dayNumber = () => Math.floor(Date.now() / 86_400_000);

export function getSpeed(stats: GameStat = StorageService.getGameStats()): SpeedState {
  const speed = stats.speed;
  return { facts: speed?.facts || {}, recent: speed?.recent || [], best: speed?.best, rank: speed?.rank, tables: speed?.tables };
}

/** Average seconds per answer over the recent window, or null if not enough answers yet. */
export function averageSeconds(speed: SpeedState): number | null {
  if (speed.recent.length < ANSWERS_TO_RANK) return null;
  const window = speed.recent.slice(-RECENT_WINDOW);
  return window.reduce((sum, ms) => sum + ms, 0) / window.length / 1000;
}

export function rankFor(speed: SpeedState): SpeedRank {
  const avg = averageSeconds(speed);
  if (avg === null) return RANKS[0];
  return [...RANKS].reverse().find(rank => avg <= rank.maxSeconds) || RANKS[0];
}

/** Seconds a child needs to shave off their average to reach the next rank. */
export function nextRankGap(speed: SpeedState): { next: SpeedRank; seconds: number; answersNeeded: number } | null {
  const current = rankFor(speed);
  const index = RANKS.findIndex(r => r.id === current.id);
  const next = RANKS[index + 1];
  if (!next) return null;
  const avg = averageSeconds(speed);
  return {
    next,
    seconds: avg === null ? 0 : Math.max(0, avg - next.maxSeconds),
    answersNeeded: Math.max(0, ANSWERS_TO_RANK - speed.recent.length),
  };
}

/** How well a fact is known, 0 (unseen/slow/shaky) to 1 (fast and reliable). Used for the heat map. */
export function factStrength(record?: FactRecord): number | null {
  if (!record) return null;
  const [ema, right, wrong] = record;
  const accuracy = right / Math.max(1, right + wrong);
  const speedScore = Math.max(0, Math.min(1, (8000 - ema) / 6500)); // 1.5s → 1, 8s → 0
  return Math.round((speedScore * 0.7 + accuracy * 0.3) * 100) / 100;
}

export interface FactQuestion { a: number; b: number; answer: number; key: string }

/**
 * Pick the next question from the chosen tables. Slow, wrong and unseen facts
 * come up more; very recent questions are avoided so it never feels repetitive.
 */
export function pickQuestion(speed: SpeedState, tables: number[], recentKeys: string[] = []): FactQuestion {
  const chosen = tables.length ? tables : ALL_TABLES;
  const candidates: { a: number; b: number; weight: number }[] = [];
  for (const a of chosen) {
    for (let b = 1; b <= 12; b++) {
      const key = factKey(a, b);
      if (recentKeys.slice(-4).includes(key)) continue;
      const record = speed.facts[key];
      const strength = factStrength(record);
      // Unseen facts get a solid weight; weak ones up to 6x a mastered one.
      const weight = strength === null ? 3 : 1 + (1 - strength) * 5;
      candidates.push({ a, b, weight });
    }
  }
  const total = candidates.reduce((sum, c) => sum + c.weight, 0);
  let roll = Math.random() * total;
  const pick = candidates.find(c => (roll -= c.weight) <= 0) || candidates[candidates.length - 1];
  // Show the chosen table first most of the time ("7 × 4" when practising 7s).
  const [a, b] = Math.random() < 0.7 ? [pick.a, pick.b] : [pick.b, pick.a];
  return { a, b, answer: a * b, key: factKey(a, b) };
}

export interface RoundAnswer { key: string; ms: number; correct: boolean }

export interface RoundResult {
  score: number;
  newBest: boolean;
  beatGhost: boolean;
  previousBest: number;
  rankBefore: SpeedRank;
  rankAfter: SpeedRank;
  rankedUp: boolean;
  fastest?: { key: string; ms: number };
  slowest?: { key: string; ms: number };
}

/**
 * Save a finished round: update every fact, the recent window, the best run
 * (ghost) and the rank. `times` are the elapsed ms at each correct answer.
 */
export function recordRound(answers: RoundAnswer[], times: number[], tables: number[]): RoundResult {
  const before = getSpeed();
  const rankBefore = rankFor(before);
  const today = dayNumber();
  const score = times.length;

  const facts = { ...before.facts };
  for (const answer of answers) {
    const [ema, right, wrong] = facts[answer.key] || [answer.ms, 0, 0, today];
    const sample = answer.correct ? answer.ms : WRONG_PENALTY_MS;
    facts[answer.key] = [Math.round(ema * 0.6 + sample * 0.4), right + (answer.correct ? 1 : 0), wrong + (answer.correct ? 0 : 1), today];
  }
  const recent = [...before.recent, ...answers.map(a => (a.correct ? Math.min(a.ms, WRONG_PENALTY_MS) : WRONG_PENALTY_MS))].slice(-RECENT_WINDOW);
  const previousBest = before.best?.score || 0;
  const newBest = score > previousBest;
  const best = newBest ? { score, times, day: today } : before.best;
  const after: SpeedState = { facts, recent, best, tables };
  const rankAfter = rankFor(after);
  after.rank = rankAfter.id;

  updateStats(stats => ({ ...stats, speed: after }));

  const correct = answers.filter(a => a.correct);
  const sorted = [...correct].sort((x, y) => x.ms - y.ms);
  return {
    score,
    newBest,
    beatGhost: previousBest > 0 && newBest,
    previousBest,
    rankBefore,
    rankAfter,
    rankedUp: RANKS.indexOf(rankAfter) > RANKS.indexOf(rankBefore),
    fastest: sorted[0],
    slowest: sorted[sorted.length - 1],
  };
}

/** How many answers the ghost had given after `elapsedMs`. */
export const ghostAnswersAt = (times: number[] | undefined, elapsedMs: number) =>
  times ? times.filter(t => t <= elapsedMs).length : 0;

export const factLabel = (key: string) => key.replace('x', ' × ');
