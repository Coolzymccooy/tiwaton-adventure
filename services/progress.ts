// services/progress.ts
// Single entry point for rewards and daily-quest tracking.
//
// Every reward goes through grantRewards()/updateStats(), which read the latest
// stats before writing. Pages used to spread a copy of stats they loaded when
// they mounted, so one game could silently overwrite rewards earned elsewhere.

import { GameStat } from '../types';
import { StorageService } from './storage';
import { AudioService } from './audio';
import {
  getTodayChallenges,
  isChallengeCompleted,
  completeChallenge,
  localDateKey,
  type DailyChallenge,
} from './daily-challenges';
import { EXPLORER_ITEMS, STARTER_KIT, type ExplorerItem, type ExplorerSlot } from '../data/explorer-items';

export const STATS_CHANGED_EVENT = 'tiwaton:stats-changed';
export const QUEST_COMPLETE_EVENT = 'tiwaton:quest-complete';
export const REWARD_EVENT = 'tiwaton:reward';

export interface RewardGrant {
  xp?: number;
  coins?: number;
  badges?: string[];
  /** Short label shown in the reward toast, e.g. "Crossword level 3". */
  source?: string;
  /** Skip the toast (the screen already celebrates). */
  silent?: boolean;
}

export interface RewardDetail {
  xp: number;
  coins: number;
  badges: string[];
  source?: string;
}

const emit = (name: string, detail?: unknown) => {
  try { window.dispatchEvent(new CustomEvent(name, { detail })); } catch { /* SSR / old browsers */ }
};

/** XP needed for each level grows gently so early levels come quickly. */
export const levelForXp = (xp: number) => Math.max(1, Math.floor(Math.sqrt(Math.max(0, xp) / 100)) + 1);
export const xpForLevel = (level: number) => Math.pow(Math.max(0, level - 1), 2) * 100;

/**
 * Read the latest stats, apply a change and save. Use this instead of
 * spreading a `stats` value held in component state.
 */
export function updateStats(mutator: (current: GameStat) => GameStat, delta?: { xp?: number; coins?: number; badges?: string[] }): GameStat {
  const current = StorageService.getGameStats();
  const draft: GameStat = JSON.parse(JSON.stringify(current));
  const next = mutator(draft);
  next.level = Math.max(next.level || 1, levelForXp(next.xp));
  StorageService.saveGameStats(next, delta).catch(error => console.warn('Stats save failed', error));
  emit(STATS_CHANGED_EVENT, next);
  return next;
}

export function grantRewards(grant: RewardGrant): GameStat {
  const xp = Math.max(0, Math.round(grant.xp || 0));
  const coins = Math.max(0, Math.round(grant.coins || 0));
  const before = StorageService.getGameStats();
  const newBadges = (grant.badges || []).filter(b => b && !(before.badges || []).includes(b));
  const levelBefore = levelForXp(before.xp);

  const next = updateStats(stats => ({
    ...stats,
    xp: stats.xp + xp,
    coins: (stats.coins || 0) + coins,
    badges: [...(stats.badges || []), ...newBadges],
  }), { xp, coins, badges: newBadges });

  if (!grant.silent && (xp || coins || newBadges.length)) {
    emit(REWARD_EVENT, { xp, coins, badges: newBadges, source: grant.source } satisfies RewardDetail);
  }
  if (levelForXp(next.xp) > levelBefore) {
    emit(REWARD_EVENT, { xp: 0, coins: 0, badges: [], source: `Level ${levelForXp(next.xp)} reached!` } satisfies RewardDetail);
    AudioService.playEffect('achievement');
  }
  if (xp > 0) {
    bumpCounter('xpEarned', xp);
    touchStreak();
  }
  return StorageService.getGameStats();
}

// ─── Daily streak (forgiving) ───────────────────────────────────────────
// Any learning that earns XP counts for the day. Every 7 days in a row earns a
// "camp rest" (max 2) that automatically covers one missed day. No guilt messages.

export const STREAK_EVENT = 'tiwaton:streak';
const MAX_RESTS = 2;

const dayDiff = (from: string, to: string) =>
  Math.round((new Date(`${to}T12:00:00`).getTime() - new Date(`${from}T12:00:00`).getTime()) / 86_400_000);

