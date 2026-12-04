import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Palette, BrainCircuit, Gamepad2, CalendarClock, Compass, Volume2, VolumeX } from 'lucide-react';
import { View } from '../types';
import { StorageService } from '../services/storage';
import { AudioService } from '../services/audio';
import { useI18n } from '../i18n/I18nProvider';
import RewardToast from './RewardToast';
import canyonTrail from '../assets/canyon-trail.webp';
import canyonTrailSmall from '../assets/canyon-trail-768.webp';

interface LayoutProps {
  currentView: View;
  onNavigate: (view: View) => void;
  children: React.ReactNode;
  name: string;
}

const destinations = [
  { view: View.HOME, icon: Compass, en: 'Hub', de: 'Start' },
  { view: View.STORIES, icon: BookOpen, en: 'Stories', de: 'Lesen' },
  { view: View.DRAWING, icon: Palette, en: 'Art', de: 'Kunst' },
  { view: View.ACTIVITIES, icon: BrainCircuit, en: 'Quiz', de: 'Quiz' },
  { view: View.GAMES, icon: Gamepad2, en: 'Games', de: 'Spiele' },
  { view: View.COUNTDOWN, icon: CalendarClock, en: 'Events', de: 'Termine' },
];

const Layout: React.FC<LayoutProps> = ({ currentView, onNavigate, children, name }) => {
  const { locale, setLocale, t } = useI18n();
  const [isTTS, setIsTTS] = useState(AudioService.isEnabled);

  useEffect(() => { AudioService.setLocale(locale); }, [locale]);
  const mainRef = useRef<HTMLElement>(null);
  const isPublic = currentView === View.LANDING || currentView === View.LOGIN;
  const showNav = !isPublic && currentView !== View.DRAWING;

  useEffect(() => {
    mainRef.current?.scrollTo(0, 0);
    const profile = StorageService.getCurrentProfile();
    if (!profile || isPublic || currentView === View.PARENT_DASHBOARD || currentView === View.TEACHER_DASHBOARD) return;

    const interval = setInterval(() => StorageService.trackUsage(profile.id, currentView, 10), 10000);
    return () => clearInterval(interval);
  }, [currentView, isPublic]);

  return (
    <div className="adventure-shell" data-surface={isPublic || currentView === View.HOME ? 'light' : 'dark'}>
      {(isPublic || showNav) && (
        <header className={isPublic ? 'adventure-header adventure-header-public' : 'adventure-header'}>
          <div className="adventure-header-inner">
            {isPublic ? (
              <div className="adventure-brand">
                <span className="adventure-brand-mark"><Compass size={21} aria-hidden="true" /></span>
                <span>Tiwaton</span>
              </div>
            ) : (
              <button type="button" className="adventure-brand" onClick={() => onNavigate(View.HOME)}>
                <span className="adventure-brand-mark"><Compass size={21} aria-hidden="true" /></span>
                <span>Tiwaton Adventure</span>
              </button>
            )}
            <div className="adventure-header-actions">
              {!isPublic && (
                <>
                  {name && <span className="adventure-profile-name">{name}</span>}
                  <button type="button" className="adventure-icon" onClick={() => setIsTTS(AudioService.toggleTTS())}
                    aria-label={locale === 'de' ? 'Vorlesen' : 'Voice narration'} aria-pressed={isTTS}>
                    {isTTS ? <Volume2 size={20} aria-hidden="true" /> : <VolumeX size={20} aria-hidden="true" />}
                  </button>
                </>
              )}
              <button type="button" className="adventure-icon" onClick={() => setLocale(locale === 'en' ? 'de' : 'en')}
                aria-label={locale === 'en' ? 'Auf Deutsch wechseln' : 'Switch to English'}>
                {t('shared.languageButton')}
              </button>
            </div>
          </div>
        </header>
      )}

      <main ref={mainRef} className={`adventure-main ${showNav ? 'adventure-main-padded' : ''} ${currentView === View.DRAWING ? 'adventure-main-studio' : ''} ${!isPublic && currentView !== View.HOME ? 'adventure-legacy' : ''}`}>
        {isPublic ? (
          <div className="expedition-scene">
            <img className="expedition-scene-art" src={canyonTrail}
              srcSet={`${canyonTrailSmall} 768w, ${canyonTrail} 1600w`} sizes="100vw"
              width={1600} height={900} alt="" fetchPriority="high" />
            {children}
          </div>
        ) : children}
      </main>

      {!isPublic && <RewardToast />}

      {showNav && (
        <nav className="adventure-nav" aria-label={locale === 'de' ? 'Hauptnavigation' : 'Main navigation'}>
          <div className="adventure-nav-inner">
            {destinations.map(({ view, icon: Icon, ...labels }) => (
              <button type="button" key={view} onClick={() => onNavigate(view)} aria-current={currentView === view ? 'page' : undefined}>
                <Icon size={20} aria-hidden="true" />
                <span>{labels[locale]}</span>
              </button>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
};

export default Layout;
