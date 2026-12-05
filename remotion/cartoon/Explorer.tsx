// remotion/cartoon/Explorer.tsx
// A 2D cartoon explorer drawn in SVG, posed by numbers so Remotion can animate
// it frame by frame. Origin (0, 0) is between the feet; the character faces right
// and is about 120px tall. The child's avatar emoji is the head ("bobblehead"),
// with their hat and gear from the Explorer kit.

import React from 'react';

export interface Pose {
  /** Hip angles in degrees for [back, front] legs. 0 = straight down, + = forward. */
  legs: [number, number];
  /** Knee bend in degrees (+ bends the shin backwards). */
  knees: [number, number];
  /** Shoulder angles for [back, front] arms. 0 = down, + swings forward (90 = pointing ahead, 170 = up and slightly forward), − swings back. */
  arms: [number, number];
  elbows: [number, number];
  /** Body lean in degrees (+ leans forward). */
  lean: number;
  /** Vertical body offset (negative = up), used for the run bob. */
  bob: number;
  /** Squash and stretch, applied from the feet. */
  sx: number;
  sy: number;
  headTilt: number;
}

export const STAND: Pose = { legs: [-6, 6], knees: [4, 4], arms: [14, -10], elbows: [-18, -22], lean: 0, bob: 0, sx: 1, sy: 1, headTilt: 0 };

/** Blend two poses (t = 0 → a, t = 1 → b). */
export const mixPose = (a: Pose, b: Pose, t: number): Pose => {
  const m = (x: number, y: number) => x + (y - x) * t;
  const m2 = (x: [number, number], y: [number, number]): [number, number] => [m(x[0], y[0]), m(x[1], y[1])];
  return {
    legs: m2(a.legs, b.legs), knees: m2(a.knees, b.knees), arms: m2(a.arms, b.arms), elbows: m2(a.elbows, b.elbows),
    lean: m(a.lean, b.lean), bob: m(a.bob, b.bob), sx: m(a.sx, b.sx), sy: m(a.sy, b.sy), headTilt: m(a.headTilt, b.headTilt),
  };
};

/** Running: legs and arms swing in opposition, knees fold on the back-swing, body bobs on each step. */
export const runPose = (phase: number): Pose => {
  const s = Math.sin(phase);
  const knee = (p: number) => 12 + 62 * Math.max(0, Math.sin(p - 1.2));
  return {
    legs: [s * 40, -s * 40],
    knees: [knee(phase), knee(phase + Math.PI)],
    arms: [-s * 46, s * 46],
    elbows: [-70, -70],
    lean: 12,
    bob: -Math.abs(Math.cos(phase)) * 6,
    sx: 1, sy: 1, headTilt: 4,
  };
};

export const CROUCH: Pose = { legs: [-34, 38], knees: [78, 70], arms: [40, 50], elbows: [-40, -40], lean: 18, bob: 10, sx: 1.12, sy: 0.84, headTilt: 6 };
export const AIR: Pose = { legs: [-40, 46], knees: [88, 64], arms: [-150, 155], elbows: [-25, -15], lean: 6, bob: 0, sx: 0.93, sy: 1.08, headTilt: -6 };
export const CHEER: Pose = { legs: [-14, 14], knees: [8, 8], arms: [-138, 132], elbows: [-6, -6], lean: -2, bob: 0, sx: 1, sy: 1, headTilt: -8 };
export const CHEER_AIR: Pose = { legs: [-30, 40], knees: [70, 56], arms: [-148, 142], elbows: [-2, -2], lean: -4, bob: 0, sx: 0.94, sy: 1.07, headTilt: -10 };
export const SKID: Pose = { legs: [26, -30], knees: [10, 30], arms: [40, 75], elbows: [-30, -30], lean: -16, bob: 4, sx: 1.04, sy: 0.96, headTilt: -4 };
export const LOOK_UP: Pose = { legs: [-8, 8], knees: [4, 4], arms: [16, 140], elbows: [-18, -8], lean: -4, bob: 0, sx: 1, sy: 1, headTilt: -16 };

const SKIN = '#e8b48c';
const SHIRT_DARK = 'rgba(0,0,0,.18)';
const TROUSERS = '#4a3a33';
const BOOTS = '#2c211c';

const Limb: React.FC<{ angle: number; bend: number; upper: number; lower: number; width: number; color: string; end: React.ReactNode }> = ({ angle, bend, upper, lower, width, color, end }) => (
  <g transform={`rotate(${angle})`}>
    <line x1={0} y1={0} x2={0} y2={upper} stroke={color} strokeWidth={width} strokeLinecap="round" />
    <g transform={`translate(0 ${upper}) rotate(${bend})`}>
      <line x1={0} y1={0} x2={0} y2={lower} stroke={color} strokeWidth={width} strokeLinecap="round" />
      <g transform={`translate(0 ${lower})`}>{end}</g>
    </g>
  </g>
);