export function getStreak() {
  const streak = StorageService.getGameStats().journey?.streak;
  if (!streak) return { count: 0, lastDate: '', freezes: 0, best: 0, activeToday: false };
  const gap = dayDiff(streak.lastDate, localDateKey());
  // Still alive if played today/yesterday, or a rest can cover the missed days.
  const alive = gap <= 1 || gap - 1 <= (streak.freezes || 0);
  return { ...streak, best: streak.best || streak.count, count: alive ? streak.count : 0, activeToday: gap === 0 };
}

function touchStreak() {
  const today = localDateKey();
  const before = StorageService.getGameStats().journey?.streak;
  if (before?.lastDate === today) return;

  let count = 1;
  let freezes = before?.freezes || 0;
  let usedRests = 0;
  if (before?.lastDate) {
    const gap = dayDiff(before.lastDate, today);
    const missed = gap - 1;
    if (gap === 1) count = before.count + 1;
    else if (missed > 0 && missed <= freezes) {
      usedRests = missed;
      freezes -= missed;
      count = before.count + 1;
    }
  }
  if (count > 0 && count % 7 === 0) freezes = Math.min(MAX_RESTS, freezes + 1);
  const best = Math.max(before?.best || 0, count);

  updateStats(stats => ({
    ...stats,
    journey: { ...(stats.journey || {}), streak: { count, lastDate: today, freezes, best } },
  }));
  emit(STREAK_EVENT, { count, usedRests, earnedRest: count % 7 === 0 });
  if (count > 1) {
    emit(REWARD_EVENT, {
      xp: 0, coins: 0, badges: [],
      source: usedRests ? `Day ${count} streak — a camp rest saved it!` : `Day ${count} streak!`,
    } satisfies RewardDetail);
  }
}

// ─── Daily quest tracking ───────────────────────────────────────────────

export type ProgressEvent =
  | { type: 'quiz_answer'; correct: boolean; streak: number }
  | { type: 'quiz_round'; world: string; tier: number; passed: boolean; perfect: boolean; badgeEarned: boolean; score: number; total: number }
  | { type: 'drawing_saved'; colorsUsed: number }
  | { type: 'studio_mission'; difficulty: 'Rookie' | 'Brave' | 'Legend'; cleared: boolean; stars: number }
  | { type: 'game_win'; game: 'crossword' | 'wordsearch' | 'galaxy' | 'emoji' | 'english' | 'mountain' | 'summit' | 'speedtrail' }
  | { type: 'story_read' }
  | { type: 'story_created' }
  | { type: 'math_answer'; game: 'mountain' | 'galaxy' | 'summit' | 'speedtrail'; correct: boolean; kind?: string; streak: number }
  | { type: 'mountain_camp'; camp: number }
  | { type: 'summit_round'; score: number };

interface DayCounters {
  quizCorrectTimes: number[];
  worldsPassed: string[];
  gameWins: number;
  drawingsSaved: number;
  multiplicationAnswers: number;
  divisionCorrect: number;
  xpEarned: number;
}

const countersKey = () => `tiwaton_day_counters_${localDateKey()}`;

const emptyCounters = (): DayCounters => ({
  quizCorrectTimes: [], worldsPassed: [], gameWins: 0, drawingsSaved: 0,
  multiplicationAnswers: 0, divisionCorrect: 0, xpEarned: 0,
});

function readCounters(): DayCounters {
  try {
    const raw = localStorage.getItem(countersKey());
    return raw ? { ...emptyCounters(), ...JSON.parse(raw) } : emptyCounters();
  } catch { return emptyCounters(); }
}

function writeCounters(counters: DayCounters) {
  try {
    // Drop old days so storage doesn't grow forever.
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith('tiwaton_day_counters_') && key !== countersKey()) localStorage.removeItem(key);
    }
    localStorage.setItem(countersKey(), JSON.stringify(counters));
  } catch { /* storage full or blocked */ }
}

