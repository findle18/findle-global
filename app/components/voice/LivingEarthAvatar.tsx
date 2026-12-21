'use client';

// app/components/voice/LivingEarthAvatar.tsx — Findle Living Earth:
// the animated visual identity of the Findle assistant (Step 2).
//
// A Canvas 2D software rasterizer in the exact technique of the
// approved design reference: a one-time "ray map" precompute (per-
// pixel lon/lat under a FIXED screen-space light, −13° axial tilt),
// then rotation as a horizontal texture shift under that fixed
// lighting — day/night blend with city-lights extraction, a baked
// cyan rim, a 5-ring breathing halo, one orbital ribbon drawn in two
// half-passes (behind, then in front of the sphere) with a travelling
// comet, sparse stars, and decorative great-circle light trails.
//
// Textures are first-party NASA imagery, self-hosted (see
// public/images/TEXTURES.md): Blue Marble Next Generation (day) and
// VIIRS CityLights 2012 (night), downloaded from NASA GIBS — NOT the
// design reference's embedded derivatives.
//
// TRUTHFULNESS (prompt §5/§7): this component invents nothing. Modes
// come from the voice state machine via lib/voice/earth-adapter;
// listening energy is the REAL microphone level; speaking energy is
// the REAL playback-analyser level — or, when no live playback level
// exists (browser-voice fallback), the adapter's low CONSTANT
// restrained energy (a status treatment, never a fabricated pulse —
// the reference demo's pulse(t) envelope is deliberately NOT here).
// The routes/points are decorative set dressing from the approved
// design: they are never labelled and imply no markets, users or
// coverage. No geolocation is requested.
//
// Animation state lives in refs and is painted straight to the canvas
// — React never re-renders at frame rate. The loop suspends when the
// page is hidden or the globe is off screen, and unmount releases
// every observer, listener and image buffer.

import React, { useEffect, useRef } from 'react';
import { geoInterpolate, geoOrthographic, geoRotation } from 'd3-geo';
import {
  approachEnergy,
  earthEnergies,
  type EarthMode,
} from '../../../lib/voice/earth-adapter';
import styles from './living-earth.module.css';

/** Simulated levels for the DEV QA harness only (see qaLevels). */
export interface LivingEarthQaLevels {
  inputLevel: number;
  outputLevel: number;
  outputLive: boolean;
}

export interface LivingEarthAvatarProps {
  /** Derived from the voice state machine (earth-adapter.toEarthMode)
   * — or, in the dev harness only, chosen by QA buttons. */
  mode: EarthMode;
  /** Text status from the state machine (voiceStatusLabel). Always
   * rendered — colour/motion are never the only state signal. */
  label: string;
  /** Live session level 0..1 (mic while listening, playback while
   * speaking), mutated by the session's own rAF loop. */
  levelRef?: React.RefObject<number>;
  /** True only while the speaking level is a real analyser signal. */
  playbackLevelLiveRef?: React.RefObject<boolean>;
  isMicrophoneActive?: boolean;
  isMicrophoneMuted?: boolean;
  isOutputPlaying?: boolean;
  isOutputMuted?: boolean;
  /** Stage width in CSS px (the stage keeps the reference's 1.22
   * aspect; the globe lands ≈ 220–340 px across at desktop sizes). */
  size?: number;
  reducedMotion?: boolean;
  variant?: 'expanded' | 'launcher';
  quality?: 'auto' | 'low' | 'high';
  onActivate?: () => void;
  /** Id of the status line (also the stage button's aria-describedby).
   * The voice experience uses the default; other surfaces (e.g. the
   * homepage greeter) pass their own so ids stay unique per page. */
  statusId?: string;
  /** Full aria-label for the stage button. Defaults to the voice
   * experience's "Open Findle AI assistant. {label}"; surfaces whose
   * tap does something else (the homepage greeter scrolls to the Ask
   * input) pass a label that says what their tap actually does. */
  ariaLabel?: string;
  /**
   * DEV QA ONLY — /dev/living-earth passes simulated levels so the
   * states can be visually verified. Production surfaces NEVER pass
   * this: the homepage greeter runs the avatar idle, with no level
   * source wired and no simulation controls.
   */
  qaLevels?: LivingEarthQaLevels | null;
}

const TW = 1024; // texture width  (NASA GIBS 1024×512)
const TH = 512; //  texture height
const DAY_SRC = '/images/earth-day.jpg';
const NIGHT_SRC = '/images/earth-night.jpg';

