import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';

interface Props {
  label: string;
  children: React.ReactNode;
}

const GAP = 6;
const MAX_WIDTH = 260;

export const InfoTip: React.FC<Props> = ({ label, children }) => {
  const id = useId();
  const tipId = `infotip-${id.replace(/:/g, '')}`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const open = hovered || focused || pinned;

  const place = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger || typeof window === 'undefined') return;
    const r = trigger.getBoundingClientRect();
    const tipH = tipRef.current?.offsetHeight ?? 0;
    const above = r.bottom + GAP + tipH > window.innerHeight && r.top - GAP - tipH > 0;
    const left = Math.min(Math.max(8, r.left + r.width / 2 - MAX_WIDTH / 2), Math.max(8, window.innerWidth - MAX_WIDTH - 8));
    setPos({ left, top: above ? r.top - GAP - tipH : r.bottom + GAP });
  }, []);

  useLayoutEffect(() => { if (open) place(); }, [open, place]);

  useEffect(() => {
    if (!pinned) return undefined;
    const outside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || tipRef.current?.contains(target)) return;
      setPinned(false);
      setHovered(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [pinned]);

  useEffect(() => {
    if (!open) return undefined;
    const reflow = () => place();
    window.addEventListener('resize', reflow);
    window.addEventListener('scroll', reflow, true);
    return () => {
      window.removeEventListener('resize', reflow);
      window.removeEventListener('scroll', reflow, true);
    };
  }, [open, place]);

  const tip = open && typeof document !== 'undefined'
    ? createPortal(
      <div
        ref={tipRef}
        id={tipId}
        role="tooltip"
        className="info-tip"
        style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, maxWidth: MAX_WIDTH }}
      >
        {children}
      </div>,
      document.body,
    )
    : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="info-tip-trigger"
        aria-label={`About ${label}`}
        aria-describedby={open ? tipId : undefined}
        aria-expanded={pinned}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onClick={() => { setPinned((v) => !v); if (pinned) { setHovered(false); setFocused(false); } }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { e.stopPropagation(); setPinned(false); setHovered(false); setFocused(false); }
        }}
      >
        <Info size={16} strokeWidth={2} aria-hidden="true" />
      </button>
      {tip}
    </>
  );
};
