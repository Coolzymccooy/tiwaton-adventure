import { doc, getDoc, setDoc, updateDoc, collection, getDocs, onSnapshot, increment, arrayUnion, deleteField } from 'firebase/firestore';
import { signInWithCustomToken } from 'firebase/auth';
import { hashPin, verifyPin } from './pin-hash';
import { apiUrl } from './api';
import { db, auth } from './firebase';
import type { Story, Drawing, GameStat, PlanetProgress, MathPlanet, CountdownEvent, FamilyProfile, EnglishProgress, DailyLearningPath } from '../types';

const STORAGE_KEYS = {
  TENANT: 'tiwaton_tenant_id',
  PROFILE: 'tiwaton_profile_id',
  PROFILES: 'tiwaton_profiles_cache',
  LAST_VIEW: 'tiwaton_last_view',
  ENGLISH_PROGRESS: 'tiwaton_english_progress_cache',
  DAILY_PATH: 'tiwaton_daily_learning_path_cache',
  LEARNING_STREAK: 'tiwaton_learning_streak_cache'
};

const safeStorage = {
  getItem: (k: string) => { try { return localStorage.getItem(k); } catch (_e) { return null; } },
  setItem: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch (_e) { } },
  removeItem: (k: string) => { try { localStorage.removeItem(k); } catch (_e) { } }
};

let currentTenantId: string | null = safeStorage.getItem(STORAGE_KEYS.TENANT);
let currentProfileId: string | null = safeStorage.getItem(STORAGE_KEYS.PROFILE);
let cachedProfiles: FamilyProfile[] = JSON.parse(safeStorage.getItem(STORAGE_KEYS.PROFILES) || '[]');

type ChildIndexRecord = {
  tenantId: string;
  childId: string;
  /** Legacy plain-text PIN. Removed by the server on first sign-in and by the migration script. */
  password?: string;
  passwordHash?: string;
  profile?: FamilyProfile;
};

/**
 * Write a child's sign-in record(s) to children_index with a hashed PIN.
 * `password: deleteField()` removes any old plain-text PIN on the same document.
 */
async function writeChildIndex(tenantId: string, profile: FamilyProfile, pin: string) {
  const record = {
    tenantId,
    childId: profile.id,
    passwordHash: await hashPin(pin || '123'),
    password: deleteField(),
    // Firestore rejects undefined values (e.g. a child with no schoolId), so drop them.
    profile: JSON.parse(JSON.stringify(buildIndexProfile(profile))),
  };
  const keys = [normalizeChildIndexKey(profile.name)];
  if (profile.classId) keys.push(`${normalizeChildIndexKey(profile.name)}_${profile.classId.toLowerCase()}`);
  await Promise.all(keys.map(key => setDoc(doc(db, `children_index/${key}`), record, { merge: true })));
}

const buildIndexProfile = (profile: FamilyProfile): FamilyProfile => ({
  id: profile.id,
  name: profile.name,
  role: profile.role,
  schoolId: profile.schoolId,
  classId: profile.classId ?? null,
  avatar: profile.avatar,
  mode: profile.mode,
  age: profile.age,
  tenantId: profile.tenantId,
  guardianUids: profile.guardianUids ?? [],
  active: profile.active ?? true
});


const normalizeChildIndexKey = (name: string) =>
  name.trim().toLowerCase().replace(/\s+/g, ' ');

const buildFallbackChildProfile = (name: string, data: ChildIndexRecord): FamilyProfile => ({
  id: data.childId,
  name: name.trim(),
  role: 'STUDENT',
  avatar: '🧒',
  mode: 'KIDS',
  age: 8,
  tenantId: data.tenantId,
  guardianUids: [],
  active: true
});

const getLocalEnglishProgress = (childId: string): EnglishProgress[] => {
  try {
    const all = JSON.parse(safeStorage.getItem(STORAGE_KEYS.ENGLISH_PROGRESS) || '{}');
    return Array.isArray(all[childId]) ? all[childId] : [];
  } catch {
    return [];
  }
};

const setLocalEnglishProgress = (childId: string, entries: EnglishProgress[]) => {
  try {
    const all = JSON.parse(safeStorage.getItem(STORAGE_KEYS.ENGLISH_PROGRESS) || '{}');
    all[childId] = entries.slice(0, 100);
    safeStorage.setItem(STORAGE_KEYS.ENGLISH_PROGRESS, JSON.stringify(all));
  } catch {
    // Ignore local cache write limits; Firestore write can still succeed.
  }
};

