import React, { useState, useEffect, useMemo } from 'react';
import { Calendar, Clock, Plus, Trash2, Mail, Bell, Sparkles, Star, ChevronDown, ChevronUp, Rocket, Cake, Gift, Plane, BookOpen, Church, Trophy, Users } from 'lucide-react';
import { StorageService } from '../services/storage';
import type { CountdownEvent, EventCategory } from '../types';
import { useI18n } from '../i18n/I18nProvider';
import { PaginatedItems } from '../components/PaginatedItems';

// ─── Category Config ───

const CATEGORY_CONFIG = {
  birthday: { emoji: '🎂', icon: Cake },
  holiday: { emoji: '🎄', icon: Gift },
  trip: { emoji: '✈️', icon: Plane },
  school: { emoji: '📚', icon: BookOpen },
  church: { emoji: '⛪', icon: Church },
  sports: { emoji: '⚽', icon: Trophy },
  family: { emoji: '👨‍👩‍👧‍👦', icon: Users },
  custom: { emoji: '🌟', icon: Calendar },
} satisfies Record<EventCategory, { emoji: string; icon: typeof Calendar }>;

// ─── Quick Templates ───

interface QuickTemplate {
  name: { en: string; de: string };
  category: EventCategory;
  emoji: string;
  daysFromNow?: number;
}

const QUICK_TEMPLATES: QuickTemplate[] = [
  { name: { en: 'My Birthday', de: 'Mein Geburtstag' }, category: 'birthday', emoji: '🎂' },
  { name: { en: 'Christmas', de: 'Weihnachten' }, category: 'holiday', emoji: '🎄' },
  { name: { en: 'Summer Vacation', de: 'Sommerferien' }, category: 'trip', emoji: '🏖️' },
  { name: { en: 'Easter', de: 'Ostern' }, category: 'holiday', emoji: '🐣' },
  { name: { en: 'School Trip', de: 'Schulausflug' }, category: 'school', emoji: '🚌' },
  { name: { en: 'Sports Day', de: 'Sporttag' }, category: 'sports', emoji: '🏅' },
  { name: { en: 'Family Reunion', de: 'Familientreffen' }, category: 'family', emoji: '🤗' },
  { name: { en: 'Church Camp', de: 'Kirchencamp' }, category: 'church', emoji: '⛺' },
  { name: { en: 'Halloween', de: 'Halloween' }, category: 'holiday', emoji: '🎃' },
  { name: { en: 'Movie Night', de: 'Filmabend' }, category: 'family', emoji: '🍿' },
];

// ─── Helpers ───

function getTimeLeft(dateStr: string) {
  const now = new Date();
  const target = new Date(dateStr + 'T23:59:59');
  const diff = target.getTime() - now.getTime();

  if (diff < 0) return { days: 0, hours: 0, minutes: 0, passed: true, totalMs: diff };

  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  return { days, hours, minutes, passed: false, totalMs: diff };
}

function getSection(days: number, passed: boolean): 'today' | 'tomorrow' | 'week' | 'upcoming' | 'past' {
  if (passed) return 'past';
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days <= 7) return 'week';
  return 'upcoming';
}

// ─── Event Card ───

