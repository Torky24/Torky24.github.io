/**
 * Scroll motion for articles.
 *
 * - `.scene[data-scene]` blocks (from a ```scene fence) are scroll-scrubbed animations:
 *   the frame sticks to the screen while the reader scrolls through the block.
 * - In articles marked `data-motion`, figures fade in and stat numbers count up as they appear.
 *
 * With `still` (reduced motion, or the site's motion switch off) every scene shows its last frame
 * and nothing moves.
 */

const C = {
  bg: '#0b0f24', ink: '#04050d', deep: '#0a1240', lapis: '#1630a8', blue: '#2e5bff', pale: '#8db2ff',
  lime: '#fff0cf', lime2: '#d8cdb8', ochre: '#f2ae3a', red: '#db5a26', umber: '#2a0f0c', mute: '#8a8fa8',
};
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const fmtK = (k: number) => `${Math.round(k)}k`;

type Scene = { el: HTMLElement; frame: HTMLElement; draw: (p: number) => void; make: (frame: HTMLElement) => (p: number) => void; wide: boolean };

/* ── Scene: the same eight wide searches through two harnesses ───── */
// Numbers follow the paper: ~80k tokens of whole documents per wide search (a median of 638k held
// after about eight searches), a 272k-token input limit for GPT-5, and a prompt that stays near 20k.
type Geo = {
  W: number; H: number; wide: boolean;
  kick: [number, number]; count: [number, number, string]; pips: [number, number];
  lt: [number, number]; rt: [number, number]; subs: [string, string]; divider: [number, number, number];
  TOP: number; BASE: number; LG: { x: number; w: number }; RG: { x: number; w: number };
  over: { x: number; w: number; lines: string[] }; side: [number, number];
  GRID: { x: number; y: number; cols: number; cw: number; ch: number }; docsLabel: [number, number, string];
  spawn: { x: number; y: number }; note: string; heldLabel: string;
};
const LANDSCAPE: Geo = {
  W: 720, H: 500, wide: true,
  kick: [24, 34], count: [696, 34, 'end'], pips: [600, 44],
  lt: [24, 78], rt: [372, 78], subs: ['every result goes into the prompt', 'documents stay on the trolley'], divider: [360, 64, 476],
  TOP: 150, BASE: 430, LG: { x: 48, w: 120 }, RG: { x: 396, w: 120 },
  over: { x: 182, w: 150, lines: ['Doesn’t fit', 'past GPT-5’s input'] }, side: [182, 0],
  GRID: { x: 540, y: 152, cols: 13, cw: 12, ch: 14 }, docsLabel: [540, 140, 'DOCS = {'],
  spawn: { x: 618, y: 124 }, note: 'and the model rereads it every call', heldLabel: 'held outside the prompt',
};
const PORTRAIT: Geo = {
  W: 390, H: 700, wide: false,
  kick: [16, 30], count: [16, 54, 'start'], pips: [120, 49],
  lt: [16, 92], rt: [208, 92], subs: ['every result in the prompt', 'documents on the trolley'], divider: [196, 76, 470],
  TOP: 150, BASE: 430, LG: { x: 20, w: 82 }, RG: { x: 212, w: 82 },
  over: { x: 108, w: 82, lines: ['Doesn’t', 'fit'] }, side: [108, 0],
  GRID: { x: 18, y: 528, cols: 25, cw: 14.4, ch: 15 }, docsLabel: [16, 516, 'DOCS = {'],
  spawn: { x: 300, y: 520 }, note: 'reread on every call', heldLabel: 'held outside',
};

