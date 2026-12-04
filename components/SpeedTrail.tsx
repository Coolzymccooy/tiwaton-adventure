// components/SpeedTrail.tsx
// 60-second times-table race against your own best run (the "ghost").
// Answer speed per fact sets the child's rank; slow facts come up more often.

import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Delete, Ghost, Timer, Zap } from 'lucide-react';
import { ActivityResult, PlayHeading } from './ActivityPlay';
import { ExplorerAvatar } from './ExplorerKit';
import { useI18n } from '../i18n/I18nProvider';
import { StorageService } from '../services/storage';
import { AudioService } from '../services/audio';
import { coachLine } from '../services/coach';
import { getExplorer, grantRewards, trackEvent } from '../services/progress';
import { itemById } from '../data/explorer-items';
import {
  ALL_TABLES, ROUND_SECONDS, averageSeconds, factKey, factLabel, factStrength, getSpeed, ghostAnswersAt,
  nextRankGap, pickQuestion, rankFor, recordRound, type FactQuestion, type RoundAnswer, type RoundResult,
} from '../services/fact-speed';
import type { RankUpProps } from '../remotion/RankUpScene';

const RankUpCinematic = lazy(() => import('./RankUpCinematic'));

type Phase = 'MENU' | 'COUNTDOWN' | 'RACE' | 'RESULT';