/** Simple drawn hats, matched to the Explorer kit item ids. */
const Hat: React.FC<{ id?: string; emoji?: string }> = ({ id, emoji }) => {
  switch (id) {
    case 'hat-cap':
      return (<g><path d="M-19 0 Q-18 -20 0 -21 Q18 -20 19 0 Z" fill="#c46d48" /><path d="M10 -2 Q26 -3 30 2 L12 3 Z" fill="#9b4a2f" /><circle cx={0} cy={-21} r={3} fill="#9b4a2f" /></g>);
    case 'hat-helmet':
      return (<g><path d="M-21 2 Q-21 -24 0 -25 Q21 -24 21 2 Z" fill="#f2f2ec" stroke="#cfcfc6" strokeWidth={2} /><rect x={-24} y={-1} width={48} height={6} rx={3} fill="#e3e3da" /><path d="M-4 -18 h8 v6 h6 v8 h-6 v6 h-8 v-6 h-6 v-8 h6 Z" fill="#d23c2f" /></g>);
    case 'hat-top':
      return (<g><rect x={-24} y={-4} width={48} height={7} rx={3} fill="#2b2220" /><rect x={-15} y={-38} width={30} height={36} rx={3} fill="#2b2220" /><rect x={-15} y={-12} width={30} height={6} fill="#c46d48" /></g>);
    case 'hat-scholar':
      return (<g><path d="M-14 0 Q0 -10 14 0 L14 -10 L-14 -10 Z" fill="#2b2220" /><path d="M-28 -12 L0 -24 L28 -12 L0 0 Z" fill="#33292a" /><line x1={14} y1={-15} x2={20} y2={4} stroke="#f2b43a" strokeWidth={2.5} /><circle cx={20} cy={6} r={3.5} fill="#f2b43a" /></g>);
    case 'hat-crown':
      return (<g><path d="M-20 0 L-22 -24 L-10 -12 L0 -30 L10 -12 L22 -24 L20 0 Z" fill="#f2b43a" stroke="#b8862a" strokeWidth={2} strokeLinejoin="round" /><circle cx={0} cy={-8} r={4} fill="#d23c2f" /><circle cx={-12} cy={-6} r={2.5} fill="#4d8077" /><circle cx={12} cy={-6} r={2.5} fill="#4d8077" /></g>);
    default:
      return emoji ? <text x={0} y={-2} fontSize={30} textAnchor="middle">{emoji}</text> : null;
  }
};

export const Explorer: React.FC<{
  pose: Pose;
  face: string;
  hatId?: string;
  hatEmoji?: string;
  gear?: string;
  shirt: string;
  /** Extra rotation of the front arm's hand item, e.g. holding the flag. */
  holding?: React.ReactNode;
}> = ({ pose, face, hatId, hatEmoji, gear, shirt, holding }) => {
  const hipY = -40;
  const boot = (front: boolean) => <ellipse cx={5} cy={2} rx={9} ry={5.5} fill={BOOTS} opacity={front ? 1 : 0.85} />;
  const hand = <circle cx={0} cy={2} r={6} fill={SKIN} />;
  return (
    <g transform={`translate(0 ${pose.bob}) scale(${pose.sx} ${pose.sy})`}>
      {/* back leg */}
      <g transform={`translate(-3 ${hipY})`}>
        <Limb angle={-pose.legs[0]} bend={pose.knees[0]} upper={20} lower={20} width={10} color={TROUSERS} end={boot(false)} />
      </g>
      <g transform={`translate(0 ${hipY}) rotate(${pose.lean})`}>
        {/* back arm */}
        <g transform="translate(-2 -28)">
          <Limb angle={-pose.arms[0]} bend={pose.elbows[0]} upper={18} lower={17} width={8} color={shirt} end={hand} />
        </g>
        {/* backpack or gear */}
        {gear && gear !== '🎒'
          ? <text x={-24} y={-8} fontSize={24} textAnchor="middle">{gear}</text>
          : <g><rect x={-27} y={-34} width={16} height={26} rx={6} fill="#8a5a3b" /><rect x={-27} y={-22} width={16} height={6} fill="#6e4630" /></g>}
        {/* torso */}
        <rect x={-13} y={-36} width={26} height={38} rx={11} fill={shirt} />
        <rect x={-13} y={-6} width={26} height={8} rx={4} fill={SHIRT_DARK} />
        {/* head */}
        <g transform={`translate(2 -52) rotate(${pose.headTilt})`}>
          <circle cx={0} cy={0} r={21} fill={SKIN} />
          <text x={0} y={14} fontSize={40} textAnchor="middle">{face}</text>
          <g transform="translate(0 -14)"><Hat id={hatId} emoji={hatEmoji} /></g>
        </g>
        {/* front arm (with anything it holds) */}
        <g transform="translate(3 -28)">
          <Limb angle={-pose.arms[1]} bend={pose.elbows[1]} upper={18} lower={17} width={8} color={shirt} end={<>{holding}{hand}</>} />
        </g>
      </g>
      {/* front leg */}
      <g transform={`translate(3 ${hipY})`}>
        <Limb angle={-pose.legs[1]} bend={pose.knees[1]} upper={20} lower={20} width={10} color={TROUSERS} end={boot(true)} />
      </g>
    </g>
  );
};
