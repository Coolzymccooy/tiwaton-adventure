
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { StorageService } from '../services/storage';
import { AIService } from '../services/ai';
import { grantRewards, trackEvent } from '../services/progress';
import { coachLine } from '../services/coach';
import { AudioService } from '../services/audio';
import {
  Check, Trophy,
  X, ArrowLeft, ScrollText,
  Flame, Crown, Sparkles, Lock, Infinity, ChevronRight,
  Sunrise, Tent, Shield, Cross, BookOpen, Mountain, BrickWall, Wheat, CupSoda, Bird, Wind, Eye, Flag, Gem
} from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';
import { PaginatedItems } from '../components/PaginatedItems';
import { InfoTip } from '../components/InfoTip';
import { ActivityResult, PlayHeading } from '../components/ActivityPlay';
import { BIBLE_BANK, type WorldId } from '../data/bible-questions';
import {
  getQuestions, markAnswered, SCROLL_TIERS,
  getWorldTierProgress, completeWorldTier, getEternalHighScore, setEternalHighScore,
  cacheAIQuestions, type PlayableQuestion, type ScrollTier
} from '../services/question-engine';

// Re-use the PlayableQuestion type as our Question interface
type Question = PlayableQuestion;

const BIBLE_WORLDS = [
  { id: 'creation' as WorldId, label: 'The Beginning', symbol: Sunrise, badge: 'Genesis Star' },
  { id: 'patriarchs' as WorldId, label: 'Patriarch Promise', symbol: Tent, badge: 'Promise Keeper' },
  { id: 'exodus' as WorldId, label: 'Exodus Trail', symbol: Flame, badge: 'Desert Guide' },
  { id: 'judges' as WorldId, label: 'Judges & Courage', symbol: Shield, badge: 'Courage Shield' },
  { id: 'kings' as WorldId, label: 'Kingdom Builders', symbol: Crown, badge: 'Royal Honor' },
  { id: 'prophets' as WorldId, label: 'Voice of Prophets', symbol: ScrollText, badge: 'Prophet Quill' },
  { id: 'gospels' as WorldId, label: 'Good News', symbol: Cross, badge: 'Good News Badge' },
  { id: 'earlyChurch' as WorldId, label: 'Early Church', symbol: Sparkles, badge: 'Faith Flame' },
  { id: 'wisdom' as WorldId, label: 'Proverbs & Wisdom', symbol: BookOpen, badge: 'Wisdom Owl' },
  { id: 'exile' as WorldId, label: 'Exile & Lions', symbol: Mountain, badge: 'Lion Tamer' },
  { id: 'return' as WorldId, label: 'The Wall Builder', symbol: BrickWall, badge: 'Master Builder' },
  { id: 'parables' as WorldId, label: 'Parables', symbol: Wheat, badge: 'Story Sower' },
  { id: 'passion' as WorldId, label: 'The Passion', symbol: CupSoda, badge: 'Atonement Cup' },
  { id: 'resurrection' as WorldId, label: 'He is Risen', symbol: Bird, badge: 'Risen Glory' },
  { id: 'holySpirit' as WorldId, label: 'Pentecost Fire', symbol: Wind, badge: 'Spirit Wind' },
  { id: 'revelation' as WorldId, label: 'The Revelation', symbol: Eye, badge: 'Omega Crown' },
  { id: 'heroes' as WorldId, label: 'Heroes of Faith', symbol: Flag, badge: 'Hero Shield' },
  { id: 'womenOfFaith' as WorldId, label: 'Women of Faith', symbol: Gem, badge: 'Faith Queen' }
];

const CATEGORY_META = {
  Bible: { label: 'Bible Quest', color: 'from-amber-600 to-orange-800', accent: 'text-amber-400', icon: ScrollText, music: 'https://cdn.pixabay.com/download/audio/2022/03/10/audio_c8c8a73467.mp3' },
};

