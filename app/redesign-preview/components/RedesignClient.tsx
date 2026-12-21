// Preview client behaviour — port of Appendix C (site.js) into one client
// component, scoped to the preview container. Two deliberate deviations:
//  1. The "framed preview" block is REMOVED (Appendix C permits this; the
//     preview is not a sandboxed frame, so forms submit for real).
//  2. The site.js VIP-form validation block is NOT ported: both preview VIP
//     forms are React components (Cta VipForm, ComingSoon VipLeadButton)
//     with their own validation and real POSTs. Porting the block as well
//     would double-handle submits.
// Motion state is stored on the preview container (not documentElement) to
// match the scoped CSS (.rd-preview[data-motion='paused']).
'use client';

import { useEffect, useRef, type ReactNode } from 'react';

export default function RedesignClient({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const rootEl = ref.current;
    if (!rootEl) return;
    rootEl.classList.add('js');
    const q = <T extends Element>(sel: string): T | null => rootEl.querySelector<T>(sel);
    const qa = <T extends Element>(sel: string): T[] => [...rootEl.querySelectorAll<T>(sel)];
    const ac = new AbortController();
    const sig = { signal: ac.signal };
    const timers: ReturnType<typeof setTimeout>[] = [];
    const rafs: number[] = [];
    const observers: IntersectionObserver[] = [];
    const wait = (ms: number, fn: () => void) => {
      const t = setTimeout(fn, ms);
      timers.push(t);
      return t;
    };

    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

    /* Header: translucent with blur once the page scrolls */
    const header = q('[data-header]');
    const onScroll = () => header?.classList.toggle('is-scrolled', scrollY > 8);
    addEventListener('scroll', onScroll, { passive: true, ...sig });
    onScroll();

    /* Mobile menu sheet */
    const menu = q<HTMLDialogElement>('[data-menu]');
    const openBtn = q<HTMLButtonElement>('[data-menu-open]');
    if (menu && openBtn) {
      openBtn.addEventListener('click', () => {
        menu.showModal();
        openBtn.setAttribute('aria-expanded', 'true');
      }, sig);
      menu.querySelector('[data-menu-close]')?.addEventListener('click', () => menu.close(), sig);
      menu.addEventListener('close', () => {
        openBtn.setAttribute('aria-expanded', 'false');
        openBtn.focus();
      }, sig);
      menu.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('a')) menu.close();
      }, sig);
    }

    /* Global motion state */
    const store = {
      get: (k: string) => {
        try { return localStorage.getItem(k); } catch { return null; }
      },
      set: (k: string, v: string) => {
        try { localStorage.setItem(k, v); } catch { /* storage unavailable */ }
      },
    };
    let paused = reduce || store.get('findle-motion') === 'paused';
    const listeners: ((p: boolean) => void)[] = [];
    const onMotion = (fn: (p: boolean) => void) => listeners.push(fn);
    const toggles = qa<HTMLButtonElement>('[data-motion-toggle]');
    const setPaused = (v: boolean) => {
      paused = v;
      if (v) rootEl.dataset.motion = 'paused';
      else delete rootEl.dataset.motion;
      toggles.forEach((t) => {
        t.setAttribute('aria-pressed', String(v));
        const label = t.querySelector('.mt-label');
        if (label) label.textContent = v ? 'Play motion' : 'Pause motion';
        if (t.hasAttribute('aria-label')) t.setAttribute('aria-label', v ? 'Play motion' : 'Pause motion');
      });
      listeners.forEach((fn) => fn(v));
    };
    toggles.forEach((toggle) =>
      toggle.addEventListener('click', () => {
        setPaused(!paused);
        store.set('findle-motion', paused ? 'paused' : 'playing');
      }, sig),
    );
    if (paused && !reduce) setPaused(true);

    /* Hero count rises to the real number once */
    const count = q<HTMLElement>('[data-count]');
    if (count && !paused) {
      const end = +count.dataset.count!;
      const t0 = performance.now();
      const dur = 1400;
      const step = (t: number) => {
        const k = Math.min(1, (t - t0) / dur);
        count.textContent = String(Math.round(end * (1 - Math.pow(1 - k, 4))));
        if (k < 1) rafs.push(requestAnimationFrame(step));
      };
      rafs.push(requestAnimationFrame(step));
    }

    /* Ask Findle demo: type the question, scan, answer, next */
    const demo = q<HTMLElement>('[data-demo]');
    if (demo) {
      const qEl = demo.querySelector<HTMLElement>('[data-demo-q]')!;
      const scenes = [...demo.querySelectorAll<HTMLElement>('[data-scene]')];
      const dots = [...demo.querySelectorAll<HTMLElement>('.demo-dots i')];
      let idx = 0;
      let timer = 0;
      let visible = true;
      const waitDemo = (ms: number, fn: () => void) => {
        clearTimeout(timer);
        timer = window.setTimeout(fn, ms);
      };
      const showAnswer = () => {
        demo.dataset.state = 'answer';
        scenes.forEach((s, i) => s.classList.toggle('is-on', i === idx));
        dots.forEach((d, i) => d.classList.toggle('is-on', i === idx));
      };
      const play = () => {
        if (paused || !visible) return;
        const question = scenes[idx].dataset.q ?? '';
        let n = 0;
        demo.dataset.state = 'typing';
        dots.forEach((d, i) => d.classList.toggle('is-on', i === idx));
        const type = () => {
          if (paused || !visible) return;
          qEl.textContent = question.slice(0, ++n);
          if (n < question.length) waitDemo(34 + Math.random() * 40, type);
          else
            waitDemo(350, () => {
              demo.dataset.state = 'scanning';
              waitDemo(1100, () => {
                showAnswer();
                waitDemo(5200, () => {
                  idx = (idx + 1) % scenes.length;
                  play();
                });
              });
            });
        };
        type();
      };
      // Static, complete first answer until motion is allowed
      qEl.textContent = scenes[0].dataset.q ?? '';
      showAnswer();
      if (!paused) wait(1600, () => {
        idx = 1;
        play();
      });
      onMotion((p) => {
        if (p) {
          clearTimeout(timer);
          qEl.textContent = scenes[idx].dataset.q ?? '';
          showAnswer();
        } else wait(2500, () => {
          idx = (idx + 1) % scenes.length;
          play();
        });
      });
      const io = new IntersectionObserver(([e]) => {
        const was = visible;
        visible = e.isIntersecting;
        if (visible && !was && !paused) wait(600, play);
        if (!visible) {
          clearTimeout(timer);
          qEl.textContent = scenes[idx].dataset.q ?? '';
          showAnswer();
        }
      });
      if (demo instanceof Element) io.observe(demo);
      observers.push(io);
    }

    /* Tower: floors draw in one by one on a 9s loop (WAAPI) */
    const tower = q<HTMLElement>('.tower');
    if (tower && !reduce) {
      const C = 9000;
      const anims: Animation[] = [];
      const floors = [...tower.querySelectorAll<HTMLElement>('.floor')];
      floors.forEach((f, i) => {
        const a = (i * 260) / C;
        const b = (i * 260 + 520) / C;
        f.querySelectorAll('[pathLength]').forEach((path) => {
          anims.push(
            path.animate(
              [
                { strokeDashoffset: 1, offset: 0 },
                { strokeDashoffset: 1, offset: a },
                { strokeDashoffset: 0, offset: b },
                { strokeDashoffset: 0, offset: 1 },
              ],
              { duration: C, iterations: Infinity, easing: 'linear' },
            ),
          );
        });
        anims.push(
          f.animate(
            [
              { opacity: 0, offset: 0 },
              { opacity: 0, offset: a },
              { opacity: 1, offset: Math.min(b, a + 0.02) },
              { opacity: 1, offset: 0.84 },
              { opacity: 0, offset: 0.94 },
              { opacity: 0, offset: 1 },
            ],
            { duration: C, iterations: Infinity },
          ),
        );
        f.querySelectorAll('[pathLength]').forEach((path) => {
          (path as HTMLElement).style.strokeDasharray = '1';
        });
      });
      const top = (floors.length * 260 + 400) / C;
      const crane = tower.querySelector('.crane');
      if (crane) {
        anims.push(
          crane.animate(
            [
              { opacity: 0, offset: 0 },
              { opacity: 0, offset: top },
              { opacity: 1, offset: top + 0.04 },
              { opacity: 1, offset: 0.84 },
              { opacity: 0, offset: 0.94 },
              { opacity: 0, offset: 1 },
            ],
            { duration: C, iterations: Infinity },
          ),
        );
      }
      const scan = tower.querySelector('.tower-scan');
      if (scan) {
        anims.push(
          scan.animate(
            [
              { transform: 'translateY(476px)', opacity: 0, offset: 0 },
              { opacity: 0.9, offset: 0.03 },
              { transform: 'translateY(178px)', opacity: 0.9, offset: top },
              { transform: 'translateY(178px)', opacity: 0, offset: top + 0.05 },
              { transform: 'translateY(178px)', opacity: 0, offset: 1 },
            ],
            { duration: C, iterations: Infinity, easing: 'linear' },
          ),
        );
      }
      const sync = (p: boolean) => anims.forEach((a) => (p ? a.pause() : a.play()));
      if (paused) sync(true);
      onMotion(sync);
      // Perf-fix step 5: pause the 9s tower loop while it is off-screen.
      if ('IntersectionObserver' in window) {
        const tio = new IntersectionObserver(([e]) => {
          if (!paused) (e.isIntersecting ? anims.forEach((a) => a.play()) : anims.forEach((a) => a.pause()));
        });
        if (tower instanceof Element) tio.observe(tower);
        observers.push(tio);
      }
    }

    /* Pause off-screen animations (perf-fix steps 4–5): radar sweep and
       marquee tracks run only while their section is in view. The class
       is toggled here; the CSS pauses the animations. */
    if ('IntersectionObserver' in window) {
      const pio = new IntersectionObserver(
        (entries) =>
          entries.forEach((e) => {
            (e.target as HTMLElement).classList.toggle('is-inview', e.isIntersecting);
          }),
        { rootMargin: '200px 0px' },
      );
      qa<HTMLElement>('[data-pause-offscreen]').forEach((el) => { if (el instanceof Element) pio.observe(el); });
      observers.push(pio);
    }

    /* Explore wiring lives in ExploreClient.tsx (separate chunk,
       lazy-initialised when #explore nears the viewport). */

    /* Sticky mobile action bar */
    const bar = q<HTMLElement>('[data-mobile-bar]');
    const heroEl = q<HTMLElement>('.hero');
    if (bar && heroEl && 'IntersectionObserver' in window) {
      const bio = new IntersectionObserver(([e]) => bar.classList.toggle('is-shown', !e.isIntersecting), {
        rootMargin: '-40% 0px 0px 0px',
      });
      if (heroEl instanceof Element) bio.observe(heroEl);
      observers.push(bio);
    } else if (bar) bar.classList.add('is-shown');

    /* Cursor spotlight on cards (perf-fix step 6: cache the rect per
       element instead of reading layout on every pointermove). */
    if (fine && !reduce) {
      const rects = new WeakMap<HTMLElement, DOMRect>();
      const cacheRect = (el: HTMLElement) => rects.set(el, el.getBoundingClientRect());
      qa<HTMLElement>('[data-spot]').forEach((el) => {
        cacheRect(el);
        el.addEventListener('pointerenter', () => cacheRect(el), { passive: true, ...sig });
        el.addEventListener('pointermove', (e) => {
          const r = rects.get(el) ?? el.getBoundingClientRect();
          el.style.setProperty('--x', `${e.clientX - r.left}px`);
          el.style.setProperty('--y', `${e.clientY - r.top}px`);
        }, { passive: true, ...sig });
      });
      addEventListener('resize', () => qa<HTMLElement>('[data-spot]').forEach(cacheRect), { passive: true, ...sig });
    }

    /* Reveal sections once as they arrive */
    const reveals = qa<HTMLElement>('[data-reveal], [data-reveal-group]');
    qa<HTMLElement>('[data-reveal-group]').forEach((g) =>
      [...g.children].forEach((c, i) => (c as HTMLElement).style.setProperty('--i', String(i))),
    );
    if (reduce || !('IntersectionObserver' in window)) reveals.forEach((el) => el.classList.add('is-in'));
    else {
      const io = new IntersectionObserver(
        (entries) =>
          entries.forEach((e) => {
            if (e.isIntersecting) {
              e.target.classList.add('is-in');
              io.unobserve(e.target);
            }
          }),
        { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
      );
      reveals.forEach((el) => { if (el instanceof Element) io.observe(el); });
      observers.push(io);
    }

    /* Suggested questions fill the input */
    const ask = rootEl.querySelector<HTMLInputElement>('#ask-q');
    if (ask) {
      const mqNarrow = matchMedia('(max-width: 559px), (min-width: 1024px) and (max-width: 1279px)');
      const longPh = ask.placeholder;
      const setPh = () => {
        ask.placeholder = mqNarrow.matches ? ask.dataset.shortPlaceholder ?? longPh : longPh;
      };
      mqNarrow.addEventListener('change', setPh, sig);
      setPh();
      qa<HTMLButtonElement>('[data-q]').forEach((b) =>
        b.addEventListener('click', () => {
          ask.value = b.dataset.q ?? '';
          ask.focus();
          ask.setSelectionRange(ask.value.length, ask.value.length);
        }, sig),
      );
    }

    /* Suggested questions rotate (Nov 24, 2026): the hero shows one
       window of the pool at a time; every 6 seconds the window advances
       so the ideas keep changing. The click handler above reads
       b.dataset.q at click time, so updating the buttons in place is
       enough — a rotated chip fills the input with its new question.
       Rotation respects the motion pause toggle and a hidden tab. */
    const chipsList = q<HTMLElement>('[data-suggested-questions]');
    if (chipsList) {
      try {
        const pool: unknown = JSON.parse(chipsList.dataset.suggestedQuestions || '[]');
        const chipBtns = [...chipsList.querySelectorAll<HTMLButtonElement>('[data-q]')];
        if (Array.isArray(pool) && pool.length > chipBtns.length && chipBtns.length > 0) {
          let offset = 0;
          const rotate = () => {
            if (paused || document.hidden) return;
            offset = (offset + chipBtns.length) % pool.length;
            chipBtns.forEach((b, i) => {
              const nextQ = pool[(offset + i) % pool.length];
              if (typeof nextQ === 'string') {
                b.dataset.q = nextQ;
                b.textContent = nextQ;
              }
            });
          };
          // clearTimeout in the cleanup below also clears an interval
          // id in the browser timer pool — the rotation stops with the
          // rest of this effect's timers.
          timers.push(window.setInterval(rotate, 6000) as unknown as ReturnType<typeof setTimeout>);
        }
      } catch { /* malformed pool — the server-rendered window stays */ }
    }

    /* Coming soon rail */
    const rail = q<HTMLElement>('[data-rail]');
    const prev = q<HTMLButtonElement>('[data-rail-prev]');
    const next = q<HTMLButtonElement>('[data-rail-next]');
    if (rail && prev && next) {
      // Perf-fix step 6: cache the step width (one layout read) instead
      // of measuring on every click.
      let stepW = 320;
      const measureStep = () => {
        const item = rail.querySelector('.rail-item');
        stepW = item ? item.getBoundingClientRect().width + parseFloat(getComputedStyle(rail).columnGap || '0') : 320;
      };
      measureStep();
      const update = () => {
        prev.disabled = rail.scrollLeft < 4;
        next.disabled = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 4;
      };
      prev.addEventListener('click', () => rail.scrollBy({ left: -stepW, behavior: reduce ? 'auto' : 'smooth' }), sig);
      next.addEventListener('click', () => rail.scrollBy({ left: stepW, behavior: reduce ? 'auto' : 'smooth' }), sig);
      rail.addEventListener('scroll', update, { passive: true, ...sig });
      addEventListener('resize', () => { measureStep(); update(); }, sig);
      update();
    }

    /* Footer columns collapse on phones */
    if (matchMedia('(max-width: 899px)').matches) {
      qa('.fcol').forEach((d) => d.removeAttribute('open'));
    }

    return () => {
      ac.abort();
      timers.forEach(clearTimeout);
      rafs.forEach(cancelAnimationFrame);
      observers.forEach((o) => o.disconnect());
    };
  }, []);

  return (
    <div ref={ref} className="rd-preview">
      {children}
    </div>
  );
}
