
import React, { useEffect, useState } from 'react';
import { View } from '../types';
import type { DailyLearningPath, DailyLearningTask, FamilyProfile, GameStat, LearningSubject, ParentComment } from '../types';
import { StorageService } from '../services/storage';
import { MessageCircle, ShieldCheck, LogOut, Lock, Sparkles, Trophy, ArrowRight, X, CheckCircle2, BookOpen, Palette, Gamepad2, BrainCircuit } from 'lucide-react';
import DailyQuestBanner from '../components/DailyQuestBanner';
import { getTodayChallenges, isChallengeCompleted } from '../services/daily-challenges';
import { useI18n } from '../i18n/I18nProvider';
import { PaginatedItems } from '../components/PaginatedItems';
import { InfoTip } from '../components/InfoTip';
import expeditionArt from '../assets/expedition.webp';

interface HomeProps {
  onNavigate: (view: View) => void;
  profile: FamilyProfile;
  onLogout: () => void;
  isAdminMode: boolean;
  setIsAdminMode: (val: boolean) => void;
}

const subjectIcons = { ENGLISH: BookOpen, MATH: Gamepad2, ART: Palette, STORY: BookOpen, BIBLE: BrainCircuit };
const launchers = [
  { icon: BookOpen, label: 'Stories', view: View.STORIES },
  { icon: Palette, label: 'Art studio', view: View.DRAWING },
  { icon: BrainCircuit, label: 'Bible quiz', view: View.ACTIVITIES },
  { icon: Gamepad2, label: 'Games', view: View.GAMES },
];

const todayKey = () => new Date().toISOString().slice(0, 10);

const makeTask = (
  id: string,
  subject: LearningSubject,
  title: string,
  description: string,
  skill: string,
  why: string,
  targetView: View,
  xp: number,
  estimatedMinutes: number
): DailyLearningTask => ({
  id,
  subject,
  title,
  description,
  skill,
  why,
  targetView,
  xp,
  estimatedMinutes,
  completed: false
});

const buildDailyLearningPath = (profile: FamilyProfile, stats: GameStat): DailyLearningPath => {
  const date = todayKey();
  const mathFocus = stats.mathLevel <= 2 ? 'Number Galaxy warm-up' : 'Challenge a new math planet';
  const englishTitle = profile.age <= 8 ? 'Word Explorer Quest' : 'AI English Mission';
  const creativeTask = stats.xp < 500 ? 'Draw your learning hero' : 'Paint today’s adventure scene';
  const englishLevel = stats.wordQuestProgress?.level || 1;
  const focusSkill = englishLevel <= stats.mathLevel ? 'English confidence' : 'Math fluency';

  return {
    id: `path-${profile.id}-${date}`,
    date,
    childId: profile.id,
    childName: profile.name,
    focusSkill,
    streakDay: 0,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    tasks: [
      makeTask('english-quest', 'ENGLISH', englishTitle, 'Practice vocabulary, spelling, or reading in the English Quest.', 'Vocabulary + comprehension', 'Your English level is used to choose a friendly challenge.', View.GAMES, 120, 8),
      makeTask('math-sprint', 'MATH', mathFocus, 'Play one focused math round matched to your current level.', 'Number fluency', 'Your math level decides whether today starts with warm-up or challenge work.', View.GAMES, 100, 7),
      makeTask('creative-draw', 'ART', creativeTask, 'Create a quick picture and save it to your gallery.', 'Creative expression', 'Drawing helps kids explain what they learned in their own way.', View.DRAWING, 90, 6),
      makeTask('story-time', 'STORY', 'Read or build one mini story', 'Read a library story or write a short one.', 'Reading stamina', 'Short stories improve focus, sequence, and imagination.', View.STORIES, 80, 5),
      makeTask('wisdom-quiz', 'BIBLE', 'Finish one wisdom quiz', 'Complete a short quiz to earn XP and keep your streak alive.', 'Recall + values', 'A quick quiz keeps confidence high without overwhelming the child.', View.ACTIVITIES, 70, 5)
    ]
  };
};

const buildMasterySignals = (stats: GameStat, dailyProgress: number) => {
  const english = Math.min(100, ((stats.wordQuestProgress?.level || 1) - 1) * 18 + dailyProgress * 0.25 + 20);
  const math = Math.min(100, (stats.mathLevel || 1) * 14 + dailyProgress * 0.2 + 18);
  const consistency = Math.min(100, dailyProgress + Math.min(stats.xp, 1000) / 20);
  return [
    { label: 'English Growth', value: Math.round(english), detail: 'Vocabulary, spelling, reading' },
    { label: 'Math Fluency', value: Math.round(math), detail: 'Number sense and problem solving' },
    { label: 'Learning Habit', value: Math.round(consistency), detail: 'Daily path completion and XP' }
  ];
};