// Local calendar day, so "today" flips at the child's midnight rather than UTC's.
const localKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const getTodayKey = () => localKey(new Date());

const getLocalDailyPaths = (): Record<string, DailyLearningPath> => {
  try {
    return JSON.parse(safeStorage.getItem(STORAGE_KEYS.DAILY_PATH) || '{}');
  } catch {
    return {};
  }
};

const setLocalDailyPaths = (paths: Record<string, DailyLearningPath>) => {
  try {
    safeStorage.setItem(STORAGE_KEYS.DAILY_PATH, JSON.stringify(paths));
  } catch {
    // Ignore cache quota/storage restrictions; the path can be rebuilt on next load.
  }
};

const getDailyPathCacheKey = (childId: string, date = getTodayKey()) => `${childId}:${date}`;

const getLocalLearningStreaks = (): Record<string, { lastCompletedDate: string; count: number }> => {
  try {
    return JSON.parse(safeStorage.getItem(STORAGE_KEYS.LEARNING_STREAK) || '{}');
  } catch {
    return {};
  }
};

const setLocalLearningStreaks = (streaks: Record<string, { lastCompletedDate: string; count: number }>) => {
  try {
    safeStorage.setItem(STORAGE_KEYS.LEARNING_STREAK, JSON.stringify(streaks));
  } catch {
    // Ignore local cache quota/storage restrictions.
  }
};

const getPreviousDateKey = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return localKey(d);
};

// Strip sensitive fields before writing to localStorage
function stripSensitiveForStorage(profiles: FamilyProfile[]): object[] {
  return profiles.map(p => {
    const { pin, password, recoveryKey, ...safe } = p as any;
    return safe;
  });
}

// ─── Stats sync helpers ───
export interface StatsDelta { xp?: number; coins?: number; badges?: string[] }
type Ledger = { xp: number; coins: number; badges: string[] };

const ledgerKey = (profileId: string) => `tiwaton_pending_stats_${profileId}`;
const hasLedger = (profileId: string) => safeStorage.getItem(ledgerKey(profileId)) !== null;
const getPending = (profileId: string): Ledger => {
  try {
    const parsed = JSON.parse(safeStorage.getItem(ledgerKey(profileId)) || 'null');
    return { xp: parsed?.xp || 0, coins: parsed?.coins || 0, badges: parsed?.badges || [] };
  } catch { return { xp: 0, coins: 0, badges: [] }; }
};
const setPending = (profileId: string, ledger: Ledger) =>
  safeStorage.setItem(ledgerKey(profileId), JSON.stringify(ledger));
const addPending = (profileId: string, delta: StatsDelta) => {
  const ledger = getPending(profileId);
  setPending(profileId, {
    xp: ledger.xp + (delta.xp || 0),
    coins: ledger.coins + (delta.coins || 0),
    badges: [...new Set([...ledger.badges, ...(delta.badges || [])])],
  });
};
const subtractPending = (profileId: string, sent: Ledger) => {
  const ledger = getPending(profileId);
  setPending(profileId, {
    xp: ledger.xp - sent.xp,
    coins: ledger.coins - sent.coins,
    badges: ledger.badges.filter(b => !sent.badges.includes(b)),
  });
};

const statsDocRef = (tenantId: string, profile: FamilyProfile) =>
  doc(db, `tenants/${tenantId}/${profile.role !== 'STUDENT' ? 'members' : 'children'}/${profile.id}`);

const maxBy = <T,>(a: T[] = [], b: T[] = [], key: (item: T) => string, pick: (x: T, y: T) => T) => {
  const map = new Map<string, T>();
  for (const item of a) map.set(key(item), item);
  for (const item of b) {
    const existing = map.get(key(item));
    map.set(key(item), existing ? pick(existing, item) : item);
  }
  return [...map.values()];
};

