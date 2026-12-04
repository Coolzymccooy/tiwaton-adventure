// Explorer kit: things children buy with coins and show on their explorer.
// Some items also need a level, so there is always a next goal to work toward.

export type ExplorerSlot = 'hat' | 'gear' | 'companion' | 'camp';

export interface ExplorerItem {
  id: string;
  slot: ExplorerSlot;
  name: { en: string; de: string };
  icon: string;
  price: number;
  minLevel?: number;
  /** Camp colours (background) use this instead of an icon on the explorer. */
  camp?: { from: string; to: string };
}

export const SLOT_LABELS: Record<ExplorerSlot, { en: string; de: string }> = {
  hat: { en: 'Hats', de: 'Hüte' },
  gear: { en: 'Gear', de: 'Ausrüstung' },
  companion: { en: 'Companions', de: 'Begleiter' },
  camp: { en: 'Camps', de: 'Lager' },
};

export const STARTER_KIT: Record<ExplorerSlot, string> = {
  hat: 'hat-cap',
  gear: 'gear-backpack',
  companion: '',
  camp: 'camp-canyon',
};

export const EXPLORER_ITEMS: ExplorerItem[] = [
  // Hats
  { id: 'hat-cap', slot: 'hat', name: { en: 'Canvas cap', de: 'Stoffmütze' }, icon: '🧢', price: 0 },
  { id: 'hat-helmet', slot: 'hat', name: { en: 'Expedition helmet', de: 'Expeditionshelm' }, icon: '⛑️', price: 150 },
  { id: 'hat-top', slot: 'hat', name: { en: 'Fancy top hat', de: 'Zylinder' }, icon: '🎩', price: 250 },
  { id: 'hat-scholar', slot: 'hat', name: { en: 'Scholar cap', de: 'Gelehrtenhut' }, icon: '🎓', price: 400, minLevel: 4 },
  { id: 'hat-crown', slot: 'hat', name: { en: 'Explorer crown', de: 'Entdeckerkrone' }, icon: '👑', price: 900, minLevel: 7 },

  // Gear
  { id: 'gear-backpack', slot: 'gear', name: { en: 'Backpack', de: 'Rucksack' }, icon: '🎒', price: 0 },
  { id: 'gear-lantern', slot: 'gear', name: { en: 'Lantern', de: 'Laterne' }, icon: '🏮', price: 100 },
  { id: 'gear-telescope', slot: 'gear', name: { en: 'Telescope', de: 'Fernrohr' }, icon: '🔭', price: 180 },
  { id: 'gear-map', slot: 'gear', name: { en: 'Treasure map', de: 'Schatzkarte' }, icon: '🗺️', price: 220 },
  { id: 'gear-compass', slot: 'gear', name: { en: 'Golden compass', de: 'Goldener Kompass' }, icon: '🧭', price: 350, minLevel: 3 },
  { id: 'gear-scroll', slot: 'gear', name: { en: 'Ancient scroll', de: 'Alte Schriftrolle' }, icon: '📜', price: 500, minLevel: 5 },

  // Companions
  { id: 'pet-tortoise', slot: 'companion', name: { en: 'Tortoise', de: 'Schildkröte' }, icon: '🐢', price: 200 },
  { id: 'pet-puppy', slot: 'companion', name: { en: 'Puppy', de: 'Welpe' }, icon: '🐕', price: 300 },
  { id: 'pet-parrot', slot: 'companion', name: { en: 'Parrot', de: 'Papagei' }, icon: '🦜', price: 350 },
  { id: 'pet-fox', slot: 'companion', name: { en: 'Fox', de: 'Fuchs' }, icon: '🦊', price: 450, minLevel: 3 },
  { id: 'pet-owl', slot: 'companion', name: { en: 'Wise owl', de: 'Weise Eule' }, icon: '🦉', price: 600, minLevel: 5 },
  { id: 'pet-lion', slot: 'companion', name: { en: 'Lion cub', de: 'Löwenjunges' }, icon: '🦁', price: 1000, minLevel: 8 },
  { id: 'pet-dragon', slot: 'companion', name: { en: 'Friendly dragon', de: 'Freundlicher Drache' }, icon: '🐉', price: 1500, minLevel: 10 },

  // Camps (background behind the explorer)
  { id: 'camp-canyon', slot: 'camp', name: { en: 'Canyon', de: 'Schlucht' }, icon: '🏜️', price: 0, camp: { from: '#e9b58a', to: '#c46d48' } },
  { id: 'camp-forest', slot: 'camp', name: { en: 'Forest', de: 'Wald' }, icon: '🌲', price: 150, camp: { from: '#b9cfa2', to: '#4f7247' } },
  { id: 'camp-river', slot: 'camp', name: { en: 'River', de: 'Fluss' }, icon: '🏞️', price: 200, camp: { from: '#c9dfd6', to: '#4d8077' } },
  { id: 'camp-sunset', slot: 'camp', name: { en: 'Sunset', de: 'Sonnenuntergang' }, icon: '🌅', price: 300, camp: { from: '#f5ce7d', to: '#b8532f' } },
  { id: 'camp-stars', slot: 'camp', name: { en: 'Starry night', de: 'Sternennacht' }, icon: '🌌', price: 500, minLevel: 4, camp: { from: '#5a4a6b', to: '#251a16' } },
];

export const itemById = (id?: string) => EXPLORER_ITEMS.find(item => item.id === id);