function contextScene(frame: HTMLElement, G: Geo): (p: number) => void {
  const S = 8, PER = 80, K = 30, LIMIT = 272;
  const { W, H, TOP, BASE, LG, RG, GRID, spawn } = G;
  const PX = (BASE - TOP) / 640; // px per 1k tokens, 640k at the top
  const limitY = BASE - LIMIT * PX;
  const fs = G.wide ? 1 : 0.92;

  const tiles: string[] = [];
  for (let g = 0; g < S * K; g++) tiles.push(`<g class="t" opacity="0"><rect width="9" height="11" fill="${C.lapis}" stroke="${C.blue}" stroke-width="1"/><rect x="2" y="3" width="5" height="1.4" fill="${C.pale}"/><rect x="2" y="6" width="4" height="1.4" fill="${C.pale}"/></g>`);
  const blocks: string[] = [];
  for (let s = 0; s < S; s++) blocks.push(`<rect class="bf" x="${LG.x + 6}" width="${LG.w - 12}" height="0"/><rect class="bl" x="${LG.x + 6}" width="${LG.w - 12}" height="0" fill="url(#sc-lines)"/>`);
  const sideX = LG.x + LG.w + 10;

  frame.innerHTML = `<svg viewBox="0 0 ${W} ${H}" font-family="JetBrains Mono, Menlo, monospace" aria-hidden="true" focusable="false">
<defs>
  <pattern id="sc-d" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="2" height="2" fill="${C.ochre}"/><rect x="2" y="2" width="2" height="2" fill="${C.ochre}"/></pattern>
  <pattern id="sc-lines" width="108" height="7" patternUnits="userSpaceOnUse"><rect x="8" y="2" width="${LG.w - 50}" height="1.6" fill="${C.pale}" opacity=".55"/></pattern>
</defs>
<rect width="${W}" height="${H}" fill="${C.bg}"/>
<rect width="${W}" height="3" fill="url(#sc-d)" opacity=".9"/>
<text x="${G.kick[0]}" y="${G.kick[1]}" class="m" font-size="${12 * fs}" fill="${C.ochre}" letter-spacing="2">EIGHT WIDE SEARCHES, TWO HARNESSES</text>
<text class="m sc-count" x="${G.count[0]}" y="${G.count[1]}" font-size="12" fill="${C.lime2}" text-anchor="${G.count[2]}">search 0 / 8</text>
<g class="sc-pips">${Array.from({ length: S }, (_, i) => `<rect x="${G.pips[0] + i * 12}" y="${G.pips[1]}" width="8" height="4" fill="${C.lapis}"/>`).join('')}</g>

<text x="${G.lt[0]}" y="${G.lt[1]}" class="s" font-size="${15.5 * fs}" font-weight="700" fill="${C.lime}">Standard harness</text>
<text x="${G.lt[0]}" y="${G.lt[1] + 18}" class="s" font-size="${12 * fs}" fill="${C.lime2}">${G.subs[0]}</text>
<text x="${G.rt[0]}" y="${G.rt[1]}" class="s" font-size="${15.5 * fs}" font-weight="700" fill="${C.ochre}">Ours: program state</text>
<text x="${G.rt[0]}" y="${G.rt[1] + 18}" class="s" font-size="${12 * fs}" fill="${C.lime2}">${G.subs[1]}</text>
<line x1="${G.divider[0]}" x2="${G.divider[0]}" y1="${G.divider[1]}" y2="${G.divider[2]}" stroke="${C.lapis}" stroke-dasharray="3 5"/>

<text x="${LG.x}" y="${TOP - 10}" class="m" font-size="10" fill="${C.mute}" letter-spacing="1.5">PROMPT</text>
<rect x="${LG.x}" y="${TOP}" width="${LG.w}" height="${BASE - TOP}" fill="${C.ink}" stroke="${C.mute}" stroke-width="1.2"/>
<g class="sc-blocks">${blocks.join('')}</g>
<line x1="${LG.x - 6}" x2="${LG.x + LG.w + 6}" y1="${limitY}" y2="${limitY}" stroke="${C.red}" stroke-width="2" stroke-dasharray="6 4"/>
<text x="${sideX}" y="${limitY + 4}" class="m" font-size="11" fill="${C.red}">272k limit</text>
<g class="sc-over" opacity="0">
  <rect x="${G.over.x}" y="${TOP + 6}" width="${G.over.w}" height="${20 + G.over.lines.length * 18}" fill="${C.umber}" stroke="${C.red}" stroke-width="2"/>
  ${G.over.lines.map((l, i) => `<text x="${G.over.x + 10}" y="${TOP + 29 + i * 19}" class="s" font-size="${i ? 11.5 : 14}" font-weight="${i && G.wide ? 400 : 700}" fill="${i && G.wide ? C.lime2 : C.red}">${l}</text>`).join('')}
</g>
<text x="${sideX}" y="${BASE - 4}" class="m" font-size="${10.5 * fs}" fill="${C.mute}">nothing kept</text>
<text x="${sideX}" y="${BASE + 12}" class="m" font-size="${10.5 * fs}" fill="${C.mute}">outside it</text>
<text class="m sc-lp" x="${LG.x}" y="${BASE + 34}" font-size="13" font-weight="700" fill="${C.lime}">prompt 3k</text>
<text class="m sc-lnote" x="${LG.x}" y="${BASE + 52}" font-size="${11.5 * fs}" fill="${C.lime2}">${G.note}</text>

<text x="${RG.x}" y="${TOP - 10}" class="m" font-size="10" fill="${C.mute}" letter-spacing="1.5">PROMPT</text>
<rect x="${RG.x}" y="${TOP}" width="${RG.w}" height="${BASE - TOP}" fill="${C.ink}" stroke="${C.ochre}" stroke-width="1.5"/>
<line x1="${RG.x - 6}" x2="${RG.x + RG.w + 6}" y1="${limitY}" y2="${limitY}" stroke="${C.red}" stroke-width="2" stroke-dasharray="6 4" opacity=".55"/>
<rect class="sc-rp-bar" x="${RG.x + 6}" y="${BASE}" width="${RG.w - 12}" height="0" fill="url(#sc-d)"/>
<text x="${G.docsLabel[0]}" y="${G.docsLabel[1]}" class="m" font-size="10" fill="${C.pale}" letter-spacing="1.5">${G.docsLabel[2]}</text>
<g class="sc-tiles">${tiles.join('')}</g>
<text class="m sc-search" x="${spawn.x}" y="${spawn.y - 8}" font-size="11.5" fill="${C.ochre}" text-anchor="middle" opacity="0">search(q, k=30)</text>
<text class="m sc-rp" x="${RG.x}" y="${BASE + 34}" font-size="13" font-weight="700" fill="${C.ochre}">prompt 2k</text>
<text class="m sc-held" x="${RG.x}" y="${BASE + 52}" font-size="${11.5 * fs}" fill="${C.lime2}">${G.heldLabel}: 0k</text>
</svg>`;

  const $ = <T extends Element>(q: string) => frame.querySelector(q) as T;
  const count = $<SVGTextElement>('.sc-count');
  const pips = [...frame.querySelectorAll<SVGRectElement>('.sc-pips rect')];
  const bf = [...frame.querySelectorAll<SVGRectElement>('.bf')];
  const bl = [...frame.querySelectorAll<SVGRectElement>('.bl')];
  const tileEls = [...frame.querySelectorAll<SVGGElement>('.t')];
  const over = $<SVGGElement>('.sc-over');
  const lp = $<SVGTextElement>('.sc-lp'), lnote = $<SVGTextElement>('.sc-lnote');
  const rpBar = $<SVGRectElement>('.sc-rp-bar'), rp = $<SVGTextElement>('.sc-rp'), held = $<SVGTextElement>('.sc-held');
  const searchLabel = $<SVGTextElement>('.sc-search');
  const cell = (g: number) => ({ x: GRID.x + (g % GRID.cols) * GRID.cw, y: GRID.y + Math.floor(g / GRID.cols) * GRID.ch });

  return (p: number) => {
    const t = p * (S + 0.5); // searches elapsed, with a little rest at the end
    let leftK = 3, base = BASE, heldK = 0, active = false;
    for (let s = 0; s < S; s++) {
      const f = clamp(t - s);
      // standard harness: the whole result lands in the prompt
      const grow = easeOut(clamp(f * 1.4));
      const h = PER * PX * grow;
      const y = base - h;
      const overLimit = y < limitY - 0.5;
      bf[s].setAttribute('y', String(y)); bf[s].setAttribute('height', String(Math.max(0, h - 2)));
      bf[s].setAttribute('fill', overLimit ? C.umber : C.deep);
      bf[s].setAttribute('stroke', overLimit ? C.red : C.blue);
      bf[s].setAttribute('stroke-dasharray', overLimit ? '3 3' : '');
      bl[s].setAttribute('y', String(y)); bl[s].setAttribute('height', String(Math.max(0, h - 2)));
      base = y; leftK += PER * grow;
      // ours: the same documents fly into DOCS, outside the prompt
      for (let i = 0; i < K; i++) {
        const g = s * K + i;
        const q = easeOut(clamp((t - s - 0.12 - (i / K) * 0.6) / 0.25));
        const c = cell(g);
        const el = tileEls[g];
        el.setAttribute('opacity', q > 0 ? '1' : '0');
        el.setAttribute('transform', `translate(${(spawn.x + (c.x - spawn.x) * q).toFixed(1)} ${(spawn.y + (c.y - spawn.y) * q).toFixed(1)})`);
        heldK += (PER / K) * q;
      }
      if (f > 0 && f < 1) active = true;
      pips[s].setAttribute('fill', f >= 1 ? C.ochre : f > 0 ? C.pale : C.lapis);
    }
    count.textContent = `search ${Math.max(0, Math.min(S, Math.ceil(t - 0.02)))} / ${S}`;
    const isOver = leftK > LIMIT;
    over.setAttribute('opacity', isOver ? '1' : '0');
    lp.textContent = `prompt ${fmtK(leftK)}`;
    lp.setAttribute('fill', isOver ? C.red : C.lime);
    lnote.textContent = isOver ? `${fmtK(leftK - LIMIT)} over the limit` : G.note;
    lnote.setAttribute('fill', isOver ? C.red : C.lime2);
    // ours: one ~25-token line per search plus what the code prints, about 2.4k per search
    const rightK = 2 + 2.4 * clamp(t, 0, S);
    rp.textContent = `prompt ${fmtK(rightK)}`;
    rpBar.setAttribute('y', String(BASE - rightK * PX));
    rpBar.setAttribute('height', String(rightK * PX));
    held.textContent = `${G.heldLabel}: ${fmtK(heldK)}`;
    searchLabel.setAttribute('opacity', active ? '1' : '0');
  };
}