/** Combine this device's progress with the cloud's: currency from the cloud plus unsent deltas, progress = furthest of the two. */
function mergeStats(local: GameStat, remote: GameStat, pending: Ledger): GameStat {
  const xp = (remote.xp || 0) + pending.xp;
  return {
    ...local,
    ...remote,
    xp,
    coins: (remote.coins || 0) + pending.coins,
    badges: [...new Set([...(remote.badges || []), ...pending.badges])],
    level: Math.max(remote.level || 1, local.level || 1),
    mathLevel: Math.max(remote.mathLevel || 1, local.mathLevel || 1),
    wordQuestProgress: {
      unlocked: true,
      level: Math.max(remote.wordQuestProgress?.level || 1, local.wordQuestProgress?.level || 1),
    },
    quizProgress: maxBy(local.quizProgress, remote.quizProgress, q => q.category, (x, y) => ({
      ...x, ...y,
      level: Math.max(x.level || 1, y.level || 1),
      unlocked: x.unlocked || y.unlocked,
      bibleWorldLevel: Math.max(x.bibleWorldLevel || 0, y.bibleWorldLevel || 0),
    })),
    mathPlanetProgress: maxBy(local.mathPlanetProgress, remote.mathPlanetProgress, p => p.planet, (x, y) => ({
      ...x, ...y,
      unlocked: x.unlocked || y.unlocked,
      stars: Math.max(x.stars || 0, y.stars || 0),
      highScore: Math.max(x.highScore || 0, y.highScore || 0),
      level: Math.max(x.level || 1, y.level || 1),
    })),
    explorer: {
      owned: [...new Set([...(remote.explorer?.owned || []), ...(local.explorer?.owned || [])])],
      equipped: { ...(remote.explorer?.equipped || {}), ...(local.explorer?.equipped || {}) },
    },
    journey: mergeJourney(local.journey, remote.journey),
    speed: mergeSpeed(local.speed, remote.speed),
  };
}

/** Speed Trail: keep whichever side has more practice recorded, and the better ghost run. */
function mergeSpeed(a?: GameStat['speed'], b?: GameStat['speed']): GameStat['speed'] {
  if (!a || !b) return a || b;
  const answered = (s: NonNullable<GameStat['speed']>) => Object.values(s.facts || {}).reduce((n, f) => n + f[1] + f[2], 0);
  const base = answered(a) >= answered(b) ? a : b;
  const best = (a.best?.score || 0) >= (b.best?.score || 0) ? a.best : b.best;
  return { ...base, best };
}

function mergeJourney(a?: GameStat['journey'], b?: GameStat['journey']): GameStat['journey'] {
  if (!a && !b) return undefined;
  const x = a || {}, y = b || {};
  const latestStreak = (x.streak?.lastDate || '') >= (y.streak?.lastDate || '') ? x.streak : y.streak;
  return {
    mountainStage: Math.max(x.mountainStage || 1, y.mountainStage || 1),
    mountainCompleted: Boolean(x.mountainCompleted || y.mountainCompleted),
    summitHighScore: Math.max(x.summitHighScore || 0, y.summitHighScore || 0),
    streak: latestStreak,
    quests: (x.quests?.date || '') >= (y.quests?.date || '')
      ? { date: x.quests?.date || '', done: [...new Set([...(x.quests?.done || []), ...(x.quests?.date === y.quests?.date ? y.quests?.done || [] : [])])] }
      : y.quests,
  };
}

const flushOnce = async () => {
  const tenantId = getTenantId();
  const profile = StorageService.getCurrentProfile();
  if (!tenantId || !profile) return;
  const pending = getPending(profile.id);
  if (!pending.xp && !pending.coins && pending.badges.length === 0) return;

  const updates: Record<string, unknown> = {};
  if (pending.xp) updates['gameStats.xp'] = increment(pending.xp);
  if (pending.coins) updates['gameStats.coins'] = increment(pending.coins);
  if (pending.badges.length) updates['gameStats.badges'] = arrayUnion(...pending.badges);
  try {
    await updateDoc(statsDocRef(tenantId, profile), updates);
    subtractPending(profile.id, pending);
  } catch {
    // Not signed in on this device, offline, or no permission: keep it for later.
  }
};

let flushInFlight: Promise<void> | null = null;
let flushRequested = false;
let warnedSaveFailure = false;

// Helper to ensure auth/tenant context
const getTenantId = () => {
  if (currentTenantId) return currentTenantId;
  return null;
};