/* ─── Tier Selection Modal ─── */
const TierSelector: React.FC<{
  worldId: WorldId;
  worldLabel: string;
  worldIcon: typeof ScrollText;
  onSelect: (tier: ScrollTier) => void;
  onClose: () => void;
  locale: 'en' | 'de';
}> = ({ worldId, worldLabel, worldIcon: WorldIcon, onSelect, onClose, locale }) => {
  const completedTier = getWorldTierProgress(worldId);
  const eternalBest = getEternalHighScore(worldId);

  const de = locale === 'de';

  return (
    <section className="adventure-page" aria-labelledby="quiz-tiers">
      <div className="adventure-page-heading">
        <button type="button" className="adventure-icon" onClick={onClose} aria-label={de ? 'Zurück zum Quiz' : 'Back to quiz worlds'}>
          <ArrowLeft size={20} aria-hidden="true" />
        </button>
        <span className="adventure-destination-icon"><WorldIcon size={24} aria-hidden="true" /></span>
        <h1 id="quiz-tiers" className="adventure-page-title">{worldLabel}</h1>
      </div>
      <ul className="quiz-tiers">
        {SCROLL_TIERS.map(tier => {
          const unlocked = completedTier >= tier.tier - 1;
          const endless = tier.tier === 5;
          const label = tier.name[locale];
          const details = endless
            ? (de ? `Endlos-Modus. Bestleistung ${eternalBest}.` : `Endless mode. Best score ${eternalBest}.`)
            : `${tier.questionCount} ${de ? 'Fragen' : 'questions'} · ${Math.round(tier.passPct * 100)}% ${de ? 'zum Bestehen' : 'to pass'}`;
          return (
            <li key={tier.tier}>
              <button type="button" className="adventure-button" disabled={!unlocked} onClick={() => onSelect(tier.tier)}>
                {endless ? <Infinity size={19} aria-hidden="true" /> : <ScrollText size={19} aria-hidden="true" />}
                <strong>{label}</strong>
                <span>{!unlocked ? (de ? 'Gesperrt' : 'Locked') : completedTier >= tier.tier ? (de ? 'Erledigt' : 'Complete') : null}</span>
                {!unlocked ? <Lock size={17} aria-hidden="true" /> : <ChevronRight size={17} aria-hidden="true" />}
              </button>
              <InfoTip label={label}>{details}</InfoTip>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

/* ─── Main Component ─── */
const ActivitiesPage: React.FC = () => {
  const profile = StorageService.getCurrentProfile();
  const [worldPage, setWorldPage] = useState<number>();
  const [mode, setMode] = useState<'MENU' | 'TIER_SELECT' | 'PLAYING'>('MENU');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [showCorrection, setShowCorrection] = useState(false);
  const [showResult, setShowResult] = useState(false);
  const [selectedWorldId, setSelectedWorldId] = useState<WorldId>('creation');
  const [selectedTier, setSelectedTier] = useState<ScrollTier>(1);
  const [eternalTimer, setEternalTimer] = useState(15);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const advanceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const narrationRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const questionTitle = useRef<HTMLHeadingElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stats = StorageService.getGameStats();
  const bibleProgress = stats.quizProgress.find(p => p.category === 'Bible')?.bibleWorldLevel || 0;
  const { t, locale } = useI18n();

  const stopRound = useCallback(() => {
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; }
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    if (advanceRef.current) { clearTimeout(advanceRef.current); advanceRef.current = null; }
    if (narrationRef.current) { clearTimeout(narrationRef.current); narrationRef.current = null; }
    AudioService.cancel();
  }, []);

  useEffect(() => stopRound, [stopRound]);

  // Background AI prefetch: silently cache fresh questions for later
  const prefetchAI = useCallback((worldId: string, worldLabel: string) => {
    AIService.generateQuiz('Bible', 1, worldLabel, profile?.age || 6)
      .then(aiQuestions => {
        if (aiQuestions && aiQuestions.length > 0) {
          // Convert AI format to BibleQuestion format for caching
          const converted = aiQuestions.map((q: any) => ({
            q: { en: q.question, de: q.question },
            o: { en: q.options, de: q.options },
            ci: q.correctIndex,
            ex: { en: q.explanation, de: q.explanation },
            d: 2 as const, // AI questions are medium difficulty
          }));
          cacheAIQuestions(worldId, converted);
        }
      })
      .catch(() => { /* silent fail */ });
  }, [profile?.age]);

  const openTierSelect = (worldId: WorldId) => {
    setSelectedWorldId(worldId);
    setMode('TIER_SELECT');
  };

  // INSTANT start — no loading spinner, no await
  const startLevel = (worldId: WorldId, tier: ScrollTier) => {
    stopRound();
    const world = BIBLE_WORLDS.find(w => w.id === worldId);
    setSelectedWorldId(worldId);
    setSelectedTier(tier);
    setCurrentIndex(0);
    setScore(0);
    setStreak(0);
    setShowCorrection(false);
    setSelectedOption(null);
    setShowResult(false);

    // INSTANT: get questions from local bank — zero network calls
    const q = getQuestions(BIBLE_BANK, worldId, tier, locale);
    setQuestions(q);
    setMode('PLAYING');

    // Start music
    audioRef.current = new Audio(CATEGORY_META.Bible.music);
    audioRef.current.loop = true;
    audioRef.current.volume = 0.05;
    audioRef.current.play().catch(() => {});

    const tierName = SCROLL_TIERS[tier - 1].name[locale];
    AudioService.speak(`${world?.label} — ${tierName}. Let's go!`);
    narrationRef.current = setTimeout(() => q.length > 0 && AudioService.speak(q[0].question), 800);

    // Eternal scroll: start countdown timer
    if (tier === 5) {
      setEternalTimer(15);
      timerRef.current = setInterval(() => {
        setEternalTimer(prev => {
          if (prev <= 1) return 0; // will be caught in effect
          return prev - 1;
        });
      }, 1000);
    }

    // Background: prefetch AI questions for NEXT session (silent, non-blocking)
    if (world) prefetchAI(worldId, world.label);
  };

  // Eternal timer timeout → game over
  useEffect(() => {
    if (selectedTier === 5 && eternalTimer === 0 && mode === 'PLAYING' && !showResult) {
      stopRound();
      setEternalHighScore(selectedWorldId, score);
      finishEternal(score);
      setShowResult(true);
      AudioService.speak(`Time's up! You answered ${score} in a row. Brilliant!`, 'excited');
    }
  }, [eternalTimer, selectedTier, mode, score, selectedWorldId, showResult, stopRound]);

  const handleAnswer = (index: number) => {
    if (selectedOption !== null || questions.length === 0 || showResult || (selectedTier === 5 && eternalTimer === 0)) return;
    if (narrationRef.current) { clearTimeout(narrationRef.current); narrationRef.current = null; }
    setSelectedOption(index);
    const currentQ = questions[currentIndex];
    const isCorrect = index === currentQ.correctIndex;

    // Mark this question as answered (for no-repeat tracking)
    markAnswered(selectedWorldId, currentQ.hash);

    if (isCorrect) {
      AudioService.playEffect('correct');
      setScore(s => s + 1);
      setStreak(s => s + 1);
      trackEvent({ type: 'quiz_answer', correct: true, streak: streak + 1 });
      AudioService.speak(currentQ.funnyComment || coachLine('correct'), 'excited');

      // Reset eternal timer on correct answer
      if (selectedTier === 5) setEternalTimer(15);

      advanceRef.current = setTimeout(() => advanceToNext(score + 1), 1500);
    } else {
      AudioService.playEffect('wrong');
      setStreak(0);
      setShowCorrection(true);
      trackEvent({ type: 'quiz_answer', correct: false, streak: 0 });

      // Eternal scroll: wrong answer = game over
      if (selectedTier === 5) {
        if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
        advanceRef.current = setTimeout(() => {
          stopRound();
          setShowCorrection(false);
          setEternalHighScore(selectedWorldId, score);
          finishEternal(score);
          setShowResult(true);
          AudioService.speak(`Great run! You scored ${score}.`, 'excited');
        }, 2500);
        return;
      }
    }
  };

  const advanceToNext = (roundScore = score) => {
    setShowCorrection(false);
    setSelectedOption(null);
    if (currentIndex < questions.length - 1) {
      const nextIdx = currentIndex + 1;
      setCurrentIndex(nextIdx);
      narrationRef.current = setTimeout(() => AudioService.speak(questions[nextIdx].question), 500);
      // Reset timer for eternal
      if (selectedTier === 5) setEternalTimer(15);
    } else if (selectedTier === 5) {
      // Eternal scroll: ran out of batch — game over (won!)
      stopRound();
      setEternalHighScore(selectedWorldId, roundScore);
      finishEternal(roundScore);
      setShowResult(true);
      AudioService.speak(`Incredible! You answered every question! Score: ${roundScore}`, 'excited');
    } else {
      // Normal tier: evaluate pass/fail
      const tierDef = SCROLL_TIERS[selectedTier - 1];
      const minRequired = Math.max(1, Math.ceil(questions.length * tierDef.passPct));
      const passed = roundScore >= minRequired;
      stopRound();
      if (passed) {
        completeWorldTier(selectedWorldId, selectedTier);
        const newStats = StorageService.getGameStats();
        const badgesBefore = newStats.badges.length;
        const bibleIdx = newStats.quizProgress.findIndex(p => p.category === 'Bible');
        const currentWorldIdx = BIBLE_WORLDS.findIndex(w => w.id === selectedWorldId);

        if (bibleIdx >= 0) {
          newStats.quizProgress[bibleIdx].bibleWorldLevel = Math.max(
            newStats.quizProgress[bibleIdx].bibleWorldLevel || 0,
            currentWorldIdx + 1
          );
        }

        const xpReward = selectedTier * 50 + 100; // tier 1=150, tier 2=200, etc.
        const coinReward = selectedTier * 10 + 15;
        const badge = BIBLE_WORLDS[currentWorldIdx]?.badge;
        if (badge && !newStats.badges.includes(badge)) newStats.badges.push(badge);

        // Streak badges for eternal scroll
        if (selectedTier >= 3) {
          const tierBadge = `${BIBLE_WORLDS[currentWorldIdx]?.label} ${SCROLL_TIERS[selectedTier - 1].name.en}`;
          if (!newStats.badges.includes(tierBadge)) newStats.badges.push(tierBadge);
        }

        const earnedBadges = newStats.badges.slice(badgesBefore);
        newStats.badges = newStats.badges.slice(0, badgesBefore);
        StorageService.saveGameStats(newStats);
        grantRewards({ xp: xpReward, coins: coinReward, badges: earnedBadges, silent: true });
        trackEvent({
          type: 'quiz_round', world: selectedWorldId, tier: selectedTier, passed: true,
          perfect: roundScore === questions.length, badgeEarned: earnedBadges.length > 0,
          score: roundScore, total: questions.length,
        });
        setShowResult(true);
        AudioService.speak(badge ? `Masterful! You earned the ${badge} badge!` : coachLine('complete'), 'excited');
      } else {
        trackEvent({
          type: 'quiz_round', world: selectedWorldId, tier: selectedTier, passed: false,
          perfect: false, badgeEarned: false, score: roundScore, total: questions.length,
        });
        setShowResult(true);
        AudioService.speak("Tough round! Every try makes you stronger. Let's go again.", 'soft');
      }
    }
  };

  const finishEternal = (finalScore: number) => {
    if (finalScore > 0) grantRewards({ xp: finalScore * 15, coins: finalScore * 3, silent: true });
    trackEvent({
      type: 'quiz_round', world: selectedWorldId, tier: 5, passed: finalScore >= 10,
      perfect: false, badgeEarned: false, score: finalScore, total: finalScore,
    });
  };

  const exitToMenu = () => {
    stopRound();
    setMode('MENU');
  };

  /* ─── Tier Selection Screen ─── */
  if (mode === 'TIER_SELECT') {
    const world = BIBLE_WORLDS.find(w => w.id === selectedWorldId);
    return (
      <TierSelector
        worldId={selectedWorldId}
        worldLabel={world?.label || ''}
        worldIcon={world?.symbol || ScrollText}
        onSelect={(tier) => startLevel(selectedWorldId, tier)}
        onClose={() => setMode('MENU')}
        locale={locale}
      />
    );
  }

  /* ─── Playing Screen ─── */
  if (mode === 'PLAYING' && questions.length > 0) {
    const q = questions[currentIndex];
    const world = BIBLE_WORLDS.find(w => w.id === selectedWorldId);
    const isEternal = selectedTier === 5;
    const de = locale === 'de';
    const xpReward = selectedTier * 50 + 100;
    const passed = !isEternal && score >= Math.max(1, Math.ceil(questions.length * SCROLL_TIERS[selectedTier - 1].passPct));

    return (
      <section className="play-page play-page-compact">
        {showResult && (
          <ActivityResult
            title={isEternal ? (de ? 'Ewige Schriftrolle' : 'Eternal Scroll')
              : passed ? (de ? 'Runde geschafft' : 'Round complete') : (de ? 'Runde beendet' : 'Round finished')}
            icon={isEternal ? Infinity : world?.symbol || Trophy}
            stats={isEternal
              ? [{ label: de ? 'Ergebnis' : 'Score', value: score }, { label: de ? 'Bestleistung' : 'Best', value: getEternalHighScore(selectedWorldId) }]
              : [{ label: de ? 'Richtig' : 'Correct', value: `${score}/${questions.length}` },
                ...(passed ? [{ label: 'XP', value: `+${xpReward}` }] : [])]}
            nextLabel={de ? 'Nochmal' : 'Play again'}
            exitLabel={de ? 'Zu den Quizwelten' : 'Back to quiz worlds'}
            onNext={() => startLevel(selectedWorldId, selectedTier)}
            onExit={exitToMenu}
          />
        )}
        <PlayHeading title={world?.label || t('activities.header')} onBack={exitToMenu} backLabel={de ? 'Zurück zum Quiz' : 'Back to quiz worlds'}
          progress={isEternal ? `${de ? 'Frage' : 'Question'} ${currentIndex + 1}` : `${de ? 'Frage' : 'Question'} ${currentIndex + 1}/${questions.length}`}
          status={<><span>{score} {de ? 'richtig' : 'correct'}</span>{streak > 1 && <span>{streak} {de ? 'Serie' : 'streak'}</span>}
            {isEternal && <span className={eternalTimer <= 5 ? 'play-timer-urgent' : ''}>{eternalTimer}s</span>}</>}
        />
        {!isEternal && <progress className="play-progress" value={currentIndex + 1} max={questions.length} aria-label={de ? 'Quizfortschritt' : 'Quiz progress'} />}
        <div className="play-paper">
          <h2 className="play-question" tabIndex={-1} ref={questionTitle}>{q.question}</h2>
          <div className="play-answers">
            {q.options.map((option, index) => {
              const result = selectedOption === null ? undefined
                : index === q.correctIndex ? 'correct'
                : selectedOption === index ? 'wrong' : undefined;
              return (
                <button key={index} type="button" className="play-option" data-result={result}
                  aria-disabled={selectedOption !== null} onClick={() => handleAnswer(index)}>
                  <span className="play-option-key" aria-hidden="true">{String.fromCharCode(65 + index)}</span>
                  <span>{option}</span>
                  {result === 'correct' && <Check size={18} aria-label={de ? 'Richtig' : 'Correct'} />}
                  {result === 'wrong' && <X size={18} aria-label={de ? 'Falsch' : 'Incorrect'} />}
                </button>
              );
            })}
          </div>
          {selectedOption !== null && (
            <p className="play-feedback" role="status" data-result={selectedOption === q.correctIndex ? 'correct' : 'wrong'}>
              {selectedOption === q.correctIndex ? (de ? 'Richtig!' : 'Correct!') : t('activities.incorrectTitle')}
            </p>
          )}
          {showCorrection && !isEternal && (
            <div className="play-correction">
              <p>{q.explanation}</p>
              <button type="button" className="adventure-button adventure-button-primary" autoFocus onClick={() => {
                advanceToNext();
                requestAnimationFrame(() => questionTitle.current?.focus());
              }}>{de ? 'Weiter' : 'Continue'}</button>
            </div>
          )}
        </div>
      </section>
    );
  }

  /* ─── World Selection Menu ─── */
  return (
    <section className="adventure-page" aria-labelledby="bible-worlds">
      <h1 className="adventure-page-title" id="bible-worlds">{t('activities.header')}</h1>
      <PaginatedItems items={BIBLE_WORLDS} pageSize={6} label={t('activities.header')} initialPage={worldPage ?? Math.floor(bibleProgress / 6)} onPageChange={setWorldPage}>
        {(worlds, offset) => (
          <div className="adventure-card-grid">
            {worlds.map((world, index) => {
              const unlocked = offset + index <= bibleProgress;
              const isCurrent = offset + index === bibleProgress;
              return (
                <button type="button" className="adventure-destination" key={world.id} disabled={!unlocked}
                  data-current={isCurrent} onClick={() => openTierSelect(world.id)}>
                  <span className="adventure-destination-icon"><world.symbol size={26} aria-hidden="true" /></span>
                  <strong>{world.label}</strong>
                  <span className="adventure-destination-status">
                    {unlocked ? `${getWorldTierProgress(world.id)}/5 tiers` : <><Lock size={14} aria-hidden="true" /> Locked</>}
                  </span>
                  {unlocked && stats.badges.includes(world.badge) && (
                    <span className="adventure-destination-status"><Crown size={14} aria-hidden="true" /> {world.badge}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </PaginatedItems>
    </section>
  );
};

export default ActivitiesPage;
