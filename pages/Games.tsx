
import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  ArrowLeft, Zap, Star, Trophy, Rocket,
  Coins, Lock, CheckCircle2,
  Clock, Landmark, BarChart3, PlusCircle,
  Hash, Utensils, Gamepad2, Sparkles, Flame,
  Brain, Languages, Search, GraduationCap,
  Globe, Trees, Waves, Ghost, Gift, Award,
  Keyboard, Type, Grid, Wand2, MousePointer2,
  Shapes, Ruler, Infinity, X, Divide, CircleDot,
  Percent, Variable, BookOpen, Shuffle, Link2, Scan,
  Volume2, Loader2, Home, Mountain, Orbit, Smile
} from 'lucide-react';
import { StorageService } from '../services/storage';
import { grantRewards, trackEvent, updateStats } from '../services/progress';
import { coachLine } from '../services/coach';
import { AudioService } from '../services/audio';
import { AIService } from '../services/ai';
import { MathPlanet, GameStat } from '../types';
import {
  generateMountainQuestion,
  generateSummitQuestion,
  MOUNTAIN_CAMPS,
  getMountainProgress,
  saveMountainStage,
  completeMountain,
  saveSummitHighScore,
  markMathAnswered,
  type MathQuestion,
} from '../services/math-engine';
import { useI18n } from '../i18n/I18nProvider';
import { PaginatedItems } from '../components/PaginatedItems';
import { ActivityResult, PlayHeading } from '../components/ActivityPlay';
import SpeedTrail from '../components/SpeedTrail';
import { InfoTip } from '../components/InfoTip';

// --- SHARED COMPONENTS ---

const VictoryOverlay: React.FC<{
  title: string;
  xp: number;
  coins: number;
  badge?: string;
  onNext: () => void;
  onQuit: () => void;
  nextLabel?: string;
  exitLabel?: string;
}> = ({ title, xp, coins, badge, onNext, onQuit, nextLabel, exitLabel }) => {
  const { locale } = useI18n();
  return (
    <ActivityResult title={title} stats={[
      { label: 'XP', value: `+${xp}` },
      { label: locale === 'de' ? 'Münzen' : 'Coins', value: `+${coins}` },
    ]} badge={badge} nextLabel={nextLabel ?? (locale === 'de' ? 'Weiter' : 'Continue')}
      exitLabel={exitLabel ?? (locale === 'de' ? 'Zu den Spielen' : 'Back to games')} onNext={onNext} onExit={onQuit} />
  );
};

// --- CROSSWORD PRO ENGINE ---

const CROSSWORD_PRO_BANK = {
  Bible: [
    { answer: "NOAH", clue: "The man who built the giant ark" },
    { answer: "DAVID", clue: "The shepherd boy who defeated a giant" },
    { answer: "JESUS", clue: "The Son of God and Light of the World" },
    { answer: "MOSES", clue: "He led the people across the Red Sea" },
    { answer: "BIBLE", clue: "The most important book ever written" },
    { answer: "ARK", clue: "The big boat full of animals" },
    { answer: "EVE", clue: "The very first woman in the garden" },
    { answer: "ADAM", clue: "The first man created by God" },
    { answer: "PAUL", clue: "A brave traveler who wrote many letters" },
    { answer: "MARY", clue: "The mother of Baby Jesus" },
    { answer: "GOLDE", clue: "The streets in the Heavenly city" },
    { answer: "GRACE", clue: "The free gift of God's love" }
  ],
  Nature: [
    { answer: "TREE", clue: "A tall plant with leaves and wood" },
    { answer: "RIVER", clue: "A long path of flowing water" },
    { answer: "SUN", clue: "The big yellow light in the daytime" },
    { answer: "CLOUD", clue: "A fluffy white thing in the blue sky" },
    { answer: "MOUNTAIN", clue: "A very high rock that touches the sky" },
    { answer: "LEAF", clue: "The green part that grows on branches" },
    { answer: "BUSH", clue: "A short, thick plant with many leaves" },
    { answer: "OCEAN", clue: "A massive area of salty blue water" },
    { answer: "STORM", clue: "Rain, thunder, and lightning combined" },
    { answer: "RAIN", clue: "Water droplets falling from the sky" },
    { answer: "LAKE", clue: "A large area of water surrounded by land" },
    { answer: "STAR", clue: "A twinkling light in the night sky" }
  ],
  Animals: [
    { answer: "LION", clue: "The king of the jungle with a roar" },
    { answer: "TIGER", clue: "A big orange cat with black stripes" },
    { answer: "BEAR", clue: "A large furry animal that sleeps in winter" },
    { answer: "SHARK", clue: "The toothy predator of the deep sea" },
    { answer: "EAGLE", clue: "A powerful bird with very sharp eyes" },
    { answer: "WOLF", clue: "A wild dog that howls at the moon" },
    { answer: "ZEBRA", clue: "A wild horse with black and white stripes" },
    { answer: "SNAKE", clue: "A long reptile that slithers on the ground" },
    { answer: "WHALE", clue: "The biggest animal in the whole ocean" },
    { answer: "FROG", clue: "A green jumper that lives near ponds" },
    { answer: "OWL", clue: "A wise bird that stays awake at night" },
    { answer: "HORSE", clue: "An animal people can ride on" }
  ],
  Tech: [
    { answer: "ROBOT", clue: "A mechanical person made of metal" },
    { answer: "CODE", clue: "Language used to talk to computers" },
    { answer: "APP", clue: "A program you use on your phone" },
    { answer: "WEB", clue: "The network where websites live" },
    { answer: "SCREEN", clue: "The part of the tablet you look at" },
    { answer: "MOUSE", clue: "A tool used to point on a computer" },
    { answer: "GAME", clue: "Something fun you play on a console" },
    { answer: "CHIP", clue: "The tiny brain inside a computer" },
    { answer: "DATA", clue: "Information saved on a digital disk" },
    { answer: "WIRE", clue: "It carries electricity to your devices" },
    { answer: "PHONE", clue: "A device used to call people" },
    { answer: "EMAIL", clue: "A digital letter sent online" }
  ]
};

const generateProCrossword = (selectedWords: any[], pool: any[], gridSize: number) => {
  const grid = Array(gridSize).fill(null).map(() => Array(gridSize).fill(''));
  const placed: any[] = [];
  const words = [...selectedWords].sort((a, b) => b.answer.length - a.answer.length);

  const canPlace = (word: string, row: number, col: number, dir: 'H' | 'V') => {
    if (dir === 'H' && col + word.length > gridSize) return false;
    if (dir === 'V' && row + word.length > gridSize) return false;
    for (let i = 0; i < word.length; i++) {
      const r = dir === 'V' ? row + i : row;
      const c = dir === 'H' ? col + i : col;
      if (grid[r][c] !== '' && grid[r][c] !== word[i]) return false;
    }
    return true;
  };

  const getOptions = (correct: string) => {
    const others = pool.filter(p => p.answer !== correct).sort(() => Math.random() - 0.5).slice(0, 3).map(p => p.answer);
    return [correct, ...others].sort(() => Math.random() - 0.5);
  };

  // Place first word
  const first = words[0];
  const startR = Math.floor(gridSize / 2);
  const startC = Math.max(0, Math.floor((gridSize - first.answer.length) / 2));
  for (let i = 0; i < first.answer.length; i++) {
    grid[startR][startC + i] = first.answer[i];
  }
  placed.push({ ...first, r: startR, c: startC, dir: 'H', options: getOptions(first.answer) });

  // Intersect others
  for (let w = 1; w < words.length; w++) {
    const word = words[w];
    let found = false;
    for (let p = 0; p < placed.length; p++) {
      const pWord = placed[p];
      for (let i = 0; i < word.answer.length; i++) {
        for (let j = 0; j < pWord.answer.length; j++) {
          if (word.answer[i] === pWord.answer[j]) {
            const newDir = pWord.dir === 'H' ? 'V' : 'H';
            const newR = newDir === 'V' ? pWord.r - i : pWord.r + j;
            const newC = newDir === 'H' ? pWord.c - i : pWord.c + j;
            if (newR >= 0 && newC >= 0 && canPlace(word.answer, newR, newC, newDir)) {
              for (let k = 0; k < word.answer.length; k++) {
                grid[newDir === 'V' ? newR + k : newR][newDir === 'H' ? newC + k : newC] = word.answer[k];
              }
              placed.push({ ...word, r: newR, c: newC, dir: newDir, options: getOptions(word.answer) });
              found = true; break;
            }
          }
        }
        if (found) break;
      }
      if (found) break;
    }
  }
  return { grid, placed };
};

