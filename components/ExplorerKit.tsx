import React, { useMemo, useState } from 'react';
import { Check, Coins, Lock, X } from 'lucide-react';
import type { GameStat } from '../types';
import { EXPLORER_ITEMS, SLOT_LABELS, itemById, type ExplorerSlot } from '../data/explorer-items';
import { buyItem, equipItem, getExplorer, levelForXp } from '../services/progress';
import { useI18n } from '../i18n/I18nProvider';
import { StorageService } from '../services/storage';

/** The child's explorer: avatar on their camp colours, with hat, gear and companion. */
export const ExplorerAvatar: React.FC<{ avatar: string; stats: GameStat; size?: 'small' | 'large' }> = ({ avatar, stats, size = 'small' }) => {
  const { equipped } = getExplorer(stats);
  const camp = itemById(equipped.camp)?.camp;
  const hat = itemById(equipped.hat);
  const gear = itemById(equipped.gear);
  const companion = itemById(equipped.companion);
  return (
    <div className="explorer-avatar" data-size={size} aria-hidden="true"
      style={camp ? { background: `linear-gradient(160deg, ${camp.from}, ${camp.to})` } : undefined}>
      {hat && <span className="explorer-avatar-hat">{hat.icon}</span>}
      <span className="explorer-avatar-face">{avatar}</span>
      {gear && <span className="explorer-avatar-gear">{gear.icon}</span>}
      {companion && <span className="explorer-avatar-pet">{companion.icon}</span>}
    </div>
  );
};

const SLOTS: ExplorerSlot[] = ['hat', 'gear', 'companion', 'camp'];

/** The coin shop, opened from the hub. */
const ExplorerKit: React.FC<{ avatar: string; stats: GameStat; onChange: (stats: GameStat) => void; onClose: () => void }> = ({ avatar, stats, onChange, onClose }) => {
  const { locale } = useI18n();
  const de = locale === 'de';
  const [slot, setSlot] = useState<ExplorerSlot>('hat');
  const [message, setMessage] = useState('');
  const { owned, equipped } = useMemo(() => getExplorer(stats), [stats]);
  const level = levelForXp(stats.xp);

  const refresh = () => onChange(StorageService.getGameStats());

  const handleItem = (id: string) => {
    const item = itemById(id);
    if (!item) return;
    const name = item.name[de ? 'de' : 'en'];
    if (owned.has(id)) {
      // Tapping the companion you already have out sends it back to camp.
      const removing = equipped[item.slot] === id && item.slot === 'companion';
      equipItem(item.slot, removing ? '' : id);
      setMessage(removing ? (de ? `${name} ruht sich aus` : `${name} is resting at camp`) : (de ? `${name} angelegt` : `${name} equipped`));
    } else {
      const result = buyItem(item);
      if (result === 'bought') setMessage(de ? `${name} gekauft!` : `You got the ${name}!`);
      else if (result === 'level') setMessage(de ? `Erreiche Level ${item.minLevel}, um das freizuschalten.` : `Reach level ${item.minLevel} to unlock this.`);
      else if (result === 'coins') setMessage(de ? `Noch ${item.price - stats.coins} Münzen. Spiel weiter!` : `${item.price - stats.coins} more coins needed. Keep exploring!`);
    }
    refresh();
  };

  return (
    <dialog className="hub-panel explorer-kit" aria-labelledby="explorer-kit-title" onClose={onClose}
      ref={dialog => { if (dialog && !dialog.open) dialog.showModal(); }}>
      <div className="hub-panel-heading">
        <h2 id="explorer-kit-title">{de ? 'Entdecker-Ausrüstung' : 'Explorer kit'}</h2>
        <span className="explorer-coins"><Coins size={16} aria-hidden="true" /> {stats.coins.toLocaleString()}</span>
        <button type="button" className="adventure-icon" aria-label={de ? 'Schließen' : 'Close'} onClick={onClose}><X size={20} aria-hidden="true" /></button>
      </div>

      <div className="explorer-kit-preview">
        <ExplorerAvatar avatar={avatar} stats={stats} size="large" />
      </div>

      <div className="explorer-kit-tabs" role="tablist" aria-label={de ? 'Kategorien' : 'Categories'}>
        {SLOTS.map(s => (
          <button key={s} type="button" role="tab" aria-selected={slot === s} className="adventure-button" onClick={() => setSlot(s)}>
            {SLOT_LABELS[s][de ? 'de' : 'en']}
          </button>
        ))}
      </div>

      <ul className="explorer-kit-grid" role="tabpanel">
        {EXPLORER_ITEMS.filter(item => item.slot === slot).map(item => {
          const isOwned = owned.has(item.id);
          const isEquipped = equipped[item.slot] === item.id;
          const locked = !isOwned && (item.minLevel || 0) > level;
          const name = item.name[de ? 'de' : 'en'];
          return (
            <li key={item.id}>
              <button type="button" className="explorer-item" data-equipped={isEquipped || undefined} data-locked={locked || undefined}
                onClick={() => handleItem(item.id)}
                aria-label={`${name}. ${isEquipped ? (de ? 'Angelegt' : 'Equipped') : isOwned ? (de ? 'Anlegen' : 'Equip') : locked ? `Level ${item.minLevel}` : `${item.price} ${de ? 'Münzen' : 'coins'}`}`}>
                <span className="explorer-item-icon" aria-hidden="true"
                  style={item.camp ? { background: `linear-gradient(160deg, ${item.camp.from}, ${item.camp.to})` } : undefined}>{item.icon}</span>
                <span className="explorer-item-name">{name}</span>
                <small>
                  {isEquipped ? <><Check size={14} aria-hidden="true" /> {de ? 'An' : 'On'}</>
                    : isOwned ? (de ? 'Anlegen' : 'Equip')
                      : locked ? <><Lock size={13} aria-hidden="true" /> Lv {item.minLevel}</>
                        : <><Coins size={13} aria-hidden="true" /> {item.price}</>}
                </small>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="explorer-kit-message" role="status" aria-live="polite">{message}</p>
    </dialog>
  );
};

export default ExplorerKit;
