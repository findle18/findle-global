'use client';

// Canvas graphics ported VERBATIM from finder-global-demo.html (approved
// homepage) — silk ribbon, geodesic mesh sphere, dotted globe. Do not
// redraw. All canvases are aria-hidden decorative; every animation
// respects prefers-reduced-motion (static first frame when reduced).
import { useEffect, useRef } from 'react';

/* ---------- silk ribbon (hero background) ---------- */
export function SilkCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const x = c.getContext('2d');
    if (!x) return;
    let w = 0;
    let h = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let t = 0;
    let raf = 0;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function size() {
      w = c!.clientWidth;
      h = c!.clientHeight;
      c!.width = w * dpr;
      c!.height = h * dpr;
      x!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    size();
    window.addEventListener('resize', size);
    function draw() {
      x!.clearRect(0, 0, w, h);
      const N = 64;
      for (let i = 0; i < N; i++) {
        const p = i / (N - 1) - 0.5;
        x!.beginPath();
        for (let s = 0; s <= 120; s++) {
          const u = s / 120;
          const X = -40 + u * (w + 80);
          const center = h * 1.02 - u * h * 0.62 + Math.sin(u * 2.6 + t * 0.5) * 46;
          const width = 260 * Math.sin(u * Math.PI * 1.35 + t * 0.35 + 0.5);
          const Y = center + p * width + Math.sin(u * 9 + p * 3 - t) * 4;
          if (s) x!.lineTo(X, Y);
          else x!.moveTo(X, Y);
        }
        const g = x!.createLinearGradient(0, 0, w, 0);
        const a = 0.035 + 0.075 * Math.max(1 - Math.abs(p) * 1.6, 0);
        g.addColorStop(0, 'rgba(11,21,51,0)');
        g.addColorStop(0.25, `rgba(11,21,51,${a})`);
        g.addColorStop(0.62, `rgba(10,170,195,${a * 1.6})`);
        g.addColorStop(0.92, `rgba(11,21,51,${a * 0.6})`);
        g.addColorStop(1, 'rgba(11,21,51,0)');
        x!.strokeStyle = g;
        x!.lineWidth = Math.abs(p) > 0.47 ? 1.4 : 0.8;
        x!.stroke();
      }
      t += 0.006;
      if (!reduce) raf = requestAnimationFrame(draw);
    }
    draw();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', size);
    };
  }, []);
  return <canvas ref={ref} className="fw-silk" aria-hidden="true" />;
}

