// services/audio.ts
// Speech and sound effects.
//
// Speech uses free neural voices from our server (/api/tts, Microsoft Edge voices,
// same approach as BiblefuelStudio) so every device hears the same friendly
// characters. If a clip can't be fetched or played, that sentence falls back to the
// browser's built-in voice, so speech never stops working.

import { apiUrl } from './api';

export type Mood = 'neutral' | 'excited' | 'sarcastic' | 'soft' | 'system';
export type VoiceCharacter = 'coach' | 'narrator' | 'hero' | 'elder';

interface QueueItem {
  text: string;
  mood: Mood;
  voice: VoiceCharacter;
  clip: Promise<string | null>;
}

const CLIP_TIMEOUT_MS = 5000;
const MAX_CACHED_CLIPS = 120;
const SILENT_MP3 = 'data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjYwLjE2LjEwMAAAAAAAAAAAAAAA//OEwAAAAAAAAAAAAEluZm8AAAAPAAAABQAAAqAAbW1tbW1tbW1tbW1tbW1tbW1tbZKSkpKSkpKSkpKSkpKSkpKSkpKStra2tra2tra2tra2tra2tra2trbb29vb29vb29vb29vb29vb29vb2///////////////////////////AAAAAExhdmM2MC4zMQAAAAAAAAAAAAAAACQEUAAAAAAAAAKgvT9A1gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//NExAAAAANIAAAAAExBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMu//NExFMAAANIAAAAADEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMu//NExKYAAANIAAAAADEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NExKwAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NExKwAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV';

const clipCache = new Map<string, Promise<string | null>>();
let player: HTMLAudioElement | null = null;
let generation = 0;
let neuralFailures = 0;

const readTtsSetting = () => {
  try { return localStorage.getItem('tts_enabled') !== 'false'; } catch { return true; }
};

function getPlayer(): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null;
  if (!player) {
    player = new Audio();
    player.preload = 'auto';
  }
  return player;
}

// iOS and some Android browsers only let audio play after a tap. Play a silent
// clip on the first tap so later speech (often started from timers) is allowed.
if (typeof window !== 'undefined') {
  const unlock = () => {
    const el = getPlayer();
    if (el) {
      el.src = SILENT_MP3;
      el.play().catch(() => { /* still locked; fallback voice will be used */ });
    }
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
}

function fetchClip(text: string, mood: Mood, voice: VoiceCharacter, locale: string): Promise<string | null> {
  // Stop asking the server for this session if it keeps failing.
  if (neuralFailures >= 3) return Promise.resolve(null);

  const lang = locale === 'de' ? 'de' : 'en';
  const key = `${voice}|${mood}|${lang}|${text}`;
  const cached = clipCache.get(key);
  if (cached) {
    clipCache.delete(key);
    clipCache.set(key, cached);
    return cached;
  }

  const params = new URLSearchParams({ text, voice, mood, lang });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CLIP_TIMEOUT_MS);
  const clip = fetch(apiUrl(`/api/tts?${params}`), { signal: controller.signal })
    .then(async res => {
      if (!res.ok) throw new Error(`TTS ${res.status}`);
      const blob = await res.blob();
      neuralFailures = 0;
      return URL.createObjectURL(blob);
    })
    .catch(() => {
      neuralFailures += 1;
      clipCache.delete(key);
      return null;
    })
    .finally(() => clearTimeout(timer));

  clipCache.set(key, clip);
  while (clipCache.size > MAX_CACHED_CLIPS) {
    const [oldKey, oldClip] = clipCache.entries().next().value as [string, Promise<string | null>];
    clipCache.delete(oldKey);
    oldClip.then(url => { if (url) URL.revokeObjectURL(url); });
  }
  return clip;
}

