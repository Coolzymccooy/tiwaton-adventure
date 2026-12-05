// remotion/RankUpScene.tsx
// 7-second 2D cartoon for a new Speed Trail rank, played in the app with
// @remotion/player (and renderable to video unchanged).
//
//  0–42   Setup     camera close on a sunrise valley; explorer runs in, companion bounds behind
//  42–110 Action    three jumps up the rocks (crouch → stretch → squash + dust), camera follows
// 110–132 Peak      skid to a stop on the summit, plant a flag that unfurls and waves
// 128–180 Reveal    badge drops with a bounce, shockwave + screen shake, rays, sparkles, confetti,
//                   rank name pops in letter by letter
// 150–210 Celebrate two cheering jumps; ends on a clean pose (also used as the still image)
//
// Everything is a pure function of the frame number: no CSS animation, no randomness.

import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { AIR, CHEER, CHEER_AIR, CROUCH, Explorer, LOOK_UP, SKID, STAND, mixPose, runPose, type Pose } from './cartoon/Explorer';

export interface RankUpProps {
  avatar: string;
  hat?: string;
  hatId?: string;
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
export const RANK_UP_FRAMES = 210;
export const RANK_UP_SIZE = 720;

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const easeOut = Easing.bezier(0.16, 1, 0.3, 1);
const easeInOut = Easing.inOut(Easing.cubic);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// Deterministic pseudo-random
const rnd = (i: number) => {
  const x = Math.sin(i * 9301.17 + 49297.3) * 233280;
  return x - Math.floor(x);
};

// ─── The explorer's journey ─────────────────────────────────────────────
type Jump = { crouch: number; start: number; end: number; from: [number, number]; to: [number, number]; height: number };
const GROUND_Y = 690;
const SUMMIT_Y = 575;
const JUMPS: Jump[] = [
  { crouch: 41, start: 44, end: 57, from: [248, GROUND_Y], to: [314, 650], height: 46 },
  { crouch: 59, start: 61, end: 74, from: [318, 650], to: [414, 615], height: 48 },
  { crouch: 77, start: 80, end: 95, from: [418, 615], to: [522, SUMMIT_Y], height: 74 },
];
const CHEER_JUMPS = [{ start: 153, end: 167 }, { start: 172, end: 188 }];
const LANDINGS = [57, 74, 95, 167, 188];

interface ActorState { x: number; y: number; pose: Pose }

function explorerAt(f: number): ActorState {
  // Run in
  if (f < 41) {
    const x = interpolate(f, [6, 41], [-80, 248], { ...clamp, easing: Easing.out(Easing.quad) });
    return { x, y: GROUND_Y, pose: runPose(f * 0.62) };
  }
  for (const [i, j] of JUMPS.entries()) {
    if (f < j.start && f >= j.crouch) {
      // Anticipation: crouch down before springing up
      const t = interpolate(f, [j.crouch, j.start], [0, 1], clamp);
      return { x: lerp(j.from[0] - 4, j.from[0], t), y: j.from[1], pose: mixPose(i === 0 ? runPose(f * 0.62) : CROUCH, CROUCH, Math.min(1, t * 2)) };
    }
    if (f >= j.start && f < j.end) {
      const t = (f - j.start) / (j.end - j.start);
      const x = lerp(j.from[0], j.to[0], easeInOut(t));
      const y = lerp(j.from[1], j.to[1], t) - Math.sin(Math.PI * t) * j.height;
      // Stretch on the way up, tuck at the top, reach for the ground at the end
      const pose = t < 0.5 ? mixPose(CROUCH, AIR, Math.min(1, t * 4)) : mixPose(AIR, CROUCH, Math.max(0, (t - 0.75) * 4));
      return { x, y, pose };
    }
    const next = JUMPS[i + 1];
    if (f >= j.end && f < (next ? next.crouch : 99)) {
      // Landing squash, recovering
      const t = interpolate(f, [j.end, j.end + 4], [0, 1], clamp);
      return { x: j.to[0] + t * 4, y: j.to[1], pose: mixPose({ ...CROUCH, sy: 0.78, sx: 1.18 }, CROUCH, t) };
    }
  }
  // Run along the summit, then skid
  if (f < 110) {
    const x = interpolate(f, [99, 110], [526, 580], { ...clamp, easing: Easing.out(Easing.quad) });
    return { x, y: SUMMIT_Y, pose: mixPose(CROUCH, runPose(f * 0.62), interpolate(f, [99, 102], [0, 1], clamp)) };
  }
  if (f < 116) {
    const t = interpolate(f, [110, 116], [0, 1], { ...clamp, easing: easeOut });
    return { x: lerp(580, 590, t), y: SUMMIT_Y, pose: mixPose(SKID, STAND, interpolate(f, [113, 116], [0, 1], clamp)) };
  }
  // Plant the flag: raise the arm (anticipation), thrust down
  if (f < 132) {
    const raise = interpolate(f, [116, 121], [0, 1], { ...clamp, easing: easeOut });
    const thrust = interpolate(f, [121, 124], [0, 1], { ...clamp, easing: Easing.in(Easing.quad) });
    const arms: [number, number] = [14, lerp(lerp(-10, 165, raise), 55, thrust)];
    const hit = thrust > 0.9 && f < 126;
    return { x: 590, y: SUMMIT_Y, pose: { ...STAND, arms, elbows: [-18, -10], sy: hit ? 0.94 : 1, sx: hit ? 1.05 : 1 } };
  }
  // Look up as the badge arrives
  if (f < 150) {
    const t = interpolate(f, [132, 140], [0, 1], { ...clamp, easing: easeOut });
    const breathe = Math.sin(f / 5) * 0.012;
    return { x: 590, y: SUMMIT_Y, pose: { ...mixPose(STAND, LOOK_UP, t), sy: 1 + breathe } };
  }
  // Celebrate: two jumps with arms up, then a final cheer pose
  for (const jump of CHEER_JUMPS) {
    if (f >= jump.start - 3 && f < jump.start) {
      return { x: 590, y: SUMMIT_Y, pose: mixPose(CHEER, { ...CROUCH, arms: [-120, 115] }, (f - jump.start + 3) / 3) };
    }
    if (f >= jump.start && f < jump.end) {
      const t = (f - jump.start) / (jump.end - jump.start);
      return { x: 590, y: SUMMIT_Y - Math.sin(Math.PI * t) * 26, pose: mixPose(CHEER_AIR, CHEER, Math.max(0, (t - 0.7) * 3)) };
    }
    if (f >= jump.end && f < jump.end + 4) {
      const t = (f - jump.end) / 4;
      return { x: 590, y: SUMMIT_Y, pose: mixPose({ ...CHEER, sy: 0.84, sx: 1.12 }, CHEER, t) };
    }
  }
  if (f < 153) return { x: 590, y: SUMMIT_Y, pose: mixPose(LOOK_UP, CHEER, (f - 150) / 3) };
  const wave = Math.sin(f / 3) * 12 * interpolate(f, [192, 205], [1, 0], clamp);
  return { x: 590, y: SUMMIT_Y, pose: { ...CHEER, arms: [-138 - wave, 132 + wave] } };
}

/** Companion follows a few frames behind, bounding in arcs. */
function companionAt(f: number): { x: number; y: number; hop: number; tilt: number; sx: number; sy: number } {
  if (f >= 116) {
    // Sits beside the explorer; hops along with the cheering
    let hop = 0;
    for (const j of CHEER_JUMPS) if (f >= j.start + 2 && f < j.end + 2) hop = Math.sin((Math.PI * (f - j.start - 2)) / (j.end - j.start)) * 22;
    const settle = interpolate(f, [116, 124], [0, 1], { ...clamp, easing: easeOut });
    return { x: lerp(530, 538, settle), y: SUMMIT_Y, hop, tilt: hop ? -10 : 0, sx: 1, sy: 1 };
  }
  const lead = explorerAt(Math.max(0, f - 8));
  const bound = Math.abs(Math.sin(f * 0.45)) * 10;
  const onGround = bound < 2;
  return { x: lead.x - 52, y: lead.y, hop: bound, tilt: Math.cos(f * 0.45) * 8, sx: onGround ? 1.1 : 0.95, sy: onGround ? 0.9 : 1.06 };
}

// ─── Camera ────────────────────────────────────────────────────────────
// The camera follows the slope the explorer is climbing, not their body, so jump
// arcs and landings never bounce the whole picture. The target is then eased
// over ~half a second (a moving average), like a camera operator following along.

/** Height of the terrain under a given x (ignores jumps). */
const terrainY = (x: number) => interpolate(x, [248, 314, 414, 522], [GROUND_Y, 650, 615, SUMMIT_Y], clamp);

function cameraTarget(f: number) {
  const me = explorerAt(Math.max(0, f));
  const follow = {
    x: Math.min(560, Math.max(200, me.x)),
    y: Math.min(560, Math.max(400, terrainY(me.x) - 140)),
  };
  // Settle on the summit, a little zoomed in, leaving the sky clear for the badge.
  const settle = interpolate(f, [100, 136], [0, 1], { ...clamp, easing: easeInOut });
  return { x: lerp(follow.x, 470, settle), y: lerp(follow.y, 420, settle) };
}

const SMOOTH_FRAMES = 14;

export function cameraAt(f: number) {
  let x = 0;
  let y = 0;
  for (let k = 0; k < SMOOTH_FRAMES; k++) {
    const t = cameraTarget(f - k);
    x += t.x;
    y += t.y;
  }
  x /= SMOOTH_FRAMES;
  y /= SMOOTH_FRAMES;
  const scale = interpolate(f, [0, 40, 100, 136], [1.4, 1.3, 1.2, 1.15], { ...clamp, easing: easeInOut });
  // A gentle nudge when the badge lands (2px, settles in a third of a second).
  // Zero before the badge lands: clamping alone would hold the starting value for every earlier frame.
  const nudge = f < 139 ? 0 : interpolate(f, [139, 149], [2, 0], clamp);
  return { x: x + Math.sin(f * 1.3) * nudge, y: y + Math.cos(f * 1.1) * nudge, scale };
}

const cameraTransform = (cam: ReturnType<typeof cameraAt>, depth: number) => {
  const s = 1 + (cam.scale - 1) * depth;
  const x = 360 + (cam.x - 360) * depth;
  const y = 400 + (cam.y - 400) * depth;
  return `translate(360 400) scale(${s}) translate(${-x} ${-y})`;
};

// ─── Scenery pieces ────────────────────────────────────────────────────
const Cloud: React.FC<{ x: number; y: number; s: number }> = ({ x, y, s }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} opacity={0.9}>
    <ellipse cx={0} cy={0} rx={46} ry={18} fill="#fff8ee" />
    <circle cx={-18} cy={-10} r={20} fill="#fff8ee" />
    <circle cx={12} cy={-16} r={24} fill="#fff8ee" />
  </g>
);