const Home: React.FC<HomeProps> = ({ onNavigate, profile, onLogout, isAdminMode, setIsAdminMode }) => {
  const [stats, setStats] = useState<GameStat>(StorageService.getGameStats());
  const [comments, setComments] = useState<ParentComment[]>([]);
  const [familyProfiles, setFamilyProfiles] = useState<FamilyProfile[]>([]);
  const [dailyPath, setDailyPath] = useState<DailyLearningPath | null>(null);

  const [pinInput, setPinInput] = useState('');
  const [showPinPad, setShowPinPad] = useState(false);
  const { locale } = useI18n();

  useEffect(() => {
    let cancelled = false;
    const latestStats = StorageService.getGameStats();
    setStats(latestStats);
    setFamilyProfiles(StorageService.getProfiles().sort((a, b) => (a.id === 'admin' ? -1 : 1)));
    StorageService.getComments().then(items => {
      if (!cancelled) setComments(items);
    });

    const cachedPath = StorageService.getDailyLearningPath(profile.id);
    const needsFreshPath = !cachedPath || cachedPath.date !== todayKey() || !cachedPath.focusSkill || cachedPath.tasks.some(task => !task.skill || !task.why);
    const activePath = needsFreshPath ? buildDailyLearningPath(profile, latestStats) : cachedPath;
    if (needsFreshPath) {
      StorageService.saveDailyLearningPath(activePath);
    }
    setDailyPath(activePath);
    return () => {
      cancelled = true;
    };
  }, [profile.id, profile.name]);

  const handleLogoutClick = () => onLogout();

  const handleHqClick = () => {
    if (isAdminMode) {
      if (profile.role === 'TEACHER' || profile.mode === 'TEACHER') onNavigate(View.TEACHER_DASHBOARD);
      else onNavigate(View.PARENT_DASHBOARD);
    }
    else setShowPinPad(true);
  };

  const verifyPinForHQ = () => {
    // Re-fetch profiles directly to ensure we have the latest data
    const allProfiles = StorageService.getProfiles();
    const parent = allProfiles.find(p => p.mode === 'PARENT' || p.mode === 'TEACHER' || p.role === 'TEACHER' || p.id === 'admin');

    if (!parent?.pin) {
      // PIN not yet loaded (Firestore sync still in progress) — ask user to wait
      alert("Still loading credentials. Please try again in a moment.");
      setPinInput('');
      return;
    }

    if (pinInput === parent.pin) {
      setIsAdminMode(true);
      if (parent.role === 'TEACHER' || parent.mode === 'TEACHER') onNavigate(View.TEACHER_DASHBOARD);
      else onNavigate(View.PARENT_DASHBOARD);
      setShowPinPad(false);
      setPinInput('');
    } else {
      alert("Incorrect Parent PIN. Please try again.");
      setPinInput('');
    }
  };

  const closePinPad = () => {
    setShowPinPad(false);
    setPinInput('');
  };

  const handleDailyTaskClick = (task: DailyLearningTask) => {
    const updated = StorageService.completeDailyLearningTask(task.id, profile.id);
    if (updated) setDailyPath(updated);
    onNavigate(task.targetView);
  };

  const completedDailyTasks = dailyPath?.tasks.filter(task => task.completed).length || 0;
  const dailyTaskTotal = dailyPath?.tasks.length || 0;
  const dailyProgress = dailyTaskTotal ? Math.round((completedDailyTasks / dailyTaskTotal) * 100) : 0;
  const masterySignals = buildMasterySignals(stats, dailyProgress);
  const coachNote = dailyPath
    ? `${dailyPath.focusSkill} is today’s focus. Finish ${Math.max(dailyTaskTotal - completedDailyTasks, 0)} more quest${dailyTaskTotal - completedDailyTasks === 1 ? '' : 's'} to protect the streak.`
    : 'Your coach is preparing today’s path.';

  const leaderboardData = familyProfiles.map(member => ({
    name: member.name,
    avatar: member.avatar,
    xp: member.id === profile.id ? stats.xp : member.gameStats?.xp ?? 0,
    id: member.id
  })).sort((a, b) => b.xp - a.xp);

  const featuredChallenges = getTodayChallenges(3);
  const featured = featuredChallenges.find(challenge => !isChallengeCompleted(challenge.id)) ?? featuredChallenges[0];
  const featuredDone = featured && isChallengeCompleted(featured.id);

  return (
    <div className="adventure-hub">
      {showPinPad && (
        <dialog className="hub-panel hub-pin" aria-labelledby="hq-pin-title" onClose={closePinPad}
          ref={dialog => { if (dialog && !dialog.open) dialog.showModal(); }}>
            <div className="hub-panel-heading">
              <h2 id="hq-pin-title"><Lock size={20} aria-hidden="true" /> Enter admin PIN</h2>
              <button type="button" className="adventure-icon" aria-label="Close" onClick={closePinPad}><X size={20} aria-hidden="true" /></button>
            </div>
            <p className="hub-pin-progress" aria-live="polite">{pinInput.length} of 4 digits</p>
            <div className="hub-pin-keys">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 'Clear', 0, 'Cancel'].map(key => (
                <button key={key} type="button" className="adventure-button" onClick={() => {
                  if (key === 'Clear') setPinInput('');
                  else if (key === 'Cancel') closePinPad();
                  else setPinInput(value => value.length < 4 ? value + key : value);
                }}>{key}</button>
              ))}
            </div>
            <button type="button" className="adventure-button adventure-button-primary" disabled={pinInput.length < 4} onClick={verifyPinForHQ}>Unlock</button>
        </dialog>
      )}

      <header className="hub-hero">
        <div className="hub-hero-copy">
          <div className="hub-avatar" aria-hidden="true">{profile.avatar}</div>
          <h1>Hey, {profile.name}!</h1>
          <p>Level {stats.level} <span aria-hidden="true">·</span> {stats.xp.toLocaleString()} XP</p>
          <div className="hub-utilities">
            <button type="button" className="adventure-icon" aria-label={isAdminMode ? 'Dashboard' : 'Admin'} data-tooltip={isAdminMode ? 'Dashboard' : 'Admin'} onClick={handleHqClick}>
              <ShieldCheck size={19} aria-hidden="true" />
            </button>
            <button type="button" className="adventure-icon" aria-label="Sign out" data-tooltip="Sign out" onClick={handleLogoutClick}>
              <LogOut size={19} aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="hub-hero-art"><img src={expeditionArt} width="1280" height="853" alt="" /></div>
      </header>

      <div className="hub-launchers">
        {launchers.map(({ icon: Icon, label, view }) => (
          <button key={view} type="button" className="adventure-button" onClick={() => onNavigate(view)}>
            <Icon size={21} aria-hidden="true" />{label}
          </button>
        ))}
      </div>

      <div className="hub-columns">
        <div>
          {dailyPath && (
            <section className="hub-panel">
              <div className="hub-panel-heading">
                <h2>Today’s learning path</h2>
                <span>{completedDailyTasks}/{dailyTaskTotal} done</span>
              </div>
              <progress value={dailyProgress} max={100} aria-label="Daily learning path progress" />
              <ul className="hub-list">
                {dailyPath.tasks.map(task => {
                  const Icon = task.completed ? CheckCircle2 : subjectIcons[task.subject];
                  return (
                    <li key={task.id} className="hub-task">
                      <button type="button" onClick={() => handleDailyTaskClick(task)}>
                        <Icon size={20} aria-hidden="true" />
                        <span>{task.title}</span>
                        <small>{task.completed ? 'Done' : `+${task.xp} XP`}</small>
                      </button>
                      <InfoTip label={task.title}>{task.description} {task.skill} · {task.estimatedMinutes} min</InfoTip>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {featured && (
            <section className="hub-panel hub-featured">
              <div>
                <h2><Sparkles size={20} aria-hidden="true" /> Featured quest</h2>
                <p>{featured.title[locale]}</p>
              </div>
              <InfoTip label={featured.title[locale]}>{featured.description[locale]}</InfoTip>
              <button type="button" className="adventure-button" disabled={featuredDone}
                onClick={() => onNavigate(featured.targetView)}>
                {featuredDone ? 'Done' : `+${featured.xpReward} XP`}
                {!featuredDone && <ArrowRight size={17} aria-hidden="true" />}
              </button>
            </section>
          )}
          {dailyPath && (
            <section className="hub-panel">
              <div className="hub-panel-heading">
                <h2>Learning progress</h2>
                <span>{dailyPath.streakDay} day streak</span>
                <InfoTip label="Learning progress">{coachNote}</InfoTip>
              </div>
              <ul className="hub-mastery">
                {masterySignals.map(signal => (
                  <li key={signal.label}>
                    <span>{signal.label}</span><strong>{signal.value}%</strong>
                    <progress value={signal.value} max={100} aria-label={signal.label} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <aside>
          <DailyQuestBanner onNavigate={onNavigate} />
          <section className="hub-panel">
            <div className="hub-panel-heading"><h2><Trophy size={20} aria-hidden="true" /> Leaderboard</h2></div>
            <PaginatedItems items={leaderboardData} pageSize={5} label="Leaderboard">
              {(players, offset) => (
                <ol className="hub-list" start={offset + 1}>
                  {players.map((user, index) => (
                    <li key={user.id} className="hub-ranking" aria-current={user.id === profile.id ? 'true' : undefined}>
                      <span>{offset + index + 1}</span><span aria-hidden="true">{user.avatar}</span>
                      <strong>{user.name}</strong><small>{user.xp.toLocaleString()} XP</small>
                    </li>
                  ))}
                </ol>
              )}
            </PaginatedItems>
            <button type="button" className="adventure-link" onClick={() => onNavigate(View.ACTIVITIES)}>Earn XP</button>
          </section>
          {comments.length > 0 && (
            <section className="hub-panel">
              <div className="hub-panel-heading"><h2><MessageCircle size={20} aria-hidden="true" /> Note from admin</h2></div>
              <blockquote>{comments[0].text}</blockquote>
            </section>
          )}
        </aside>
      </div>


    </div>
  );
};

export default Home;