const CrosswordPro: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [stats, setStats] = useState<GameStat>(StorageService.getGameStats());
  const [viewState, setViewState] = useState<'LOADING' | 'PLAYING' | 'VICTORY'>('LOADING');
  const level = stats.wordQuestProgress?.level || 1;
  const [grid, setGrid] = useState<string[][]>([]);
  const [userGrid, setUserGrid] = useState<string[][]>([]);
  const [clues, setClues] = useState<any[]>([]);
  const [activeClueId, setActiveClueId] = useState<string | null>(null);
  const [showVictory, setShowVictory] = useState(false);
  const [clueFeedback, setClueFeedback] = useState<'correct' | 'wrong' | null>(null);
  const [usedWords, setUsedWords] = useState<Set<string>>(new Set());

  useEffect(() => { generateLevel(); }, [level]);

  const generateLevel = () => {
    setViewState('LOADING');
    setClueFeedback(null);
    const themes = Object.keys(CROSSWORD_PRO_BANK);

    // Pick theme randomly instead of linearly
    const theme = themes[Math.floor(Math.random() * themes.length)];
    const pool = (CROSSWORD_PRO_BANK as any)[theme];

    let candidates = pool.filter((w: any) => !usedWords.has(w.answer));
    if (candidates.length < 4) { setUsedWords(new Set()); candidates = pool; }

    const gridSize = Math.min(8 + Math.floor(level / 5), 12);
    const wordCount = Math.min(3 + Math.floor(level / 3), 6);

    // Truly shuffle candidates
    const selected = [...candidates].sort(() => Math.random() - 0.5).slice(0, wordCount);

    const { grid: g, placed } = generateProCrossword(selected, pool, gridSize);
    setGrid(g);
    setUserGrid(Array(g.length).fill(null).map(() => Array(g.length).fill('')));
    setClues(placed);

    const nextUsed = new Set(usedWords);
    selected.forEach((w: any) => nextUsed.add(w.answer));
    setUsedWords(nextUsed);

    setViewState('PLAYING');
    setActiveClueId(placed[0].answer);
    AudioService.cancel();
    AudioService.speak(`Crossword level ${level}. Today's theme is ${theme}. Tap a square, then pick the word that fits.`, 'neutral');
  };

  const activeClue = clues.find(c => c.answer === activeClueId);

  const totalClues = clues.length;

  const solvedClues = clues.filter((clue) => {
    const word = String(clue.answer ?? "");
    if (!word) return false;

    for (let i = 0; i < word.length; i++) {
      const rr = clue.dir === "V" ? clue.r + i : clue.r;
      const cc = clue.dir === "H" ? clue.c + i : clue.c;

      const typed = (userGrid?.[rr]?.[cc] ?? "").toUpperCase();
      if (typed !== word[i].toUpperCase()) return false;
    }
    return true;
  });
  const activeClueSolved = solvedClues.includes(activeClue);


  const handleCellClick = (r: number, c: number) => {
    if (grid[r][c] === '') return;
    const clue = clues.find(clue => {
      const isH = clue.dir === 'H' && r === clue.r && c >= clue.c && c < clue.c + clue.answer.length;
      const isV = clue.dir === 'V' && c === clue.c && r >= clue.r && r < clue.r + clue.answer.length;
      return isH || isV;
    });
    if (clue) {
      setActiveClueId(clue.answer);
      setClueFeedback(null);
      AudioService.cancel();
      AudioService.speak(clue.clue, 'neutral');
    }
  };

  const handleOptionSelect = (word: string) => {
    if (!activeClue || activeClueSolved || showVictory) return;

    // Check if word is correct
    if (word !== activeClue.answer) {
      setClueFeedback('wrong');
      AudioService.playEffect('wrong');
      AudioService.speak(coachLine('wrong'), 'soft');
      return;
    }

    setClueFeedback('correct');
    AudioService.playEffect('correct');
    const newGrid = [...userGrid];
    for (let i = 0; i < word.length; i++) {
      const r = activeClue.dir === 'V' ? activeClue.r + i : activeClue.r;
      const c = activeClue.dir === 'H' ? activeClue.c + i : activeClue.c;
      newGrid[r][c] = word[i];
    }
    setUserGrid(newGrid);
    AudioService.cancel();
    AudioService.speak(coachLine('correct'), 'excited');

    // Check Win
    let isComplete = true;
    for (let i = 0; i < grid.length; i++) {
      for (let j = 0; j < grid[i].length; j++) {
        if (grid[i][j] !== '' && grid[i][j] !== newGrid[i][j]) isComplete = false;
      }
    }
    if (isComplete) setTimeout(() => {
      setShowVictory(true);
      grantRewards({ xp: 300, coins: 100, badges: level >= 4 ? ['Crossword Crusader'] : [], silent: true });
      trackEvent({ type: 'game_win', game: 'crossword' });
    }, 1200);
  };

  const handleNext = () => {
    const newStats = updateStats(current => ({ ...current, wordQuestProgress: { level: level + 1, unlocked: true } }));
    setStats(newStats);
    setShowVictory(false);
    AudioService.cancel();
    AudioService.speak(coachLine('complete'), 'excited');
  };

  return (
    <Screen>
      {showVictory && (
        <VictoryOverlay
          title="Crossword complete"
          xp={300}
          coins={100}
          badge={level >= 4 ? "Crossword Crusader" : undefined}
          onNext={handleNext}
          onQuit={onBack}
        />
      )}

      <PlayHeading title="Crossword Pro" backLabel="Back to games" onBack={onBack}
        progress={`Level ${level}`} status={<span>{solvedClues.length}/{totalClues} solved</span>} />
      <div className="puzzle-layout">
        <section className="play-paper puzzle-clue">
          <h2>{activeClue?.clue || (viewState === 'LOADING' ? 'Loading crossword…' : 'Select a square')}</h2>
          <div className="play-answers">
            {activeClue?.options.map((option: string) => (
              <button key={option} type="button" className="play-option" aria-disabled={activeClueSolved}
                data-result={activeClueSolved && option === activeClue.answer ? 'correct' : undefined}
                onClick={() => handleOptionSelect(option)}>
                <span>{option}</span>
              </button>
            ))}
          </div>
          {clueFeedback && <p className="play-feedback" role="status" data-result={clueFeedback}>
            {clueFeedback === 'correct' ? 'Correct!' : 'Try again'}
          </p>}
        </section>

        {/* Grid Area */}
        <div className="puzzle-board" aria-label="Crossword board" role="group">
          <div
            className="puzzle-grid"
            style={{ gridTemplateColumns: `repeat(${grid.length}, 1fr)` }}
          >
            {grid.map((row, r) =>
              row.map((cell, c) => {
                const isSelected =
                  activeClue &&
                  ((activeClue.dir === "H" &&
                    r === activeClue.r &&
                    c >= activeClue.c &&
                    c < activeClue.c + activeClue.answer.length) ||
                    (activeClue.dir === "V" &&
                      c === activeClue.c &&
                      r >= activeClue.r &&
                      r < activeClue.r + activeClue.answer.length));

                if (cell === '') return <span key={`${r}-${c}`} aria-hidden="true" />;
                const letter = userGrid[r]?.[c];
                return (
                  <button key={`${r}-${c}`} type="button" className="puzzle-cell"
                    aria-label={`Row ${r + 1}, column ${c + 1}${letter ? `, ${letter}` : ''}`}
                    aria-pressed={Boolean(isSelected)} onClick={() => handleCellClick(r, c)}>
                    {letter}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </Screen>
  );

};

// --- WORD SEARCH ENGINE ---

function Screen({ children, center = false }: { children: React.ReactNode; center?: boolean }) {
  return <section className={`play-page${center ? ' play-page-compact' : ''}`}>{children}</section>;
}

const WORD_SEARCH_BANK = {
  Nature: ["TREE", "SUN", "CLOUD", "RAIN", "RIVER", "BIRD", "FISH", "FLOWER", "ROCK", "LEAF", "FOREST", "STORM"],
  Space: ["MARS", "SUN", "STAR", "MOON", "ROCKET", "COMET", "GALAXY", "ORBIT", "SPACE", "PLANET", "ALIEN", "SATURN"],
  Animals: ["LION", "TIGER", "BEAR", "WOLF", "DEER", "HORSE", "ZEBRA", "SNAKE", "SHARK", "WHALE", "EAGLE", "FROG"],
  Food: ["PIZZA", "BURGER", "TACO", "APPLE", "CAKE", "SUSHI", "PASTA", "BERRY", "HONEY", "CHIPS", "DONUT", "STEAK"],
  Bible: ["NOAH", "MOSES", "DAVID", "ARK", "JESUS", "BIBLE", "STORY", "GRACE", "LIGHT", "LOVE", "PEACE", "TRUTH"]
};

interface WordGridCell {
  char: string;
  row: number;
  col: number;
  isWord: boolean;
  found: boolean;
}

const generateWordSearch = (size: number, words: string[]) => {
  const grid: string[][] = Array(size).fill(null).map(() => Array(size).fill(''));
  const placedWords: { word: string; cells: { r: number; c: number }[] }[] = [];
  words.forEach(word => {
    let placed = false;
    let attempts = 0;
    while (!placed && attempts < 100) {
      attempts++;
      const direction = Math.floor(Math.random() * 3);
      const row = Math.floor(Math.random() * size);
      const col = Math.floor(Math.random() * size);
      let canPlace = true;
      const cells: { r: number; c: number }[] = [];
      for (let i = 0; i < word.length; i++) {
        const r = direction === 1 ? row + i : direction === 2 ? row + i : row;
        const c = direction === 0 ? col + i : direction === 2 ? col + i : col;
        if (r >= size || c >= size || (grid[r][c] !== '' && grid[r][c] !== word[i])) {
          canPlace = false; break;
        }
        cells.push({ r, c });
      }
      if (canPlace) {
        cells.forEach((cell, i) => grid[cell.r][cell.c] = word[i]);
        placedWords.push({ word, cells });
        placed = true;
      }
    }
  });
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r][c] === '') grid[r][c] = String.fromCharCode(65 + Math.floor(Math.random() * 26));
    }
  }
  return { grid, placedWords };
};