function bumpCounter(field: 'gameWins' | 'drawingsSaved' | 'multiplicationAnswers' | 'divisionCorrect' | 'xpEarned', by = 1) {
  const counters = readCounters();
  counters[field] += by;
  writeCounters(counters);
  if (field === 'xpEarned') evaluate({ type: 'story_read' }, counters, ['dc_arcade_hero']);
}

/** Each quest's rule. Returns true when the event (plus today's counters) completes it. */
const QUEST_RULES: Record<string, (event: ProgressEvent, day: DayCounters) => boolean> = {
  dc_perfect_scholar: e => e.type === 'quiz_round' && e.perfect && e.total >= 5,
  dc_world_explorer: (_e, d) => d.worldsPassed.length >= 2,
  dc_streak_master: e => e.type === 'quiz_answer' && e.correct && e.streak >= 5,
  dc_scroll_collector: e => e.type === 'quiz_round' && e.badgeEarned,
  dc_speed_sage: (_e, d) => {
    const times = d.quizCorrectTimes;
    if (times.length < 10) return false;
    return times[times.length - 1] - times[times.length - 10] <= 3 * 60 * 1000;
  },
  dc_knowledge_knight: e => e.type === 'quiz_round' && e.tier === 5 && e.score >= 10,
  dc_bible_blitz: e => e.type === 'quiz_round' && e.passed && e.tier >= 2,

  dc_creation_artist: e => e.type === 'drawing_saved',
  dc_studio_star: e => e.type === 'studio_mission' && e.cleared,
  dc_color_master: e => e.type === 'drawing_saved' && e.colorsUsed >= 5,
  dc_legend_painter: e => e.type === 'studio_mission' && e.cleared && e.difficulty === 'Legend',
  dc_brave_brush: e => e.type === 'studio_mission' && e.cleared && e.difficulty !== 'Rookie',
  dc_three_star_artist: e => e.type === 'studio_mission' && e.stars >= 3,
  dc_gallery_builder: (_e, d) => d.drawingsSaved >= 2,

  dc_word_warrior: e => e.type === 'game_win' && e.game === 'crossword',
  dc_game_champion: (_e, d) => d.gameWins >= 2,
  dc_arcade_hero: (_e, d) => d.xpEarned >= 500,

  dc_story_seeker: e => e.type === 'story_read',
  dc_tale_teller: e => e.type === 'story_created',

  dc_number_ninja: e => e.type === 'game_win' && e.game === 'galaxy',
  dc_mountain_climber: e => e.type === 'mountain_camp' || (e.type === 'game_win' && e.game === 'mountain'),
  dc_summit_survivor: e => e.type === 'summit_round' && e.score >= 10,
  dc_streak_star: e => e.type === 'math_answer' && (e.game === 'mountain' || e.game === 'speedtrail') && e.correct && e.streak >= 10,
  dc_times_hero: (_e, d) => d.multiplicationAnswers >= 20,
  dc_division_master: (_e, d) => d.divisionCorrect >= 5,
};

function evaluate(event: ProgressEvent, day: DayCounters, only?: string[]) {
  const challenges = getTodayChallenges(3);
  for (const challenge of challenges) {
    if (only && !only.includes(challenge.trackingKey)) continue;
    if (isChallengeCompleted(challenge.id)) continue;
    const rule = QUEST_RULES[challenge.trackingKey];
    if (rule && rule(event, day)) finishQuest(challenge);
  }
}

function finishQuest(challenge: DailyChallenge) {
  completeChallenge(challenge.id);
  const today = localDateKey();
  updateStats(stats => {
    const quests = stats.journey?.quests?.date === today ? stats.journey.quests : { date: today, done: [] };
    return { ...stats, journey: { ...(stats.journey || {}), quests: { date: today, done: [...new Set([...quests.done, challenge.id])] } } };
  });
  AudioService.playEffect('achievement');
  grantRewards({ xp: challenge.xpReward, coins: challenge.coinReward, silent: true });
  emit(QUEST_COMPLETE_EVENT, challenge);

  const all = getTodayChallenges(3);
  if (all.every(c => isChallengeCompleted(c.id))) {
    // Finishing every quest earns the daily chest.
    grantRewards({ xp: 100, coins: 50, source: 'All daily quests done — chest unlocked!' });
    AudioService.speak("You finished every quest today! The treasure chest is yours.", 'excited');
  } else {
    AudioService.speak(`Quest complete: ${challenge.title.en}!`, 'excited');
  }
}

