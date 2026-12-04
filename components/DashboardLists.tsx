import React from 'react';
import { ChevronRight, Trash2 } from 'lucide-react';
import type { Drawing, FamilyProfile } from '../types';
import { PaginatedItems } from './PaginatedItems';

export function DashboardMetric({ icon, label, value, subtext }: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  subtext?: string;
}) {
  return (
    <div className="dashboard-panel dashboard-metric">
      <span className="dashboard-metric-icon" aria-hidden="true">{icon}</span>
      <dl>
        <dt>{label}</dt>
        <dd>{value}</dd>
        {subtext && <dd className="dashboard-metric-detail">{subtext}</dd>}
      </dl>
    </div>
  );
}

interface RosterProps {
  label: string;
  profiles: FamilyProfile[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
}

export function DashboardRoster({ label, profiles, selectedId, onSelect, onRemove }: RosterProps) {
  return (
    <section className="dashboard-panel">
      <h2 className="dashboard-panel-title">{label}</h2>
      <PaginatedItems items={profiles} pageSize={6} label={label}>
        {page => (
          <ul className="dashboard-roster">
            {page.map(profile => (
              <li key={profile.id} data-selected={profile.id === selectedId}>
                <button type="button" onClick={() => onSelect(profile.id)} aria-pressed={profile.id === selectedId}>
                  <span className="dashboard-avatar" aria-hidden="true">{profile.avatar}</span>
                  <span>
                    <strong>{profile.name}</strong>
                    <small>{profile.mode === 'PARENT' ? 'Parent' : profile.role === 'TEACHER' ? 'Teacher' : `Level ${profile.gameStats?.level || 1}`}</small>
                  </span>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
                <button type="button" className="adventure-icon" onClick={() => onRemove(profile.id)} aria-label={`Remove ${profile.name}`}>
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </PaginatedItems>
    </section>
  );
}

export function DashboardGallery({ title, drawings }: { title: string; drawings: Drawing[] }) {
  return (
    <section className="dashboard-panel">
      <div className="dashboard-gallery-heading">
        <h2 className="dashboard-panel-title">{title}</h2><span>{drawings.length} saved</span>
      </div>
      <PaginatedItems items={drawings} pageSize={3} label={title}>
        {page => page.length === 0 ? <p className="adventure-empty">No saved artwork</p> : (
          <div className="dashboard-gallery">
            {page.map(drawing => (
              <figure key={drawing.id}>
                <img src={drawing.dataUrl} loading="lazy" alt={drawing.title || 'Saved drawing'} />
                <figcaption>{new Date(drawing.timestamp).toLocaleDateString()}</figcaption>
              </figure>
            ))}
          </div>
        )}
      </PaginatedItems>
    </section>
  );
}
