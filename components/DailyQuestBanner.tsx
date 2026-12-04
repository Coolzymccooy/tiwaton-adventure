import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Flame } from 'lucide-react';
import { View } from '../types';
import { useI18n } from '../i18n/I18nProvider';
import { getTodayChallenges, isChallengeCompleted, clearStaleCompletions, type DailyChallenge } from '../services/daily-challenges';
import { InfoTip } from './InfoTip';

const DailyQuestBanner = ({ onNavigate }: { onNavigate: (view: View) => void }) => {
  const { locale } = useI18n();
  const [challenges, setChallenges] = useState<DailyChallenge[]>([]);

  useEffect(() => {
    clearStaleCompletions();
    setChallenges(getTodayChallenges(3));
  }, []);

  if (challenges.length === 0) return null;

  const completedCount = challenges.filter(challenge => isChallengeCompleted(challenge.id)).length;
  return (
    <section className="hub-panel">
      <div className="hub-panel-heading">
        <h2><Flame size={20} aria-hidden="true" /> {locale === 'de' ? 'Tägliche Quests' : 'Daily quests'}</h2>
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
                  ? <CheckCircle2 size={17} aria-label={locale === 'de' ? 'Erledigt' : 'Complete'} />
                  : <ArrowRight size={17} aria-hidden="true" />}
              </button>
              <InfoTip label={label}>{challenge.description[locale]} · +{challenge.xpReward} XP</InfoTip>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default DailyQuestBanner;