export const AudioService = {
  private: {
    queue: [] as QueueItem[],
    isSpeaking: false,
    locale: 'en',
    ttsEnabled: readTtsSetting(),
    watchdog: null as ReturnType<typeof setTimeout> | null,
  },

  setLocale: (lang: string) => {
    AudioService.private.locale = lang;
  },

  speak: (text: string, mood: Mood = 'neutral', voice: VoiceCharacter = 'coach') => {
    if (!AudioService.private.ttsEnabled || !text) return;

    const cleanText = text
      .replace(/["*~_`#]/g, '')
      .replace(/--/g, ', ')
      .replace(/\p{Extended_Pictographic}/gu, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleanText) return;

    // Sentence-sized chunks start playing sooner and are reused more often from cache.
    const chunks = cleanText.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+(?:\s+|$)/g) || [cleanText];
    const locale = AudioService.private.locale;
    chunks.forEach(chunk => {
      const trimmed = chunk.trim();
      if (trimmed) {
        // Start fetching every chunk now so the next one is ready when the last ends.
        AudioService.private.queue.push({ text: trimmed, mood, voice, clip: fetchClip(trimmed, mood, voice, locale) });
      }
    });

    if (!AudioService.private.isSpeaking) AudioService.processQueue();
  },

  /** Warm the cache for lines that will be spoken soon (e.g. the next question). */
  preload: (text: string, mood: Mood = 'neutral', voice: VoiceCharacter = 'coach') => {
    if (!AudioService.private.ttsEnabled || !text) return;
    fetchClip(text.trim(), mood, voice, AudioService.private.locale);
  },

  playEffect: (effect: 'correct' | 'wrong' | 'click' | 'popup' | 'achievement') => {
    const urls = {
      correct: 'https://assets.mixkit.co/active_storage/sfx/2013/2013-preview.mp3',
      wrong: 'https://assets.mixkit.co/active_storage/sfx/2018/2018-preview.mp3',
      click: 'https://assets.mixkit.co/active_storage/sfx/2568/2568-preview.mp3',
      popup: 'https://assets.mixkit.co/active_storage/sfx/2019/2019-preview.mp3',
      achievement: 'https://assets.mixkit.co/active_storage/sfx/2020/2020-preview.mp3'
    };
    try {
      const audio = new Audio(urls[effect]);
      audio.volume = 0.3;
      audio.play().catch(() => { });
    } catch { /* no audio support */ }
  },

  cancel: () => {
    generation += 1;
    AudioService.private.queue = [];
    AudioService.private.isSpeaking = false;
    if (AudioService.private.watchdog) clearTimeout(AudioService.private.watchdog);
    const el = player;
    if (el) {
      el.onended = null;
      el.onerror = null;
      el.pause();
    }
    try { window.speechSynthesis?.cancel(); } catch { /* unsupported */ }
  },

  toggleTTS: () => {
    AudioService.private.ttsEnabled = !AudioService.private.ttsEnabled;
    try { localStorage.setItem('tts_enabled', String(AudioService.private.ttsEnabled)); } catch { /* blocked */ }
    if (!AudioService.private.ttsEnabled) AudioService.cancel();
    return AudioService.private.ttsEnabled;
  },

  isEnabled: () => AudioService.private.ttsEnabled,

  processQueue: async () => {
    const item = AudioService.private.queue.shift();
    if (!item) {
      AudioService.private.isSpeaking = false;
      return;
    }
    AudioService.private.isSpeaking = true;
    const myGeneration = generation;

    const next = (pause = 120) => {
      if (myGeneration !== generation) return;
      if (AudioService.private.watchdog) clearTimeout(AudioService.private.watchdog);
      setTimeout(() => { if (myGeneration === generation) AudioService.processQueue(); }, pause);
    };

    // Never get stuck on one sentence.
    if (AudioService.private.watchdog) clearTimeout(AudioService.private.watchdog);
    AudioService.private.watchdog = setTimeout(() => next(0), 15000);

    const url = await item.clip;
    if (myGeneration !== generation) return; // cancelled while fetching

    const el = getPlayer();
    if (url && el) {
      el.onended = () => next();
      el.onerror = () => AudioService.speakWithDevice(item, next);
      el.src = url;
      el.play().catch(() => AudioService.speakWithDevice(item, next));
      return;
    }
    AudioService.speakWithDevice(item, next);
  },

  /** Fallback: the browser's own voice, tuned a little per mood. */
  speakWithDevice: (item: QueueItem, done: (pause?: number) => void) => {
    const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
    if (!synth) { done(0); return; }

    const voices = synth.getVoices();
    const lang = AudioService.private.locale === 'de' ? 'de' : 'en';
    const preferred = ['online', 'neural', 'natural', 'google', 'samantha'];
    const voice =
      voices.find(v => v.lang.startsWith(lang) && preferred.some(p => v.name.toLowerCase().includes(p))) ||
      voices.find(v => v.lang.startsWith(lang));

    const utterance = new SpeechSynthesisUtterance(item.text);
    if (voice) { utterance.voice = voice; utterance.lang = voice.lang; }

    const tuning: Record<Mood, [number, number]> = {
      neutral: [0.95, 1.05], excited: [1.08, 1.2], soft: [0.85, 1.0], sarcastic: [0.9, 1.0], system: [1.0, 1.0],
    };
    const [rate, pitch] = tuning[item.mood] || tuning.neutral;
    utterance.rate = rate;
    utterance.pitch = item.voice === 'coach' || item.voice === 'hero' ? pitch + 0.1 : pitch;
    utterance.onend = () => done(item.text.endsWith('?') || item.text.endsWith('!') ? 400 : 250);
    utterance.onerror = () => done(0);
    synth.speak(utterance);
  },
};