const WordSearchGame: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [stats, setStats] = useState<GameStat>(StorageService.getGameStats());
  const level = stats.wordQuestProgress?.level || 1;
  const [viewState, setViewState] = useState<'LOADING' | 'PLAYING' | 'VICTORY'>('LOADING');
  const [gridSize, setGridSize] = useState(6);
  const [grid, setGrid] = useState<WordGridCell[][]>([]);
  const [targetWords, setTargetWords] = useState<string[]>([]);
  const [foundWords, setFoundWords] = useState<string[]>([]);
  const [selection, setSelection] = useState<{ r: number; c: number }[]>([]);
  const [showVictory, setShowVictory] = useState(false);
  const foundCount = foundWords.length;
  const targetCount = targetWords.length;


  useEffect(() => { startNewLevel(); }, [level]);

  const startNewLevel = () => {
    setViewState('LOADING');
    const themes = Object.keys(WORD_SEARCH_BANK);

    // Randomize category selection
    const theme = themes[Math.floor(Math.random() * themes.length)];
    const wordPool = (WORD_SEARCH_BANK as any)[theme];

    // Increase word count dynamically but randomize selection
    const count = Math.min(3 + Math.floor(level / 3), 8);
    const selected: string[] = [...wordPool].sort(() => Math.random() - 0.5).slice(0, count);
    const size = Math.max(Math.min(6 + Math.floor(level / 2), 12), ...selected.map(word => word.length));
    setGridSize(size);
    const { grid: rawGrid, placedWords } = generateWordSearch(size, selected);
    const processedGrid: WordGridCell[][] = rawGrid.map((row, r) => row.map((char, c) => ({
      char, row: r, col: c, found: false,
      isWord: placedWords.some(pw => pw.cells.some(cell => cell.r === r && cell.c === c))
    })));
    setTargetWords(placedWords.map(({ word }) => word));
    setGrid(processedGrid);
    setFoundWords([]);
    setSelection([]);
    setViewState('PLAYING');
    AudioService.cancel();
    AudioService.speak(`Word search level ${level}. The theme is ${theme}. Find all the hidden words!`, 'neutral');
  };

  const handleCellClick = (r: number, c: number) => {
    if (viewState !== 'PLAYING') return;
    const newSelection = [...selection];
    const index = newSelection.findIndex(s => s.r === r && s.c === c);
    if (index > -1) newSelection.splice(index, 1);
    else newSelection.push({ r, c });
    setSelection(newSelection);
    const selectedChars = newSelection.map(s => grid[s.r][s.c].char).join('');
    const reversedChars = selectedChars.split('').reverse().join('');
    const found = targetWords.find(w => (w === selectedChars || w === reversedChars) && !foundWords.includes(w));
    if (found) {
      AudioService.playEffect('correct');
      const newFound = [...foundWords, found];
      setFoundWords(newFound);
      setSelection([]);
      const newGrid = [...grid];
      newSelection.forEach(s => newGrid[s.r][s.c].found = true);
      setGrid(newGrid);
      AudioService.cancel();
      AudioService.speak(coachLine('correct'), 'excited');
      if (newFound.length === targetWords.length) setTimeout(() => {
        setShowVictory(true);
        grantRewards({ xp: 200, coins: 50, silent: true });
        trackEvent({ type: 'game_win', game: 'wordsearch' });
      }, 1000);
    }
  };

  const handleNextMission = () => {
    const newStats = updateStats(current => ({ ...current, wordQuestProgress: { level: level + 1, unlocked: true } }));
    setStats(newStats);
    setShowVictory(false);
    AudioService.cancel();
    AudioService.speak(coachLine('complete'), 'excited');
  };

  return (
    <Screen>
      {showVictory && (
        <VictoryOverlay
          title="Word search complete"
          xp={200}
          coins={50}
          onNext={handleNextMission}
          onQuit={onBack}
        />
      )}
      <PlayHeading title="Word Search" backLabel="Back to games" onBack={onBack}
        progress={`Level ${level}`} status={<span>{foundCount}/{targetCount} found</span>} />
      {viewState === 'LOADING' ? <p role="status">Loading word search…</p> : (
        <div className="puzzle-layout">
          <section className="play-paper puzzle-clue">
            <div className="play-inline-heading">
              <h2>Find the words</h2>
              <InfoTip label="Word Search">Select the letters of a listed word in order. You can spell it forwards or backwards.</InfoTip>
            </div>
            <ul className="puzzle-words">
              {targetWords.map(word => (
                <li key={word} data-found={foundWords.includes(word)}>
                  {word}{foundWords.includes(word) && <CheckCircle2 size={15} aria-label="Found" />}
                </li>
              ))}
            </ul>
            {selection.length > 0 && (
              <button type="button" className="adventure-button" onClick={() => setSelection([])}>Clear selection</button>
            )}
          </section>

          <div className="puzzle-board" role="group" aria-label="Word search board">
            <div className="puzzle-grid" style={{ gridTemplateColumns: `repeat(${gridSize}, minmax(0, 1fr))` }}>
              {grid.map((row, rowIndex) => row.map((cell, columnIndex) => (
                <button key={`${rowIndex}-${columnIndex}`} type="button" className="puzzle-cell" data-found={cell.found}
                  aria-label={`${cell.char}, row ${rowIndex + 1}, column ${columnIndex + 1}`}
                  aria-pressed={selection.some(item => item.r === rowIndex && item.c === columnIndex)}
                  onClick={() => handleCellClick(rowIndex, columnIndex)}>
                  {cell.char}
                </button>
              )))}
            </div>
          </div>
        </div>
      )}

    </Screen>
  );

};

// --- MATH GALAXY ENGINE ---

