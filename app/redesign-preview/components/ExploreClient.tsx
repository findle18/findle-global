// Explore Ontario client wiring — split out of RedesignClient (perf-fix
// step 7: this chunk loads separately) and initialised lazily: nothing here
// runs until the #explore section is near the viewport (step 4). The pins
// and the first 30 list rows stay server-rendered — this file only wires
// behaviour onto them.
//
// Perf-fix behaviours in this file:
//  - Mobile clustering (step 2): below 768px, pins within ~36px group into
//    one cluster button with a count; tap expands to a list in the map card.
//    Desktop keeps individual pins. Cluster geometry is computed once per
//    layout (batched getBoundingClientRect reads), never inside input
//    handlers (step 6).
//  - List trim / Show more (step 3): extra rows arrive as JSON in a
//    <script type="application/json" data-xlist-data> and are built 30 at
//    a time on demand.
//  - No forced reflows (step 6): apply()/select() never read layout; the
//    card swap animation restarts via double requestAnimationFrame instead
//    of `void card.offsetWidth`. Range min/max are cached at init.
//  - The summary counts matching PINS (all 120 plotted), not just the
//    rendered rows, so it stays true while the list is trimmed.
//  - List views (change #2, 2026-11-24): the list now carries the FULL
//    catalogue, decoupled from the pins. Tabs ([data-xtab]) filter rows
//    on top of the status/budget filters: Upcoming via the server-set
//    data-upcoming flag; Recently launched via data-added within
//    RECENT_MS, re-sorting the list by created_at ASCENDING (rows with
//    no date go last). Other tabs restore the default price order via
//    data-ord. Because a pin's row may not be built yet, select() and
//    the cluster list build it on demand from the JSON payload
//    (ensureRow) instead of leaving the map card empty.
'use client';

import { useEffect } from 'react';

const CLUSTER_PX = 36; // min centre-to-centre separation for mobile tap targets
const PAGE_SIZE = 30;
// Keep in sync with RECENT_MS in ../lib/data (14 days).
const RECENT_MS = 14 * 24 * 3600 * 1000;

interface XRowData {
  slug: string;
  name: string;
  city: string;
  builder: string;
  image: string | null;
  num: number | null;
  statusKey: string;
  statusLabel: string;
  priceLines: string[] | null;
  priceBasis: string | null;
  added: number;
  upcoming: boolean;
  ord: number;
}

