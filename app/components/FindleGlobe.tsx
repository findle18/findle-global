'use client';

// app/components/FindleGlobe.tsx — the animated Findle globe.
//
// Ported from the voice worktree (Phase 1, uzi/voice-globe-phase1) for
// the homepage greeter (Phase A, Nov 12, 2026) — the component and its
// CSS only, not the voice branch. The centrepiece is the REAL Findle
// logo asset (/images/findle-logo-light.jpg — the same file the navbar
// and footer use), untouched, clipped into the sphere's lit face,
// inside a spherical wireframe + orbit treatment built from the site's
// navy/cyan tokens. No WebGL, no new libraries.
//
// Motion: `state` picks the CSS treatment. The reactive rings are
// scaled by a rAF loop reading `levelRef` — a REAL microphone or
// playback level on the voice surface. The homepage passes no level:
// the level stays 0, the rings sit at rest, and the idle treatment
// (slow orbit, breathing disc, ambient pulse when `ambient` is set)
// carries the motion. There is no canned waveform anywhere.
// prefers-reduced-motion (prop or media query in the CSS) stills
// everything; the text status carries the state instead.

import React, { useEffect, useRef } from 'react';
import Image from 'next/image';
import { levelToRingOpacity, levelToRingScale } from '../../lib/globe-level';
import styles from './findle-globe.module.css';

export type GlobeState =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'interrupted'
  | 'muted'
  | 'error';

export interface FindleGlobeProps {
  state: GlobeState;
  /** Text status shown under the globe (also the accessible status). */
  label: string;
  /** Live level 0..1. Optional: omit for an amplitude-independent globe. */
  levelRef?: React.RefObject<number>;
  size?: number | string;
  reducedMotion?: boolean;
  /** Extra CSS pulse rings behind the globe (homepage greeter). */
  ambient?: boolean;
  onActivate: () => void;
  statusId?: string;
}

export default function FindleGlobe({
  state,
  label,
  levelRef,
  size = 184,
  reducedMotion = false,
  ambient = false,
  onActivate,
  statusId = 'findle-globe-status',
}: FindleGlobeProps) {
  const ringARef = useRef<HTMLDivElement>(null);
  const ringBRef = useRef<HTMLDivElement>(null);
  const zeroRef = useRef(0);
  const level = levelRef ?? zeroRef;
  const reactive = state === 'listening' || state === 'speaking';

  // Drive the reactive rings from the live level without re-rendering
  // React at frame rate: write transform/opacity straight to the DOM.
  useEffect(() => {
    if (reducedMotion || !levelRef) return;
    let raf = 0;
    const tick = () => {
      const lvl = level.current ?? 0;
      const a = ringARef.current;
      const b = ringBRef.current;
      if (a) {
        a.style.transform = `scale(${levelToRingScale(lvl)})`;
        a.style.opacity = String(reactive ? levelToRingOpacity(lvl) : 0);
      }
      if (b) {
        const delayed = Math.max(0, lvl - 0.12);
        b.style.transform = `scale(${levelToRingScale(delayed)})`;
        b.style.opacity = String(reactive ? levelToRingOpacity(delayed) * 0.8 : 0);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [level, levelRef, reactive, reducedMotion]);

  const stateClass = styles[`st-${state}` as keyof typeof styles] || '';

  return (
    <div className="flex flex-col items-center text-center">
      <div className={styles.globeWrap} style={{ width: size, height: size }}>
        {ambient && !reducedMotion ? (
          <>
            <div className={`${styles.pulse} ${styles.pulseA}`} aria-hidden="true" />
            <div className={`${styles.pulse} ${styles.pulseB}`} aria-hidden="true" />
          </>
        ) : null}
        <button
          type="button"
          onClick={onActivate}
          aria-label={`Findle assistant. ${label}`}
          aria-describedby={statusId}
          className={`${styles.globe} ${stateClass} ${reducedMotion ? styles.reduced : ''}`}
          style={{ width: size, height: size }}
        >
          {/* spherical wireframe */}
          <svg className={styles.wire} viewBox="0 0 100 100" aria-hidden="true">
            <g fill="none" stroke="#466BA4" strokeWidth="0.7">
              <circle cx="50" cy="50" r="48" stroke="#42E5F7" strokeOpacity="0.55" />
              <ellipse cx="50" cy="50" rx="48" ry="17" />
              <ellipse cx="50" cy="50" rx="48" ry="33" />
              <ellipse cx="50" cy="50" rx="17" ry="48" />
              <ellipse cx="50" cy="50" rx="33" ry="48" />
              <line x1="2" y1="50" x2="98" y2="50" strokeOpacity="0.7" />
            </g>
          </svg>

          {/* orbit ring with a travelling node */}
          <svg className={styles.orbitSvg} viewBox="0 0 100 100" aria-hidden="true">
            <g fill="none">
              <ellipse
                cx="50"
                cy="50"
                rx="49"
                ry="15.5"
                stroke="#42E5F7"
                strokeOpacity="0.5"
                strokeWidth="0.8"
                transform="rotate(-18 50 50)"
              />
              <circle
                className={styles.orbitDot}
                cx="96"
                cy="39"
                r="2.1"
                transform="rotate(-18 50 50)"
              />
            </g>
          </svg>

          {/* processing halo */}
          <div className={styles.halo} aria-hidden="true" />

          {/* reactive audio rings (JS-driven, voice surface only) */}
          <div className={styles.rings} aria-hidden="true">
            <div ref={ringARef} className={`${styles.ring} ${styles.ringA}`} style={{ opacity: 0 }} />
            <div ref={ringBRef} className={`${styles.ring} ${styles.ringB}`} style={{ opacity: 0 }} />
          </div>

          {/* the real logo, as the sphere's face */}
          <div className={styles.discWrap}>
            <div className={styles.disc}>
              <Image
                src="/images/findle-logo-light.jpg"
                alt=""
                fill
                sizes="240px"
                priority={false}
              />
            </div>
          </div>
        </button>
      </div>

      <p
        id={statusId}
        role="status"
        aria-live="polite"
        className="mt-4 text-[15px] font-medium text-[#FFFFFF] min-h-[22px]"
      >
        {label}
      </p>
    </div>
  );
}