const SpeedTrail: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { locale } = useI18n();
  const de = locale === 'de';
  const lang = de ? 'de' : 'en';
  const profile = StorageService.getCurrentProfile();
  const [stats, setStats] = useState(() => StorageService.getGameStats());
  const speed = useMemo(() => getSpeed(stats), [stats]);
  const rank = rankFor(speed);
  const gap = nextRankGap(speed);
  const avg = averageSeconds(speed);

  const [tables, setTables] = useState<number[]>(() => speed.tables?.length ? speed.tables : ALL_TABLES);
  const [phase, setPhase] = useState<Phase>('MENU');
  const [count, setCount] = useState(3);
  const [question, setQuestion] = useState<FactQuestion | null>(null);
  const [input, setInput] = useState('');
  const [wrongShown, setWrongShown] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [score, setScore] = useState(0);
  const [result, setResult] = useState<RoundResult | null>(null);
  const [showCinematic, setShowCinematic] = useState(false);

  const startRef = useRef(0);
  const askedAtRef = useRef(0);
  const answersRef = useRef<RoundAnswer[]>([]);
  const timesRef = useRef<number[]>([]);
  const recentKeysRef = useRef<string[]>([]);
  const streakRef = useRef(0);
  const inputRef = useRef('');
  const setTyped = (value: string) => { inputRef.current = value; setInput(value); };

  // The ghost is the best run as it was when this race started (not a new best set by this race).
  const [ghost, setGhost] = useState(() => speed.best);
  const ghostTimes = ghost?.times;
  const ghostBest = ghost?.score || 0;

  const nextQuestion = useCallback(() => {
    const q = pickQuestion(getSpeed(), tables, recentKeysRef.current);
    recentKeysRef.current = [...recentKeysRef.current, q.key].slice(-6);
    setQuestion(q);
    inputRef.current = '';
    setInput('');
    askedAtRef.current = performance.now();
  }, [tables]);

  // ── Countdown 3, 2, 1 ──
  useEffect(() => {
    if (phase !== 'COUNTDOWN') return;
    if (count === 0) {
      answersRef.current = [];
      timesRef.current = [];
      streakRef.current = 0;
      setScore(0);
      setElapsed(0);
      startRef.current = performance.now();
      nextQuestion();
      setPhase('RACE');
      return;
    }
    AudioService.playEffect('click');
    const id = window.setTimeout(() => setCount(c => c - 1), 750);
    return () => window.clearTimeout(id);
  }, [phase, count, nextQuestion]);

  // ── Race clock ──
  const finish = useCallback(() => {
    const outcome = recordRound(answersRef.current, timesRef.current, tables);
    const xp = outcome.score * 6 + (outcome.newBest ? 50 : 0);
    grantRewards({ xp, coins: outcome.score * 2, badges: outcome.rankedUp ? [outcome.rankAfter.name.en] : [], silent: true });
    if (outcome.newBest || outcome.score >= 20) trackEvent({ type: 'game_win', game: 'speedtrail' });
    setStats(StorageService.getGameStats());
    setResult(outcome);
    setPhase('RESULT');
    AudioService.playEffect('achievement');
    if (outcome.rankedUp) {
      setShowCinematic(true);
      AudioService.speak(de ? `Neuer Rang! Du bist jetzt ${outcome.rankAfter.name.de}!` : `New rank! You're now a ${outcome.rankAfter.name.en}!`, 'excited');
    } else if (outcome.beatGhost) {
      AudioService.speak(de ? `${outcome.score}! Du hast deinen Geist geschlagen!` : `${outcome.score}! You beat your ghost!`, 'excited');
    } else {
      AudioService.speak(de ? `${outcome.score} richtig. Stark!` : `${outcome.score} correct. ${coachLine('complete')}`, 'excited');
    }
  }, [tables, de]);

  useEffect(() => {
    if (phase !== 'RACE') return;
    const id = window.setInterval(() => {
      const ms = performance.now() - startRef.current;
      if (ms >= ROUND_SECONDS * 1000) {
        window.clearInterval(id);
        finish();
      } else {
        setElapsed(ms);
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [phase, finish]);

  // ── Answering ──
  const submit = useCallback((value: string) => {
    if (!question || phase !== 'RACE' || wrongShown !== null) return;
    const ms = Math.round(performance.now() - askedAtRef.current);
    const correct = Number(value) === question.answer;
    answersRef.current.push({ key: question.key, ms, correct });
    streakRef.current = correct ? streakRef.current + 1 : 0;
    trackEvent({ type: 'math_answer', game: 'speedtrail', correct, kind: 'multiply', streak: streakRef.current });

    if (correct) {
      timesRef.current.push(Math.round(performance.now() - startRef.current));
      setScore(s => s + 1);
      AudioService.playEffect('correct');
      nextQuestion();
    } else {
      AudioService.playEffect('wrong');
      setWrongShown(question.answer);
      window.setTimeout(() => { setWrongShown(null); nextQuestion(); }, 900);
    }
  }, [question, phase, wrongShown, nextQuestion]);

  const press = useCallback((digit: string) => {
    if (!question || wrongShown !== null) return;
    const next = (inputRef.current + digit).slice(0, 3);
    setTyped(next);
    // Check as soon as the answer has the right number of digits — no "enter" needed.
    if (next.length >= String(question.answer).length) submit(next);
  }, [question, wrongShown, submit]);

  useEffect(() => {
    if (phase !== 'RACE') return;
    const onKey = (event: KeyboardEvent) => {
      if (/^[0-9]$/.test(event.key)) press(event.key);
      else if (event.key === 'Backspace') setTyped(inputRef.current.slice(0, -1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, press]);

  const start = () => {
    // Fetch the cut-scene code during the race so a rank-up plays without a wait.
    import('./RankUpCinematic').catch(() => { /* offline: the result card still shows */ });
    setGhost(getSpeed().best);
    AudioService.cancel();
    AudioService.speak(de ? 'Achtung, fertig, los!' : 'Ready, set, go!', 'excited');
    setCount(3);
    setPhase('COUNTDOWN');
  };

  const toggleTable = (table: number) => {
    setTables(current => {
      const next = current.includes(table) ? current.filter(t => t !== table) : [...current, table].sort((a, b) => a - b);
      return next.length ? next : current;
    });
  };

  const rankUpScene: RankUpProps | null = useMemo(() => {
    if (!result?.rankedUp) return null;
    const { equipped } = getExplorer(stats);
    const camp = itemById(equipped.camp)?.camp || { from: '#e9b58a', to: '#c46d48' };
    return {
      avatar: profile?.avatar || '🧒',
      hat: itemById(equipped.hat)?.icon,
      hatId: equipped.hat,
      gear: itemById(equipped.gear)?.icon,
      companion: itemById(equipped.companion)?.icon,
      campFrom: camp.from,
      campTo: camp.to,
      rankIcon: result.rankAfter.icon,
      rankName: result.rankAfter.name[lang],
      heading: de ? 'Neuer Rang' : 'New rank',
      previousRankName: result.rankBefore.name[lang],
    };
  }, [result, stats, profile, lang, de]);

  const title = 'Speed Trail';
  const backToGames = de ? 'Zurück zu den Spielen' : 'Back to games';

  // ─────────────────────────── MENU ───────────────────────────
  if (phase === 'MENU') {
    return (
      <section className="play-page speed-trail">
        <PlayHeading title={title} backLabel={backToGames} onBack={onBack} />

        <div className="speed-menu">
          <div className="play-paper speed-rank-card">
            <span className="speed-rank-icon" aria-hidden="true">{rank.icon}</span>
            <div>
              <p className="speed-eyebrow">{de ? 'Dein Rang' : 'Your rank'}</p>
              <h2>{rank.name[lang]}</h2>
              <p>
                {avg === null
                  ? (de ? `Noch ${gap?.answersNeeded} Antworten bis zu deinem ersten Rang.` : `Answer ${gap?.answersNeeded} more to earn your first rank.`)
                  : gap
                    ? (de ? `${avg.toFixed(1)} s pro Antwort · ${gap.seconds.toFixed(1)} s schneller für ${gap.next.icon} ${gap.next.name.de}`
                      : `${avg.toFixed(1)}s per answer · ${gap.seconds.toFixed(1)}s faster for ${gap.next.icon} ${gap.next.name.en}`)
                    : (de ? `${avg.toFixed(1)} s pro Antwort · Höchster Rang!` : `${avg.toFixed(1)}s per answer · Top rank!`)}
              </p>
            </div>
          </div>

          <div className="play-paper speed-ghost-card">
            <Ghost size={22} aria-hidden="true" />
            <p>{speed.best?.score
              ? (de ? <>Bester Lauf: <strong>{speed.best.score}</strong>. Schlag deinen Geist!</> : <>Your best run: <strong>{speed.best.score}</strong>. Race your ghost!</>)
              : (de ? 'Dein erster Lauf wird dein Geist zum Schlagen.' : 'Your first run becomes the ghost you race next time.')}</p>
          </div>

          <fieldset className="play-paper speed-tables">
            <legend>{de ? 'Welche Reihen?' : 'Which times tables?'}</legend>
            <div className="speed-table-chips">
              {ALL_TABLES.map(table => (
                <button key={table} type="button" className="speed-chip" aria-pressed={tables.includes(table)} onClick={() => toggleTable(table)}>
                  ×{table}
                </button>
              ))}
              <button type="button" className="speed-chip" aria-pressed={tables.length === ALL_TABLES.length} onClick={() => setTables(ALL_TABLES)}>
                {de ? 'Alle' : 'All'}
              </button>
            </div>
          </fieldset>

          <button type="button" className="adventure-button adventure-button-primary speed-start" onClick={start}>
            <Zap size={20} aria-hidden="true" /> {de ? '60-Sekunden-Lauf starten' : 'Start 60-second run'}
          </button>

          <FactMap speed={speed} de={de} />
        </div>
      </section>
    );
  }

  // ─────────────────────────── COUNTDOWN ───────────────────────────
  if (phase === 'COUNTDOWN') {
    return (
      <section className="play-page play-page-compact speed-trail">
        <div className="speed-countdown" aria-live="assertive">
          <span key={count}>{count > 0 ? count : (de ? 'Los!' : 'Go!')}</span>
        </div>
      </section>
    );
  }

  // ─────────────────────────── RACE / RESULT ───────────────────────────
  const remaining = Math.max(0, ROUND_SECONDS - Math.floor(elapsed / 1000));
  const ghostNow = ghostAnswersAt(ghostTimes, elapsed);
  const goal = Math.max(20, ghostBest + 5, score + 3);
  const lead = score - ghostNow;

  return (
    <section className="play-page play-page-compact speed-trail">
      <PlayHeading title={title} backLabel={backToGames} onBack={onBack}
        status={<span className="speed-timer" data-low={remaining <= 10 || undefined}><Timer size={16} aria-hidden="true" /> {remaining}s</span>} />

      <div className="speed-track" aria-hidden="true">
        <div className="speed-track-line" />
        {ghostBest > 0 && (
          <>
            <span className="speed-flag" style={{ left: `${(ghostBest / goal) * 100}%` }}>🚩</span>
            <span className="speed-runner speed-runner-ghost" style={{ left: `${(ghostNow / goal) * 100}%` }}>
              <Ghost size={26} />
            </span>
          </>
        )}
        <span className="speed-runner" style={{ left: `${(score / goal) * 100}%` }}>
          <ExplorerAvatar avatar={profile?.avatar || '🧒'} stats={stats} />
        </span>
      </div>
      <p className="speed-race-status">
        <strong>{score}</strong> {de ? 'richtig' : 'correct'}
        {ghostBest > 0 && (
          <span data-ahead={lead >= 0 || undefined}>
            {lead > 0 ? (de ? ` · ${lead} vor deinem Geist` : ` · ${lead} ahead of your ghost`)
              : lead < 0 ? (de ? ` · Geist ${-lead} vorn` : ` · ghost ahead by ${-lead}`)
                : (de ? ' · gleichauf' : ' · neck and neck')}
          </span>
        )}
      </p>

      {question && (
        <div className="play-paper speed-question" data-wrong={wrongShown !== null || undefined}>
          <h2 className="play-question" aria-live="polite">
            {question.a} × {question.b} = <span className="speed-answer">{wrongShown !== null ? wrongShown : (input || '?')}</span>
          </h2>
          {wrongShown !== null && <p className="speed-reveal">{de ? `Die Antwort ist ${wrongShown}` : `The answer is ${wrongShown}`}</p>}
          <div className="speed-pad" role="group" aria-label={de ? 'Zahlenfeld' : 'Number pad'}>
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(d => (
              <button key={d} type="button" onClick={() => press(d)}>{d}</button>
            ))}
            <button type="button" onClick={() => setTyped(inputRef.current.slice(0, -1))} aria-label={de ? 'Löschen' : 'Delete'}><Delete size={22} aria-hidden="true" /></button>
            <button type="button" onClick={() => press('0')}>0</button>
            <button type="button" onClick={() => input && submit(input)} aria-label={de ? 'Prüfen' : 'Check'}>✓</button>
          </div>
        </div>
      )}

      {phase === 'RESULT' && result && !showCinematic && (
        <ActivityResult
          title={result.beatGhost ? (de ? 'Geist geschlagen!' : 'You beat your ghost!') : result.newBest ? (de ? 'Erster Rekord!' : 'First record set!') : (de ? 'Lauf beendet' : 'Run complete')}
          icon={Zap}
          badge={result.rankedUp ? `${result.rankAfter.icon} ${result.rankAfter.name[lang]}` : undefined}
          stats={[
            { label: de ? 'Richtig' : 'Correct', value: result.score },
            { label: de ? 'Geist' : 'Ghost', value: result.previousBest || '–' },
            { label: 'XP', value: `+${result.score * 6 + (result.newBest ? 50 : 0)}` },
            ...(result.slowest ? [{ label: de ? 'Übe' : 'Practise', value: factLabel(result.slowest.key) }] : []),
          ]}
          nextLabel={de ? 'Nochmal' : 'Race again'}
          exitLabel={de ? 'Zur Übersicht' : 'Back to trail'}
          onNext={start}
          onExit={() => setPhase('MENU')}
        />
      )}

      {showCinematic && rankUpScene && (
        <Suspense fallback={null}>
          <RankUpCinematic scene={rankUpScene} continueLabel={de ? 'Weiter' : 'Continue'} onDone={() => setShowCinematic(false)} />
        </Suspense>
      )}
    </section>
  );
};

/** 2–12 × 1–12 grid coloured by how well each fact is known. */
const FactMap: React.FC<{ speed: ReturnType<typeof getSpeed>; de: boolean }> = ({ speed, de }) => {
  const label = (s: number | null) => s === null ? (de ? 'noch nicht geübt' : 'not tried yet')
    : s >= 0.8 ? (de ? 'blitzschnell' : 'lightning fast') : s >= 0.55 ? (de ? 'gut' : 'good') : s >= 0.3 ? (de ? 'wird besser' : 'getting there') : (de ? 'übe das' : 'practise this');
  return (
    <details className="play-paper speed-map">
      <summary>{de ? 'Deine Einmaleins-Karte' : 'Your times-table map'}</summary>
      <table>
        <caption className="sr-only">{de ? 'Wie schnell du jede Aufgabe kannst' : 'How quickly you know each fact'}</caption>
        <thead>
          <tr><th scope="col">×</th>{Array.from({ length: 12 }, (_, i) => <th key={i} scope="col">{i + 1}</th>)}</tr>
        </thead>
        <tbody>
          {ALL_TABLES.map(a => (
            <tr key={a}>
              <th scope="row">{a}</th>
              {Array.from({ length: 12 }, (_, i) => {
                const strength = factStrength(speed.facts[factKey(a, i + 1)]);
                const level = strength === null ? 'none' : strength >= 0.8 ? 'fast' : strength >= 0.55 ? 'good' : strength >= 0.3 ? 'ok' : 'slow';
                return <td key={i} data-level={level} title={`${a} × ${i + 1}: ${label(strength)}`}><span className="sr-only">{label(strength)}</span></td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="speed-map-key">
        <span data-level="slow" /> {de ? 'üben' : 'practise'} <span data-level="ok" /> {de ? 'besser' : 'getting there'} <span data-level="good" /> {de ? 'gut' : 'good'} <span data-level="fast" /> {de ? 'blitzschnell' : 'fast'}
      </p>
    </details>
  );
};

export default SpeedTrail;
