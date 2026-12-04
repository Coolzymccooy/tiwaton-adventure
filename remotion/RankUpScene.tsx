// remotion/RankUpScene.tsx
// 5-second rank-up cut-scene, played in the app with @remotion/player.
// The child's own explorer (avatar, hat, gear, companion, camp colours) climbs
// to a ledge and the new rank badge lands. Everything is driven by the frame
// number, so it also renders to video unchanged (e.g. for a parent recap).

import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

export interface RankUpProps {
  avatar: string;
  hat?: string;
  gear?: string;
  companion?: string;
  campFrom: string;
  campTo: string;
  rankIcon: string;
  rankName: string;
  heading: string;
  previousRankName?: string;
}

export const RANK_UP_FPS = 30;
export const RANK_UP_FRAMES = 150;
export const RANK_UP_SIZE = 720;

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const outExpo = Easing.bezier(0.16, 1, 0.3, 1);

// Deterministic "random" so every render of the scene is identical.
const seeded = (i: number) => {
  const x = Math.sin(i * 9301 + 49297) * 233280;
  return x - Math.floor(x);
};
const CONFETTI = Array.from({ length: 36 }, (_, i) => ({
  x: seeded(i) * 720,
  delay: Math.floor(seeded(i + 100) * 30),
  speed: 4 + seeded(i + 200) * 5,
  sway: 10 + seeded(i + 300) * 30,
  size: 10 + seeded(i + 400) * 12,
  color: ['#f2b43a', '#c46d48', '#4f7247', '#4d8077', '#fff4e0'][i % 5],
  spin: seeded(i + 500) * 360,
}));

// Path from the bottom of the slope to the ledge (x, y in px).
const CLIMB_X = [90, 220, 360, 480, 590];
const CLIMB_Y = [700, 650, 610, 560, 530];

export const RankUpScene: React.FC<RankUpProps> = ({
  avatar, hat, gear, companion, campFrom, campTo, rankIcon, rankName, heading, previousRankName,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const climb = interpolate(frame, [8, 70], [0, 1], { ...clamp, easing: Easing.inOut(Easing.quad) });
  const pos = (t: number) => ({
    x: interpolate(t, [0, 0.25, 0.5, 0.75, 1], CLIMB_X, clamp),
    y: interpolate(t, [0, 0.25, 0.5, 0.75, 1], CLIMB_Y, clamp),
  });
  const explorer = pos(climb);
  // Companion trails a little behind.
  const pet = pos(interpolate(frame, [14, 76], [0, 0.94], { ...clamp, easing: Easing.inOut(Easing.quad) }));
  // A small hop on each step while climbing; still once at the top.
  const hop = frame < 70 ? Math.abs(Math.sin(frame / 3.2)) * 14 : 0;

  const badgeIn = spring({ frame: frame - 66, fps, config: { damping: 11, mass: 0.8 } });
  const textIn = interpolate(frame, [82, 104], [0, 1], { ...clamp, easing: outExpo });

  return (
    <AbsoluteFill style={{ background: `linear-gradient(170deg, ${campFrom}, ${campTo})`, overflow: 'hidden', fontFamily: 'var(--font-display, system-ui)' }}>
      {/* Sun rays behind the badge */}
      <AbsoluteFill
        style={{
          opacity: interpolate(frame, [62, 84], [0, 0.55], clamp),
          rotate: `${interpolate(frame, [0, RANK_UP_FRAMES], [0, 40])}deg`,
          background: 'repeating-conic-gradient(from 0deg at 50% 21%, rgba(255,244,224,.45) 0deg 8deg, transparent 8deg 24deg)',
        }}
      />

      {/* Far and near mountains rise in */}
      <svg viewBox="0 0 720 720" width={720} height={720} style={{ position: 'absolute', inset: 0, translate: `0px ${interpolate(frame, [0, 24], [80, 0], { ...clamp, easing: outExpo })}px` }}>
        <path d="M0 520 L170 330 L300 450 L470 250 L720 500 L720 720 L0 720 Z" fill="rgba(37,26,22,.22)" />
      </svg>
      <svg viewBox="0 0 720 720" width={720} height={720} style={{ position: 'absolute', inset: 0, translate: `0px ${interpolate(frame, [0, 18], [140, 0], { ...clamp, easing: outExpo })}px` }}>
        <path d="M0 720 L0 700 L220 650 L360 610 L480 560 L540 530 L660 530 L720 560 L720 720 Z" fill="rgba(37,26,22,.55)" />
        <path d="M530 532 L670 532" stroke="#fff4e0" strokeWidth={6} strokeLinecap="round" opacity={0.7} />
      </svg>

      {/* Companion */}
      {companion && (
        <div style={{ position: 'absolute', left: pet.x - 70, top: pet.y - 34 - hop * 0.6, fontSize: 52 }}>{companion}</div>
      )}

      {/* Explorer: hat, face, gear */}
      <div style={{ position: 'absolute', left: explorer.x - 46, top: explorer.y - 120 - hop, width: 92, textAlign: 'center' }}>
        {hat && <div style={{ fontSize: 46, marginBottom: -18 }}>{hat}</div>}
        <div style={{ fontSize: 76, lineHeight: 1 }}>{avatar}</div>
        {gear && <div style={{ position: 'absolute', left: -26, bottom: -6, fontSize: 40 }}>{gear}</div>}
      </div>

      {/* Rank badge */}
      <div
        style={{
          position: 'absolute', left: 360 - 92, top: 56, width: 184, height: 184, borderRadius: '50%',
          display: 'grid', placeItems: 'center', fontSize: 96,
          background: 'radial-gradient(circle at 35% 30%, #fff4e0, #f2b43a 60%, #b8532f)',
          boxShadow: '0 0 0 8px rgba(255,244,224,.6), 0 18px 40px rgba(37,26,22,.35)',
          scale: String(Math.max(0, badgeIn)),
          rotate: `${interpolate(badgeIn, [0, 1], [-30, 0])}deg`,
        }}
      >
        {rankIcon}
      </div>

      {/* Text */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 262, textAlign: 'center', color: '#fff4e0', opacity: textIn, translate: `0px ${interpolate(textIn, [0, 1], [30, 0])}px`, textShadow: '0 3px 12px rgba(37,26,22,.5)' }}>
        <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: 2, textTransform: 'uppercase' }}>{heading}</div>
        <div style={{ fontSize: 64, fontWeight: 800, marginTop: 6 }}>{rankName}</div>
        {previousRankName && (
          <div style={{ fontSize: 24, opacity: 0.85, marginTop: 6 }}>{previousRankName} → {rankName}</div>
        )}
      </div>

      {/* Confetti */}
      {CONFETTI.map((piece, i) => {
        const t = frame - 70 - piece.delay;
        if (t < 0) return null;
        return (
          <div key={i} style={{
            position: 'absolute', left: piece.x + Math.sin(t / 8 + i) * piece.sway, top: -30 + t * piece.speed,
            width: piece.size, height: piece.size * 0.5, background: piece.color, borderRadius: 2,
            rotate: `${piece.spin + t * 9}deg`, opacity: interpolate(t, [0, 60, 80], [1, 1, 0], clamp),
          }} />
        );
      })}
    </AbsoluteFill>
  );
};