const MathGalaxy: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const speakTokenRef = useRef(0);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopFeedback = () => {
    speakTokenRef.current += 1;
    if (feedbackTimerRef.current) { clearTimeout(feedbackTimerRef.current); feedbackTimerRef.current = null; }
    AudioService.cancel();
  };
  useEffect(() => stopFeedback, []);
  const profile = StorageService.getCurrentProfile();
  const [stats, setStats] = useState<GameStat>(StorageService.getGameStats());
  const [view, setView] = useState<'MAP' | 'PLAYING'>('MAP');
  const [mapPage, setMapPage] = useState(0);
  const [selectedPlanet, setSelectedPlanet] = useState<MathPlanet | null>(null);
  const [question, setQuestion] = useState<any>(null);
  const [options, setOptions] = useState<any[]>([]);
  const [score, setScore] = useState(0);
  const [missionAttempts, setMissionAttempts] = useState(0);
  const [missionTarget] = useState(5);
  const [showVictory, setShowVictory] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'CORRECT' | 'WRONG', msg: string } | null>(null);
  const age = profile?.age || 6;

  const PLANET_DATA = [
    { id: 'Numbers' as MathPlanet, label: 'Number Nebula', icon: Hash, color: 'from-blue-600 to-indigo-900', desc: 'Values & Counting' },
    { id: 'Operations' as MathPlanet, label: 'Ops Orbit', icon: PlusCircle, color: 'from-red-600 to-rose-900', desc: 'Arithmetic Battle' },
    { id: 'Fractions' as MathPlanet, label: 'Fraction Field', icon: Utensils, color: 'from-emerald-600 to-teal-900', desc: 'Bakery Fractions' },
    { id: 'Time' as MathPlanet, label: 'Clockwork Comet', icon: Clock, color: 'from-amber-600 to-orange-900', desc: 'Time Mastery' },
    { id: 'Money' as MathPlanet, label: 'Cash Star', icon: Landmark, color: 'from-yellow-600 to-amber-900', desc: 'Shopping Math' },
    { id: 'Data' as MathPlanet, label: 'Data Depot', icon: BarChart3, color: 'from-purple-600 to-violet-900', desc: 'Graph Safari' },
    { id: 'Logic' as MathPlanet, label: 'Logic Labyrinth', icon: Brain, color: 'from-pink-600 to-rose-900', desc: 'Puzzle Grid' },
    { id: 'Geometry' as MathPlanet, label: 'Shape Sector', icon: Shapes, color: 'from-cyan-500 to-blue-800', desc: 'Area & Angles' },
    { id: 'Measurements' as MathPlanet, label: 'Measure Moon', icon: Ruler, color: 'from-lime-500 to-green-800', desc: 'Lengths & Weight' },
    { id: 'Patterns' as MathPlanet, label: 'Pattern Planet', icon: Infinity, color: 'from-sky-400 to-indigo-800', desc: 'Sequences' },
    { id: 'Multiplication' as MathPlanet, label: 'Times Trench', icon: X, color: 'from-orange-500 to-red-800', desc: 'Multiples' },
    { id: 'Division' as MathPlanet, label: 'Divide Dome', icon: Divide, color: 'from-violet-500 to-fuchsia-800', desc: 'Sharing' },
    { id: 'Probability' as MathPlanet, label: 'Chance Core', icon: CircleDot, color: 'from-rose-400 to-pink-800', desc: 'Odds & Ends' },
    { id: 'Decimals' as MathPlanet, label: 'Decimal Dust', icon: Scan, color: 'from-teal-400 to-emerald-800', desc: 'Dot Math' },
    { id: 'Percentages' as MathPlanet, label: 'Percent Peak', icon: Percent, color: 'from-fuchsia-500 to-purple-800', desc: '100 Parts' },
    { id: 'Algebra' as MathPlanet, label: 'Algebra Asteroid', icon: Variable, color: 'from-blue-400 to-cyan-800', desc: 'Find X' },
    { id: 'WordProblems' as MathPlanet, label: 'Story Star', icon: BookOpen, color: 'from-green-400 to-lime-800', desc: 'Read & Solve' },
    { id: 'RomanNumerals' as MathPlanet, label: 'Roman Ring', icon: Landmark, color: 'from-yellow-500 to-amber-800', desc: 'V, X, L' },
    { id: 'Ratios' as MathPlanet, label: 'Ratio Rift', icon: Link2, color: 'from-indigo-400 to-blue-800', desc: 'Comparisons' },
    { id: 'NumberBonds' as MathPlanet, label: 'Bond Base', icon: Shuffle, color: 'from-red-400 to-rose-800', desc: 'Number Pairs' },
    { id: 'EvensOdds' as MathPlanet, label: 'Evens & Odds', icon: Hash, color: 'from-amber-400 to-orange-800', desc: 'Skip Logic' }
  ];

  const generateMissionQuestion = (planet: MathPlanet, currentLevel: number) => {
    let q = { text: '', ans: 0, speak: '', visual: null as any };
    let opts: any[] = [];
    const levelJump = (currentLevel - 1) * 15;
    const range = (age <= 5 ? 10 : 20) + levelJump;
    if (planet === 'Numbers') {
      const n = Math.floor(Math.random() * range) + (currentLevel * 5);
      q = { text: `${n}`, ans: n, speak: `Find the number ${n}`, visual: null };
      opts = [n, n + 1, n - 1, n + 10].filter(x => x >= 0);
    } else if (planet === 'Operations') {
      let a = Math.floor(Math.random() * range), b = Math.floor(Math.random() * range);
      const isAdd = Math.random() > 0.5;
      if (!isAdd && b > a) [a, b] = [b, a];
      const res = isAdd ? a + b : a - b;
      q = { text: `${a} ${isAdd ? '+' : '-'} ${b}`, ans: res, speak: `${a} ${isAdd ? 'plus' : 'minus'} ${b}. What is the answer?`, visual: null };
      opts = [res, res + (Math.random() > 0.5 ? 1 : 10), res - (Math.random() > 0.5 ? 1 : 5), res + 2].sort(() => Math.random() - 0.5);
    } else if (planet === 'Fractions') {
      const denominators = [2, 3, 4, 6, 8];
      const denom = denominators[Math.floor(Math.random() * denominators.length)];
      const numeratorMax = Math.min(denom - 1, currentLevel + 2);
      let numerA = Math.floor(Math.random() * numeratorMax) + 1;
      let numerB = Math.floor(Math.random() * numeratorMax) + 1;
      const isAdd = Math.random() > 0.3;
      let resultNumer = isAdd ? numerA + numerB : numerA - numerB;
      if (resultNumer < 0) {
        [numerA, numerB] = [Math.max(numerA, numerB), Math.min(numerA, numerB)];
        resultNumer = numerA - numerB;
      }
      const base =
        isAdd || numerA >= numerB
          ? `${numerA}/${denom}` + (isAdd ? ` + ${numerB}/${denom}` : ` - ${numerB}/${denom}`)
          : `${numerA}/${denom} + ${numerB}/${denom}`;
      const answer = Number((resultNumer / denom).toFixed(3));
      q = {
        text: `What is ${isAdd ? 'the sum of' : 'the difference between'} ${numerA}/${denom} and ${numerB}/${denom}?`,
        ans: answer,
        speak: `What is ${numerA}/${denom} ${isAdd ? 'plus' : 'minus'} ${numerB}/${denom}?`,
        visual: null,
      };
      const delta = Math.max(0.25, 1 / denom);
      opts = [
        answer,
        Number((answer + delta).toFixed(3)),
        Math.max(0, Number((answer - delta).toFixed(3))),
        Number((answer + delta * 2).toFixed(3)),
      ];
    } else if (planet === 'Time') {
      const hours = Math.floor(Math.random() * Math.min(4, currentLevel + 2)) + 1;
      const minutes = [0, 15, 30, 45][Math.floor(Math.random() * 4)];
      const totalMinutes = hours * 60 + minutes;
      q = {
        text: `How many minutes are in ${hours} hour${hours > 1 ? 's' : ''}${minutes ? ` and ${minutes} minutes` : ''}?`,
        ans: totalMinutes,
        speak: `How many minutes are in ${hours} hours and ${minutes} minutes?`,
        visual: null,
      };
      opts = [
        totalMinutes,
        totalMinutes + 5,
        Math.max(10, totalMinutes - 5),
        totalMinutes + 15,
      ];
    } else if (planet === 'Money') {
      const priceA = Number((Math.random() * 5 + 1).toFixed(2));
      const priceB = Number((Math.random() * 4 + 0.5).toFixed(2));
      const totalCost = Number((priceA + priceB).toFixed(2));
      q = {
        text: `You spend $${priceA} on one toy and $${priceB} on another. What is the total cost?`,
        ans: totalCost,
        speak: `If you spend ${priceA} dollars and ${priceB} dollars, what is the total?`,
        visual: null,
      };
      opts = [
        totalCost,
        Number((totalCost + 0.5).toFixed(2)),
        Number(Math.max(0, (totalCost - 0.75)).toFixed(2)),
        Number((totalCost + 1).toFixed(2)),
      ];
    } else if (planet === 'Data') {
      const items = ["Apples", "Bananas", "Cherries", "Dates"];
      const values = items.map(() => Math.floor(Math.random() * 10) + 5);
      const statTotal = values.reduce((acc, val) => acc + val, 0);
      const maxLabel = items[values.indexOf(Math.max(...values))];
      q = {
        text: `The chart shows ${items[0]}: ${values[0]}, ${items[1]}: ${values[1]}, ${items[2]}: ${values[2]}, ${items[3]}: ${values[3]}. How many pieces are there in total?`,
        ans: statTotal,
        speak: `Add up the numbers for ${items[0]}, ${items[1]}, ${items[2]}, and ${items[3]}. What is the total?`,
        visual: [],
      };
      opts = [
        statTotal,
        statTotal + 3,
        Math.max(0, statTotal - 2),
        statTotal + 5,
      ];
    } else if (planet === 'Logic') {
      const isTrue = Math.random() > 0.5;
      const num1 = Math.floor(Math.random() * 10) + currentLevel;
      const num2 = Math.floor(Math.random() * 10) + currentLevel;
      const op = Math.random() > 0.5 ? '>' : '<';
      const statement = op === '>' ? `${num1} is greater than ${num2}` : `${num1} is less than ${num2}`;
      const actualTruth = op === '>' ? num1 > num2 : num1 < num2;
      const ans = actualTruth ? 1 : 0;
      q = { text: `Is it true: ${statement}? (1=Yes, 0=No)`, ans, speak: statement + '. Is this true? 1 for yes, 0 for no.', visual: null };
      opts = [1, 0];
    } else if (planet === 'Geometry') {
      const shapes = [
        { name: 'Triangle', sides: 3 }, { name: 'Square', sides: 4 },
        { name: 'Pentagon', sides: 5 }, { name: 'Hexagon', sides: 6 },
        { name: 'Octagon', sides: 8 }, { name: 'Decagon', sides: 10 }
      ];
      const target = shapes[Math.floor(Math.random() * Math.min(shapes.length, currentLevel + 2))];
      q = { text: `How many sides does a ${target.name} have?`, ans: target.sides, speak: `How many sides does a ${target.name} have?`, visual: null };
      opts = [target.sides, target.sides + 1, Math.max(0, target.sides - 1), target.sides + 2];
    } else if (planet === 'Measurements') {
      const baseLen = (Math.floor(Math.random() * 20) + 10) * currentLevel;
      const cut = Math.floor(Math.random() * (baseLen - 5)) + 1;
      const left = baseLen - cut;
      q = { text: `A string is ${baseLen}cm. You cut ${cut}cm. Left?`, ans: left, speak: `A string is ${baseLen} centimeters. You cut ${cut} centimeters off. What is left?`, visual: null };
      opts = [left, left + 2, Math.max(0, left - 5), left + 10];
    } else if (planet === 'Patterns') {
      const start = Math.floor(Math.random() * 10) + 1;
      const step = Math.floor(Math.random() * Math.min(5, currentLevel)) + 1;
      const t1 = start, t2 = start + step, t3 = start + step * 2, t4 = start + step * 3;
      q = { text: `${t1}, ${t2}, ${t3}, ?`, ans: t4, speak: `What comes next in the pattern? ${t1}, ${t2}, ${t3}?`, visual: null };
      opts = [t4, t4 + 1, t4 - 1, t4 + step];
    } else if (planet === 'Multiplication') {
      const maxTable = age <= 6 ? 5 : (currentLevel * 3 + 5);
      const a = Math.floor(Math.random() * maxTable) + 1;
      const b = Math.floor(Math.random() * Math.min(10, currentLevel + 2)) + 1;
      const ans = a * b;
      q = { text: `${a} × ${b}`, ans, speak: `What is ${a} times ${b}?`, visual: null };
      opts = [ans, ans + a, Math.max(0, ans - b), ans + 2];
    } else if (planet === 'Division') {
      const divisor = Math.floor(Math.random() * Math.min(10, currentLevel + 2)) + 1;
      const quotient = Math.floor(Math.random() * 10) + 1;
      const dividend = divisor * quotient;
      q = { text: `${dividend} ÷ ${divisor}`, ans: quotient, speak: `What is ${dividend} divided by ${divisor}?`, visual: null };
      opts = [quotient, quotient + 1, Math.max(0, quotient - 1), quotient + 2];
    } else if (planet === 'Probability') {
      const red = Math.floor(Math.random() * 5) + 1;
      const blue = Math.floor(Math.random() * 5) + 1;
      const total = red + blue;
      q = { text: `${red} red balls, ${blue} blue. Total balls?`, ans: total, speak: `If you have ${red} red balls and ${blue} blue balls, how many in total?`, visual: null };
      opts = [total, total + 1, Math.max(0, total - 1), total + 2];
    } else if (planet === 'Decimals') {
      const a = Number((Math.random() * 10).toFixed(1));
      const b = Number((Math.random() * 5).toFixed(1));
      const isAdd = Math.random() > 0.5;
      const ans = isAdd ? Number((a + b).toFixed(1)) : Number(Math.max(0.1, a - b).toFixed(1));
      q = { text: `${a} ${isAdd ? '+' : '-'} ${b}`, ans, speak: `What is ${a} ${isAdd ? 'plus' : 'minus'} ${b}?`, visual: null };
      opts = [ans, Number((ans + 0.5).toFixed(1)), Number(Math.max(0, ans - 0.2).toFixed(1)), Number((ans + 1.1).toFixed(1))];
    } else if (planet === 'Percentages') {
      const bases = [10, 20, 50, 100, 200];
      const base = bases[Math.floor(Math.random() * bases.length)];
      const perc = [10, 20, 25, 50][Math.floor(Math.random() * 4)];
      const ans = (perc / 100) * base;
      q = { text: `What is ${perc}% of ${base}?`, ans, speak: `What is ${perc} percent of ${base}?`, visual: null };
      opts = [ans, ans + 5, Math.max(0, ans - 2), ans + 10];
    } else if (planet === 'Algebra') {
      const x = Math.floor(Math.random() * 10 * currentLevel) + 1;
      const a = Math.floor(Math.random() * 15) + 1;
      const b = x + a;
      q = { text: `X + ${a} = ${b}. What is X?`, ans: x, speak: `If X plus ${a} equals ${b}. What is X?`, visual: null };
      opts = [x, x + 1, Math.max(0, x - 2), x + 5];
    } else if (planet === 'WordProblems') {
      const initial = Math.floor(Math.random() * 20) + 10;
      const lost = Math.floor(Math.random() * 9) + 1;
      const ans = initial - lost;
      q = { text: `Had ${initial} apples. Lost ${lost}. Left?`, ans, speak: `You had ${initial} apples and lost ${lost}. How many are left?`, visual: null };
      opts = [ans, ans + 2, Math.max(0, ans - 1), ans + 3];
    } else if (planet === 'RomanNumerals') {
      const roms = [{ r: 'I', v: 1 }, { r: 'V', v: 5 }, { r: 'X', v: 10 }, { r: 'L', v: 50 }, { r: 'C', v: 100 }];
      const maxIdx = Math.min(roms.length, currentLevel + 1);
      const target = roms[Math.floor(Math.random() * maxIdx)];
      q = { text: `Value of Roman Numeral '${target.r}'?`, ans: target.v, speak: `What is the value of the Roman numeral ${target.r}?`, visual: null };
      opts = [target.v, target.v + 5, target.v + 10, target.v === 1 ? 2 : target.v - 1];
    } else if (planet === 'Ratios') {
      const m = Math.floor(Math.random() * 5) + 2;
      q = { text: `If ratio is 1:${m}, and you have 2. The other is?`, ans: 2 * m, speak: `If the ratio is 1 to ${m}, and you have 2 of the first, how much of the second?`, visual: null };
      opts = [2 * m, 2 * m + 1, m, 2 * m + 2];
    } else if (planet === 'NumberBonds') {
      const total = Math.floor(Math.random() * 10 * currentLevel) + 10;
      const part1 = Math.floor(Math.random() * (total - 2)) + 1;
      const part2 = total - part1;
      q = { text: `${part1} + ? = ${total}`, ans: part2, speak: `What number plus ${part1} equals ${total}?`, visual: null };
      opts = [part2, part2 + 1, Math.max(0, part2 - 2), part2 + 5];
    } else if (planet === 'EvensOdds') {
      const num = Math.floor(Math.random() * 100) + 1;
      const isEven = num % 2 === 0;
      q = { text: `Is ${num} Even or Odd? (2=Even, 1=Odd)`, ans: isEven ? 2 : 1, speak: `Is ${num} even or odd? Press 2 for Even, 1 for Odd.`, visual: null };
      opts = [2, 1];
    } else {
      q = { text: `${currentLevel} + ${currentLevel}`, ans: currentLevel * 2, speak: `What is ${currentLevel} plus ${currentLevel}?`, visual: null };
      opts = [currentLevel * 2, currentLevel + 1, currentLevel - 1, currentLevel + 5];
    }
    setQuestion(q);
    setOptions([...new Set(opts)].sort(() => Math.random() - 0.5));
    const token = ++speakTokenRef.current;
    setTimeout(() => {
      if (token !== speakTokenRef.current) return;
      AudioService.cancel();
      AudioService.speak(q.speak, "neutral");
    }, 250);

  };

  const startPlanet = (p: MathPlanet) => {
    setSelectedPlanet(p); setScore(0); setView('PLAYING'); setShowVictory(false); setFeedback(null);
    generateMissionQuestion(p, stats.mathLevel || 1);
  };

  const handleAnswer = (val: number) => {
    if (!question) return;
    if (!selectedPlanet) return;
    if (feedback || showVictory) return;

    const nextScore = score + 1;

    stopFeedback();

    if (val === question.ans) {
      AudioService.playEffect("correct");
      setFeedback({ type: "CORRECT", msg: "Brilliant!" });
      setScore(nextScore);

      // cancel again (some browsers queue fast)
      AudioService.cancel();
      AudioService.speak(coachLine('correct'), "excited");

      // ✅ mission complete => next stage
      if (nextScore >= missionTarget) {
        feedbackTimerRef.current = setTimeout(() => {
          const MAX_PLANET_LEVEL = 5;

          // reset mission score for next stage
          setScore(0);
          setFeedback(null);

          // ✅ get current planet progress (or create default)
          const current =
            (stats.mathPlanetProgress ?? []).find((p) => p.planet === selectedPlanet) ?? {
              planet: selectedPlanet!,
              unlocked: true,
              stars: 0,
              highScore: 0,
              level: 1,
            };

          const nextPlanetLevel = Math.min((current.level ?? 1) + 1, MAX_PLANET_LEVEL);

          // ✅ update stats for THIS planet (from the latest saved stats)
          const latest = StorageService.getGameStats();
          const nextStats: GameStat = {
            ...latest,
            mathPlanetProgress: [
              ...((latest.mathPlanetProgress ?? []).filter((p) => p.planet !== selectedPlanet)),
              { ...current, planet: selectedPlanet!, level: nextPlanetLevel },
            ],
          };


          // ✅ unlock next planet automatically when current hits level 5
          const i = PLANET_DATA.findIndex((x) => x.id === selectedPlanet);
          const nextPlanetId = i >= 0 ? PLANET_DATA[i + 1]?.id : undefined;

          const planetFinished = nextPlanetLevel >= MAX_PLANET_LEVEL;

          if (planetFinished && nextPlanetId) {
            const existingNext = (nextStats.mathPlanetProgress ?? []).find(
              (p) => p.planet === nextPlanetId
            );

            nextStats.mathPlanetProgress = [
              ...(nextStats.mathPlanetProgress ?? []).filter((p) => p.planet !== nextPlanetId),
              {
                planet: nextPlanetId,
                unlocked: true,
                stars: existingNext?.stars ?? 0,
                highScore: existingNext?.highScore ?? 0,
                level: existingNext?.level ?? 1,
              },
            ];
          }

          updateStats(() => nextStats);
          setStats(grantRewards({ xp: 150, coins: 30, badges: planetFinished ? [`${selectedPlanet} Master`] : [], silent: true }));
          trackEvent({ type: 'game_win', game: 'galaxy' });

          // ✅ show celebration overlay on every mission completion
          setShowVictory(true);
        }, 900);

        return;
      }

      // normal next question (same level)
      feedbackTimerRef.current = setTimeout(() => {
        setFeedback(null);
        generateMissionQuestion(selectedPlanet, stats.mathLevel || 1);
      }, 400);

      return;
    }

    // ❌ wrong answer
    AudioService.playEffect("wrong");
    setFeedback({ type: "WRONG", msg: "Not quite. Try again!" });

    AudioService.cancel();
    AudioService.speak(coachLine('wrong'), "soft");

    feedbackTimerRef.current = setTimeout(() => setFeedback(null), 900);
  };


  // ✅ MAP view (Planet Selection)
  // ---------- RENDER ----------
  if (view === "MAP") {
    return (
      <section className="adventure-page" aria-labelledby="math-galaxy-heading">
        <div className="adventure-page-heading">
          <button type="button" className="adventure-icon" onClick={onBack} aria-label="Back to games">
            <ArrowLeft size={20} aria-hidden="true" />
          </button>
          <h1 id="math-galaxy-heading" className="adventure-page-title">Math Galaxy</h1>
          <span>Level {stats.mathPlanetProgress?.find(p => p.planet === selectedPlanet)?.level ?? 1}</span>
        </div>
        <PaginatedItems items={PLANET_DATA} pageSize={6} label="Math Galaxy" initialPage={mapPage} onPageChange={setMapPage}>
          {planets => (
            <div className="adventure-card-grid">
              {planets.map(planet => {
                const unlocked = stats.mathPlanetProgress?.some(progress => progress.planet === planet.id && progress.unlocked);
                return (
                  <button key={planet.id} type="button" className="adventure-destination" onClick={() => startPlanet(planet.id)}>
                    <span className="adventure-destination-icon"><planet.icon size={26} aria-hidden="true" /></span>
                    <strong>{planet.label}</strong>
                    {!unlocked && <span className="adventure-destination-status"><Lock size={14} aria-hidden="true" /> Locked</span>}
                  </button>
                );
              })}
            </div>
          )}
        </PaginatedItems>
      </section>
    );
  }

  if (view === "PLAYING") {
    // If something tries to enter PLAYING without a planet/question ready, show a safe screen (not blank)
    if (!selectedPlanet || !question || !options?.length) {
      return (
        <Screen center>
          <div className="text-white font-bold text-sm opacity-70">Loading Math Galaxy...</div>
        </Screen>
      );
    }

    const planetMeta = PLANET_DATA.find((p) => p.id === selectedPlanet);

    return (
      <Screen>
        {showVictory && (
          <ActivityResult
            title="Mission complete"
            stats={[{ label: 'Correct', value: missionTarget }]}
            nextLabel="Continue"
            exitLabel="Back to planets"
            onNext={() => {
              setShowVictory(false);
              setFeedback(null);

              // get current planet progress
              const current =
                stats.mathPlanetProgress?.find((p) => p.planet === selectedPlanet) ?? {
                  planet: selectedPlanet!,
                  unlocked: true,
                  stars: 0,
                  highScore: 0,
                  level: 1,
                };

              const planetFinished = (current.level ?? 1) >= 5;

              if (planetFinished) {
                const i = PLANET_DATA.findIndex((x) => x.id === selectedPlanet);
                const nextPlanetId = i >= 0 ? PLANET_DATA[i + 1]?.id : undefined;

                if (nextPlanetId) {
                  setSelectedPlanet(nextPlanetId);
                  generateMissionQuestion(nextPlanetId, 1);
                  return;
                }

                // no next planet -> back to map
                setSelectedPlanet(null);
                setView("MAP");
                return;
              }

              // continue same planet
              generateMissionQuestion(selectedPlanet!, current.level ?? 1);
            }}
            onExit={() => {
              stopFeedback();
              setShowVictory(false);
              setFeedback(null);
              setSelectedPlanet(null);
              setView("MAP");
            }}
          />
        )}


        <div className="play-page-compact">
          <PlayHeading title={planetMeta?.label || 'Math Galaxy'} backLabel="Back to planets"
            onBack={() => {
              stopFeedback();
              setView('MAP');
              setSelectedPlanet(null);
              setFeedback(null);
              setShowVictory(false);
            }}
            progress={`Level ${stats.mathPlanetProgress?.find(item => item.planet === selectedPlanet)?.level ?? 1}`}
            status={<span>{score}/{missionTarget} correct</span>}
          />
          <div className="play-paper">
            <h2 className="play-question">{question.text}</h2>
            <div className="play-answers play-answers-paired">
              {options.map(option => (
                <button key={option} type="button" className="play-option" aria-disabled={Boolean(feedback)}
                  data-result={feedback?.type === 'CORRECT' && option === question.ans ? 'correct' : undefined} onClick={() => handleAnswer(option)}>
                  <span>{option}</span>
                </button>
              ))}
            </div>
            {feedback && <p className="play-feedback" role="status" data-result={feedback.type === 'CORRECT' ? 'correct' : 'wrong'}>
              {feedback.type === 'CORRECT' ? 'Correct!' : 'Try again'}
            </p>}
          </div>
        </div>
      </Screen>
    );
  }

  return (
    <Screen center>
      <div className="text-white font-bold text-sm opacity-70">Loading Math Galaxy...</div>
    </Screen>
  );
};
// --- EMOJI RIDDLE ---
const EmojiRiddle: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [solved, setSolved] = useState(0);
  const [showVictory, setShowVictory] = useState(false);
  const [tryAgain, setTryAgain] = useState(false);
  const puzzles = [{ emoji: "🦁👑", ans: "LION KING" }, { emoji: "🕸️🕷️👨", ans: "SPIDER MAN" }, { emoji: "🐠🔍", ans: "FINDING NEMO" }, { emoji: "❄️👸", ans: "FROZEN" }];
  const handleCorrect = () => {
    setTryAgain(false);
    AudioService.playEffect('correct');
    const next = solved + 1; setSolved(next); AudioService.speak(coachLine('correct'), 'excited');
    if (next >= puzzles.length) {
      setShowVictory(true);
      grantRewards({ xp: 80, coins: 20, silent: true });
      trackEvent({ type: 'game_win', game: 'emoji' });
    } else setCurrentIndex(currentIndex + 1);
  };
  return (
    <Screen center>
      <PlayHeading title="Emoji Riddle" backLabel="Back to games" onBack={onBack}
        progress={`Riddle ${currentIndex + 1}/${puzzles.length}`} />
      {showVictory && <ActivityResult title="Riddles solved" stats={[{ label: 'Solved', value: `${solved}/${puzzles.length}` }]}
        nextLabel="Play again" exitLabel="Back to games"
        onNext={() => { setSolved(0); setCurrentIndex(0); setShowVictory(false); }} onExit={onBack} />}
      <div className="play-paper">
        <p className="play-riddle">{puzzles[currentIndex].emoji}</p>
        <div className="play-answers">
          {[puzzles[currentIndex].ans, 'TOY STORY', 'CARS'].sort().map(option => (
            <button type="button" key={option} className="play-option"
              onClick={() => {
                if (option === puzzles[currentIndex].ans) handleCorrect();
                else { setTryAgain(true); AudioService.playEffect('wrong'); }
              }}>
              <span>{option}</span>
            </button>
          ))}
        </div>
        {tryAgain && <p className="play-feedback" role="status" data-result="wrong">Try again</p>}
      </div>
    </Screen>
  );
};

