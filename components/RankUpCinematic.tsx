// components/RankUpCinematic.tsx
// Plays the rank-up cut-scene in a dialog. Loaded with React.lazy so Remotion
// only downloads when a child actually ranks up. With reduced motion on, shows
// the final frame as a still card instead.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Player, Thumbnail, type PlayerRef } from '@remotion/player';
import { RankUpScene, RANK_UP_FPS, RANK_UP_FRAMES, RANK_UP_SIZE, type RankUpProps } from '../remotion/RankUpScene';

const RankUpCinematic: React.FC<{ scene: RankUpProps; continueLabel: string; onDone: () => void }> = ({ scene, continueLabel, onDone }) => {
  const playerRef = useRef<PlayerRef>(null);
  const [finished, setFinished] = useState(false);
  const reducedMotion = useMemo(() => {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
  }, []);

  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    // Hold the final pose (badge + explorer on the ledge) instead of snapping back to frame 0.
    let held = false;
    const onEnded = () => {
      if (held) return; // seekTo below can fire 'ended' again
      held = true;
      player.pause();
      player.seekTo(RANK_UP_FRAMES - 1);
      setFinished(true);
    };
    player.addEventListener('ended', onEnded);
    return () => player.removeEventListener('ended', onEnded);
  }, []);

  const common = {
    component: RankUpScene,
    inputProps: scene,
    durationInFrames: RANK_UP_FRAMES,
    compositionWidth: RANK_UP_SIZE,
    compositionHeight: RANK_UP_SIZE,
    fps: RANK_UP_FPS,
    style: { width: '100%', aspectRatio: '1 / 1', borderRadius: 'var(--panel-radius)', overflow: 'hidden' },
  };

  return (
    <dialog className="rank-up" aria-label={`${scene.heading} ${scene.rankName}`}
      ref={dialog => { if (dialog && !dialog.open) dialog.showModal(); }}
      onCancel={event => { event.preventDefault(); onDone(); }}>
      {reducedMotion
        ? <Thumbnail {...common} frameToDisplay={RANK_UP_FRAMES - 1} />
        : <Player ref={playerRef} {...common} autoPlay controls={false} clickToPlay={false} loop={false} acknowledgeRemotionLicense />}
      <button type="button" className="adventure-button adventure-button-primary" onClick={onDone} autoFocus data-finished={finished || reducedMotion || undefined}>
        {continueLabel}
      </button>
    </dialog>
  );
};

export default RankUpCinematic;