// Decorative endpoints + routes from the approved design reference.
// Set dressing only — never labelled, never data (see header note).
const LOCATIONS: [number, number][] = [
  [-79.38, 43.65], [-0.127, 51.51], [55.27, 25.2], [103.82, 1.35],
  [151.21, -33.87], [-74, 40.71], [72.88, 19.08], [-46.63, -23.55],
  [28.05, -26.2],
];
const PAIRS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4], [1, 7], [2, 6], [7, 5], [1, 8],
];
const STARS = Array.from({ length: 56 }, (_, i) => ({
  x: ((i * 73.791) % 101) / 101,
  y: ((i * 37.461) % 97) / 97,
  z: 0.2 + ((i * 11) % 19) / 19,
}));

export default function LivingEarthAvatar({
  mode,
  label,
  levelRef,
  playbackLevelLiveRef,
  isMicrophoneActive = false,
  isMicrophoneMuted = false,
  isOutputPlaying = false,
  isOutputMuted = false,
  size = 520,
  reducedMotion = false,
  variant = 'expanded',
  quality = 'auto',
  onActivate,
  statusId = 'findle-voice-status',
  ariaLabel,
  qaLevels = null,
}: LivingEarthAvatarProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fallbackRef = useRef<HTMLSpanElement>(null);

  // Latest props, read by the paint loop without re-creating it.
  const propsRef = useRef({
    mode, levelRef, playbackLevelLiveRef, isMicrophoneMuted, isOutputMuted,
    reducedMotion, qaLevels,
  });
  useEffect(() => {
    propsRef.current = {
      mode, levelRef, playbackLevelLiveRef, isMicrophoneMuted, isOutputMuted,
      reducedMotion, qaLevels,
    };
  });
  // Set by the setup effect so prop changes can request a static
  // redraw under reduced motion.
  const drawStaticRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (reducedMotion) drawStaticRef.current?.();
  }, [mode, reducedMotion, isMicrophoneMuted, isOutputMuted]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rawCtx = canvas.getContext('2d');
    if (!rawCtx) {
      // No 2D context: reveal the static-image fallback (toggled
      // imperatively, like everything else in this component) and
      // leave every control around the globe fully usable.
      canvas.style.display = 'none';
      if (fallbackRef.current) fallbackRef.current.style.display = 'flex';
      return;
    }
    // Explicitly typed: the paint functions below are closures, and
    // TS does not carry the null-narrowing into them.
    const ctx: CanvasRenderingContext2D = rawCtx;

    const simple = variant === 'launcher' || quality === 'low';
    const N = simple ? 160 : quality === 'high' ? 384 : 320;

    // ---- ray map (one-time precompute, reference §1.3) --------------
    const raster = document.createElement('canvas');
    raster.width = N;
    raster.height = N;
    const rawRc = raster.getContext('2d');
    if (!rawRc) {
      canvas.style.display = 'none';
      if (fallbackRef.current) fallbackRef.current.style.display = 'flex';
      return;
    }
    const rc: CanvasRenderingContext2D = rawRc;
    const framePixels = rc.createImageData(N, N);
    const inv = geoOrthographic()
      .scale((N - 2) / 2)
      .translate([N / 2, N / 2])
      .rotate([0, -13, 0]);
    const LR = -0.75, LG = 0.36, LB = 0.56;
    const lightNorm = Math.hypot(LR, LG, LB);
    const rayArr: number[] = [];
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const nx = (x - N / 2) / ((N - 2) / 2);
        const ny = -(y - N / 2) / ((N - 2) / 2);
        const d = nx * nx + ny * ny;
        if (d > 1) continue;
        const nz = Math.sqrt(1 - d);
        const ll = inv.invert?.([x, y]);
        if (!ll || !Number.isFinite(ll[0])) continue;
        const light = (nx * LR + ny * LG + nz * LB) / lightNorm;
        const dayMix = Math.max(0, Math.min(1, (light + 0.05) / 0.32));
        const shade = 0.16 + 0.84 * Math.pow(Math.max(0, light), 0.66);
        const rim = Math.pow(1 - nz, 4);
        const alpha = Math.min(1, (1 - Math.sqrt(d)) * N * 0.48);
        const row =
          Math.min(TH - 1, Math.max(0, Math.floor(((90 - ll[1]) / 180) * TH))) * TW * 4;
        rayArr.push(
          (y * N + x) * 4, ((ll[0] + 180) / 360) * TW, row, dayMix, shade, rim,
          Math.pow(Math.max(0, -nx * 0.38 + ny * 0.25 + nz * 0.88), 44), alpha,
        );
      }
    }
    const rayMap = new Float32Array(rayArr);

    // ---- textures (NASA, self-hosted; explicit failure state) ------
    let day: Uint8ClampedArray | null = null;
    let night: Uint8ClampedArray | null = null;
    let texReady = 0;
    let texFailed = false;
    const loadTex = (src: string, slot: 0 | 1) => {
      const im = new Image();
      im.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = TW;
          c.height = TH;
          const q = c.getContext('2d');
          if (!q) throw new Error('no 2d context for texture');
          q.drawImage(im, 0, 0, TW, TH);
          const data = q.getImageData(0, 0, TW, TH).data;
          if (slot === 0) day = data; else night = data;
          texReady++;
          if (propsRef.current.reducedMotion) drawStaticRef.current?.();
        } catch {
          texFailed = true;
        }
      };
      im.onerror = () => {
        texFailed = true;
      };
      im.src = src;
    };
    loadTex(DAY_SRC, 0);
    loadTex(NIGHT_SRC, 1);

    // ---- geometry helpers for the overlays ---------------------------
    const projection = geoOrthographic().clipAngle(90);
    const routes = PAIRS.map((p) => geoInterpolate(LOCATIONS[p[0]], LOCATIONS[p[1]]));

    // ---- mutable animation state (refs only; no React renders) -----
    let w = 0, h = 0;
    let angle = 18;
    let clock = 0;
    let orbit = 0.5;
    let inputE = 0;
    let outputE = 0;
    const mix = { listen: 0, speak: 0, think: 0, connect: 0 };
    let pointerX = 0, pointerY = 0, targetX = 0, targetY = 0;
    let inView = true;
    let disposed = false;

    function currentEnergies(level: number, live: boolean) {
      const p = propsRef.current;
      return earthEnergies({
        mode: p.mode,
        level,
        playbackLive: live,
        isMicrophoneMuted: p.isMicrophoneMuted,
        isOutputMuted: p.isOutputMuted,
      });
    }

    function renderSphere() {
      if (!day || !night) return;
      const out = framePixels.data;
      let shift = (-angle / 360) * TW % TW;
      if (shift < 0) shift += TW;
      for (let i = 0; i < rayMap.length; i += 8) {
        const o = rayMap[i], u = rayMap[i + 1], row = rayMap[i + 2];
        const mx = rayMap[i + 3], shade = rayMap[i + 4], rim = rayMap[i + 5];
        const spec = rayMap[i + 6], alpha = rayMap[i + 7];
        let raw = u + shift;
        if (raw >= TW) raw -= TW;
        const ix = raw | 0, frac = raw - ix;
        const a = row + ix * 4, b = row + (ix === TW - 1 ? 0 : ix + 1) * 4;
        const dr = day[a] * (1 - frac) + day[b] * frac;
        const dg = day[a + 1] * (1 - frac) + day[b + 1] * frac;
        const db = day[a + 2] * (1 - frac) + day[b + 2] * frac;
        const nr = night[a] * (1 - frac) + night[b] * frac;
        const ng = night[a + 1] * (1 - frac) + night[b + 1] * frac;
        const nb = night[a + 2] * (1 - frac) + night[b + 2] * frac;
        let city = nr * 0.45 + ng * 0.5 + nb * 0.05 - 19;
        city = city > 0 ? city * 1.3 : 0;
        const ocean = db > dr * 1.3 && db > dg * 1.05;
        const gleam = ocean ? spec * 34 : spec * 5;
        out[o] = (dr * 0.58 * shade + gleam * 0.6) * mx + (5 + city * 0.48) * (1 - mx) + rim * 14;
        out[o + 1] = (dg * 0.88 * shade + gleam) * mx + (13 + city * 0.88) * (1 - mx) + rim * 60;
        out[o + 2] = (db * 1.13 * shade + gleam) * mx + (29 + city * 1.12) * (1 - mx) + rim * 91;
        out[o + 3] = alpha * 255;
      }
      rc.putImageData(framePixels, 0, 0);
    }

    function halo(cx: number, cy: number, r: number, t: number, e: number, inp: number) {
      const g = ctx.createRadialGradient(cx, cy, r * 0.88, cx, cy, r * 1.76);
      g.addColorStop(0, 'rgba(51,149,250,0)');
      g.addColorStop(0.17, `rgba(72,191,255,${0.16 + mix.listen * 0.06 + mix.speak * e * 0.2})`);
      g.addColorStop(0.4, 'rgba(37,89,197,.065)');
      g.addColorStop(1, 'rgba(25,43,117,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.76, 0, Math.PI * 2);
      ctx.fill();
      // Ring field: the listening term is scaled by the REAL input
      // level (silence stays calm; speech visibly leans in).
      const listenAmp = 0.017 + mix.listen * (0.005 + 0.013 * inp);
      for (let j = 0; j < 5; j++) {
        ctx.beginPath();
        for (let k = 0; k <= 300; k++) {
          const a = (k / 300) * Math.PI * 2;
          const field =
            Math.sin(a * 3 + t * (0.35 + j * 0.1) + j * 0.8) * listenAmp +
            Math.sin(a * 7 - t * 1.8 + j) * (0.004 + mix.speak * e * 0.027);
          const rr = r * (1.08 + j * 0.012 + field) + Math.sin(a * 15 + t * 6 + j) * mix.speak * e * r * 0.014;
          const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
          if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = j % 2
          ? `rgba(111,148,255,${0.1 + mix.speak * e * 0.14})`
          : `rgba(103,232,255,${0.12 + mix.listen * 0.05 + mix.speak * e * 0.22})`;
        ctx.lineWidth = j === 0 ? 1.15 : 0.6;
        ctx.shadowColor = j % 2 ? '#4563ef' : '#42e5f7';
        ctx.shadowBlur = j === 0 ? 9 : 4;
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      // Listening-only inward ripples, alpha driven by the real mic
      // level so background silence cannot fake speech motion.
      if (mix.listen > 0.01 && !simple) {
        const rippleAmp = 0.35 + 0.65 * inp;
        for (let j = 0; j < 3; j++) {
          const phase = (t * 0.24 + j / 3) % 1;
          ctx.beginPath();
          ctx.arc(cx, cy, r * (1.34 - 0.25 * phase), 0, Math.PI * 2);
          ctx.lineWidth = 0.65;
          ctx.strokeStyle = `rgba(141,240,255,${mix.listen * Math.sin(phase * Math.PI) * 0.17 * rippleAmp})`;
          ctx.stroke();
        }
      }
    }

    function ribbon(cx: number, cy: number, r: number, t: number, front: boolean, e: number) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.35 + 0.04 * Math.sin(t * 0.2));
      const a0 = front ? 0 : Math.PI, a1 = front ? Math.PI : 2 * Math.PI;
      const count = 140;
      for (let j = 0; j < 3; j++) {
        ctx.beginPath();
        for (let i = 0; i <= count; i++) {
          const a = a0 + ((a1 - a0) * i) / count;
          const perturb = Math.sin(a * 5 - t * 1.5 + j * 0.4) * (mix.speak * e * 0.025 + 0.003);
          const x = Math.cos(a) * r * (1.44 + perturb + j * 0.009);
          const y = Math.sin(a) * r * (0.36 + perturb) + Math.sin(a * 3 + t * 0.5) * r * 0.035;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        const c = ctx.createLinearGradient(-r * 1.4, 0, r * 1.4, 0);
        c.addColorStop(0, 'rgba(66,229,247,0)');
        c.addColorStop(0.28, `rgba(81,159,254,${front ? 0.45 : 0.12})`);
        c.addColorStop(0.56, `rgba(175,250,255,${front ? 0.82 : 0.2})`);
        c.addColorStop(0.8, `rgba(93,171,250,${front ? 0.46 : 0.1})`);
        c.addColorStop(1, 'rgba(90,134,255,0)');
        ctx.strokeStyle = c;
        ctx.lineWidth = j === 0 ? 1.3 : 0.5;
        ctx.shadowColor = '#42d8ff';
        ctx.shadowBlur = front ? 9 : 2;
        ctx.stroke();
      }
      // The travelling comet; `orbit` advances faster while
      // connecting (controlled orbit activity, prompt §5).
      const a = orbit % (Math.PI * 2);
      if ((Math.sin(a) >= 0) === front) {
        for (let k = 0; k < 18; k++) {
          const at = a - k * 0.014;
          ctx.fillStyle = `rgba(176,250,255,${(1 - k / 18) * (front ? 0.85 : 0.3)})`;
          ctx.beginPath();
          ctx.arc(
            Math.cos(at) * r * 1.44,
            Math.sin(at) * r * 0.36 + Math.sin(at * 3 + t * 0.5) * r * 0.035,
            k === 0 ? 1.9 : 1, 0, Math.PI * 2,
          );
          ctx.fill();
        }
      }
      ctx.restore();
    }

    function connections(cx: number, cy: number, r: number, t: number) {
      projection.scale(r).translate([cx, cy]).rotate([angle, -13, 0]);
      const rotation = geoRotation([angle, -13, 0]);
      const visible = (ll: [number, number]) => {
        const p = rotation(ll);
        return Math.cos((p[0] * Math.PI) / 180) * Math.cos((p[1] * Math.PI) / 180) > 0.02;
      };
      const lift = (ll: [number, number], u: number): [number, number] | null => {
        const p = projection(ll) as [number, number] | null;
        if (!p) return null;
        const s = 1 + 0.14 * Math.sin(u * Math.PI);
        return [cx + (p[0] - cx) * s, cy + (p[1] - cy) * s];
      };
      routes.forEach((route, index) => {
        let drawing = false;
        ctx.beginPath();
        for (let j = 0; j <= 60; j++) {
          const u = j / 60;
          const ll = route(u) as [number, number];
          if (!visible(ll)) { drawing = false; continue; }
          const p = lift(ll, u);
          if (!p) { drawing = false; continue; }
          if (!drawing) { ctx.moveTo(p[0], p[1]); drawing = true; } else ctx.lineTo(p[0], p[1]);
        }
        ctx.lineWidth = 0.65;
        ctx.strokeStyle = 'rgba(96,227,247,.22)';
        ctx.stroke();
        const phase = (t * 0.13 + index * 0.17) % 1;
        for (let j = 0; j < 12; j++) {
          const u = phase - j * 0.008;
          if (u < 0) continue;
          const ll = route(u) as [number, number];
          if (!visible(ll)) continue;
          const p = lift(ll, u);
          if (!p) continue;
          ctx.fillStyle = `rgba(159,251,255,${(1 - j / 12) * 0.83})`;
          ctx.shadowColor = '#42e5f7';
          ctx.shadowBlur = j === 0 ? 8 : 0;
          ctx.beginPath();
          ctx.arc(p[0], p[1], j === 0 ? 1.5 : 0.75, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.shadowBlur = 0;
      });
      LOCATIONS.forEach((ll, i) => {
        if (!visible(ll)) return;
        const p = projection(ll) as [number, number] | null;
        if (!p) return;
        ctx.fillStyle = '#a4f4ff';
        ctx.shadowColor = '#42e5f7';
        ctx.shadowBlur = 5;
        ctx.beginPath();
        ctx.arc(p[0], p[1], 1.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        const f = (t * 0.5 + i * 0.19) % 1;
        ctx.strokeStyle = `rgba(111,241,255,${(1 - f) * 0.4})`;
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.arc(p[0], p[1], 2 + f * 5, 0, Math.PI * 2);
        ctx.stroke();
      });
    }

    function draw(t: number, e: number, inp: number) {
      if (!w || !h || disposed) return;
      let breath = Math.sin(t * (1.45 + mix.listen * 0.7)) * (0.008 + mix.listen * 0.011) + mix.speak * e * 0.026;
      breath = Math.max(-0.03, Math.min(0.03, breath)); // prompt §6 cap
      const r = Math.min(w * 0.253, h * 0.325) * (1 + breath);
      const cx = w * 0.5 + pointerX * 5;
      const cy = h * 0.48 + pointerY * 4;
      ctx.clearRect(0, 0, w, h);
      const space = ctx.createRadialGradient(cx - r * 0.5, cy - r * 0.5, 0, cx, cy, r * 2);
      space.addColorStop(0, '#0b2342');
      space.addColorStop(0.5, '#081426');
      space.addColorStop(1, '#040a18');
      ctx.fillStyle = space;
      ctx.fillRect(0, 0, w, h);
      if (!simple) {
        STARS.forEach((s, i) => {
          const a = (0.06 + s.z * 0.23) * (0.72 + 0.28 * Math.sin(t * 0.45 + i));
          ctx.fillStyle = `rgba(162,202,229,${a})`;
          ctx.beginPath();
          ctx.arc(s.x * w, s.y * h, s.z > 0.8 ? 0.85 : 0.4, 0, Math.PI * 2);
          ctx.fill();
        });
        const floor = ctx.createRadialGradient(cx, cy + r * 1.31, 0, cx, cy + r * 1.31, r * 0.88);
        floor.addColorStop(0, 'rgba(49,134,190,.17)');
        floor.addColorStop(1, 'rgba(10,50,100,0)');
        ctx.save();
        ctx.translate(0, cy + r * 1.31);
        ctx.scale(1, 0.16);
        ctx.translate(0, -cy - r * 1.31);
        ctx.fillStyle = floor;
        ctx.fillRect(cx - r, cy + r * 0.3, r * 2, r * 2);
        ctx.restore();
      }
      halo(cx, cy, r, t, e, inp);
      ribbon(cx, cy, r, t, false, e);
      if (texReady === 2 && day && night) {
        renderSphere();
        ctx.drawImage(raster, cx - r, cy - r, r * 2, r * 2);
      } else {
        // Loading — or textures failed (texFailed): the reference's
        // gradient-disc fallback. Never a blank canvas; the halo,
        // ribbons and every surrounding control keep working.
        const fallback = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, 0, cx, cy, r);
        fallback.addColorStop(0, '#1c5a83');
        fallback.addColorStop(1, '#03152b');
        ctx.fillStyle = fallback;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!simple) connections(cx, cy, r, t);
      // Atmosphere rim strokes.
      ctx.beginPath();
      ctx.arc(cx, cy, r + 0.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(124,223,255,.7)';
      ctx.lineWidth = 0.75;
      ctx.shadowColor = '#3395ff';
      ctx.shadowBlur = 8 + mix.speak * e * 12;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 1.5, Math.PI * 0.98, Math.PI * 1.84);
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = 'rgba(162,241,255,.82)';
      ctx.stroke();
      // Thinking: a distinct travelling light on the rim — real work
      // is pending (the machine is in `processing`); no waveform.
      if (mix.think > 0.01) {
        const th = (t * 2.6) % (Math.PI * 2);
        ctx.beginPath();
        ctx.arc(cx, cy, r + 1.5, th - 0.55, th + 0.55);
        ctx.lineWidth = 1.7;
        ctx.strokeStyle = `rgba(140,240,255,${0.8 * mix.think})`;
        ctx.shadowColor = '#42e5f7';
        ctx.shadowBlur = 10;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
      ribbon(cx, cy, r, t, true, e);
    }

    // Static frame for reduced motion: mixes snapped to targets,
    // energies sampled once — no loop, no continuous motion.
    const drawStatic = () => {
      const p = propsRef.current;
      mix.listen = p.mode === 'listening' ? 1 : 0;
      mix.speak = p.mode === 'speaking' ? 1 : 0;
      mix.think = p.mode === 'thinking' ? 1 : 0;
      mix.connect = p.mode === 'connecting' ? 1 : 0;
      const level = p.qaLevels
        ? p.mode === 'speaking' ? p.qaLevels.outputLevel : p.qaLevels.inputLevel
        : (p.levelRef?.current ?? 0);
      const live = p.qaLevels ? p.qaLevels.outputLive : (p.playbackLevelLiveRef?.current ?? false);
      const en = currentEnergies(level, live);
      draw(clock, en.output, en.input);
    };
    drawStaticRef.current = drawStatic;

    // ---- sizing -------------------------------------------------------
    const resize = () => {
      const b = canvas.getBoundingClientRect();
      w = b.width;
      h = b.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (propsRef.current.reducedMotion) drawStatic();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    // ---- suspension: hidden tab or off-screen globe ------------------
    const io = new IntersectionObserver(
      (entries) => { inView = entries[0]?.isIntersecting ?? true; },
      { threshold: 0.05 },
    );
    if (canvas instanceof Element) io.observe(canvas);

    // ---- pointer parallax (mouse only, decorative, prompt §6) ------
    const onPointerMove = (ev: PointerEvent) => {
      if (ev.pointerType !== 'mouse' || propsRef.current.reducedMotion) return;
      const b = canvas.getBoundingClientRect();
      targetX = (ev.clientX - b.left) / b.width - 0.5;
      targetY = (ev.clientY - b.top) / b.height - 0.5;
    };
    const onPointerLeave = () => { targetX = 0; targetY = 0; };
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerleave', onPointerLeave);

    // ---- main loop -----------------------------------------------------
    let raf = 0;
    let last = 0;
    let lastPaint = 0;
    const tick = (ms: number) => {
      raf = requestAnimationFrame(tick);
      if (disposed) return;
      if (propsRef.current.reducedMotion) return; // static frames only
      if (document.hidden || !inView) { last = ms; return; }
      const dt = last ? Math.min((ms - last) / 1000, 0.06) : 0.016;
      last = ms;
      clock += dt;
      const p = propsRef.current;
      const k = 1 - Math.exp(-dt * 4); // mode blending τ≈250 ms
      mix.listen += ((p.mode === 'listening' ? 1 : 0) - mix.listen) * k;
      mix.speak += ((p.mode === 'speaking' ? 1 : 0) - mix.speak) * k;
      mix.think += ((p.mode === 'thinking' ? 1 : 0) - mix.think) * k;
      mix.connect += ((p.mode === 'connecting' ? 1 : 0) - mix.connect) * k;
      // Error/offline settle: rotation calms, all energy decays.
      const settle = p.mode === 'error' || p.mode === 'offline' || p.mode === 'permission' ? 0.5 : 1;
      angle += dt * (5.2 + mix.speak * 2.1 - mix.listen * 1.8) * settle;
      orbit += dt * 0.39 * (1 + 1.8 * mix.connect);
      const level = p.qaLevels
        ? p.mode === 'speaking' ? p.qaLevels.outputLevel : p.qaLevels.inputLevel
        : (p.levelRef?.current ?? 0);
      const live = p.qaLevels ? p.qaLevels.outputLive : (p.playbackLevelLiveRef?.current ?? false);
      const en = currentEnergies(level, live);
      inputE = approachEnergy(inputE, en.input, dt, 0.06, 0.25);
      outputE = approachEnergy(outputE, en.output, dt);
      pointerX += (targetX - pointerX) * k;
      pointerY += (targetY - pointerY) * k;
      if (ms - lastPaint > 40) { // ≤25 fps sphere repaint, as the reference
        // Texture state exposed for QA/screenshots (not user-facing).
        canvas.dataset.tex = texFailed ? 'failed' : String(texReady);
        draw(clock, outputE, inputE);
        lastPaint = ms;
      }
    };
    // The loop always runs; tick() itself no-ops under reduced motion
    // (static frames are drawn on demand), so a live OS-level toggle
    // in either direction behaves correctly.
    raf = requestAnimationFrame(tick);
    if (propsRef.current.reducedMotion) drawStatic();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      drawStaticRef.current = null;
      // Release the big buffers promptly.
      day = null;
      night = null;
    };
    // Setup runs once; dynamic inputs flow through propsRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex flex-col items-center text-center">
      <button
        type="button"
        onClick={onActivate}
        aria-label={ariaLabel ?? `Open Findle AI assistant. ${label}`}
        aria-describedby={statusId}
        className={styles.stage}
        style={{ maxWidth: size }}
      >
        <canvas
          ref={canvasRef}
          className={styles.canvas}
          role="img"
          aria-label="Findle's living Earth — a slowly rotating planet whose light follows the conversation"
        />
        {/* Static fallback, hidden unless the canvas has no usable 2D
            context: the NASA day texture as a plain image.
            Earth imagery: NASA Earth Observatory. */}
        <span
          ref={fallbackRef}
          className={styles.fallbackWrap}
          style={{ display: 'none' }}
          aria-hidden="true"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img decoding="async" src={DAY_SRC} alt="" className={styles.fallbackImg} />
        </span>
      </button>
      <p
        id={statusId}
        role="status"
        aria-live="polite"
        className="mt-4 text-[15px] font-medium text-[#FFFFFF] min-h-[22px]"
      >
        {label}
      </p>
      {/* Mic/output state is also carried in text near the controls
          — never by colour or motion alone. */}
      <span className="sr-only">
        {isMicrophoneActive ? 'Microphone is capturing.' : ''}
        {isMicrophoneMuted ? 'Microphone is off.' : ''}
        {isOutputPlaying ? 'Spoken reply is playing.' : ''}
        {isOutputMuted ? 'Spoken replies are muted.' : ''}
      </span>
    </div>
  );
}