const englishRewards = {
  VOCAB: { xp: 180, coins: 45 },
  SPELL: { xp: 200, coins: 50 },
  READ: { xp: 220, coins: 60 },
};

type EnglishPractice = keyof typeof englishRewards;
type EnglishMissionMode = 'DAILY' | EnglishPractice;

type EnglishWord = {
  word: string;
  meaning: string;
  sentence: string;
  options: string[];
};

const ENGLISH_WORD_BANK: EnglishWord[] = [
  {
    word: 'curious',
    meaning: 'wanting to learn or know more',
    sentence: 'The curious child asked how the rainbow formed.',
    options: ['wanting to learn', 'very sleepy', 'moving quickly', 'full of water']
  },
  {
    word: 'brave',
    meaning: 'ready to face something scary or hard',
    sentence: 'Maya was brave when she read aloud to the class.',
    options: ['ready to face fear', 'very tiny', 'made of glass', 'not telling the truth']
  },
  {
    word: 'observe',
    meaning: 'to look carefully and notice details',
    sentence: 'Scientists observe the moon through telescopes.',
    options: ['look carefully', 'run away', 'forget quickly', 'paint red']
  },
  {
    word: 'protect',
    meaning: 'to keep safe',
    sentence: 'A helmet can protect your head when you ride a bike.',
    options: ['keep safe', 'make louder', 'throw away', 'turn around']
  },
  {
    word: 'compare',
    meaning: 'to find what is alike and different',
    sentence: 'We compare two stories to see how they are similar.',
    options: ['find alike and different', 'hide under a table', 'sing quietly', 'count backward']
  },
  {
    word: 'invent',
    meaning: 'to create something new',
    sentence: 'The team worked together to invent a helpful robot.',
    options: ['create something new', 'sleep outside', 'walk in circles', 'eat breakfast']
  }
];