export default function ExploreClient() {
  useEffect(() => {
    const ex = document.querySelector<HTMLElement>('.rd-preview [data-explore]');
    if (!ex) return;
    const ac = new AbortController();
    const sig = { signal: ac.signal };
    let wired = false;

    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
    const mobileMQ = matchMedia('(max-width: 767px)');

    const wire = () => {
      if (wired) return;
      wired = true;
      const range = ex.querySelector<HTMLInputElement>('[data-budget]')!;
      const out = ex.querySelector<HTMLElement>('[data-budget-out]')!;
      const tba = ex.querySelector<HTMLInputElement>('[data-tba]')!;
      const summary = ex.querySelector<HTMLElement>('[data-summary]')!;
      const card = ex.querySelector<HTMLElement>('[data-map-card]')!;
      const list = ex.querySelector<HTMLUListElement>('[data-xlist]')!;
      const chips = [...ex.querySelectorAll<HTMLButtonElement>('[data-filter]')];
      const tabBtns = [...ex.querySelectorAll<HTMLButtonElement>('[data-xtab]')];
      const emptyNote = ex.querySelector<HTMLElement>('[data-list-empty]');
      const moreBtn = ex.querySelector<HTMLButtonElement>('[data-show-more]');
      const pinsBox = ex.querySelector<HTMLElement>('.pins');
      card.id = 'map-card';
      const rangeMin = +range.min;
      const rangeMax = +range.max;
      const fmt = (n: number) => '$' + Math.round(n).toLocaleString('en-CA');
      let statusFilter = 'all';
      let tab = 'all';
      let shown = +range.value;
      let raf = 0;
      let active: string | null = null;

      const pins = () => [...ex.querySelectorAll<HTMLButtonElement>('[data-pin]')];
      const rows = () => [...ex.querySelectorAll<HTMLLIElement>('[data-row]')];
      const clusters = () => [...ex.querySelectorAll<HTMLButtonElement>('[data-cluster]')];

      const matches = (el: HTMLElement) => {
        const price = el.dataset.price ? +el.dataset.price : null;
        const okStatus = statusFilter === 'all' || el.dataset.status === statusFilter;
        const okPrice = price === null ? tba.checked : price <= +range.value;
        return okStatus && okPrice;
      };

      // List views (change #2): the active tab restricts ROWS only —
      // the map pins keep the status/budget behaviour they always had.
      const tabOk = (el: HTMLElement) => {
        if (tab === 'upcoming') return el.dataset.upcoming === '1';
        if (tab === 'recent') {
          const added = el.dataset.added ? +el.dataset.added : 0;
          return added > 0 && Date.now() - added <= RECENT_MS;
        }
        return true;
      };
      const rowMatches = (el: HTMLElement) => matches(el) && tabOk(el);

      // Reorder the list DOM: Recently launched sorts by created_at
      // ascending (dateless rows last); every other view restores the
      // default price order recorded in data-ord.
      const sortList = () => {
        const items = rows();
        const ord = (el: HTMLElement) => +(el.dataset.ord ?? 0);
        items.sort((a, b) =>
          tab === 'recent'
            ? (+(a.dataset.added ?? 0) || Infinity) - (+(b.dataset.added ?? 0) || Infinity) ||
              ord(a) - ord(b)
            : ord(a) - ord(b),
        );
        items.forEach((el) => list.appendChild(el));
      };

      const select = (slug: string | null, fromUser: boolean) => {
        active = slug;
        pins().forEach((p) => p.classList.toggle('is-active', p.dataset.pin === slug));
        rows().forEach((r) => r.classList.toggle('is-active', r.dataset.row === slug));
        // The list is the full catalogue now: a pin's row may not be
        // built yet — build it on demand so the map card still fills.
        let row = rows().find((r) => r.dataset.row === slug);
        if (!row && slug) row = ensureRow(slug) ?? undefined;
        if (!row) {
          card.innerHTML = '';
          return;
        }
        const img = row.querySelector('img')?.getAttribute('src') ?? '';
        const link = row.querySelector<HTMLAnchorElement>('.xrow-link')!;
        card.innerHTML = `<img decoding="async" src="${img}" alt="" onerror="this.onerror=null;this.src='/fallback-navy.jpg'"><span class="mc-name">${link.textContent}</span><span class="mc-meta">${row.querySelector('.xrow-meta')?.textContent ?? ''}</span><span class="mc-end">${row.querySelector('.price')?.outerHTML ?? ''}${row.querySelector('.chip')?.outerHTML ?? ''}<a class="mc-link" href="${link.href}">View project<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a></span>`;
        if (fromUser && !reduce) {
          // Restart the swap animation without a forced reflow
          // (no offsetWidth read — double rAF instead).
          card.classList.remove('is-swap');
          requestAnimationFrame(() =>
            requestAnimationFrame(() => card.classList.add('is-swap')),
          );
        }
      };

      const apply = () => {
        const v = +range.value;
        range.style.setProperty('--p', `${((v - rangeMin) / (rangeMax - rangeMin)) * 100}%`);
        range.setAttribute('aria-valuetext', `Up to ${fmt(v)}`);
        let priced = 0;
        let tbaCount = 0;
        pins().forEach((p) => {
          const on = matches(p);
          p.classList.toggle('is-off', !on);
          p.tabIndex = on ? 0 : -1;
          if (on) (p.dataset.price ? priced++ : tbaCount++);
        });
        let visibleRows = 0;
        rows().forEach((r) => {
          r.hidden = !rowMatches(r);
          if (!r.hidden) visibleRows++;
        });
        if (emptyNote) emptyNote.hidden = visibleRows > 0;
        // Cluster counts follow the filter (step 2).
        clusters().forEach((c) => {
          const members = (c.dataset.members ?? '').split(',').filter(Boolean);
          const on = members.filter((slug) => {
            const pin = ex.querySelector<HTMLButtonElement>(`[data-pin="${slug}"]`);
            return pin && matches(pin);
          });
          c.hidden = on.length === 0;
          const countEl = c.querySelector('.pin-count');
          if (countEl) countEl.textContent = String(on.length);
          c.setAttribute(
            'aria-label',
            `${on.length} projects near ${c.dataset.city ?? 'this area'}. Activate to list them.`,
          );
          c.dataset.onCount = String(on.length);
        });
        const total = priced + tbaCount;
        // Item 6 (Google Maps): with no schematic pins the summary
        // counts matching LIST rows instead — otherwise it would read
        // "Nothing matches yet" while rows are visible.
        const hasSchematicPins = pins().length > 0;
        summary.innerHTML = !hasSchematicPins
          ? visibleRows
            ? `<b>${visibleRows}</b> ${visibleRows === 1 ? 'project matches' : 'projects match'} this view.`
            : 'Nothing matches yet. Try a higher budget or another status.'
          : total
            ? `<b>${priced}</b> ${priced === 1 ? 'project starts' : 'projects start'} at ${fmt(v)} or less${tba.checked && tbaCount ? `, plus <b>${tbaCount}</b> with pricing TBA` : ''}.`
            : 'Nothing matches yet. Try a higher budget or another status.';
        if (!active || !rows().find((r) => r.dataset.row === active && !r.hidden)) {
          const first = rows().find((r) => !r.hidden);
          select(first ? first.dataset.row! : null, false);
        }
      };

      const tick = () => {
        const target = +range.value;
        shown += (target - shown) * (reduce ? 1 : 0.25);
        if (Math.abs(target - shown) < 500) shown = target;
        out.textContent = fmt(shown);
        raf = shown === target ? 0 : requestAnimationFrame(tick);
      };

      /* ---- Mobile clustering (step 2) ---- */
      // One batched layout read per (re)compute; never inside handlers.
      const buildClusters = () => {
        // Item 6 (Google Maps): when the real map replaces the
        // schematic one there is no `.pins` element — nothing to
        // cluster; the list/budget wiring below still applies.
        if (!pinsBox) return;
        // Tear down any previous clusters and restore member pins.
        clusters().forEach((c) => c.remove());
        pins().forEach((p) => {
          p.hidden = false;
          p.classList.remove('is-clustered');
        });
        if (!mobileMQ.matches) return;
        const boxRect = pinsBox.getBoundingClientRect();
        const items = pins().map((p) => {
          const r = p.getBoundingClientRect();
          return { p, x: r.left + r.width / 2 - boxRect.left, y: r.top + r.height / 2 - boxRect.top };
        });
        type Cluster = { x: number; y: number; members: typeof items };
        const groups: Cluster[] = [];
        for (const item of items) {
          const g = groups.find((c) => (c.x - item.x) ** 2 + (c.y - item.y) ** 2 < CLUSTER_PX ** 2);
          if (g) {
            g.members.push(item);
            g.x = g.members.reduce((s, m) => s + m.x, 0) / g.members.length;
            g.y = g.members.reduce((s, m) => s + m.y, 0) / g.members.length;
          } else {
            groups.push({ x: item.x, y: item.y, members: [item] });
          }
        }
        // Merge clusters whose centroids ended up closer than CLUSTER_PX.
        for (let i = 0; i < groups.length; i++) {
          for (let j = i + 1; j < groups.length; j++) {
            const a = groups[i];
            const b = groups[j];
            if ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 < CLUSTER_PX ** 2) {
              a.members.push(...b.members);
              a.x = a.members.reduce((s, m) => s + m.x, 0) / a.members.length;
              a.y = a.members.reduce((s, m) => s + m.y, 0) / a.members.length;
              groups.splice(j, 1);
              j--;
            }
          }
        }
        let expanded: HTMLButtonElement | null = null;
        let savedCard = '';
        for (const g of groups) {
          if (g.members.length < 2) continue;
          // aria-label is "Name, City. Price. Status." — the city is the
          // segment after the first comma, before the first period.
          const labelParts = (g.members[0].p.getAttribute('aria-label') ?? '').split(',');
          const city = labelParts[1]?.split('.')[0]?.trim() || 'this area';
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'pin pin--cluster';
          btn.style.left = `${((g.x / boxRect.width) * 100).toFixed(2)}%`;
          btn.style.top = `${((g.y / boxRect.height) * 100).toFixed(2)}%`;
          btn.dataset.cluster = String(g.members.length);
          btn.dataset.members = g.members.map((m) => m.p.dataset.pin ?? '').join(',');
          btn.dataset.city = city;
          btn.setAttribute('aria-expanded', 'false');
          btn.setAttribute('aria-controls', 'map-card');
          btn.innerHTML = `<span class="pin-core pin-core--cluster"><span class="pin-count">${g.members.length}</span></span>`;
          btn.addEventListener('click', () => {
            if (expanded === btn) {
              card.innerHTML = savedCard;
              btn.setAttribute('aria-expanded', 'false');
              expanded = null;
              return;
            }
            if (expanded) expanded.setAttribute('aria-expanded', 'false');
            expanded = btn;
            savedCard = card.innerHTML;
            const onMembers = g.members.filter((m) => {
              const pin = m.p;
              return !pin.classList.contains('is-off');
            });
            const itemsHtml = onMembers
              .map((m) => {
                const row = ensureRow(m.p.dataset.pin!);
                const price = row?.querySelector('.price')?.textContent?.trim() ?? 'Pricing TBA';
                const name = m.p.getAttribute('aria-label')?.split(',')[0] ?? m.p.dataset.pin;
                return `<li><a href="/projects/${m.p.dataset.pin}">${name}</a><span>${price}</span></li>`;
              })
              .join('');
            card.innerHTML = `<div class="mc-cluster"><span class="mc-name">${onMembers.length} projects here</span><ul>${itemsHtml}</ul></div>`;
            btn.setAttribute('aria-expanded', 'true');
          });
          pinsBox.appendChild(btn);
          g.members.forEach((m) => {
            m.p.hidden = true;
            m.p.classList.add('is-clustered');
            m.p.tabIndex = -1;
          });
        }
        apply();
      };

      let resizeTimer = 0;
      const onResize = () => {
        window.clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(buildClusters, 200);
      };
      addEventListener('resize', onResize, sig);
      mobileMQ.addEventListener('change', buildClusters, sig);

      /* ---- Show more (step 3) + on-demand rows (change #2) ---- */
      let extra: XRowData[] | null = null;
      // Slugs already in the DOM (server-rendered or built). Show more
      // and ensureRow both consult it, so a row is never built twice.
      const builtSlugs = new Set(rows().map((r) => r.dataset.row!));
      const buildRow = (d: XRowData): HTMLLIElement => {
        const li = document.createElement('li');
        li.className = 'xrow';
        li.dataset.row = d.slug;
        li.dataset.price = d.num != null ? String(d.num) : '';
        li.dataset.status = d.statusKey;
        li.dataset.added = d.added ? String(d.added) : '';
        li.dataset.upcoming = d.upcoming ? '1' : '';
        li.dataset.ord = String(d.ord);
        const priceHtml = d.priceLines
          ? `<p class="price price--x">${d.priceLines.map((t) => `<span class="price-line">${t}</span>`).join('')}${d.priceBasis ? `<span class="price-basis">${d.priceBasis}</span>` : ''}</p>`
          : `<p class="price price--tba price--x">Pricing TBA</p>`;
        li.innerHTML = `${d.image ? `<img src="${d.image}" alt="" loading="lazy" decoding="async" width="56" height="42" onerror="this.onerror=null;this.src='/fallback-navy.jpg'">` : ''}<div class="xrow-text"><a class="xrow-link" href="/projects/${d.slug}">${d.name}</a><span class="xrow-meta">${d.city} · ${d.builder}</span></div><div class="xrow-end">${priceHtml}<span class="chip chip--${d.statusKey}"><span class="chip-dot" aria-hidden="true"></span>${d.statusLabel}</span></div>`;
        if (fine) li.addEventListener('pointerenter', () => select(d.slug, true));
        li.querySelector('.xrow-link')?.addEventListener('focus', () => select(d.slug, true));
        builtSlugs.add(d.slug);
        return li;
      };
      const loadExtra = (): XRowData[] => {
        if (extra === null) {
          const script = ex.querySelector<HTMLScriptElement>('[data-xlist-data]');
          try {
            extra = script ? (JSON.parse(script.textContent || '[]') as XRowData[]) : [];
          } catch {
            extra = [];
          }
        }
        return extra;
      };
      // Build one payload row on demand (map-card / cluster lookups for
      // pins whose list row has not been paged in yet).
      const ensureRow = (slug: string): HTMLLIElement | null => {
        const existing = ex.querySelector<HTMLLIElement>(`[data-row="${slug}"]`);
        if (existing) return existing;
        const d = loadExtra().find((x) => x.slug === slug);
        if (!d) return null;
        const li = buildRow(d);
        li.hidden = !rowMatches(li);
        list.appendChild(li);
        return li;
      };
      if (moreBtn) {
        moreBtn.addEventListener('click', () => {
          const all = loadExtra();
          const batch = all.filter((d) => !builtSlugs.has(d.slug)).slice(0, PAGE_SIZE);
          batch.forEach((d) => list.appendChild(buildRow(d)));
          const remaining = all.filter((d) => !builtSlugs.has(d.slug)).length;
          if (remaining <= 0) moreBtn.remove();
          else moreBtn.textContent = `Show more projects (${remaining} remaining)`;
          sortList();
          apply();
        }, sig);
      }

      /* ---- Core wiring (moved from RedesignClient, unchanged logic) ---- */
      range.addEventListener('input', () => {
        apply();
        if (!raf) raf = requestAnimationFrame(tick);
      }, sig);
      tba.addEventListener('change', apply, sig);
      chips.forEach((c) =>
        c.addEventListener('click', () => {
          statusFilter = c.dataset.filter!;
          chips.forEach((x) => x.setAttribute('aria-pressed', String(x === c)));
          apply();
        }, sig),
      );
      tabBtns.forEach((b) =>
        b.addEventListener('click', () => {
          tab = b.dataset.xtab!;
          tabBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
          sortList();
          apply();
        }, sig),
      );
      pins().forEach((p) => {
        p.addEventListener('click', () => select(p.dataset.pin!, true), sig);
        p.addEventListener('focus', () => select(p.dataset.pin!, true), sig);
        if (fine)
          p.addEventListener('pointerenter', () => {
            if (!p.classList.contains('is-off')) select(p.dataset.pin!, true);
          }, sig);
      });
      rows().forEach((r) => {
        if (fine) r.addEventListener('pointerenter', () => select(r.dataset.row!, true), sig);
        r.querySelector('.xrow-link')?.addEventListener('focus', () => select(r.dataset.row!, true), sig);
      });
      // (Google Maps removed Nov 29, 2026: the real map's pins used to
      // announce selection via a 'findle-map-select' CustomEvent
      // dispatched by ExploreMap. No map dispatches it now, so this
      // listener is inert — kept so the schematic-pin select() path
      // below stays untouched.)
      ex.addEventListener(
        'findle-map-select',
        (e) => {
          const slug = (e as CustomEvent<{ slug: string }>).detail?.slug;
          if (slug) select(slug, true);
        },
        sig,
      );
      buildClusters();
      apply();
    };

    // Lazy wiring (step 4): wait until the section is near the viewport —
    // except on phones, where the map must be clustered from the start
    // (pins are otherwise an illegible blob and fail tap-target checks
    // before any scroll happens).
    if (mobileMQ.matches) {
      wire();
      return () => ac.abort();
    }
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(
        ([e]) => {
          if (e.isIntersecting) {
            io.disconnect();
            wire();
          }
        },
        { rootMargin: '800px 0px' },
      );
      if (ex instanceof Element) io.observe(ex);
      return () => {
        io.disconnect();
        ac.abort();
      };
    }
    wire();
    return () => ac.abort();
  }, []);

  return null;
}