// Each scene picks a wide or a portrait layout from the frame's width.
const SCENES: Record<string, (frame: HTMLElement) => (p: number) => void> = {
  context: (frame) => contextScene(frame, frame.clientWidth >= 560 ? LANDSCAPE : PORTRAIT),
};

export function mountMotion(root: HTMLElement, still: boolean): () => void {
  const scenes: Scene[] = [];
  for (const el of root.querySelectorAll<HTMLElement>('.scene[data-scene]')) {
    const make = SCENES[el.dataset.scene ?? ''];
    const frame = el.querySelector<HTMLElement>('.scene-sticky');
    if (!make || !frame) continue;
    scenes.push({ el, frame, make, draw: make(frame), wide: frame.clientWidth >= 560 });
  }
  const article = root.querySelector<HTMLElement>('article[data-motion]');

  if (still) {
    for (const s of scenes) { s.el.classList.add('scene--still'); s.draw(1); }
    return () => {};
  }

  // `steps N` (wide screens only): the next N blocks of the article scroll beside the pinned frame.
  // On narrow screens they stay in the text, after the scene.
  const sideMQ = matchMedia('(min-width: 1000px)');
  const moved = new Map<Scene, { fig: HTMLElement; box: HTMLElement; els: Element[] }>();
  const syncSteps = () => {
    for (const s of scenes) {
      const n = Number(s.el.dataset.steps ?? 0);
      const fig = s.el.closest('figure') as HTMLElement | null;
      if (!n || !fig) continue;
      const m = moved.get(s);
      if (sideMQ.matches && !m) {
        const box = document.createElement('div');
        box.className = 'scene-steps';
        const els: Element[] = [];
        for (let i = 0; i < n && fig.nextElementSibling; i++) {
          const el = fig.nextElementSibling;
          const step = document.createElement('div');
          step.className = 'scene-step';
          step.append(el);
          box.append(step);
          els.push(el);
        }
        s.el.append(box);
        s.el.classList.add('scene--steps');
        fig.classList.add('scene-fig--steps');
        moved.set(s, { fig, box, els });
      } else if (!sideMQ.matches && m) {
        let ref: Element = m.fig;
        for (const el of m.els) { ref.after(el); ref = el; }
        m.box.remove();
        s.el.classList.remove('scene--steps');
        m.fig.classList.remove('scene-fig--steps');
        moved.delete(s);
      }
    }
  };
  const onSideChange = () => { syncSteps(); onScroll(); };

  // scroll-scrubbed scenes
  let raf = 0;
  const update = () => {
    raf = 0;
    for (const s of scenes) {
      const r = s.el.getBoundingClientRect();
      const top = parseFloat(getComputedStyle(s.frame).top) || 0;
      const run = r.height - s.frame.offsetHeight;
      s.draw(clamp((top - r.top) / Math.max(1, run)));
    }
  };
  const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
  const onResize = () => {
    for (const s of scenes) {
      const wide = s.frame.clientWidth >= 560;
      if (wide !== s.wide) { s.wide = wide; s.draw = s.make(s.frame); }
    }
    onScroll();
  };
  if (scenes.length) {
    for (const s of scenes) s.el.classList.add('scene--live');
    syncSteps();
    sideMQ.addEventListener('change', onSideChange);
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onResize);
    update();
  }

  // reveal figures and count up stats
  let io: IntersectionObserver | null = null;
  if (article) {
    const targets = [...article.querySelectorAll<HTMLElement>('.prose figure:not(.scene-fig), .prose .stats, .prose .code-block, .prose .table-wrap')];
    for (const el of targets) el.classList.add('reveal');
    const countUp = (el: HTMLElement) => {
      const m = (el.textContent ?? '').match(/^([^\d]*)([\d.,]+)(.*)$/);
      if (!m) return;
      const [, pre, num, post] = m;
      const target = parseFloat(num.replace(/,/g, ''));
      const decimals = (num.split('.')[1] ?? '').length;
      const t0 = performance.now();
      const step = (now: number) => {
        const k = easeOut(clamp((now - t0) / 900));
        el.textContent = `${pre}${(target * k).toFixed(decimals)}${post}`;
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const el = e.target as HTMLElement;
        el.classList.add('in');
        if (el.classList.contains('stats')) for (const v of el.querySelectorAll<HTMLElement>('.stat-v')) countUp(v);
        io!.unobserve(el);
      }
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.12 });
    for (const el of targets) io.observe(el);
  }

  return () => {
    removeEventListener('scroll', onScroll);
    removeEventListener('resize', onResize);
    sideMQ.removeEventListener('change', onSideChange);
    if (raf) cancelAnimationFrame(raf);
    io?.disconnect();
  };
}