export const DAILY_PATH_EVENT = 'tiwaton:daily-path';

/** Today's learning path ticks itself off when the matching activity is really done. */
function completePathTask(event: ProgressEvent) {
  const wordGame = event.type === 'game_win' && ['english', 'crossword', 'wordsearch'].includes(event.game);
  const mathGame = (event.type === 'game_win' && ['galaxy', 'mountain', 'summit', 'speedtrail'].includes(event.game)) || event.type === 'mountain_camp';
  const subject =
    event.type === 'quiz_round' && event.passed ? 'BIBLE'
      : event.type === 'drawing_saved' || (event.type === 'studio_mission' && event.cleared) ? 'ART'
        : event.type === 'story_read' || event.type === 'story_created' ? 'STORY'
          : wordGame ? 'ENGLISH'
            : mathGame ? 'MATH'
              : null;
  if (!subject) return;
  const profile = StorageService.getCurrentProfile();
  const path = profile ? StorageService.getDailyLearningPath(profile.id) : null;
  const task = path?.tasks.find(t => t.subject === subject && !t.completed);
  if (!profile || !task) return;
  const updated = StorageService.completeDailyLearningTask(task.id, profile.id);
  if (updated) {
    emit(DAILY_PATH_EVENT, updated);
    grantRewards({ xp: task.xp, source: `Path step done: ${task.title}` });
  }
}

/** Report something the player did. Safe to call anywhere; never throws. */
export function trackEvent(event: ProgressEvent) {
  try {
    const day = readCounters();
    if (event.type === 'quiz_answer' && event.correct) {
      day.quizCorrectTimes = [...day.quizCorrectTimes, Date.now()].slice(-20);
    }
    if (event.type === 'quiz_round' && event.passed && !day.worldsPassed.includes(event.world)) {
      day.worldsPassed = [...day.worldsPassed, event.world];
    }
    if (event.type === 'game_win') day.gameWins += 1;
    if (event.type === 'drawing_saved') day.drawingsSaved += 1;
    if (event.type === 'math_answer' && event.game !== 'galaxy') {
      day.multiplicationAnswers += 1;
      if (event.correct && event.kind === 'reverse_divide') day.divisionCorrect += 1;
    }
    writeCounters(day);
    evaluate(event, day);
    completePathTask(event);
  } catch (error) {
    console.warn('Quest tracking failed', error);
  }
}

// ─── Explorer kit (coin shop) ───────────────────────────────────────────


export function getExplorer(stats: GameStat = StorageService.getGameStats()) {
  const owned = new Set([...EXPLORER_ITEMS.filter(i => i.price === 0).map(i => i.id), ...(stats.explorer?.owned || [])]);
  const equipped: Record<ExplorerSlot, string> = { ...STARTER_KIT, ...(stats.explorer?.equipped || {}) } as Record<ExplorerSlot, string>;
  return { owned, equipped };
}

export type BuyResult = 'bought' | 'owned' | 'coins' | 'level';

export function buyItem(item: ExplorerItem): BuyResult {
  const stats = StorageService.getGameStats();
  const { owned } = getExplorer(stats);
  if (owned.has(item.id)) return 'owned';
  if ((item.minLevel || 0) > levelForXp(stats.xp)) return 'level';
  if ((stats.coins || 0) < item.price) return 'coins';

  updateStats(current => ({
    ...current,
    coins: (current.coins || 0) - item.price,
    explorer: {
      owned: [...new Set([...(current.explorer?.owned || []), item.id])],
      equipped: { ...(current.explorer?.equipped || {}), [item.slot]: item.id },
    },
  }), { coins: -item.price });
  AudioService.playEffect('achievement');
  return 'bought';
}

export function equipItem(slot: ExplorerSlot, itemId: string) {
  updateStats(current => ({
    ...current,
    explorer: {
      owned: current.explorer?.owned || [],
      equipped: { ...(current.explorer?.equipped || {}), [slot]: itemId },
    },
  }));
  AudioService.playEffect('click');
}
