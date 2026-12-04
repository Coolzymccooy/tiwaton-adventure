import React, { useEffect, useId, useRef } from 'react';
import { ArrowLeft, Trophy, type LucideIcon } from 'lucide-react';

interface PlayHeadingProps {
  title: string;
  backLabel: string;
  onBack: () => void;
  progress?: React.ReactNode;
  status?: React.ReactNode;
  action?: React.ReactNode;
}

export function PlayHeading({ title, backLabel, onBack, progress, status, action }: PlayHeadingProps) {
  return (
    <header className="play-heading">
      <button type="button" className="adventure-icon" onClick={onBack} aria-label={backLabel}>
        <ArrowLeft size={20} aria-hidden="true" />
      </button>
      <div className="play-heading-title">
        <h1>{title}</h1>
        {progress && <p>{progress}</p>}
      </div>
      {status && <div className="play-heading-status">{status}</div>}
      {action}
    </header>
  );
}

interface ActivityResultProps {
  title: string;
  icon?: LucideIcon;
  stats: { label: string; value: string | number }[];
  badge?: string;
  nextLabel: string;
  exitLabel: string;
  onNext: () => void;
  onExit: () => void;
}

export function ActivityResult({ title, icon: Icon = Trophy, stats, badge, nextLabel, exitLabel, onNext, onExit }: ActivityResultProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const panel = dialog.current;
    if (!panel?.open) panel?.showModal();
    return () => { if (panel?.open) panel.close(); };
  }, []);

  return (
    <dialog ref={dialog} className="activity-result" aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); onExit(); }}>
      <span className="activity-result-icon"><Icon size={38} aria-hidden="true" /></span>
      <h2 id={titleId}>{title}</h2>
      {badge && <p className="activity-result-badge">{badge}</p>}
      <dl className="activity-result-stats">
        {stats.map(({ label, value }) => (
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      <div className="activity-result-actions">
        <button type="button" className="adventure-button play-primary" onClick={onNext}>{nextLabel}</button>
        <button type="button" className="adventure-button" onClick={onExit}>{exitLabel}</button>
      </div>
    </dialog>
  );
}