const Pine: React.FC<{ x: number; y: number; s: number; color: string; sway: number }> = ({ x, y, s, color, sway }) => (
  <g transform={`translate(${x} ${y}) scale(${s}) rotate(${sway})`}>
    <rect x={-3} y={-10} width={6} height={12} fill="#5b4033" />
    <path d="M0 -62 L18 -30 L9 -30 L22 -10 L-22 -10 L-9 -30 L-18 -30 Z" fill={color} />
  </g>
);

const Sparkle: React.FC<{ x: number; y: number; s: number; color?: string }> = ({ x, y, s, color = '#fff4c7' }) => (
  <path transform={`translate(${x} ${y}) scale(${s})`} d="M0 -12 Q2 -2 12 0 Q2 2 0 12 Q-2 2 -12 0 Q-2 -2 0 -12 Z" fill={color} />
);

const Dust: React.FC<{ f: number; at: number; x: number; y: number }> = ({ f, at, x, y }) => {
  const t = (f - at) / 14;
  if (t < 0 || t > 1) return null;
  return (
    <g opacity={1 - t}>
      {[-1, 1].map(dir => [0, 1].map(k => (
        <circle key={`${dir}${k}`} cx={x + dir * (10 + t * (26 + k * 14))} cy={y - 4 - t * (6 + k * 6)} r={5 + t * (6 - k * 2)} fill="#f3e3cc" />
      )))}
    </g>
  );
};