const EventCard: React.FC<{
  event: CountdownEvent;
  onDelete: (id: string) => void;
  t: (k: string) => string;
}> = ({ event, onDelete, t }) => {
  const time = getTimeLeft(event.date);
  const { icon: Icon } = CATEGORY_CONFIG[event.category || 'custom'] ?? CATEGORY_CONFIG.custom;
  const status = time.passed ? t('countdown.past') : time.days === 0 ? t('countdown.todayLabel') : `${time.days} ${t('countdown.sleeps')}`;

  return (
    <article className="adventure-event">
      <span className="adventure-destination-icon"><Icon size={22} aria-hidden="true" /></span>
      <div>
        <h3>{event.name}</h3>
        <time dateTime={event.date}>
          {new Date(event.date + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
        </time>
      </div>
      <p>{status}{event.notificationEmail && <Bell size={14} aria-label="Reminder on" />}</p>
      <button type="button" className="adventure-icon event-delete" onClick={() => onDelete(event.id)} title="Delete Event" aria-label={`Delete ${event.name}`}>
        <Trash2 size={17} aria-hidden="true" />
      </button>
    </article>
  );
};

const QuickAdd = ({ locale, label, onSelect }: {
  locale: 'en' | 'de';
  label: string;
  onSelect: (template: QuickTemplate) => void;
}) => (
  <div className="event-templates" role="group" aria-label={label}>
    {QUICK_TEMPLATES.map(template => {
      const Icon = CATEGORY_CONFIG[template.category].icon;
      return (
        <button type="button" className="adventure-button" key={template.name.en} onClick={() => onSelect(template)}>
          <Icon size={16} aria-hidden="true" /> {template.name[locale]}
        </button>
      );
    })}
  </div>
);

const SectionHeader: React.FC<{ label: string; icon: React.ReactNode; count: number }> = ({ label, icon, count }) => (
  <div className="flex items-center gap-2 mt-3 mb-1.5 first:mt-0">
    <span className="text-slate-500">{icon}</span>
    <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">{label}</span>
    <span className="text-[10px] text-slate-600 bg-slate-800 px-2 py-0.5 rounded-full">{count}</span>
    <div className="flex-1 h-px bg-slate-800" />
  </div>
);

// ─── Main Page ───

const CountdownPage: React.FC = () => {
  const { t, locale } = useI18n();
  const [events, setEvents] = useState<CountdownEvent[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);

  // Form state
  const [newName, setNewName] = useState('');
  const [newDate, setNewDate] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newCategory, setNewCategory] = useState<EventCategory>('custom');
  const [newEmoji, setNewEmoji] = useState('');

  useEffect(() => {
    const fetchEvents = async () => {
      const data = await StorageService.getEvents();
      setEvents(Array.isArray(data) ? data : []);
    };
    fetchEvents();
  }, []);

  // Sort and group events
  const grouped = useMemo(() => {
    const sorted = [...events].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    const groups: Record<string, CountdownEvent[]> = { today: [], tomorrow: [], week: [], upcoming: [], past: [] };

    for (const evt of sorted) {
      const time = getTimeLeft(evt.date);
      const section = getSection(time.days, time.passed);
      groups[section].push(evt);
    }
    return groups;
  }, [events]);

  const handleAdd = async () => {
    if (!newName || !newDate) return;
    const updated = await StorageService.addEvent(newName, newDate, newEmail || undefined, newCategory, newEmoji || undefined);
    setEvents(Array.isArray(updated) ? updated : []);
    if (newEmail) {
      alert(locale === 'de'
        ? `Erinnerung geplant! Eine E-Mail wird an ${newEmail} gesendet.`
        : `Reminder scheduled! An email will be sent to ${newEmail} closer to the date.`);
    }
    setNewName('');
    setNewDate('');
    setNewEmail('');
    setNewCategory('custom');
    setNewEmoji('');
    setShowAdd(false);
  };

  const handleQuickAdd = (tpl: QuickTemplate) => {
    setNewName(tpl.name[locale as 'en' | 'de'] || tpl.name.en);
    setNewCategory(tpl.category);
    setNewEmoji(tpl.emoji);
    setShowTemplates(false);
    setShowAdd(true);
  };

  const handleDelete = async (id: string) => {
    if (confirm(locale === 'de' ? 'Event entfernen?' : 'Remove this event?')) {
      const updated = await StorageService.removeEvent(id);
      setEvents(Array.isArray(updated) ? updated : []);
    }
  };

  const renderSection = (key: string, label: string, icon: React.ReactNode, items: CountdownEvent[]) => {
    if (items.length === 0) return null;
    return (
      <div key={key}>
        <SectionHeader label={label} icon={icon} count={items.length} />
        <PaginatedItems items={items} pageSize={5} label={label}>
          {page => <div className="grid gap-1.5">
            {page.map(evt => <EventCard key={evt.id} event={evt} onDelete={handleDelete} t={t} />)}
          </div>}
        </PaginatedItems>
      </div>
    );
  };

  return (
    <div className="event-page">
      <div className="adventure-page-heading event-heading">
        <h1 className="adventure-page-title">{t('countdown.title')}</h1>
        {!showAdd && (
          <div className="event-heading-actions">
            <button type="button" className="adventure-button" aria-expanded={showTemplates} onClick={() => setShowTemplates(value => !value)}>
              {locale === 'de' ? 'Vorlagen' : 'Templates'}
            </button>
            <button type="button" className="adventure-button event-add" onClick={() => { setShowTemplates(false); setShowAdd(true); }}>
              <Plus size={16} aria-hidden="true" /> {t('countdown.addButton')}
            </button>
          </div>
        )}
      </div>
      {!showAdd && showTemplates && <QuickAdd locale={locale} label={t('countdown.quickAdd')} onSelect={handleQuickAdd} />}

      {/* Add Event Form */}
      {showAdd && (
        <div className="dashboard-panel">
          <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
            <Sparkles size={18} className="text-indigo-400" />
            {t('countdown.addTitle')}
          </h3>
          <div className="space-y-3">
            {/* Name */}
            <input
              value={newName}
              onChange={e => setNewName(e.target.value)}
              placeholder={t('countdown.eventNamePlaceholder')}
              title="Event Name"
              className="w-full bg-slate-900/80 border border-slate-600 rounded-xl p-3 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30 transition-all text-white"
            />

            {/* Date */}
            <input
              type="date"
              value={newDate}
              onChange={e => setNewDate(e.target.value)}
              title="Event Date"
              min={new Date().toISOString().split('T')[0]}
              className="w-full bg-slate-900/80 border border-slate-600 rounded-xl p-3 text-white outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30 transition-all"
            />

            {/* Category selector */}
            <div>
              <label className="text-xs text-slate-500 font-bold uppercase tracking-wider mb-2 block">
                {t('countdown.categoryLabel')}
              </label>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(CATEGORY_CONFIG) as EventCategory[]).map((cat) => {
                  const cfg = CATEGORY_CONFIG[cat];
                  const selected = newCategory === cat;
                  return (
                    <button
                      key={cat}
                      onClick={() => { setNewCategory(cat); setNewEmoji(cfg.emoji); }}
                      className="adventure-button event-category" aria-pressed={selected}
                    >
                      <cfg.icon size={16} aria-hidden="true" />
                      <span className="capitalize">{cat}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Email */}
            <div className="relative">
              <Mail className="absolute left-3 top-3 text-slate-500" size={16} />
              <input
                type="email"
                value={newEmail}
                onChange={e => setNewEmail(e.target.value)}
                placeholder={t('countdown.notifyPlaceholder')}
                title="Notification Email"
                className="w-full bg-slate-900/80 border border-slate-600 rounded-xl p-3 pl-10 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30 transition-all text-white"
              />
            </div>

            {/* Buttons */}
            <div className="flex gap-2 pt-2">
              <button
                onClick={handleAdd}
                title="Save Event"
                className="flex-1 bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-500 hover:to-emerald-500 py-2.5 rounded-xl font-bold text-sm transition-all hover:scale-[1.02] shadow-lg"
              >
                {t('countdown.saveButton')}
              </button>
              <button
                onClick={() => setShowAdd(false)}
                title="Cancel"
                className="flex-1 bg-slate-700 hover:bg-slate-600 py-2.5 rounded-xl font-bold text-sm transition-colors"
              >
                {t('countdown.cancelButton')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Empty State */}
      {events.length === 0 && !showAdd && (
        <p className="adventure-empty">{t('countdown.noEvents')}</p>
      )}

      {/* Event Sections */}
      {events.length > 0 && (
        <div className="space-y-1">
          {renderSection('today', t('countdown.todayLabel'), <Star size={14} className="text-amber-400" />, grouped.today)}
          {renderSection('tomorrow', t('countdown.tomorrow'), <Clock size={14} className="text-orange-400" />, grouped.tomorrow)}
          {renderSection('week', t('countdown.thisWeek'), <Calendar size={14} className="text-blue-400" />, grouped.week)}
          {renderSection('upcoming', t('countdown.upcoming'), <Rocket size={14} className="text-indigo-400" />, grouped.upcoming)}

          {/* Past events collapsible */}
          {grouped.past.length > 0 && (
            <div>
              <button
                onClick={() => setShowPast(!showPast)}
                aria-expanded={showPast}
                className="flex items-center gap-2 mt-6 mb-3 w-full text-left group"
              >
                <span className="text-slate-600"><Calendar size={14} /></span>
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">{t('countdown.past')}</span>
                <span className="text-[10px] text-slate-600 bg-slate-800 px-2 py-0.5 rounded-full">{grouped.past.length}</span>
                <div className="flex-1 h-px bg-slate-800" />
                {showPast ? <ChevronUp size={14} className="text-slate-600" /> : <ChevronDown size={14} className="text-slate-600" />}
              </button>
              {showPast && (
                <PaginatedItems items={grouped.past} pageSize={5} label={t('countdown.past')}>
                  {page => <div className="grid gap-1.5">
                    {page.map(evt => <EventCard key={evt.id} event={evt} onDelete={handleDelete} t={t} />)}
                  </div>}
                </PaginatedItems>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default CountdownPage;