/* ---------- geodesic mesh sphere (hero, logo-ring style) ---------- */
export function MeshSphereCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const x = c.getContext('2d');
    if (!x) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let S = 0;
    let raf = 0;
    function size() {
      S = c!.clientWidth;
      c!.width = S * dpr;
      c!.height = S * dpr;
      x!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    size();
    window.addEventListener('resize', size);

    // icosahedron, subdivided once -> 42 nodes, 120 edges (same density as the logo)
    const t = (1 + Math.sqrt(5)) / 2;
    let V: number[][] = [
      [-1, t, 0],
      [1, t, 0],
      [-1, -t, 0],
      [1, -t, 0],
      [0, -1, t],
      [0, 1, t],
      [0, -1, -t],
      [0, 1, -t],
      [t, 0, -1],
      [t, 0, 1],
      [-t, 0, -1],
      [-t, 0, 1],
    ];
    const F: number[][] = [
      [0, 11, 5],
      [0, 5, 1],
      [0, 1, 7],
      [0, 7, 10],
      [0, 10, 11],
      [1, 5, 9],
      [5, 11, 4],
      [11, 10, 2],
      [10, 7, 6],
      [7, 1, 8],
      [3, 9, 4],
      [3, 4, 2],
      [3, 2, 6],
      [3, 6, 8],
      [3, 8, 9],
      [4, 9, 5],
      [2, 4, 11],
      [6, 2, 10],
      [8, 6, 7],
      [9, 8, 1],
    ];
    const norm = (v: number[]) => {
      const l = Math.hypot(...v);
      return v.map((a) => a / l);
    };
    V = V.map(norm);
    const cache: Record<string, number> = {};
    const mid = (a: number, b: number) => {
      const k = a < b ? a + '_' + b : b + '_' + a;
      if (cache[k] == null) {
        cache[k] = V.length;
        V.push(norm(V[a].map((q, i) => (q + V[b][i]) / 2)));
      }
      return cache[k];
    };
    const F2: number[][] = [];
    for (const [a, b, d] of F) {
      const ab = mid(a, b);
      const bd = mid(b, d);
      const da = mid(d, a);
      F2.push([a, ab, da], [b, bd, ab], [d, da, bd], [ab, bd, da]);
    }
    const E = new Set<string>();
    for (const [a, b, d] of F2)
      for (const [p, q] of [
        [a, b],
        [b, d],
        [d, a],
      ])
        E.add(p < q ? p + '_' + q : q + '_' + p);
    const edges = [...E].map((k) => k.split('_').map(Number));
    // original 12 vertices are the big nodes; midpoints get smaller ones, like the logo
    const big = (i: number) => i < 12;

    // logo gradient: deep indigo (left) -> blue -> cyan (right)
    const stops = [
      [27, 31, 107],
      [43, 96, 196],
      [34, 224, 242],
    ];
    const col = (u: number, a = 1) => {
      u = Math.min(Math.max(u, 0), 1);
      const s = u < 0.5 ? 0 : 1;
      const f = u < 0.5 ? u * 2 : (u - 0.5) * 2;
      const A = stops[s];
      const B = stops[s + 1];
      return `rgba(${A.map((v, i) => Math.round(v + (B[i] - v) * f)).join(',')},${a})`;
    };

    let ry = 0;
    const rx = -0.35;
    let tx = 0;
    let ty = 0;
    const stage = c.parentElement;
    const onMove = (e: PointerEvent) => {
      if (!stage) return;
      const r = stage.getBoundingClientRect();
      tx = ((e.clientX - r.left) / r.width - 0.5) * 0.6;
      ty = ((e.clientY - r.top) / r.height - 0.5) * 0.4;
    };
    const onLeave = () => {
      tx = 0;
      ty = 0;
    };
    stage?.addEventListener('pointermove', onMove);
    stage?.addEventListener('pointerleave', onLeave);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function draw() {
      x!.clearRect(0, 0, S, S);
      const R = S * 0.4;
      const cx = S / 2;
      const cy = S / 2 + Math.sin(Date.now() / 1400) * 7;
      const ay = ry + tx;
      const ax = rx + ty;
      const P = V.map(([vx, vy, vz]) => {
        const X = vx * Math.cos(ay) + vz * Math.sin(ay);
        const Z = -vx * Math.sin(ay) + vz * Math.cos(ay);
        const Y = vy;
        const Y2 = Y * Math.cos(ax) - Z * Math.sin(ax);
        const Z2 = Y * Math.sin(ax) + Z * Math.cos(ax);
        return [cx + X * R, cy + Y2 * R, Z2]; // Z2 > 0 = facing viewer
      });
      // back edges first, then front edges
      const sorted = edges.map(([a, b]) => [a, b, (P[a][2] + P[b][2]) / 2]).sort((m, n) => m[2] - n[2]);
      x!.lineCap = 'round';
      for (const [a, b, z] of sorted) {
        const A = P[a];
        const B = P[b];
        const front = (z + 1) / 2; // 0 back .. 1 front
        const g = x!.createLinearGradient(A[0], 0, B[0], 0);
        const al = 0.12 + 0.78 * front * front;
        g.addColorStop(0, col((A[0] - cx + R) / (2 * R), al));
        g.addColorStop(1, col((B[0] - cx + R) / (2 * R), al));
        x!.strokeStyle = g;
        // the logo uses doubled strokes on its main struts
        if (front > 0.55 && big(a) !== big(b)) {
          const dx = B[0] - A[0];
          const dy = B[1] - A[1];
          const l = Math.hypot(dx, dy) || 1;
          const ox = (-dy / l) * 1.6;
          const oy = (dx / l) * 1.6;
          x!.lineWidth = 1.3;
          x!.beginPath();
          x!.moveTo(A[0] + ox, A[1] + oy);
          x!.lineTo(B[0] + ox, B[1] + oy);
          x!.moveTo(A[0] - ox, A[1] - oy);
          x!.lineTo(B[0] - ox, B[1] - oy);
          x!.stroke();
        } else {
          x!.lineWidth = 0.8 + 1.4 * front;
          x!.beginPath();
          x!.moveTo(A[0], A[1]);
          x!.lineTo(B[0], B[1]);
          x!.stroke();
        }
      }
      // nodes: hollow rings with white centres, as in the logo
      const order = P.map((p, i) => i).sort((i, j) => P[i][2] - P[j][2]);
      for (const i of order) {
        const [px, py, z] = P[i];
        const front = (z + 1) / 2;
        const r = (big(i) ? 7 : 4.2) * (0.55 + 0.55 * front);
        x!.fillStyle = `rgba(255,255,255,${0.4 + 0.6 * front})`;
        x!.strokeStyle = col((px - cx + R) / (2 * R), 0.2 + 0.8 * front);
        x!.lineWidth = big(i) ? 2.4 : 1.8;
        x!.beginPath();
        x!.arc(px, py, r, 0, Math.PI * 2);
        x!.fill();
        x!.stroke();
        if (big(i) && front > 0.8) {
          x!.fillStyle = 'rgba(66,229,247,.18)';
          x!.beginPath();
          x!.arc(px, py, r + 6, 0, Math.PI * 2);
          x!.fill();
        }
      }
      ry += 0.0028;
      if (!reduce) raf = requestAnimationFrame(draw);
    }
    draw();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', size);
      stage?.removeEventListener('pointermove', onMove);
      stage?.removeEventListener('pointerleave', onLeave);
    };
  }, []);
  return <canvas ref={ref} className="fw-mesh" aria-hidden="true" />;
}