/** Ground height under the explorer (for the shadow), so it stays on the ground during jumps. */
function groundUnder(f: number, y: number) {
  for (const j of JUMPS) {
    if (f >= j.start && f < j.end) return (f - j.start) / (j.end - j.start) < 0.5 ? j.from[1] : j.to[1];
  }
  return f >= 116 ? SUMMIT_Y : y;
}

// ─── Scene ─────────────────────────────────────────────────────────────
export const RankUpScene: React.FC<RankUpProps> = ({
  avatar, hat, hatId, gear, companion, campFrom, campTo, rankIcon, rankName, heading, previousRankName,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const cam = cameraAt(frame);
  const me = explorerAt(frame);
  const pet = companionAt(frame);
  const ground = groundUnder(frame, me.y);

  // Flag
  const pole = spring({ frame: frame - 122, fps, config: { damping: 9, stiffness: 180 } });
  const unfurl = interpolate(frame, [125, 136], [0, 1], { ...clamp, easing: easeOut });
  const flutter = (k: number) => Math.sin(frame / 3.2 + k) * 4 * unfurl;

  // Badge drop + reveal
  const badgeDrop = spring({ frame: frame - 128, fps, config: { damping: 8, stiffness: 120, mass: 0.9 } });
  const badgeY = interpolate(badgeDrop, [0, 1], [-200, 150]);
  const impact = frame - 139;
  const raysIn = interpolate(frame, [136, 152], [0, 1], clamp);
  const headingPop = spring({ frame: frame - 146, fps, config: { damping: 10, stiffness: 200 } });
  const subtitleIn = interpolate(frame, [176, 190], [0, 1], { ...clamp, easing: easeOut });
  const sunPulse = 1 + Math.sin(frame / 12) * 0.04;
  const sway = (k: number) => Math.sin(frame / 14 + k) * 2.5;

  return (
    <AbsoluteFill style={{ overflow: 'hidden', fontFamily: 'var(--font-display, system-ui)' }}>
      <svg viewBox="0 0 720 720" width="100%" height="100%" style={{ position: 'absolute', inset: 0 }}>
        <defs>
          <linearGradient id="rankup-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8fc9e0" />
            <stop offset="0.6" stopColor="#f7dcb4" />
            <stop offset="1" stopColor="#f2b98a" />
          </linearGradient>
          <radialGradient id="rankup-sun" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#fff6d8" />
            <stop offset="0.45" stopColor="#ffd77a" />
            <stop offset="1" stopColor="#ffd77a" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="rankup-badge" cx="0.35" cy="0.3" r="0.75">
            <stop offset="0" stopColor="#fff4e0" />
            <stop offset="0.55" stopColor="#f2b43a" />
            <stop offset="1" stopColor="#b8532f" />
          </radialGradient>
        </defs>

        {/* Sky, sun and clouds: ambient layer */}
        <rect width="720" height="720" fill="url(#rankup-sky)" />
        <g transform={cameraTransform(cam, 0.15)}>
          <circle cx={150} cy={170} r={90 * sunPulse} fill="url(#rankup-sun)" />
          <circle cx={150} cy={170} r={34} fill="#fff1c4" />
          <Cloud x={((frame * 0.5 + 80) % 900) - 90} y={120} s={1} />
          <Cloud x={((frame * 0.32 + 520) % 900) - 90} y={210} s={0.7} />
          <Cloud x={((frame * 0.42 + 330) % 900) - 90} y={70} s={0.55} />
        </g>

        {/* Far mountains (slow parallax) */}
        <g transform={cameraTransform(cam, 0.35)}>
          <path d="M-200 560 L40 330 L170 450 L330 280 L470 420 L610 300 L920 560 L920 900 L-200 900 Z" fill={campTo} opacity={0.35} />
          <path d="M318 292 L330 280 L344 296 L336 300 L330 292 L322 300 Z" fill="#fff8ee" opacity={0.8} />
          <path d="M598 312 L610 300 L624 316 L616 320 L610 312 L602 320 Z" fill="#fff8ee" opacity={0.8} />
        </g>

        {/* Mid hills with trees */}
        <g transform={cameraTransform(cam, 0.65)}>
          <path d="M-200 640 Q60 540 260 600 T700 560 T1000 610 L1000 900 L-200 900 Z" fill={campFrom} />
          {[[-40, 612, 1], [30, 600, 0.8], [90, 596, 1.1], [640, 572, 0.9], [700, 580, 1.2], [760, 586, 0.8]].map(([x, y, s], i) => (
            <Pine key={i} x={x} y={y} s={s} color={campTo} sway={sway(i)} />
          ))}
        </g>

        {/* Main layer: ground, rocks, summit, actors */}
        <g transform={cameraTransform(cam, 1)}>
          <path d={`M-300 ${GROUND_Y} L340 ${GROUND_Y} L340 900 L-300 900 Z`} fill="#7a5a43" />
          <path d={`M-300 ${GROUND_Y} L340 ${GROUND_Y}`} stroke="#9a7756" strokeWidth={8} />
          <path d="M278 900 L282 655 Q314 640 350 652 L356 900 Z" fill="#8b6a52" />
          <path d="M376 900 L380 620 Q414 604 452 618 L458 900 Z" fill="#9a7a60" />
          <path d={`M480 900 L486 ${SUMMIT_Y + 2} Q600 ${SUMMIT_Y - 14} 720 ${SUMMIT_Y + 4} L1000 ${SUMMIT_Y + 30} L1000 900 Z`} fill="#6e5140" />
          <path d={`M486 ${SUMMIT_Y + 2} Q600 ${SUMMIT_Y - 14} 720 ${SUMMIT_Y + 4}`} stroke="#8ca46a" strokeWidth={9} fill="none" strokeLinecap="round" />
          {[[-120, GROUND_Y], [60, GROUND_Y], [180, GROUND_Y], [540, SUMMIT_Y - 4], [680, SUMMIT_Y]].map(([x, y], i) => (
            <path key={i} transform={`translate(${x} ${y}) rotate(${sway(i) * 2})`} d="M-8 0 Q-6 -14 -2 -18 Q0 -8 0 0 M0 0 Q3 -16 8 -20 Q6 -8 6 0" stroke="#7f9a5a" strokeWidth={3} fill="none" strokeLinecap="round" />
          ))}

          {/* flag */}
          <g transform={`translate(628 ${SUMMIT_Y - 4})`}>
            <g transform={`scale(1 ${Math.max(0, pole)})`}>
              <rect x={-2.5} y={-86} width={5} height={88} rx={2} fill="#5b4033" />
              <circle cx={0} cy={-88} r={5} fill="#f2b43a" />
            </g>
            {unfurl > 0 && (
              <g transform={`translate(2 -84) scale(${unfurl} 1)`}>
                <path d={`M0 0 Q20 ${flutter(0)} 40 ${flutter(1)} T80 ${flutter(2)} L80 ${44 + flutter(2)} Q60 ${44 + flutter(1.5)} 40 ${44 + flutter(1)} T0 44 Z`} fill="#c46d48" />
                <Sparkle x={38} y={22 + flutter(1) * 0.6} s={0.9} />
              </g>
            )}
          </g>

          {/* landing dust */}
          {JUMPS.map((j, i) => <Dust key={i} f={frame} at={LANDINGS[i]} x={j.to[0]} y={j.to[1]} />)}
          <Dust f={frame} at={110} x={584} y={SUMMIT_Y} />
          <Dust f={frame} at={LANDINGS[3]} x={590} y={SUMMIT_Y} />
          <Dust f={frame} at={LANDINGS[4]} x={590} y={SUMMIT_Y} />

          {/* shadows */}
          <ellipse cx={me.x} cy={ground + 2} rx={22 * Math.max(0.45, 1 - (ground - me.y) / 140)} ry={5} fill="rgba(37,26,22,.25)" />
          {companion && <ellipse cx={pet.x} cy={pet.y + 2} rx={16} ry={4} fill="rgba(37,26,22,.22)" />}

          {/* companion (faces right, the way they run) */}
          {companion && (
            <g transform={`translate(${pet.x} ${pet.y - pet.hop}) rotate(${pet.tilt}) scale(${-pet.sx} ${pet.sy})`}>
              <text x={0} y={0} fontSize={42} textAnchor="middle">{companion}</text>
            </g>
          )}

          {/* explorer */}
          <g transform={`translate(${me.x} ${me.y})`}>
            <Explorer pose={me.pose} face={avatar} hatId={hatId} hatEmoji={hat} gear={gear} shirt={campTo} />
          </g>
        </g>

        {/* ── Reveal (screen space) ── */}
        {raysIn > 0 && (
          <g transform={`translate(360 150) rotate(${frame * 0.6})`} opacity={raysIn * 0.6}>
            {Array.from({ length: 14 }, (_, i) => (
              <path key={i} transform={`rotate(${(i * 360) / 14})`} d="M-14 0 L0 -420 L14 0 Z" fill="#fff6d8" />
            ))}
          </g>
        )}
        {impact >= 0 && impact < 22 && (
          <circle cx={360} cy={150} r={90 + impact * 9} fill="none" stroke="#fff6d8" strokeWidth={10 * (1 - impact / 22)} opacity={1 - impact / 22} />
        )}
        {frame >= 128 && (
          <g transform={`translate(360 ${badgeY}) rotate(${interpolate(badgeDrop, [0, 1], [-25, 0])})`}>
            <circle r={98} fill="#fff4e0" opacity={0.55} />
            <circle r={88} fill="url(#rankup-badge)" stroke="#fff4e0" strokeWidth={6} />
            <text x={0} y={34} fontSize={96} textAnchor="middle">{rankIcon}</text>
          </g>
        )}
        {frame >= 146 && Array.from({ length: 6 }, (_, i) => {
          const a = (i / 6) * Math.PI * 2 + frame / 18;
          const twinkle = 0.5 + Math.abs(Math.sin(frame / 5 + i)) * 0.7;
          const grow = interpolate(frame, [146, 156], [0, 1], { ...clamp, easing: easeOut });
          return <Sparkle key={i} x={360 + Math.cos(a) * 128} y={150 + Math.sin(a) * 118} s={twinkle * grow} />;
        })}
        {Array.from({ length: 42 }, (_, i) => {
          const t = frame - 140 - (i % 3);
          if (t < 0 || t > 75) return null;
          const angle = rnd(i) * Math.PI * 2;
          const speed = 6 + rnd(i + 50) * 9;
          const x = 360 + Math.cos(angle) * speed * t * 0.9 + Math.sin(t / 6 + i) * 6;
          const y = 150 + Math.sin(angle) * speed * t * 0.6 + 0.12 * t * t;
          const colors = ['#f2b43a', '#c46d48', '#4f7247', '#4d8077', '#fff4e0', '#d23c2f'];
          return (
            <rect key={i} x={-6} y={-3} width={12} height={6} rx={1.5} fill={colors[i % colors.length]}
              transform={`translate(${x} ${y}) rotate(${rnd(i + 9) * 360 + t * 14}) scale(1 ${Math.cos(t / 4 + i)})`}
              opacity={interpolate(t, [0, 55, 75], [1, 1, 0], clamp)} />
          );
        })}
      </svg>

      {/* Title: "NEW RANK" pill, then the rank name letter by letter */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 244, textAlign: 'center', color: '#fff8ee', pointerEvents: 'none' }}>
        <div style={{
          display: 'inline-block', padding: '6px 20px', borderRadius: 999, background: '#c46d48', fontSize: 26, fontWeight: 800,
          letterSpacing: 3, textTransform: 'uppercase', scale: String(Math.max(0, headingPop)), boxShadow: '0 6px 0 #8f4a2e',
        }}>{heading}</div>
        <div style={{ marginTop: 10, fontSize: 60, fontWeight: 800, lineHeight: 1.05, whiteSpace: 'nowrap' }}>
          {Array.from(rankName).map((ch, i) => {
            const pop = spring({ frame: frame - 152 - i * 1.5, fps, config: { damping: 14, stiffness: 220 } });
            return (
              <span key={i} style={{
                display: 'inline-block', minWidth: ch === ' ' ? '0.3em' : undefined,
                scale: String(Math.max(0, pop)), translate: `0 ${(1 - pop) * 24}px`,
                textShadow: '0 4px 0 rgba(37,26,22,.45), 0 0 18px rgba(37,26,22,.35)',
              }}>{ch}</span>
            );
          })}
        </div>
        {previousRankName && (
          <div style={{ marginTop: 6, fontSize: 22, fontWeight: 700, opacity: subtitleIn, translate: `0 ${(1 - subtitleIn) * 12}px`, textShadow: '0 2px 6px rgba(37,26,22,.6)' }}>
            {previousRankName} → {rankName}
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};
