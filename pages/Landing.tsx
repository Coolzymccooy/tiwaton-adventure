import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { FamilyProfile } from '../types';
import { useI18n } from '../i18n/I18nProvider';

interface LandingProps {
  onAction: (action: 'LOGIN' | 'SETUP' | 'RESET' | 'CONTINUE') => void;
  activeProfile: FamilyProfile | null;
  sessionReady?: boolean;
}

const Landing: React.FC<LandingProps> = ({ onAction, activeProfile, sessionReady = true }) => {
  const { locale, t } = useI18n();
  const de = locale === 'de';

  return (
    <section className="adventure-cover expedition-card" aria-labelledby="adventure-title">
      <h1 id="adventure-title"><span>Tiwaton</span>{' '}<strong>Adventure</strong></h1>
      <p>{de ? 'Lesen, spielen und gestalten.' : 'Read, play and create.'}</p>
      <div className="adventure-cover-actions">
        <button type="button" className="adventure-button adventure-button-primary" disabled={!sessionReady}
          onClick={() => onAction(activeProfile ? 'CONTINUE' : 'LOGIN')}>
          {activeProfile ? (de ? 'Weiter' : 'Continue') : t('login.signInTitle')}
          <ArrowRight size={19} aria-hidden="true" />
        </button>
        <button type="button" className="adventure-button" disabled={!sessionReady} onClick={() => onAction('SETUP')}>
          {de ? 'Konto erstellen' : 'Create account'}
        </button>
      </div>
      <button type="button" className="adventure-link" onClick={() => onAction('RESET')}>
        {de ? 'Zugang wiederherstellen' : 'Recover access'}
      </button>
    </section>
  );
};

export default Landing;