/* ---------- dotted globe (Ontario live, UAE / India / UK coming) ---------- */
export function GlobeCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const x = c.getContext('2d');
    if (!x) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let S = 0;
    let raf = 0;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Nov 28 fix (rotation robustness): rotation used to advance 0.006 rad
    // per animation frame, so its speed depended on the frame rate — at
    // ~3 fps (loaded machine / software rendering) one turn took ~5 min
    // and over a 40 s check the globe looked static, and a backgrounded
    // tab (rAF paused) froze it outright. Rotation is now time-based:
    // one turn every 15 s regardless of frame rate, and when a paused
    // tab comes back the globe is simply at the correct angle.
    // A single bad frame is caught so it can never silently kill the loop.
    const ROT_PERIOD_MS = 15000;
    const t0 = performance.now();
    const rot0 = 1.2;
    let rot = rot0;
    function size() {
      S = c!.clientWidth;
      c!.width = S * dpr;
      c!.height = S * dpr;
      x!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    size();
    window.addEventListener('resize', size);
    const land = (lat: number, lon: number) =>
      Math.sin(lat * 2.1 + 1) * Math.cos(lon * 1.7) + Math.sin(lon * 3.3 + lat) * 0.6 + Math.cos(lat * 4 - lon * 0.8) * 0.4 > 0.35;
    const pts: [number, number, boolean][] = [];
    for (let lat = -80; lat <= 80; lat += 4) {
      const n = Math.max(6, Math.round(90 * Math.cos((lat * Math.PI) / 180)));
      for (let k = 0; k < n; k++) {
        const lon = (k / n) * 360 - 180;
        const la = (lat * Math.PI) / 180;
        const lo = (lon * Math.PI) / 180;
        pts.push([la, lo, land(la, lo)]);
      }
    }
    const R2 = Math.PI / 180;
    const home: [number, number] = [43.65 * R2, -79.38 * R2]; // Toronto
    const next = [
      [25.2, 55.27],
      [19.08, 72.88],
      [51.5, -0.12],
    ].map(([a, b]) => [a * R2, b * R2] as [number, number]); // Dubai, Mumbai, London
    const tilt = 0.35;
    function proj(lat: number, lon: number): [number, number, number] {
      const cl = Math.cos(lat);
      const X0 = cl * Math.sin(lon + rot);
      const Y0 = Math.sin(lat);
      const Z0 = cl * Math.cos(lon + rot);
      const Y = Y0 * Math.cos(tilt) - Z0 * Math.sin(tilt);
      const Z = Y0 * Math.sin(tilt) + Z0 * Math.cos(tilt);
      const R = S * 0.42;
      return [S / 2 + X0 * R, S / 2 - Y * R, Z];
    }
    function drawFrame() {
      // Time-based angle: one turn per ROT_PERIOD_MS at any frame rate.
      rot = rot0 + ((performance.now() - t0) / ROT_PERIOD_MS) * Math.PI * 2;
      x!.clearRect(0, 0, S, S);
      const R = S * 0.42;
      const g = x!.createRadialGradient(S * 0.4, S * 0.35, R * 0.1, S / 2, S / 2, R * 1.05);
      g.addColorStop(0, '#fff');
      g.addColorStop(0.8, '#DDF0F6');
      g.addColorStop(1, '#C0DFE9');
      x!.fillStyle = g;
      x!.beginPath();
      x!.arc(S / 2, S / 2, R, 0, Math.PI * 2);
      x!.fill();
      x!.strokeStyle = 'rgba(11,21,51,.08)';
      x!.stroke();
      for (const [la, lo, l] of pts) {
        const [px, py, z] = proj(la, lo);
        if (z < 0) continue;
        // Nov 28 fix: dots were near-invisible on white (land max alpha
        // 0.66, sea 0.05). Darker alphas + larger land dots so the globe
        // reads at a glance, still only navy/teal/cyan tints.
        x!.fillStyle = l ? `rgba(11,21,51,${0.3 + 0.55 * z})` : `rgba(11,21,51,${0.08 + 0.1 * z})`;
        x!.beginPath();
        x!.arc(px, py, l ? 1.8 : 1.1, 0, Math.PI * 2);
        x!.fill();
      }
      const H = proj(...home);
      x!.lineWidth = 1.3;
      // Nov 28 fix: the dashed arcs were static, so nothing on the globe
      // visibly moved except the very slow rotation. The dash offset
      // crawls along each arc (a travelling pulse toward each market).
      x!.lineDashOffset = -(Date.now() / 30) % 9;
      for (const n of next) {
        const P = proj(...n);
        if (H[2] < 0 && P[2] < 0) continue;
        const mx = (H[0] + P[0]) / 2;
        const my = (H[1] + P[1]) / 2 - 70;
        x!.setLineDash([4, 5]);
        x!.strokeStyle = 'rgba(10,142,163,.75)';
        x!.beginPath();
        x!.moveTo(H[0], H[1]);
        x!.quadraticCurveTo(mx, my, P[0], P[1]);
        x!.stroke();
        x!.setLineDash([]);
        if (P[2] >= 0) {
          x!.fillStyle = 'rgba(11,21,51,.85)';
          x!.beginPath();
          x!.arc(P[0], P[1], 3, 0, Math.PI * 2);
          x!.fill();
        }
      }
      if (H[2] >= 0) {
        const pulse = 8 + 6 * Math.abs(Math.sin(Date.now() / 600));
        x!.fillStyle = 'rgba(66,229,247,.25)';
        x!.beginPath();
        x!.arc(H[0], H[1], pulse, 0, Math.PI * 2);
        x!.fill();
        x!.fillStyle = '#42E5F7';
        x!.beginPath();
        x!.arc(H[0], H[1], 4, 0, Math.PI * 2);
        x!.fill();
        x!.font = '500 11px "Source Code Pro", monospace';
        x!.fillStyle = '#0B1533';
        x!.fillText('ONTARIO · LIVE', H[0] + 12, H[1] - 10);
      }
    }
    function draw() {
      try {
        drawFrame();
      } catch (err) {
        // A single bad frame must never silently kill the loop.
        console.error('[GlobeCanvas] draw failed, loop continues', err);
      }
      // Deviation from the demo: the demo globe looped even under
      // prefers-reduced-motion. The brief says turn off every animation,
      // so a reduced-motion device gets one static frame.
      if (!reduce) raf = requestAnimationFrame(draw);
    }
    draw();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', size);
    };
  }, []);
  return <canvas ref={ref} className="fw-globe" aria-hidden="true" />;
}