export const StorageService = {
  // Initialization & Auth linking
  setTenantContext: (tenantId: string) => {
    currentTenantId = tenantId;
    safeStorage.setItem(STORAGE_KEYS.TENANT, tenantId);
  },

  setCurrentProfile: (id: string) => {
    currentProfileId = id;
    if (id) safeStorage.setItem(STORAGE_KEYS.PROFILE, id);
    else safeStorage.removeItem(STORAGE_KEYS.PROFILE);
  },

  getCurrentProfile: (): FamilyProfile | null => {
    return cachedProfiles.find(p => p.id === currentProfileId) || null;
  },

  setCachedProfiles: (profiles: FamilyProfile[]) => {
    cachedProfiles = profiles;
    // Only store non-sensitive fields in localStorage — PINs/passwords stay in memory only
    safeStorage.setItem(STORAGE_KEYS.PROFILES, JSON.stringify(stripSensitiveForStorage(profiles)));
  },

  getProfiles: (): FamilyProfile[] => {
    return cachedProfiles;
  },

  hasProfiles: (): boolean => {
    return cachedProfiles.length > 0;
  },

  clearSession: () => {
    currentTenantId = null;
    currentProfileId = null;
    cachedProfiles = [];
    safeStorage.removeItem(STORAGE_KEYS.TENANT);
    safeStorage.removeItem(STORAGE_KEYS.PROFILE);
    safeStorage.removeItem(STORAGE_KEYS.PROFILES);
    safeStorage.removeItem(STORAGE_KEYS.LAST_VIEW);
  },

  syncFromFirestore: async (uid: string) => {
    try {
      StorageService.setTenantContext(uid);
      const membersSnap = await getDocs(collection(db, `tenants/${uid}/members`));
      const childrenSnap = await getDocs(collection(db, `tenants/${uid}/children`));

      const loadedProfiles: FamilyProfile[] = [
        ...membersSnap.docs.map(d => d.data() as FamilyProfile),
        ...childrenSnap.docs.map(d => d.data() as FamilyProfile)
      ];

      // Keep every child's sign-in record current (hashed PIN, no plain text).
      // Only once per child per device (PIN hashing is deliberately slow).
      childrenSnap.docs.forEach(d => {
        const childData = d.data() as FamilyProfile;
        const marker = `tiwaton_index_v2_${childData.id}_${normalizeChildIndexKey(childData.name)}_${childData.classId || ''}`;
        if (safeStorage.getItem(marker)) return;
        writeChildIndex(uid, childData, childData.password || '123')
          .then(() => safeStorage.setItem(marker, '1'))
          .catch(e => console.warn("Could not index child", childData.name, e));
      });

      StorageService.setCachedProfiles(loadedProfiles);
      return loadedProfiles;
    } catch (err) {
      console.error("Sync storage err", err);
      return [];
    }
  },

  updateProfile: async (updated: FamilyProfile) => {
    const tenantId = getTenantId();
    if (!tenantId) return;

    const isMember = updated.role !== 'STUDENT';
    const collectionName = isMember ? 'members' : 'children';

    const docRef = doc(db, `tenants/${tenantId}/${collectionName}/${updated.id}`);
    await setDoc(docRef, updated, { merge: true });

    // Keep children_index in sync when student password or name changes
    if (updated.role === 'STUDENT' && updated.name) {
      try {
        await writeChildIndex(tenantId, updated, updated.password || '123');
      } catch (e) {
        console.warn('Could not sync children_index on update', e);
      }
    }

    const index = cachedProfiles.findIndex(p => p.id === updated.id);
    if (index !== -1) {
      cachedProfiles[index] = updated;
      StorageService.setCachedProfiles([...cachedProfiles]);
    }
  },

  createParentProfile: async (uid: string, name: string, email: string, pin: string) => {
    const parent: FamilyProfile = {
      id: uid, // Use Firebase Auth UID
      name: name,
      role: 'PARENT',
      avatar: '🛡️',
      mode: 'PARENT',
      age: 99,
      email,
      pin,
      recoveryKey: Math.random().toString(36).substring(2, 10).toUpperCase() + '-' + Math.random().toString(36).substring(2, 6).toUpperCase(),
      active: true,
    };

    StorageService.setTenantContext(uid);
    const docRef = doc(db, `tenants/${uid}/members/${uid}`);
    await setDoc(docRef, parent);

    cachedProfiles.unshift(parent);
    StorageService.setCachedProfiles([...cachedProfiles]);
    return parent;
  },

  createTeacherProfile: async (uid: string, name: string, email: string, pin: string) => {
    const schoolId = 'SCH-' + Math.random().toString(36).substring(2, 8).toUpperCase();
    const classId = 'CLS-' + Math.random().toString(36).substring(2, 8).toUpperCase();

    const teacher: FamilyProfile = {
      id: uid, // Use Firebase Auth UID
      name: name,
      role: 'TEACHER',
      schoolId,
      classId,
      avatar: '👨‍🏫',
      mode: 'TEACHER',
      age: 99,
      email,
      pin,
      recoveryKey: Math.random().toString(36).substring(2, 10).toUpperCase() + '-' + Math.random().toString(36).substring(2, 6).toUpperCase(),
      active: true,
    };

    StorageService.setTenantContext(uid);
    const docRef = doc(db, `tenants/${uid}/members/${uid}`);
    await setDoc(docRef, teacher);

    cachedProfiles.unshift(teacher);
    StorageService.setCachedProfiles([...cachedProfiles]);
    return teacher;
  },

  createChildProfile: async (name: string, age: number, password?: string, classId?: string, schoolId?: string) => {
    const tenantId = getTenantId();
    if (!tenantId) throw new Error("No tenant context");

    const childId = 'child-' + Date.now().toString();
    const newProfile: FamilyProfile = {
      id: childId,
      name: name,
      role: 'STUDENT',
      schoolId: schoolId || currentTenantId || '',
      classId: classId || null,
      age: age,
      mode: age >= 9 ? 'STUDIO' : 'KIDS',
      avatar: ['🦁', '🦄', '🚀', '🦖', '🐼', '🐨', '🐵', '🦊'][Math.floor(Math.random() * 8)],
      password: password || '123',
      tenantId: tenantId,
      guardianUids: [],
      active: true
    };

    const docRef = doc(db, `tenants/${tenantId}/children/${childId}`);
    await setDoc(docRef, newProfile);

    // Save the sign-in record (hashed PIN) so the child can sign in on any device
    try {
      await writeChildIndex(tenantId, newProfile, password || '123');
    } catch (e) {
      console.warn("Could not save to children_index", e);
    }

    cachedProfiles.push(newProfile);
    StorageService.setCachedProfiles([...cachedProfiles]);
    return newProfile;
  },

  /**
   * Child sign-in with name + PIN, from any device.
   *
   * The server checks the PIN and returns a Firebase custom token, so the child is
   * really signed in: their progress saves to the cloud and follows them. If the
   * server isn't configured yet (503) or can't be reached, falls back to the old
   * check against children_index, which only works while that collection is readable.
   * Throws Error('rate_limited') after too many wrong tries.
   */
  findChildGlobal: async (name: string, pin: string, classCode?: string): Promise<FamilyProfile | null> => {
    let serverAnswered = false;
    try {
      const res = await fetch(apiUrl('/api/auth/child-login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, pin, classCode }),
      });
      if (res.status === 401) return null;
      if (res.status === 429) throw new Error('rate_limited');
      if (res.ok) {
        serverAnswered = true;
        const { token, tenantId, profile } = await res.json() as { token: string; tenantId: string; profile: FamilyProfile };
        await signInWithCustomToken(auth, token);
        StorageService.setTenantContext(tenantId);
        StorageService.setCachedProfiles([profile]);
        StorageService.setCurrentProfile(profile.id);
        return profile;
      }
    } catch (e) {
      if (e instanceof Error && e.message === 'rate_limited') throw e;
      if (serverAnswered) {
        console.error('Child sign-in failed after server check', e);
        return null;
      }
      console.warn('Child sign-in server unavailable; trying the legacy check', e);
    }
    return StorageService.findChildGlobalLegacy(name, pin, classCode);
  },

  /** Old browser-side check. Stops working once children_index is locked down in the rules. */
  findChildGlobalLegacy: async (name: string, pin: string, classCode?: string): Promise<FamilyProfile | null> => {
    try {
      const normalizedName = normalizeChildIndexKey(name);
      let indexSnap;
      if (classCode) {
        indexSnap = await getDoc(doc(db, `children_index/${normalizedName}_${classCode.trim().toLowerCase()}`));
      }
      if (!indexSnap?.exists()) {
        indexSnap = await getDoc(doc(db, `children_index/${normalizedName}`));
      }
      if (!indexSnap.exists()) return null;

      const data = indexSnap.data() as ChildIndexRecord;
      const ok = data.passwordHash
        ? await verifyPin(pin, data.passwordHash)
        : (data.password || '').toLowerCase() === pin.toLowerCase();
      if (!ok) return null;

      const resolvedProfile = data.profile ?? buildFallbackChildProfile(name, data);
      StorageService.setTenantContext(data.tenantId);
      StorageService.setCachedProfiles([resolvedProfile]);
      StorageService.setCurrentProfile(resolvedProfile.id);
      return resolvedProfile;
    } catch (e) {
      console.error("Global child fetch error", e);
      return null;
    }
  },

  /** Restore a signed-in child's session (e.g. after a reload on a new device). */
  restoreChildSession: async (tenantId: string, childId: string): Promise<FamilyProfile | null> => {
    StorageService.setTenantContext(tenantId);
    const cached = cachedProfiles.find(p => p.id === childId);
    if (cached) {
      StorageService.setCurrentProfile(childId);
      return cached;
    }
    try {
      const snap = await getDoc(doc(db, `tenants/${tenantId}/children/${childId}`));
      if (!snap.exists()) return null;
      const { password, pin, recoveryKey, ...profile } = snap.data() as FamilyProfile & { recoveryKey?: string };
      const restored = { ...profile, id: childId } as FamilyProfile;
      StorageService.setCachedProfiles([restored]);
      StorageService.setCurrentProfile(childId);
      return restored;
    } catch (e) {
      console.warn('Could not restore child session', e);
      return null;
    }
  },

  getGameStats: (): GameStat => {
    const profile = StorageService.getCurrentProfile();
    return profile?.gameStats || getDefaultStats();
  },

  /**
   * Save stats locally, then to Firestore.
   *
   * XP, coins and badges only ever change through `delta` (see services/progress.ts).
   * They are sent as increment()/arrayUnion(), so two devices earning at the same time
   * both count. Unsent deltas wait in a local ledger and are retried, so offline play
   * isn't lost. Everything else is written field by field.
   */
  saveGameStats: async (stats: GameStat, delta?: StatsDelta) => {
    const tenantId = getTenantId();
    const profile = StorageService.getCurrentProfile();
    if (!profile) return;

    profile.gameStats = stats;
    StorageService.setCachedProfiles([...cachedProfiles]);
    if (delta) addPending(profile.id, delta);
    if (!tenantId) return;

    const { xp: _xp, coins: _coins, badges: _badges, ...progress } = stats;
    const updates: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(JSON.parse(JSON.stringify(progress)))) {
      updates[`gameStats.${key}`] = value;
    }
    try {
      await updateDoc(statsDocRef(tenantId, profile), updates);
    } catch (error) {
      if (!warnedSaveFailure) console.warn('Progress save to cloud failed; kept on this device', error);
      warnedSaveFailure = true;
    }
    await StorageService.flushPendingStats();
  },

  /** Send any XP/coins/badges earned while offline or before a failed save. */
  flushPendingStats: (): Promise<void> => {
    // One flush at a time. Overlapping flushes would each send the same pending
    // amount, double-counting it in the cloud.
    if (flushInFlight) {
      flushRequested = true;
      return flushInFlight;
    }
    flushInFlight = (async () => {
      do {
        flushRequested = false;
        await flushOnce();
      } while (flushRequested);
    })().finally(() => { flushInFlight = null; });
    return flushInFlight;
  },

  /**
   * Live progress for the current profile. Parent/teacher dashboards and other
   * devices see XP and coins change as the child plays. Returns an unsubscribe.
   */
  subscribeToGameStats: (onChange: (stats: GameStat) => void): (() => void) => {
    const tenantId = getTenantId();
    const profile = StorageService.getCurrentProfile();
    if (!tenantId || !profile) return () => {};

    return onSnapshot(statsDocRef(tenantId, profile), snapshot => {
      const remote = snapshot.data()?.gameStats as GameStat | undefined;
      const current = StorageService.getCurrentProfile();
      if (!remote || !current || current.id !== profile.id) return;

      const local = current.gameStats || getDefaultStats();
      if (!hasLedger(profile.id)) {
        // First run of the synced version: progress that only ever lived on this
        // device (e.g. a child signed in without a Firebase account) becomes pending.
        addPending(profile.id, {
          xp: Math.max(0, (local.xp || 0) - (remote.xp || 0)),
          coins: Math.max(0, (local.coins || 0) - (remote.coins || 0)),
          badges: (local.badges || []).filter(b => !(remote.badges || []).includes(b)),
        });
      }
      const merged = mergeStats(local, remote, getPending(profile.id));
      current.gameStats = merged;
      StorageService.setCachedProfiles([...cachedProfiles]);
      onChange(merged);
      StorageService.flushPendingStats();
    }, error => console.warn('Live progress unavailable', error));
  },

  trackUsage: async (profileId: string, view: string, seconds: number) => {
    // telemetry...
  },

  getFamilyUsage: async () => {
    return {};
  },

  getDrawings: async (): Promise<Drawing[]> => {
    const tenantId = getTenantId();
    if (!tenantId || !currentProfileId) return [];

    const colRef = collection(db, `tenants/${tenantId}/children/${currentProfileId}/drawings`);
    const snapshot = await getDocs(colRef);
    return snapshot.docs.map(doc => doc.data() as Drawing).sort((a, b) => b.timestamp - a.timestamp);
  },

  /** Fetch drawings for ALL children under this tenant (for dashboards) */
  getAllDrawings: async (): Promise<Drawing[]> => {
    const tenantId = getTenantId();
    if (!tenantId) return [];

    const allDrawings: Drawing[] = [];
    const childrenSnap = await getDocs(collection(db, `tenants/${tenantId}/children`));

    for (const childDoc of childrenSnap.docs) {
      try {
        const drawingsSnap = await getDocs(collection(db, `tenants/${tenantId}/children/${childDoc.id}/drawings`));
        for (const drawDoc of drawingsSnap.docs) {
          allDrawings.push(drawDoc.data() as Drawing);
        }
      } catch (_e) { /* skip inaccessible */ }
    }

    return allDrawings.sort((a, b) => b.timestamp - a.timestamp);
  },

  saveDrawing: async (d: Drawing) => {
    const tenantId = getTenantId();
    if (!tenantId || !currentProfileId) return;

    const docRef = doc(db, `tenants/${tenantId}/children/${currentProfileId}/drawings/${d.id}`);
    const payload = { ...d, ownerChildId: currentProfileId, createdByUid: auth.currentUser?.uid || currentProfileId };
    await setDoc(docRef, payload);
  },

  getStories: async (): Promise<Story[]> => {
    const tenantId = getTenantId();
    if (!tenantId || !currentProfileId) return [];

    const colRef = collection(db, `tenants/${tenantId}/children/${currentProfileId}/stories`);
    const snapshot = await getDocs(colRef);
    return snapshot.docs.map(doc => doc.data() as Story);
  },

  addStory: async (s: Story) => {
    const tenantId = getTenantId();
    if (!tenantId || !currentProfileId) return;

    const docRef = doc(db, `tenants/${tenantId}/children/${currentProfileId}/stories/${s.id}`);
    const payload = { ...s, ownerChildId: currentProfileId, createdByUid: auth.currentUser?.uid || currentProfileId };
    await setDoc(docRef, payload);
  },

  deleteStory: async (storyId: string) => {
    const tenantId = getTenantId();
    if (!tenantId || !currentProfileId) return;
    const { deleteDoc } = await import('firebase/firestore');
    const docRef = doc(db, `tenants/${tenantId}/children/${currentProfileId}/stories/${storyId}`);
    await deleteDoc(docRef);
  },

  saveEnglishProgress: async (entry: Omit<EnglishProgress, 'id' | 'childId' | 'childName' | 'createdAt'> & Partial<Pick<EnglishProgress, 'id' | 'childId' | 'childName' | 'createdAt'>>) => {
    const tenantId = getTenantId();
    const profile = StorageService.getCurrentProfile();
    const childId = entry.childId || currentProfileId;
    if (!childId) return;

    const payload: EnglishProgress = {
      id: entry.id || `english-${Date.now()}`,
      childId,
      childName: entry.childName || profile?.name || 'Student',
      mode: entry.mode,
      score: entry.score,
      attempts: entry.attempts,
      accuracy: entry.accuracy,
      wordsPracticed: entry.wordsPracticed || [],
      summary: entry.summary,
      xpEarned: entry.xpEarned,
      coinsEarned: entry.coinsEarned,
      createdAt: entry.createdAt || Date.now()
    };

    const localEntries = [payload, ...getLocalEnglishProgress(childId).filter(item => item.id !== payload.id)]
      .sort((a, b) => b.createdAt - a.createdAt);
    setLocalEnglishProgress(childId, localEntries);

    if (!tenantId) return;

    const docRef = doc(db, `tenants/${tenantId}/children/${childId}/englishProgress/${payload.id}`);
    await setDoc(docRef, { ...payload, ownerChildId: childId, createdByUid: auth.currentUser?.uid || childId });
  },

  getEnglishProgress: async (childId?: string): Promise<EnglishProgress[]> => {
    const tenantId = getTenantId();
    const targetChildId = childId || currentProfileId;
    if (!targetChildId) return [];
    const localEntries = getLocalEnglishProgress(targetChildId);
    if (!tenantId) return localEntries.sort((a, b) => b.createdAt - a.createdAt);

    const colRef = collection(db, `tenants/${tenantId}/children/${targetChildId}/englishProgress`);
    try {
      const snapshot = await getDocs(colRef);
      const remoteEntries = snapshot.docs.map(doc => doc.data() as EnglishProgress);
      const merged = [...remoteEntries, ...localEntries]
        .filter((item, index, all) => all.findIndex(other => other.id === item.id) === index)
        .sort((a, b) => b.createdAt - a.createdAt);
      setLocalEnglishProgress(targetChildId, merged);
      return merged;
    } catch (error) {
      console.warn('Using local English progress cache', error);
      return localEntries.sort((a, b) => b.createdAt - a.createdAt);
    }
  },

  getDailyLearningPath: (childId?: string): DailyLearningPath | null => {
    const targetChildId = childId || currentProfileId;
    if (!targetChildId) return null;
    return getLocalDailyPaths()[getDailyPathCacheKey(targetChildId)] || null;
  },

  saveDailyLearningPath: (path: DailyLearningPath) => {
    const paths = getLocalDailyPaths();
    const streak = getLocalLearningStreaks()[path.childId];
    paths[getDailyPathCacheKey(path.childId, path.date)] = {
      ...path,
      streakDay: path.streakDay || streak?.count || 0,
      updatedAt: Date.now()
    };
    setLocalDailyPaths(paths);
  },

  completeDailyLearningTask: (taskId: string, childId?: string): DailyLearningPath | null => {
    const targetChildId = childId || currentProfileId;
    if (!targetChildId) return null;

    const paths = getLocalDailyPaths();
    const key = getDailyPathCacheKey(targetChildId);
    const path = paths[key];
    if (!path) return null;

    const updatedPath: DailyLearningPath = {
      ...path,
      tasks: path.tasks.map(task => task.id === taskId ? { ...task, completed: true } : task),
      updatedAt: Date.now()
    };

    const allComplete = updatedPath.tasks.every(task => task.completed);
    if (allComplete) {
      const streaks = getLocalLearningStreaks();
      const current = streaks[targetChildId];
      const alreadyCountedToday = current?.lastCompletedDate === updatedPath.date;
      const count = alreadyCountedToday
        ? current.count
        : current?.lastCompletedDate === getPreviousDateKey()
          ? current.count + 1
          : 1;
      streaks[targetChildId] = { lastCompletedDate: updatedPath.date, count };
      updatedPath.streakDay = count;
      setLocalLearningStreaks(streaks);
    }

    paths[key] = updatedPath;
    setLocalDailyPaths(paths);
    return updatedPath;
  },

  getComments: async () => {
    return [];
  },

  addComment: async (text: string, author: string) => {
    // Stub
  },

  getEvents: async (): Promise<CountdownEvent[]> => {
    const tenantId = getTenantId();
    if (!tenantId) return [];
    const colRef = collection(db, `tenants/${tenantId}/events`);
    const snap = await getDocs(colRef);
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as CountdownEvent));
  },

  addEvent: async (name: string, date: string, email?: string, category?: import('../types').EventCategory, emoji?: string): Promise<CountdownEvent[]> => {
    const tenantId = getTenantId();
    if (!tenantId) return [];
    const id = 'event-' + Date.now();
    const newEvent: CountdownEvent = { id, name, date, notificationEmail: email, category, emoji };
    const docRef = doc(db, `tenants/${tenantId}/events/${id}`);
    await setDoc(docRef, newEvent);
    return await StorageService.getEvents();
  },

  removeEvent: async (id: string): Promise<CountdownEvent[]> => {
    const tenantId = getTenantId();
    if (!tenantId) return [];
    const docRef = doc(db, `tenants/${tenantId}/events/${id}`);
    // Using simple delete from firestore
    const { deleteDoc } = await import('firebase/firestore');
    await deleteDoc(docRef);
    return await StorageService.getEvents();
  },

  setLastView: (view: string) => {
    safeStorage.setItem(STORAGE_KEYS.LAST_VIEW, view);
  },
  getLastView: () => safeStorage.getItem(STORAGE_KEYS.LAST_VIEW),
};

function getDefaultStats(): GameStat {
  const PLANETS: MathPlanet[] = ['Numbers', 'Operations', 'Fractions', 'Time', 'Money', 'Data'];
  const defaultPlanetProgress: PlanetProgress[] = PLANETS.map(p => ({
    planet: p,
    stars: 0,
    unlocked: p === 'Numbers' || p === 'Operations',
    highScore: 0
  }));

  return {
    xp: 0, level: 1, badges: [], coins: 0,
    quizProgress: [
      { category: 'Bible', level: 1, unlocked: true },
      { category: 'Music', level: 1, unlocked: true },
      { category: 'Football', level: 1, unlocked: true }
    ],
    mathLevel: 1,
    mathPlanetProgress: defaultPlanetProgress,
    wordQuestProgress: { level: 1, unlocked: true }
  };
}