const READING_PASSAGES = [
  {
    title: 'The Garden Scientist',
    passage: 'Zara planted two beans in soft soil. Each morning, she observed the leaves and measured the stems. One plant grew near the sunny window. The other stayed in a dark corner. Zara learned that plants need light to grow strong.',
    question: 'What did Zara learn?',
    options: ['Plants need light to grow strong.', 'Plants grow best in dark corners.', 'Beans do not need soil.', 'Measuring plants stops them growing.'],
    answer: 0
  },
  {
    title: 'The Helpful Map',
    passage: 'Leo and Amara visited a museum. They used a map to compare the animal room, space room, and art room. The map helped them plan the shortest path. They reached every room before lunch and still had time to sketch their favorite exhibit.',
    question: 'Why was the map helpful?',
    options: ['It helped them plan a short path.', 'It cooked their lunch.', 'It turned into a spaceship.', 'It hid the art room.'],
    answer: 0
  }
];

const shuffle = <T,>(items: T[]) => [...items].sort(() => Math.random() - 0.5);

const EnglishLearningQuest: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const profile = StorageService.getCurrentProfile();
  const [stats, setStats] = useState<GameStat>(StorageService.getGameStats());
  const [mode, setMode] = useState<EnglishMissionMode>('DAILY');
  const [activeWord, setActiveWord] = useState(() => shuffle(ENGLISH_WORD_BANK)[0]);
  const vocabOptions = useMemo(() => shuffle(activeWord.options), [activeWord]);
  const [passage, setPassage] = useState(() => shuffle(READING_PASSAGES)[0]);
  const [spellInput, setSpellInput] = useState('');
  const [score, setScore] = useState(0);
  const [feedback, setFeedback] = useState('');
  const [aiQuestions, setAiQuestions] = useState<any[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [showVictory, setShowVictory] = useState(false);
  const [missionAttempts, setMissionAttempts] = useState(0);
  const wordLevel = stats.wordQuestProgress?.level || 1;

  const awardEnglishXp = (modeType: EnglishPractice, words: string[], summary: string) => {
    const { xp, coins } = englishRewards[modeType];
    const attempts = Math.max(missionAttempts + 1, score + 1, 1);
    const finalScore = modeType === 'READ' ? Math.max(score + 1, 2) : Math.max(score + 1, 3);
    updateStats(current => ({ ...current, wordQuestProgress: { level: wordLevel + 1, unlocked: true } }));
    const nextStats = grantRewards({ xp, coins, badges: wordLevel >= 2 ? ['English Explorer'] : [], silent: true });
    trackEvent({ type: 'game_win', game: 'english' });
    StorageService.saveEnglishProgress({
      mode: modeType,
      score: finalScore,
      attempts,
      accuracy: Math.round((finalScore / attempts) * 100),
      wordsPracticed: words,
      summary,
      xpEarned: xp,
      coinsEarned: coins
    }).catch(error => console.error('English progress save failed', error));
    setStats(nextStats);
  };

  const nextWord = () => {
    setActiveWord(shuffle(ENGLISH_WORD_BANK)[0]);
    setSpellInput('');
    setFeedback('');
  };

  const startAiMission = async () => {
    setAiLoading(true);
    setFeedback('');
    const generated = await AIService.generateQuiz('English', wordLevel, 'vocabulary, spelling, reading comprehension', profile?.age || 7);
    setAiQuestions(generated.slice(0, 3));
    setAiLoading(false);
    if (!generated.length) {
      setFeedback('AI is warming up. Practice with the daily missions below.');
      AudioService.speak('AI is warming up. Try the daily English missions.');
    } else {
      StorageService.saveEnglishProgress({
        mode: 'AI',
        score: 0,
        attempts: generated.length,
        accuracy: 0,
        wordsPracticed: ['AI Mission'],
        summary: `Generated ${generated.length} AI English practice questions.`,
        xpEarned: 0,
        coinsEarned: 0
      }).catch(error => console.error('AI English progress save failed', error));
      AudioService.speak('AI English mission ready. Answer the coach questions.');
    }
  };

  const handleVocabAnswer = (choice: string) => {
    setMissionAttempts(prev => prev + 1);
    const correct = choice === activeWord.options[0];
    if (correct) {
      setScore(prev => prev + 1);
      setFeedback(`Correct! ${activeWord.word} means ${activeWord.meaning}.`);
      AudioService.playEffect('correct');
      AudioService.speak(`Correct. ${activeWord.word} means ${activeWord.meaning}.`);
      if (score + 1 >= 3) {
        awardEnglishXp('VOCAB', [activeWord.word], 'Completed Vocabulary Quest practice.');
        setShowVictory(true);
      } else {
        setTimeout(nextWord, 900);
      }
    } else {
      setFeedback(`Almost. Listen: ${activeWord.sentence}`);
      AudioService.playEffect('wrong');
      AudioService.speak(activeWord.sentence);
    }
  };

  const handleSpellSubmit = () => {
    setMissionAttempts(prev => prev + 1);
    const correct = spellInput.trim().toLowerCase() === activeWord.word.toLowerCase();
    if (correct) {
      setScore(prev => prev + 1);
      setFeedback('Spelling star! New word coming up.');
      AudioService.playEffect('correct');
      AudioService.speak('Spelling star!');
      if (score + 1 >= 3) {
        awardEnglishXp('SPELL', [activeWord.word], 'Completed Spelling Bee practice.');
        setShowVictory(true);
      } else {
        setTimeout(nextWord, 700);
      }
    } else {
      setFeedback(`Try again. The word sounds like: ${activeWord.word.split('').join(' - ')}`);
      AudioService.playEffect('wrong');
      AudioService.speak(activeWord.word);
    }
  };

  const handleReadingAnswer = (idx: number) => {
    setMissionAttempts(prev => prev + 1);
    if (idx === passage.answer) {
      setScore(prev => prev + 1);
      setFeedback('Great reading detective work!');
      AudioService.playEffect('correct');
      AudioService.speak('Great reading detective work!');
      if (score + 1 >= 2) {
        awardEnglishXp('READ', [passage.title], 'Completed Reading Coach comprehension practice.');
        setShowVictory(true);
      } else {
        setPassage(shuffle(READING_PASSAGES)[0]);
      }
    } else {
      setFeedback('Read the passage again and look for the key detail.');
      AudioService.playEffect('wrong');
    }
  };

  const renderMission = () => {
    if (mode === 'VOCAB') {
      return (
        <div className="space-y-4">
          <div>
            <h2 className="play-question">{activeWord.word}</h2>
            <p>{activeWord.sentence}</p>
          </div>
          <div className="play-answers">
            {vocabOptions.map(choice => (
              <button key={choice} onClick={() => handleVocabAnswer(choice)} className="play-option">
                {choice}
              </button>
            ))}
          </div>
        </div>
      );
    }

    if (mode === 'SPELL') {
      return (
        <div className="space-y-5 text-center">
          <h2 className="play-question">Spelling Bee</h2>
          <button onClick={() => AudioService.speak(activeWord.word)} className="adventure-button">
            <Volume2 size={18} aria-hidden="true" /> Hear word
          </button>
          <p >{activeWord.meaning}</p>
          <input value={spellInput} onChange={e => setSpellInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleSpellSubmit()} autoFocus className="play-input" aria-label="Spelling answer" placeholder="Type the word" />
          <button onClick={handleSpellSubmit} className="adventure-button adventure-button-primary">Check spelling</button>
        </div>
      );
    }

    if (mode === 'READ') {
      return (
        <div className="space-y-4">
          <div>
            <h2 className="play-question">{passage.title}</h2>
            <p className="reading-passage">{passage.passage}</p>
          </div>
          <button onClick={() => AudioService.speak(passage.passage)} className="adventure-button">
            <Volume2 size={16} /> Read aloud
          </button>
          <p className="font-bold">{passage.question}</p>
          <div className="grid gap-2">
            {passage.options.map((opt, idx) => (
              <button key={opt} onClick={() => handleReadingAnswer(idx)} className="play-option">
                {opt}
              </button>
            ))}
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-5">
        <div className="english-choices">
          <button type="button" className="adventure-button" onClick={() => { setMode('VOCAB'); setScore(0); setMissionAttempts(0); nextWord(); }}>
            <Languages size={20} aria-hidden="true" /> Vocabulary Quest
          </button>
          <button type="button" className="adventure-button" onClick={() => { setMode('SPELL'); setScore(0); setMissionAttempts(0); nextWord(); }}>
            <Keyboard size={20} aria-hidden="true" /> Spelling Bee
          </button>
          <button type="button" className="adventure-button" onClick={() => { setMode('READ'); setScore(0); setMissionAttempts(0); setPassage(shuffle(READING_PASSAGES)[0]); }}>
            <BookOpen size={20} aria-hidden="true" /> Reading Coach
          </button>
        </div>

        <div>
          <div className="english-coach">
            <div className="play-inline-heading">
              <h2>English coach</h2>
              <InfoTip label="English coach">Generate questions for the learner’s age and reading level.</InfoTip>
            </div>
            <button type="button" onClick={startAiMission} disabled={aiLoading} className="adventure-button adventure-button-primary">
              {aiLoading ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Wand2 size={18} aria-hidden="true" />}
              {aiLoading ? 'Writing…' : 'Generate mission'}
            </button>
          </div>
          {aiQuestions.length > 0 && (
            <div className="grid gap-2 mt-4">
              {aiQuestions.map((q, idx) => (
                <div key={`${q.question}-${idx}`} className="reading-passage">
                  <p className="font-bold">{idx + 1}. {q.question}</p>
                  <p className="text-sm mt-1">{Array.isArray(q.options) ? q.options.join(' • ') : 'Think, answer, and explain why.'}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <Screen>
      {showVictory && mode !== 'DAILY' && (
        <VictoryOverlay
          title="English quest complete"
          {...englishRewards[mode]}
          badge={stats.badges.includes('English Explorer') ? 'English Explorer' : undefined}
          onNext={() => {
            setShowVictory(false);
            setMode('DAILY');
            setScore(0);
            setMissionAttempts(0);
            setFeedback('');
          }}
          onQuit={onBack}
        />
      )}
      <PlayHeading title="English Quest AI" backLabel="Back to games" onBack={onBack}
        progress={`Level ${wordLevel}`} status={<span>{score} correct</span>}
        action={mode !== 'DAILY' && <button type="button" className="adventure-icon" aria-label="English quest menu"
          onClick={() => { setMode('DAILY'); setFeedback(''); }}><Home size={19} aria-hidden="true" /></button>} />

      <div className="play-paper english-mission">
        {renderMission()}
        {feedback && (
          <div className="play-feedback" role="status">
            {feedback}
          </div>
        )}
      </div>
    </Screen>
  );
};

const GamesPage: React.FC = () => {
  const [activeGame, setActiveGame] = useState<'MATH' | 'GUESS' | 'SEARCH' | 'CROSSWORD' | 'MOUNTAIN' | 'ENGLISH' | 'SPEED' | null>(null);
  if (activeGame === 'SPEED') return <SpeedTrail onBack={() => setActiveGame(null)} />;
  if (activeGame === 'MATH') return <MathGalaxy onBack={() => setActiveGame(null)} />;
  if (activeGame === 'GUESS') return <EmojiRiddle onBack={() => setActiveGame(null)} />;
  if (activeGame === 'SEARCH') return <WordSearchGame onBack={() => setActiveGame(null)} />;
  if (activeGame === 'CROSSWORD') return <CrosswordPro onBack={() => setActiveGame(null)} />;
  if (activeGame === 'MOUNTAIN') return <MultiplicationMountain onQuit={() => setActiveGame(null)} />;
  if (activeGame === 'ENGLISH') return <EnglishLearningQuest onBack={() => setActiveGame(null)} />;
  const games = [
    { id: 'ENGLISH', icon: BookOpen, title: 'English Quest AI' },
    { id: 'MATH', icon: Orbit, title: 'Math Galaxy' },
    { id: 'SPEED', icon: Zap, title: 'Speed Trail' },
    { id: 'MOUNTAIN', icon: Mountain, title: 'Multiplication Mountain' },
    { id: 'SEARCH', icon: Search, title: 'Word Search' },
    { id: 'CROSSWORD', icon: Grid, title: 'Crossword Pro' },
    { id: 'GUESS', icon: Smile, title: 'Emoji Riddle' },
  ] as const;
  return (
    <section className="adventure-page" aria-labelledby="games-heading">
      <h1 id="games-heading" className="adventure-page-title">Arcade Zone</h1>
      <div className="adventure-card-grid">
        {games.map(({ id, icon: Icon, title }) => (
          <button key={id} type="button" className="adventure-destination" onClick={() => setActiveGame(id)}>
            <span className="adventure-destination-icon"><Icon size={26} aria-hidden="true" /></span>
            <strong>{title}</strong>
          </button>
        ))}
      </div>
    </section>
  );
};

// --- MULTIPLICATION MOUNTAIN (Enhanced with endless Summit Challenge) ---

const MultiplicationMountain: React.FC<{
  onQuit: () => void;
}> = ({ onQuit }) => {
  const { locale } = useI18n();
  const loc = (locale === 'de' ? 'de' : 'en') as 'en' | 'de';

  // Mode: CLIMB = normal 5-stage mountain, SUMMIT = endless challenge after conquering
  const [mode, setMode] = useState<'MENU' | 'CLIMB' | 'SUMMIT'>('MENU');
  const [stage, setStage] = useState(1);
  const [question, setQuestion] = useState<MathQuestion | null>(null);
  const [answer, setAnswer] = useState('');
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [showVictory, setShowVictory] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [shake, setShake] = useState(false);
  const [summitScore, setSummitScore] = useState(0);
  const [summitLives, setSummitLives] = useState(3);
  const [summitGameOver, setSummitGameOver] = useState(false);

  const progress = getMountainProgress();

  // Rewards land the moment something is achieved, so leaving early never loses them.
  const reachCamp = (camp: number) => {
    saveMountainStage(camp + 1);
    grantRewards({ xp: 50, coins: 10, source: loc === 'de' ? `Lager ${camp} erreicht` : `Camp ${camp} reached` });
    trackEvent({ type: 'mountain_camp', camp });
  };
  const conquerMountain = () => {
    completeMountain();
    grantRewards({ xp: 500, coins: 250, badges: ['Mountain Conqueror'], silent: true });
    trackEvent({ type: 'game_win', game: 'mountain' });
  };
  const endSummit = (finalScore: number) => {
    saveSummitHighScore(finalScore);
    if (finalScore > 0) grantRewards({ xp: finalScore * 10, coins: finalScore * 2, source: loc === 'de' ? 'Gipfelrunde' : 'Summit round' });
    trackEvent({ type: 'summit_round', score: finalScore });
    if (finalScore >= 10) trackEvent({ type: 'game_win', game: 'summit' });
  };

  const nextClimbQuestion = (s: number, st: number) => {
    const q = generateMountainQuestion(s, st, loc);
    setQuestion(q);
    setAnswer('');
    setFeedback('');
  };

  const nextSummitQuestion = (sc: number) => {
    const q = generateSummitQuestion(sc, loc);
    setQuestion(q);
    setAnswer('');
    setFeedback('');
  };

  const startClimb = () => {
    setMode('CLIMB');
    setStage(1);
    setScore(0);
    setStreak(0);
    setBestStreak(0);
    setShowVictory(false);
    nextClimbQuestion(1, 0);
    const campName = MOUNTAIN_CAMPS[0].name[loc];
    AudioService.speak(loc === 'de' ? `Willkommen im ${campName}! Los geht's!` : `Welcome to ${campName}! Let's start climbing.`, 'excited');
  };

  const startSummit = () => {
    setMode('SUMMIT');
    setSummitScore(0);
    setSummitLives(3);
    setSummitGameOver(false);
    setStreak(0);
    setBestStreak(0);
    setShowVictory(false);
    nextSummitQuestion(0);
    AudioService.speak(loc === 'de' ? 'Gipfel-Herausforderung! Wie weit kommst du?' : 'Summit Challenge! How far can you go?', 'excited');
  };

  const handleClimbSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!question) return;
    if (parseInt(answer) === question.answer) {
      const newScore = score + 1;
      const newStreak = streak + 1;
      setScore(newScore);
      setStreak(newStreak);
      if (newStreak > bestStreak) setBestStreak(newStreak);
      setFeedback(loc === 'de' ? 'Gut geklettert! 🏔️' : 'Great climb! 🏔️');
      markMathAnswered(question.hash);
      trackEvent({ type: 'math_answer', game: 'mountain', correct: true, kind: question.type, streak: newStreak });

      if (newStreak % 5 === 0) {
        AudioService.speak(
          loc === 'de' ? `Unglaublich! ${newStreak}er Serie!` : `Incredible! A ${newStreak} answer streak!`,
          'excited'
        );
      }

      if (newScore >= stage * 5) {
        if (stage < 5) {
          const nextCamp = MOUNTAIN_CAMPS[stage];
          reachCamp(stage);
          AudioService.speak(
            loc === 'de' ? `Lager ${stage} erreicht! Weiter zum ${nextCamp.name[loc]}!` : `Camp ${stage} reached! Moving to ${nextCamp.name[loc]}!`,
            'excited'
          );
          setStage(stage + 1);
          setScore(0);
          setTimeout(() => nextClimbQuestion(stage + 1, newStreak), 600);
        } else {
          conquerMountain();
          setShowVictory(true);
          AudioService.speak(
            loc === 'de' ? 'Glückwunsch! Du hast den Berg bezwungen!' : "Congratulations! You've conquered the Mountain!",
            'excited'
          );
        }
      } else {
        setTimeout(() => nextClimbQuestion(stage, newStreak), 600);
      }
    } else {
      setShake(true);
      setStreak(0);
      trackEvent({ type: 'math_answer', game: 'mountain', correct: false, kind: question.type, streak: 0 });
      setFeedback(loc === 'de' ? 'Ausgerutscht! Nochmal.' : 'Slip! Try again.');
      AudioService.speak(loc === 'de' ? 'Vorsichtig! Halt dich fest.' : 'Careful! Watch your footing.', 'soft');
      setTimeout(() => setShake(false), 500);
    }
  };

  const mountainTitle = loc === 'de' ? 'Multiplikationsberg' : 'Multiplication Mountain';
  const gamesBack = loc === 'de' ? 'Zu den Spielen' : 'Back to games';

  if (mode === 'MENU') {
    return (
      <Screen center>
        <PlayHeading title={mountainTitle} backLabel={gamesBack} onBack={onQuit} />
        <div className="play-paper mountain-menu">
          <span className="activity-result-icon"><Mountain size={36} aria-hidden="true" /></span>
          <h2 className="play-question">{progress.completed
            ? (loc === 'de' ? 'Rekord' : 'Summit best') + ` ${progress.summitHighScore}`
            : MOUNTAIN_CAMPS[Math.min(progress.stage - 1, 4)]?.name[loc]}</h2>
          <div className="play-answers">
            <button type="button" className="adventure-button adventure-button-primary" onClick={startClimb}>
              {loc === 'de' ? 'Berg besteigen' : 'Climb the mountain'}
            </button>
            {progress.completed && (
              <button type="button" className="adventure-button" onClick={startSummit}>
                {loc === 'de' ? 'Gipfel-Herausforderung' : 'Summit challenge'}
              </button>
            )}
          </div>
        </div>
      </Screen>
    );
  }

  // ─── VICTORY (Climb complete) ───
  if (showVictory) {
    return (
      <ActivityResult
        title={loc === 'de' ? 'Berg bezwungen' : 'Mountain climbed'}
        icon={Mountain}
        badge={loc === 'de' ? 'Gipfel freigeschaltet' : 'Summit unlocked'}
        nextLabel={loc === 'de' ? 'Weiter' : 'Continue'}
        exitLabel={gamesBack}
        stats={[{ label: loc === 'de' ? 'Lager' : 'Camps', value: '5/5' }, { label: 'XP', value: '+500' }, { label: loc === 'de' ? 'Münzen' : 'Coins', value: '+250' }]}
        onNext={() => {
          setMode('MENU');
          setShowVictory(false);
        }}
        onExit={onQuit}
      />
    );
  }

  if (summitGameOver) {
    return (
      <ActivityResult title={loc === 'de' ? 'Gipfelrunde beendet' : 'Summit round complete'} icon={Mountain}
        stats={[{ label: loc === 'de' ? 'Punkte' : 'Score', value: summitScore },
          { label: loc === 'de' ? 'Beste Serie' : 'Best streak', value: bestStreak }]}
        nextLabel={loc === 'de' ? 'Nochmal' : 'Play again'} exitLabel={loc === 'de' ? 'Zum Berg' : 'Back to mountain'}
        onNext={startSummit} onExit={() => setMode('MENU')} />
    );
  }

  const isSummit = mode === 'SUMMIT';
  const camp = MOUNTAIN_CAMPS[Math.min(stage - 1, 4)];
  const incorrect = ['Slip', 'Falsch', 'Wrong', 'Ausgerutscht'].some(text => feedback.includes(text));

  return (
    <Screen center>
      <PlayHeading title={mountainTitle} backLabel={loc === 'de' ? 'Zum Berg' : 'Back to mountain'} onBack={() => setMode('MENU')}
        progress={isSummit ? (loc === 'de' ? 'Gipfelrunde' : 'Summit challenge') : camp?.name[loc]}
        status={isSummit
          ? <><span>{summitScore} {loc === 'de' ? 'Punkte' : 'points'}</span><span>{summitLives} {loc === 'de' ? 'Leben' : 'lives'}</span></>
          : <><span>{score}/{stage * 5} {loc === 'de' ? 'richtig' : 'correct'}</span>{streak > 1 && <span>{streak} {loc === 'de' ? 'Serie' : 'streak'}</span>}</>}
      />
      {!isSummit && <progress className="play-progress" value={stage} max={5} aria-label={loc === 'de' ? 'Lagerfortschritt' : 'Camp progress'} />}
      {question && (
        <div className="play-paper" data-result={shake ? 'wrong' : undefined}>
          <h2 className="play-question">{question.text}</h2>

          {/* Multiple choice for non-basic types, input for basic multiply */}
          {(question.type === 'multiply' || question.type === 'missing_factor' || question.type === 'reverse_divide' || question.type === 'square') && !isSummit ? (
            <form onSubmit={handleClimbSubmit} className="mountain-answer">
              <input autoFocus type="number" inputMode="numeric" value={answer} onChange={event => setAnswer(event.target.value)}
                className="play-input" aria-label={loc === 'de' ? 'Antwort' : 'Answer'} required />
              <button type="submit" className="adventure-button adventure-button-primary">{loc === 'de' ? 'Prüfen' : 'Check answer'}</button>
            </form>
          ) : (
            <div className="play-answers play-answers-paired">
              {question.options.map((opt) => (
                <button
                  key={opt}
                  onClick={() => {
                    setAnswer(String(opt));
                    if (isSummit) {
                      // Inline summit logic
                      if (opt === question.answer) {
                        const newScore = summitScore + 1;
                        const newStreak = streak + 1;
                        setSummitScore(newScore);
                        setStreak(newStreak);
                        if (newStreak > bestStreak) setBestStreak(newStreak);
                        markMathAnswered(question.hash);
                        trackEvent({ type: 'math_answer', game: 'summit', correct: true, kind: question.type, streak: newStreak });
                        setFeedback(loc === 'de' ? 'Richtig! ⚡' : 'Correct! ⚡');
                        AudioService.playEffect('correct');
                        if (newStreak % 10 === 0) {
                          AudioService.speak(loc === 'de' ? `${newStreak}er Serie!` : `${newStreak} streak!`, 'excited');
                        }
                        setTimeout(() => nextSummitQuestion(newScore), 500);
                      } else {
                        const newLives = summitLives - 1;
                        setSummitLives(newLives);
                        trackEvent({ type: 'math_answer', game: 'summit', correct: false, kind: question.type, streak: 0 });
                        setStreak(0);
                        setShake(true);
                        setFeedback(loc === 'de' ? `Falsch! ${question.answer}` : `Wrong! ${question.answer}`);
                        AudioService.playEffect('wrong');
                        setTimeout(() => setShake(false), 500);
                        if (newLives <= 0) {
                          endSummit(summitScore);
                          setSummitGameOver(true);
                        } else {
                          setTimeout(() => nextSummitQuestion(summitScore), 1000);
                        }
                      }
                    } else {
                      // Climb mode with multiple choice
                      if (opt === question.answer) {
                        const newScore = score + 1;
                        const newStreak = streak + 1;
                        setScore(newScore);
                        setStreak(newStreak);
                        if (newStreak > bestStreak) setBestStreak(newStreak);
                        setFeedback(loc === 'de' ? 'Gut geklettert! 🏔️' : 'Great climb! 🏔️');
                        markMathAnswered(question.hash);
                        trackEvent({ type: 'math_answer', game: 'mountain', correct: true, kind: question.type, streak: newStreak });
                        if (newScore >= stage * 5) {
                          if (stage < 5) {
                            reachCamp(stage);
                            setStage(stage + 1);
                            setScore(0);
                            setTimeout(() => nextClimbQuestion(stage + 1, newStreak), 600);
                          } else {
                            conquerMountain();
                            setShowVictory(true);
                          }
                        } else {
                          setTimeout(() => nextClimbQuestion(stage, newStreak), 600);
                        }
                      } else {
                        setShake(true);
                        setStreak(0);
                        trackEvent({ type: 'math_answer', game: 'mountain', correct: false, kind: question.type, streak: 0 });
                        setFeedback(loc === 'de' ? 'Ausgerutscht!' : 'Slip!');
                        AudioService.playEffect('wrong');
                        setTimeout(() => setShake(false), 500);
                      }
                    }
                  }}
                  type="button" className="play-option"
                >
                  {opt}
                </button>
              ))}
            </div>
          )}

          {feedback && <p className="play-feedback" role="status" data-result={incorrect ? 'wrong' : 'correct'}>{feedback}</p>}
        </div>
      )}
    </Screen>
  );
};

export default GamesPage;
