import React, { useEffect, useRef, useState } from 'react';
import { Coins, Flame, Sparkles, Trophy } from 'lucide-react';
import { QUEST_COMPLETE_EVENT, REWARD_EVENT, type RewardDetail } from '../services/progress';
import type { DailyChallenge } from '../services/daily-challenges';
import { useI18n } from '../i18n/I18nProvider';

interface Toast {
  id: number;
  title: string;
  xp: number;
  coins: number;
  badges: string[];
  kind: 'reward' | 'quest' | 'streak';
}

const SHOW_MS = 3600;

/** Small celebration cards for rewards, quests and streaks. Announced to screen readers. */
const RewardToast: React.FC = () => {
  const { locale } = useI18n();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  useEffect(() => {
    const push = (toast: Omit<Toast, 'id'>) => {
      const id = nextId.current++;
      setToasts(list => [...list.slice(-2), { ...toast, id }]);
      window.setTimeout(() => setToasts(list => list.filter(t => t.id !== id)), SHOW_MS);
    };

    const onReward = (event: Event) => {
      const detail = (event as CustomEvent<RewardDetail>).detail;
      if (!detail) return;
      const isStreak = /streak/i.test(detail.source || '');
      push({
        title: detail.source || (locale === 'de' ? 'Belohnung!' : 'Reward!'),
        xp: detail.xp, coins: detail.coins, badges: detail.badges,
        kind: isStreak ? 'streak' : 'reward',
      });
    };
    const onQuest = (event: Event) => {
      const quest = (event as CustomEvent<DailyChallenge>).detail;
      if (!quest) return;
      push({
        title: `${locale === 'de' ? 'Quest geschafft' : 'Quest complete'}: ${quest.title[locale === 'de' ? 'de' : 'en']}`,
        xp: quest.xpReward, coins: quest.coinReward, badges: [], kind: 'quest',
      });
    };

    window.addEventListener(REWARD_EVENT, onReward);
    window.addEventListener(QUEST_COMPLETE_EVENT, onQuest);
    return () => {
      window.removeEventListener(REWARD_EVENT, onReward);
      window.removeEventListener(QUEST_COMPLETE_EVENT, onQuest);
    };
  }, [locale]);

  return (
    <div className="reward-toasts" role="status" aria-live="polite">
      {toasts.map(toast => {
        const Icon = toast.kind === 'quest' ? Trophy : toast.kind === 'streak' ? Flame : Sparkles;
        return (
          <div key={toast.id} className="reward-toast" data-kind={toast.kind}>
            <Icon size={20} aria-hidden="true" />
            <div>
              <strong>{toast.title}</strong>
              {(toast.xp > 0 || toast.coins > 0 || toast.badges.length > 0) && (
                <span>
                  {toast.xp > 0 && <>+{toast.xp} XP </>}
                  {toast.coins > 0 && <><Coins size={14} aria-hidden="true" /> +{toast.coins} </>}
                  {toast.badges.map(badge => <em key={badge}>{badge}</em>)}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default RewardToast;
