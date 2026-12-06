// Small DOM kit: every string passed as a child becomes a text node (never markup).
import { SKILL_INFO } from "../engine/rules";
import type { DiceResult } from "../engine/types";

type Child = Node | string | number | null | undefined | false | Child[];
type Attrs = Record<string, unknown>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs | null = null, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    else if (k === "class") el.className = String(v);
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k === "value") (el as HTMLInputElement).value = String(v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  append(el, kids);
  return el;
}

function append(el: Node, kids: Child[]) {
  for (const k of kids) {
    if (k === null || k === undefined || k === false) continue;
    if (Array.isArray(k)) append(el, k);
    else el.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

/** Render "*action*" spans as <em> without ever parsing markup. */
export function richText(text: string): Node {
  const span = document.createElement("span");
  text.split(/(\*[^*]+\*)/g).forEach((part) => {
    if (/^\*[^*]+\*$/.test(part)) span.appendChild(h("em", null, part.slice(1, -1)));
    else if (part) span.appendChild(document.createTextNode(part));
  });
  return span;
}

export function toast(msg: string, ms = 2600) {
  // Toasts stack above the bottom tabs instead of covering titles or each other.
  let box = document.getElementById("toasts");
  if (!box) { box = h("div", { id: "toasts" }); document.body.appendChild(box); }
  const t = h("div", { class: "toast", role: "status" }, msg);
  box.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

// ---------- portraits: duotone busts drawn from a seed ----------

const PALETTES = [
  ["#2b3a4a", "#d9b48f"], ["#3a2a2a", "#e0b08a"], ["#26343a", "#c9c2a8"], ["#33293a", "#d7a7a0"],
  ["#2f3328", "#d6c48e"], ["#1f2b33", "#9fc0c9"], ["#3a3024", "#e3c28c"], ["#2a2433", "#b9a6d6"],
];

function rng(seed: number) { let s = (seed * 2654435761) >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

export function portrait(seed: number, label: string): HTMLElement {
  const r = rng(seed + 7);
  const [bg, fg] = PALETTES[Math.floor(r() * PALETTES.length)];
  const headW = 30 + r() * 10, headH = 38 + r() * 8, tilt = (r() - 0.5) * 10;
  const shoulder = 70 + r() * 14;
  const hair = Math.floor(r() * 6);
  const glasses = r() < 0.25, collar = Math.floor(r() * 3);
  const hairPaths = [
    `M${50 - headW * .55} 44 Q50 ${8 + r() * 6} ${50 + headW * .55} 44 Q${50 + headW * .5} 30 50 26 Q${50 - headW * .5} 30 ${50 - headW * .55} 44Z`,
    `M${50 - headW * .6} 70 Q${50 - headW * .7} 20 50 22 Q${50 + headW * .7} 20 ${50 + headW * .6} 70 L${50 + headW * .45} 46 Q50 34 ${50 - headW * .45} 46Z`,
    "",
    `M${50 - headW * .5} 40 Q50 18 ${50 + headW * .5} 40 Q50 30 ${50 - headW * .5} 40Z M44 22 a7 6 0 1 0 12 0 a7 6 0 1 0 -12 0`,
    `M${50 - headW * .62} 42 L${50 + headW * .62} 42 L${50 + headW * .5} 30 Q50 22 ${50 - headW * .5} 30Z M${50 - headW * .8} 42 L${50 + headW * .8} 42 L${50 + headW * .8} 45 L${50 - headW * .8} 45Z`,
    `M${50 - headW * .52} 46 Q${50 - headW * .6} 24 50 24 Q${50 + headW * .66} 24 ${50 + headW * .52} 50 Q${50 + headW * .3} 32 ${50 - headW * .52} 46Z`,
  ];
  const id = `p${seed}${Math.floor(r() * 1e6)}`;
  const lightLeft = r() < 0.5;
  const svg = `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Portrait">
<defs><linearGradient id="${id}l" x1="${lightLeft ? 0 : 1}" y1="0" x2="${lightLeft ? 1 : 0}" y2=".6"><stop offset="0" stop-color="${fg}"/><stop offset=".45" stop-color="${fg}" stop-opacity=".78"/><stop offset="1" stop-color="${bg}" stop-opacity=".9"/></linearGradient>
<radialGradient id="${id}b" cx="${lightLeft ? 25 : 75}%" cy="20%" r="95%"><stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="#08090b"/></radialGradient>
<filter id="${id}g" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2"/><feColorMatrix type="saturate" values="0"/></filter></defs>
<rect width="100" height="100" fill="url(#${id}b)"/>
<g transform="rotate(${tilt.toFixed(1)} 50 60)">
<path d="M${50 - shoulder / 2} 104 Q${50 - shoulder / 2} 79 ${50 - 13} 75 L${50 + 13} 75 Q${50 + shoulder / 2} 79 ${50 + shoulder / 2} 104Z" fill="url(#${id}l)" opacity=".7"/>
<path d="M44 58 L56 58 L57 77 L43 77Z" fill="url(#${id}l)" opacity=".75"/>
<ellipse cx="50" cy="${46 + r() * 3}" rx="${headW / 2}" ry="${headH / 2}" fill="url(#${id}l)"/>
<ellipse cx="${lightLeft ? 56 : 44}" cy="48" rx="${headW / 4}" ry="${headH / 2.6}" fill="${bg}" opacity=".28"/>
${hairPaths[hair] ? `<path d="${hairPaths[hair]}" fill="${bg}" opacity=".95"/>` : ""}
${glasses ? `<g stroke="${bg}" stroke-width="1.5" fill="none" opacity=".85"><circle cx="43.5" cy="47" r="4.6"/><circle cx="56.5" cy="47" r="4.6"/><path d="M48 47h4"/></g>` : ""}
${collar === 1 ? `<path d="M41 79 L50 92 L59 79" stroke="${bg}" stroke-width="2.2" fill="none" opacity=".9"/>` : collar === 2 ? `<path d="M37 82 L46 100 M63 82 L54 100" stroke="${bg}" stroke-width="2.4" opacity=".8"/>` : ""}
</g>
<rect width="100" height="100" filter="url(#${id}g)" opacity=".13"/>
<rect width="100" height="100" fill="none" stroke="${fg}" stroke-opacity=".15"/></svg>`;
  const wrap = h("div", { class: "portrait", title: label, "aria-label": label });
  wrap.innerHTML = svg; // generated locally from numbers only
  return wrap;
}

// ---------- dice overlay ----------

const D20_SVG = `<svg viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="dg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f1dfb3"/><stop offset="1" stop-color="#a8844b"/></linearGradient></defs>
<polygon points="50,4 92,28 92,72 50,96 8,72 8,28" fill="url(#dg)" stroke="#5c4826" stroke-width="2"/>
<polygon points="50,22 76,64 24,64" fill="none" stroke="#5c4826" stroke-width="1.5" opacity=".7"/>
<path d="M50 4 L50 22 M92 28 L76 64 M8 28 L24 64 M92 72 L76 64 M8 72 L24 64 M50 96 L50 80 M50 22 L92 28 M50 22 L8 28 M24 64 L50 96 M76 64 L50 96" stroke="#5c4826" stroke-width="1" opacity=".45"/></svg>`;

export function showDice(d: DiceResult, extra?: string): Promise<void> {
  return new Promise((resolve) => {
    const host = document.getElementById("overlay")!;
    const num = h("div", { class: "num" }, "?");
    const die = h("div", { class: "d20 rolling" });
    die.innerHTML = D20_SVG;
    die.appendChild(num);
    const result = h("div", { style: { visibility: "hidden" } },
      h("div", { class: "mods" },
        h("div", null, `Roll ${d.roll}`),
        d.mods.map((m) => h("div", null, m.value === 0 ? m.label : `${m.value >= 0 ? "+" : "−"}${Math.abs(m.value)} ${m.label}`)),
        h("div", { class: "tot" }, `Total ${d.total} vs difficulty ${d.dc}`),
        d.note ? h("div", { class: "tot" }, d.note) : null),
      h("div", { class: `verdict-word ${goodForYou(d) ? "ok" : "no"}` }, d.against
        ? (d.success ? "Against you" : "In your favor")
        : d.roll === 20 ? "Critical success" : d.roll === 1 ? "Critical failure" : d.success ? "Success" : "Failure"),
      extra ? h("p", { class: "muted" }, extra) : null,
      h("button", { class: "wide", onclick: () => { host.innerHTML = ""; resolve(); } }, "Continue"));
    host.innerHTML = "";
    host.appendChild(h("div", { class: "dice-bg", role: "dialog", "aria-label": d.label },
      h("div", { class: "dice-card frame" }, h("div", { class: "dice-label" }, d.label), die, result)));
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let t = 0;
    const iv = setInterval(() => { num.textContent = String(1 + Math.floor(Math.random() * 20)); if ((t += 70) > 850 || reduce) { clearInterval(iv); num.textContent = String(d.roll); result.style.visibility = "visible"; } }, 70);
  });
}

/** Good for the player? A roll by the other side (against) is good when it fails. */
export const goodForYou = (d: DiceResult) => d.success !== !!d.against;

/** "success"/"failure", or for the other side's roll, whose favor it went in. */
export const resultWord = (d: DiceResult) =>
  d.against ? (d.success ? "against you" : "in your favor") : d.success ? "success" : "failure";

export function diceLine(d: DiceResult): HTMLElement {
  return h("div", { class: "line dice" },
    `${d.label}: rolled ${d.roll}${d.mods.filter((m) => m.value !== 0).map((m) => ` ${m.value >= 0 ? "+" : "−"}${Math.abs(m.value)}`).join("")} = ${d.total} vs ${d.dc} `,
    h("span", { class: goodForYou(d) ? "ok" : "no" }, resultWord(d)), d.note ? ` (${d.note})` : "");
}

export function voiceColor(skill: keyof typeof SKILL_INFO) { return SKILL_INFO[skill].color; }

// ---------- rain ----------

export function startRain(canvas: HTMLCanvasElement) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  let w = 0, hgt = 0;
  const drops: { x: number; y: number; l: number; v: number }[] = [];
  const resize = () => {
    const dpr = Math.min(2, devicePixelRatio || 1);
    w = canvas.clientWidth; hgt = canvas.clientHeight;
    canvas.width = w * dpr; canvas.height = hgt * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drops.length = 0;
    const n = Math.round((w * hgt) / 9000);
    for (let i = 0; i < n; i++) drops.push({ x: Math.random() * w, y: Math.random() * hgt, l: 8 + Math.random() * 18, v: 6 + Math.random() * 10 });
  };
  new ResizeObserver(resize).observe(canvas);
  resize();
  const tick = () => {
    ctx.clearRect(0, 0, w, hgt);
    ctx.strokeStyle = "rgba(170,185,200,.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const d of drops) {
      ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - d.l * 0.18, d.y + d.l);
      d.y += d.v; d.x -= d.v * 0.18;
      if (d.y > hgt) { d.y = -20; d.x = Math.random() * (w + 60); }
    }
    ctx.stroke();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
