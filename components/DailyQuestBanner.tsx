import React, { useEffect, useState } from 'react';
import { CheckCircle2, Flame, Gift } from 'lucide-react';
import { View } from '../types';
import { useI18n } from '../i18n/I18nProvider';
import { getTodayChallenges, isChallengeCompleted, clearStaleCompletions, type DailyChallenge } from '../services/daily-challenges';
import { QUEST_COMPLETE_EVENT, STATS_CHANGED_EVENT } from '../services/progress';
import { InfoTip } from './InfoTip';

const DailyQuestBanner = ({ onNavigate }: { onNavigate: (view: View) => void }) => {
  const { locale } = useI18n();
  const de = locale === 'de';
  const [challenges, setChallenges] = useState<DailyChallenge[]>([]);
  const [, setTick] = useState(0);

  useEffect(() => {
    clearStaleCompletions();
    setChallenges(getTodayChallenges(3));
    // Re-check completion when a quest finishes here or progress syncs from another device.
    const refresh = () => setTick(t => t + 1);
    window.addEventListener(QUEST_COMPLETE_EVENT, refresh);
    window.addEventListener(STATS_CHANGED_EVENT, refresh);
    return () => {
      window.removeEventListener(QUEST_COMPLETE_EVENT, refresh);
      window.removeEventListener(STATS_CHANGED_EVENT, refresh);
    };
  }, []);

  if (challenges.length === 0) return null;

  const completedCount = challenges.filter(challenge => isChallengeCompleted(challenge.id)).length;
  const allDone = completedCount === challenges.length;
  return (
    <section className="hub-panel">
      <div className="hub-panel-heading">
        <h2><Flame size={20} aria-hidden="true" /> {de ? 'Tägliche Quests' : 'Daily quests'}</h2>
        <span>{completedCount}/{challenges.length}</span>
      </div>
      <ul className="hub-list">
        {challenges.map(challenge => {
          const done = isChallengeCompleted(challenge.id);
          const label = challenge.title[locale];
          return (
            <li className="hub-task" key={challenge.id}>
              <button type="button" onClick={() => onNavigate(challenge.targetView)} disabled={done}>
                <span aria-hidden="true">{challenge.icon}</span>
                <span>{label}</span>
                {done
                  ? <CheckCircle2 size={17} aria-label={de ? 'Erledigt' : 'Complete'} />
                  : <small>+{challenge.xpReward} XP</small>}
              </button>
              <InfoTip label={label}>{challenge.description[locale]} · +{challenge.xpReward} XP · +{challenge.coinReward} {de ? 'Münzen' : 'coins'}</InfoTip>
            </li>
          );
        })}
      </ul>
      <p className="hub-chest" data-open={allDone || undefined}>
        <Gift size={17} aria-hidden="true" />
        {allDone
          ? (de ? 'Schatztruhe geöffnet! Komm morgen für neue Quests wieder.' : 'Treasure chest opened! New quests tomorrow.')
          : (de ? `Schaffe alle 3 für die Schatztruhe (+100 XP, +50 Münzen)` : `Finish all 3 to open the treasure chest (+100 XP, +50 coins)`)}
      </p>
    </section>
  );
};

export default DailyQuestBanner;
