/**
 * TEKA UNIVERSE — manifest → standalone HTML renderer.
 * One renderer serves: editor canvas (interactive), public preview (static),
 * export (static) and the code view (round-trips via data-teka-id markers).
 */

import type { Block, Manifest, Page, Theme } from "./manifest";

export type RenderMode = "interactive" | "static";

export interface RenderOptions {
  mode?: RenderMode;
  selectedId?: string | null;
  showSelection?: boolean;
  /** URL base prepended to internal page links ("/about" → "<linkBase>/about")
   *  so multi-page sites stay navigable from preview/published URLs. */
  linkBase?: string;
}

/* ─────────────────────────── Motion presets (Motion Lab parity) ─────────────────────────── */

export interface MotionPreset {
  key: string;
  label: string;
  labelFa: string;
  css: string; // keyframes template using ${d} duration, ${dist} distance
  defaults: { duration: number; delay: number; distance: number; blur: number; easing: string; stagger: number };
  fields: (keyof MotionPreset["defaults"])[];
}

export const MOTION_PRESETS: MotionPreset[] = [
  { key: "revealUp", label: "Reveal Up", labelFa: "ظهور از پایین", css: "@keyframes tkRevealUp{from{opacity:0;transform:translateY(${dist}px)}to{opacity:1;transform:none}}", defaults: { duration: 700, delay: 0, distance: 26, blur: 0, easing: "cubic-bezier(0.16,1,0.3,1)", stagger: 90 }, fields: ["duration", "delay", "distance", "blur", "easing", "stagger"] },
  { key: "blurReveal", label: "Blur Reveal", labelFa: "ظهور محو", css: "@keyframes tkBlurReveal{from{opacity:0;filter:blur(${blur}px);transform:translateY(${dist}px)}to{opacity:1;filter:blur(0);transform:none}}", defaults: { duration: 900, delay: 0, distance: 18, blur: 10, easing: "cubic-bezier(0.16,1,0.3,1)", stagger: 110 }, fields: ["duration", "delay", "distance", "blur", "easing", "stagger"] },
  { key: "charStagger", label: "Char Stagger", labelFa: "حرف‌به‌حرف", css: "@keyframes tkCharIn{from{opacity:0;transform:translateY(${dist}px) rotate(4deg)}to{opacity:1;transform:none}}", defaults: { duration: 500, delay: 0, distance: 16, blur: 0, easing: "cubic-bezier(0.34,1.56,0.64,1)", stagger: 28 }, fields: ["duration", "delay", "distance", "blur", "easing", "stagger"] },
  { key: "slideSwap", label: "Slide Swap", labelFa: "جابجایی لغزنده", css: "@keyframes tkSlideSwap{from{opacity:0;transform:translateX(${dist}px)}to{opacity:1;transform:none}}", defaults: { duration: 620, delay: 0, distance: 40, blur: 0, easing: "cubic-bezier(0.2,0.8,0.2,1)", stagger: 80 }, fields: ["duration", "delay", "distance", "blur", "easing", "stagger"] },
  { key: "scaleGlow", label: "Scale Glow", labelFa: "مقیاس درخشان", css: "@keyframes tkScaleGlow{from{opacity:0;transform:scale(.92)}60%{box-shadow:0 0 40px ${glow}}to{opacity:1;transform:scale(1)}}", defaults: { duration: 750, delay: 0, distance: 0, blur: 0, easing: "cubic-bezier(0.34,1.56,0.64,1)", stagger: 100 }, fields: ["duration", "delay", "blur", "easing", "stagger"] },
  { key: "parallaxDrift", label: "Parallax Drift", labelFa: "درِیفت پارالاکس", css: "@keyframes tkDrift{from{opacity:0;transform:translate3d(0,${dist}px,0) scale(1.02)}to{opacity:1;transform:none}}", defaults: { duration: 1100, delay: 0, distance: 44, blur: 0, easing: "cubic-bezier(0.16,1,0.3,1)", stagger: 120 }, fields: ["duration", "delay", "distance", "blur", "easing", "stagger"] },
  { key: "elasticPop", label: "Elastic Pop", labelFa: "پاپ کشسان", css: "@keyframes tkElastic{0%{opacity:0;transform:scale(.6)}55%{opacity:1;transform:scale(1.06)}75%{transform:scale(.98)}100%{transform:scale(1)}}", defaults: { duration: 800, delay: 0, distance: 0, blur: 0, easing: "cubic-bezier(0.34,1.56,0.64,1)", stagger: 70 }, fields: ["duration", "delay", "blur", "easing", "stagger"] },
  { key: "orbitFloat", label: "Orbit Float", labelFa: "شنارویی", css: "@keyframes tkOrbit{0%{opacity:0;transform:translateY(${dist}px)}50%{opacity:1;transform:translateY(calc(${dist}px * -0.25))}100%{transform:none}}", defaults: { duration: 1000, delay: 0, distance: 24, blur: 0, easing: "cubic-bezier(0.2,0.8,0.2,1)", stagger: 90 }, fields: ["duration", "delay", "distance", "blur", "easing", "stagger"] },
  { key: "typewriter", label: "Typewriter", labelFa: "ماشین تحریر", css: "@keyframes tkType{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 -2% 0 0)}}", defaults: { duration: 1200, delay: 0, distance: 0, blur: 0, easing: "steps(28, end)", stagger: 0 }, fields: ["duration", "delay", "easing"] },
  { key: "gradientShift", label: "Gradient Shift", labelFa: "تغییر گرادیان", css: "@keyframes tkGradient{0%{background-position:0% 50%}50%{background-position:100% 50%}100%{background-position:0% 50%}}", defaults: { duration: 6000, delay: 0, distance: 0, blur: 0, easing: "linear", stagger: 0 }, fields: ["duration", "delay", "easing"] },
  { key: "fadeIn", label: "Fade In", labelFa: "محو شدن", css: "@keyframes tkFade{from{opacity:0}to{opacity:1}}", defaults: { duration: 500, delay: 0, distance: 0, blur: 0, easing: "ease-out", stagger: 60 }, fields: ["duration", "delay", "easing", "stagger"] },
  { key: "cinematic", label: "Cinematic", labelFa: "سینمایی", css: "@keyframes tkCinema{0%{opacity:0;transform:scale(1.06) translateY(${dist}px);filter:blur(${blur}px)}100%{opacity:1;transform:scale(1);filter:blur(0)}}", defaults: { duration: 1300, delay: 120, distance: 30, blur: 12, easing: "cubic-bezier(0.16,1,0.3,1)", stagger: 140 }, fields: ["duration", "delay", "distance", "blur", "easing", "stagger"] },
];

export function presetByKey(key: string | undefined): MotionPreset | undefined {
  return MOTION_PRESETS.find((p) => p.key === key);
}

interface AnimParams {
  duration?: number; delay?: number; distance?: number; blur?: number; easing?: string; stagger?: number;
}

function presetCss(preset: MotionPreset, params?: AnimParams): { keyframes: string; duration: number; delay: number; easing: string; stagger: number } {
  const d = { ...preset.defaults, ...(params ?? {}) };
  const keyframes = preset.css
    .replace(/\$\{dist\}/g, String(d.distance))
    .replace(/\$\{blur\}/g, String(d.blur))
    .replace(/\$\{glow\}/g, "0 0 32px rgb(134 87 255 / 0.5)");
  return { keyframes: keyframes, duration: d.duration, delay: d.delay, easing: d.easing, stagger: d.stagger };
}

/* ─────────────────────────── theme css ─────────────────────────── */

function fontLink(theme: Theme): string {
  const families = new Set<string>([theme.fonts.display, theme.fonts.body]);
  const q = [...families].map((f) => `family=${f.replace(/ /g, "+")}:wght@400;500;600;700;900`).join("&");
  return `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?${q}&display=swap">`;
}

function themeCss(theme: Theme): string {
  const p = theme.palette;
  return `:root{
  --bg:${p.bg};--surface:${p.surface};--text:${p.text};--muted:${p.muted};
  --accent:${p.accent};--accent2:${p.accent2};--radius:${theme.radius}px;
  --line:${p.mode === "dark" ? "rgba(255,255,255,.09)" : "rgba(0,0,0,.09)"};
  --card:${p.mode === "dark" ? p.surface : "#fff"};
}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--bg);color:var(--text);font-family:'${theme.fonts.body}',system-ui,sans-serif;line-height:1.6;-webkit-font-smoothing:antialiased}
h1,h2,h3,.tk-display{font-family:'${theme.fonts.display}',system-ui,sans-serif;line-height:1.15;letter-spacing:-0.01em}
a{color:inherit;text-decoration:none}
img{max-width:100%;display:block}
.wrap{max-width:1120px;margin:0 auto;padding:0 24px}
.tk-section{padding:var(--py,72px) 0}
.tk-eyebrow{display:inline-block;font-size:12px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--accent);margin-bottom:14px}
.tk-h1{font-size:clamp(38px,6vw,68px);font-weight:700}
.tk-h2{font-size:clamp(26px,3.6vw,40px);font-weight:700}
.tk-sub{color:var(--muted);font-size:17px;max-width:560px}
.tk-btn{display:inline-flex;align-items:center;gap:8px;padding:12px 24px;border-radius:calc(var(--radius) * .8);font-weight:600;font-size:15px;transition:transform .2s cubic-bezier(.2,.8,.2,1),box-shadow .2s,opacity .2s;cursor:pointer;border:none}
.tk-btn:hover{transform:translateY(-1px)}
.tk-primary{background:linear-gradient(120deg,var(--accent),var(--accent2));color:#fff;box-shadow:0 8px 30px -8px var(--accent)}
.tk-ghost{background:transparent;color:var(--text);border:1px solid var(--line)}
.tk-card{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:24px;transition:transform .25s cubic-bezier(.2,.8,.2,1),border-color .25s}
.tk-card:hover{transform:translateY(-3px);border-color:var(--accent)}
.tk-grid{display:grid;gap:20px}
.tk-g2{grid-template-columns:repeat(2,1fr)}.tk-g3{grid-template-columns:repeat(3,1fr)}.tk-g4{grid-template-columns:repeat(4,1fr)}
@media(max-width:860px){.tk-g2,.tk-g3,.tk-g4{grid-template-columns:1fr}}
.tk-center{text-align:center;display:flex;flex-direction:column;align-items:center;gap:18px}
.tk-muted{color:var(--muted)}
[data-teka-anim]{opacity:0}
[data-teka-anim].tk-in{animation-fill-mode:both;opacity:1}
[data-teka-id]{position:relative}
.tk-block-label{position:absolute;top:6px;inset-inline-start:6px;font:600 10px/1.6 ui-monospace,monospace;background:var(--accent);color:#fff;padding:2px 8px;border-radius:6px;opacity:0;pointer-events:none;transition:opacity .15s;z-index:9}
html[dir="rtl"] .tk-block-label{inset-inline-start:auto;inset-inline-end:6px}
`;
}

function interactiveCss(): string {
  return `
[data-teka-id]{cursor:default}
.tk-canvas-hover{outline:1.5px solid var(--accent2);outline-offset:-1px}
.tk-canvas-selected{outline:2px solid var(--accent);outline-offset:-2px}
.tk-canvas-selected::before{content:"";position:absolute;inset:0;background:color-mix(in srgb,var(--accent) 6%,transparent);pointer-events:none}
.tk-canvas-selected .tk-block-label{opacity:1}
.tk-drag-over-top{box-shadow:inset 0 3px 0 0 var(--accent2)}
.tk-drag-over-bottom{box-shadow:inset 0 -3px 0 0 var(--accent2)}
`;
}

/* ─────────────────────────── bridge script (interactive mode only) ─────────────────────────── */

function bridgeScript(): string {
  return `<script>
(function(){
  var SELECTED=null;
  function post(m){parent.postMessage(Object.assign({source:'teka-canvas'},m),'*')}
  function labelFor(el){var id=el.getAttribute('data-teka-id');var l=el.querySelector('.tk-block-label');if(!l){l=document.createElement('div');l.className='tk-block-label';l.textContent=id;el.appendChild(l)}l.textContent=id}
  function hook(el){
    labelFor(el);
    el.addEventListener('mouseenter',function(){if(el!==SELECTED)el.classList.add('tk-canvas-hover')});
    el.addEventListener('mouseleave',function(){el.classList.remove('tk-canvas-hover')});
    el.addEventListener('click',function(e){e.stopPropagation();select(el)});
    el.addEventListener('dblclick',function(e){
      var t=e.target.closest('[data-teka-text]');if(!t)return;e.preventDefault();e.stopPropagation();
      t.setAttribute('contenteditable','true');t.focus();
      t.addEventListener('blur',function(){t.removeAttribute('contenteditable');
        post({type:'text-edit',id:el.getAttribute('data-teka-id'),field:t.getAttribute('data-teka-text'),value:t.textContent.trim()})},{once:true});
      t.addEventListener('keydown',function(ev){if(ev.key==='Escape'||(ev.key==='Enter'&&!ev.shiftKey&&t.tagName!=='TEXTAREA')){ev.preventDefault();t.blur()}});
    });
    el.setAttribute('draggable','true');
    el.addEventListener('dragstart',function(e){e.dataTransfer.setData('text/plain',el.getAttribute('data-teka-id'));el.style.opacity='.4'});
    el.addEventListener('dragend',function(){el.style.opacity=''});
    el.addEventListener('dragover',function(e){e.preventDefault();var r=el.getBoundingClientRect();var before=(e.clientY-r.top)<r.height/2;el.classList.toggle('tk-drag-over-top',before);el.classList.toggle('tk-drag-over-bottom',!before)});
    el.addEventListener('dragleave',function(){el.classList.remove('tk-drag-over-top','tk-drag-over-bottom')});
    el.addEventListener('drop',function(e){e.preventDefault();var from=e.dataTransfer.getData('text/plain');var to=el.getAttribute('data-teka-id');var r=el.getBoundingClientRect();var position=(e.clientY-r.top)<r.height/2?'before':'after';el.classList.remove('tk-drag-over-top','tk-drag-over-bottom');if(from&&to&&from!==to)post({type:'reorder',fromId:from,toId:to,position:position})});
  }
  function select(el){
    if(SELECTED)SELECTED.classList.remove('tk-canvas-selected');
    SELECTED=el;el.classList.add('tk-canvas-selected');
    post({type:'select',id:el.getAttribute('data-teka-id')});
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-teka-id]'),hook);
  document.addEventListener('click',function(){if(SELECTED){SELECTED.classList.remove('tk-canvas-selected');SELECTED=null;post({type:'select',id:null})}});
  window.addEventListener('message',function(ev){
    var d=ev.data||{};
    if(d.type==='teka-select'&&d.id){var el=document.querySelector('[data-teka-id="'+d.id+'"]');if(el)select(el)}
    if(d.type==='teka-play'){document.querySelectorAll('[data-teka-anim]').forEach(function(el){el.classList.remove('tk-in');void el.offsetWidth;el.classList.add('tk-in')})}
  });
  var io=new IntersectionObserver(function(entries){
    entries.forEach(function(en){if(en.isIntersecting){var el=en.target;var delay=parseInt(el.getAttribute('data-anim-delay')||'0',10);el.style.animationDelay=delay+'ms';el.classList.add('tk-in');io.unobserve(el)}});
  },{threshold:.15});
  Array.prototype.forEach.call(document.querySelectorAll('[data-teka-anim]'),function(el){io.observe(el)});
  post({type:'ready'});
})();
<\/script>`;
}

/* ─────────────────────────── block renderers ─────────────────────────── */

function esc(s: unknown): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function items(b: Block) { return Array.isArray(b.props.items) ? b.props.items : []; }
function tiers(b: Block) { return Array.isArray(b.props.tiers) ? b.props.tiers : []; }

/** Rewrites an internal page path onto the serving base (preview / published). */
function pageHref(href: unknown, linkBase: string | undefined): string {
  const raw = String(href ?? "#");
  if (!linkBase) return esc(raw);
  if (raw === "#" || !raw.startsWith("/")) return esc(raw);
  return esc(`${linkBase.replace(/\/+$/, "")}${raw}`);
}

function renderNav(b: Block, theme: Theme, opts?: RenderOptions): string {
  const links = Array.isArray(b.props.links) ? b.props.links : [];
  return `<header style="position:sticky;top:0;z-index:20;background:color-mix(in srgb,var(--bg) 82%,transparent);backdrop-filter:blur(14px);border-bottom:1px solid var(--line)">
<div class="wrap" style="display:flex;align-items:center;justify-content:space-between;height:64px">
  <a href="${pageHref("#", opts?.linkBase)}" class="tk-display" style="font-weight:700;font-size:18px"><span style="color:var(--accent)">◆</span> ${esc(b.props.headline)}</a>
  <nav style="display:flex;gap:24px;align-items:center" aria-label="Main">
    ${links.map((l) => `<a href="${pageHref(l.href, opts?.linkBase)}" class="tk-muted" style="font-size:14px;font-weight:500">${esc(l.label)}</a>`).join("")}
    ${b.props.cta ? `<a href="${pageHref("#", opts?.linkBase)}" class="tk-btn tk-primary" style="padding:9px 18px;font-size:14px">${esc(b.props.cta)}</a>` : ""}
  </nav>
</div></header>`;
}

function renderHero(b: Block, theme: Theme): string {
  const center = b.props.layout === "center" || !b.props.layout;
  const glow = `radial-gradient(600px 320px at ${center ? "50% 0%" : "20% 0%"}, color-mix(in srgb, var(--accent) 22%, transparent), transparent 70%)`;
  return `<section style="position:relative;overflow:hidden;background:${glow}">
<div class="wrap tk-section" style="--py:var(--py,96px);${center ? "text-align:center;display:flex;flex-direction:column;align-items:center" : ""};gap:20px">
  ${b.props.eyebrow ? `<span class="tk-eyebrow" data-teka-text="eyebrow">${esc(b.props.eyebrow)}</span>` : ""}
  <h1 class="tk-h1 tk-display" data-teka-text="headline" style="max-width:820px">${esc(b.props.headline)}</h1>
  ${b.props.subline ? `<p class="tk-sub" data-teka-text="subline" style="${center ? "margin:0 auto" : ""}">${esc(b.props.subline)}</p>` : ""}
  <div style="display:flex;gap:14px;margin-top:8px;flex-wrap:wrap;justify-content:${center ? "center" : "flex-start"}">
    ${b.props.cta ? `<a href="#" class="tk-btn tk-primary" data-teka-text="cta">${esc(b.props.cta)}</a>` : ""}
    ${b.props.ctaSecondary ? `<a href="#" class="tk-btn tk-ghost" data-teka-text="ctaSecondary">${esc(b.props.ctaSecondary)}</a>` : ""}
  </div>
</div></section>`;
}

function renderLogos(b: Block): string {
  return `<section class="tk-section" style="--py:44px;border-block:1px solid var(--line)">
<div class="wrap" style="display:flex;gap:40px;align-items:center;justify-content:space-around;flex-wrap:wrap;opacity:.75">
  ${items(b).map((i) => `<span class="tk-display" style="font-weight:600;font-size:15px;letter-spacing:.06em">${esc(i.title)}</span>`).join("")}
</div></section>`;
}

function renderFeatures(b: Block): string {
  return `<section class="tk-section"><div class="wrap">
  ${b.props.eyebrow ? `<span class="tk-eyebrow" data-teka-text="eyebrow">${esc(b.props.eyebrow)}</span>` : ""}
  ${b.props.headline ? `<h2 class="tk-h2 tk-display" data-teka-text="headline" style="margin-bottom:36px">${esc(b.props.headline)}</h2>` : ""}
  <div class="tk-grid tk-g3">${items(b).map((i) => `<div class="tk-card"><div style="width:40px;height:40px;border-radius:12px;background:linear-gradient(135deg,var(--accent),var(--accent2));opacity:.9;margin-bottom:16px"></div><h3 style="font-size:17px;margin-bottom:8px">${esc(i.title)}</h3><p class="tk-muted" style="font-size:14.5px">${esc(i.description)}</p></div>`).join("")}</div>
</div></section>`;
}

function renderStats(b: Block): string {
  return `<section style="padding:56px 0;border-block:1px solid var(--line);background:var(--surface)">
<div class="wrap tk-grid tk-g3" style="text-align:center">
  ${items(b).map((i) => `<div><div class="tk-display" style="font-size:44px;font-weight:700;background:linear-gradient(120deg,var(--accent),var(--accent2));-webkit-background-clip:text;background-clip:text;color:transparent">${esc(i.value)}</div><div class="tk-muted" style="font-size:14px;margin-top:4px">${esc(i.label)}</div></div>`).join("")}
</div></section>`;
}

function renderTestimonials(b: Block): string {
  return `<section class="tk-section"><div class="wrap">
  <h2 class="tk-h2 tk-display" data-teka-text="headline" style="margin-bottom:36px">${esc(b.props.headline)}</h2>
  <div class="tk-grid tk-g2">${items(b).map((i) => `<figure class="tk-card"><blockquote style="font-size:16px">“${esc(i.quote)}”</blockquote><figcaption class="tk-muted" style="margin-top:16px;font-size:13.5px">${esc(i.author)} · ${esc(i.role)}</figcaption></figure>`).join("")}</div>
</div></section>`;
}

function renderCta(b: Block): string {
  return `<section class="tk-section"><div class="wrap"><div class="tk-center" style="padding:72px 32px;border-radius:calc(var(--radius) * 1.6);background:linear-gradient(140deg,color-mix(in srgb,var(--accent) 24%,var(--surface)),var(--surface));border:1px solid var(--line)">
  <h2 class="tk-h2 tk-display" data-teka-text="headline">${esc(b.props.headline)}</h2>
  ${b.props.subline ? `<p class="tk-sub tk-muted" data-teka-text="subline" style="margin:0 auto">${esc(b.props.subline)}</p>` : ""}
  ${b.props.cta ? `<a href="#" class="tk-btn tk-primary" data-teka-text="cta" style="margin-top:6px">${esc(b.props.cta)}</a>` : ""}
</div></div></section>`;
}

function renderAbout(b: Block): string {
  return `<section class="tk-section"><div class="wrap tk-grid" style="grid-template-columns:1fr 1.2fr;align-items:center">
  <div>${b.props.eyebrow ? `<span class="tk-eyebrow">${esc(b.props.eyebrow)}</span>` : ""}
    <h2 class="tk-h2 tk-display" data-teka-text="headline">${esc(b.props.headline)}</h2>
    ${b.props.subline ? `<p class="tk-sub tk-muted" data-teka-text="subline" style="margin-top:12px">${esc(b.props.subline)}</p>` : ""}</div>
  <div class="tk-grid">${items(b).map((i) => `<div class="tk-card"><h3 style="font-size:16px;margin-bottom:6px">${esc(i.title)}</h3><p class="tk-muted" style="font-size:14.5px">${esc(i.description)}</p></div>`).join("")}</div>
</div></section>`;
}

function renderGallery(b: Block): string {
  return `<section class="tk-section"><div class="wrap">
  <h2 class="tk-h2 tk-display" data-teka-text="headline" style="margin-bottom:36px">${esc(b.props.headline)}</h2>
  <div class="tk-grid tk-g3">${items(b).map((i, n) => `<figure class="tk-card" style="padding:0;overflow:hidden"><div style="aspect-ratio:4/3;background:linear-gradient(${120 + n * 40}deg,color-mix(in srgb,var(--accent) 30%,var(--surface)),var(--surface))"></div><figcaption style="padding:16px;display:flex;justify-content:space-between"><b>${esc(i.title)}</b><span class="tk-muted" style="font-size:13px">${esc(i.category)}</span></figcaption></figure>`).join("")}</div>
</div></section>`;
}

function renderPricing(b: Block): string {
  return `<section class="tk-section"><div class="wrap">
  <h2 class="tk-h2 tk-display tk-center" data-teka-text="headline" style="margin-bottom:40px">${esc(b.props.headline)}</h2>
  <div class="tk-grid tk-g3">${tiers(b).map((t) => `<div class="tk-card" style="${t.highlighted ? "border-color:var(--accent);box-shadow:0 8px 40px -10px var(--accent)" : ""}">
    <div style="font-weight:600">${esc(t.name)}</div>
    <div style="margin:14px 0"><span class="tk-display" style="font-size:38px;font-weight:700">${esc(t.price)}</span><span class="tk-muted" style="font-size:13px">${esc(t.period ?? "/mo")}</span></div>
    <ul style="list-style:none;display:grid;gap:10px;margin-bottom:20px">${t.features.map((f) => `<li class="tk-muted" style="font-size:14px">✓ ${esc(f)}</li>`).join("")}</ul>
    <a href="#" class="tk-btn ${t.highlighted ? "tk-primary" : "tk-ghost"}" style="width:100%;justify-content:center">${esc(t.cta ?? "Choose")}</a>
  </div>`).join("")}</div>
</div></section>`;
}

function renderFaq(b: Block): string {
  return `<section class="tk-section" style="max-width:760px;margin:0 auto"><div class="wrap">
  <h2 class="tk-h2 tk-display" data-teka-text="headline" style="margin-bottom:28px">${esc(b.props.headline)}</h2>
  ${items(b).map((i) => `<details class="tk-card" style="margin-bottom:12px"><summary style="cursor:pointer;font-weight:600">${esc(i.question)}</summary><p class="tk-muted" style="margin-top:10px;font-size:14.5px">${esc(i.answer)}</p></details>`).join("")}
</div></section>`;
}

function renderTeam(b: Block): string {
  return `<section class="tk-section"><div class="wrap">
  <h2 class="tk-h2 tk-display" data-teka-text="headline" style="margin-bottom:36px">${esc(b.props.headline)}</h2>
  <div class="tk-grid tk-g4">${items(b).map((i, n) => `<div class="tk-card tk-center"><div style="width:72px;height:72px;border-radius:50%;background:linear-gradient(${140 + n * 30}deg,var(--accent),var(--accent2));margin-bottom:14px"></div><b>${esc(i.title)}</b><div class="tk-muted" style="font-size:13px">${esc(i.role)}</div></div>`).join("")}</div>
</div></section>`;
}

function renderBlog(b: Block): string {
  return `<section class="tk-section"><div class="wrap">
  <h2 class="tk-h2 tk-display" data-teka-text="headline" style="margin-bottom:36px">${esc(b.props.headline)}</h2>
  <div class="tk-grid tk-g3">${items(b).map((i) => `<article class="tk-card"><span class="tk-eyebrow">${esc(i.category)}</span><h3 style="font-size:17px">${esc(i.title)}</h3><span class="tk-muted" style="font-size:13px">Read →</span></article>`).join("")}</div>
</div></section>`;
}

function renderContact(b: Block): string {
  return `<section class="tk-section"><div class="wrap tk-grid tk-g2" style="align-items:center">
  <div><h2 class="tk-h2 tk-display" data-teka-text="headline">${esc(b.props.headline)}</h2>
    ${b.props.subline ? `<p class="tk-sub tk-muted" data-teka-text="subline" style="margin-top:12px">${esc(b.props.subline)}</p>` : ""}</div>
  <form class="tk-card" style="display:grid;gap:12px" onsubmit="return false">
    <input placeholder="Name" style="background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:12px 14px;color:var(--text);font:inherit" />
    <input type="email" placeholder="Email" style="background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:12px 14px;color:var(--text);font:inherit" />
    <textarea rows="4" placeholder="Message" style="background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:12px 14px;color:var(--text);font:inherit;resize:vertical"></textarea>
    <button class="tk-btn tk-primary" style="justify-content:center" data-teka-text="cta">${esc(b.props.cta)}</button>
  </form>
</div></section>`;
}

function renderVideo(b: Block): string {
  return `<section class="tk-section"><div class="wrap tk-center">
  <h2 class="tk-h2 tk-display" data-teka-text="headline">${esc(b.props.headline)}</h2>
  ${b.props.subline ? `<p class="tk-sub tk-muted" data-teka-text="subline">${esc(b.props.subline)}</p>` : ""}
  <div style="width:100%;aspect-ratio:16/9;border-radius:var(--radius);background:linear-gradient(140deg,color-mix(in srgb,var(--accent2) 22%,var(--surface)),var(--surface));border:1px solid var(--line);display:grid;place-items:center"><span class="tk-btn tk-primary" data-teka-text="badge">${esc(b.props.badge)}</span></div>
</div></section>`;
}

function renderFooter(b: Block, theme: Theme, opts?: RenderOptions): string {
  const links = Array.isArray(b.props.links) ? b.props.links : [];
  return `<footer style="padding:40px 0;border-top:1px solid var(--line);background:var(--surface)">
<div class="wrap" style="display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap">
  <span class="tk-display" style="font-weight:700"><span style="color:var(--accent)">◆</span> ${esc(b.props.headline)}</span>
  <nav style="display:flex;gap:20px">${links.map((l) => `<a href="${pageHref(l.href, opts?.linkBase)}" class="tk-muted" style="font-size:13.5px">${esc(l.label)}</a>`).join("")}</nav>
  <span class="tk-muted" style="font-size:13px" data-teka-text="subline">${esc(b.props.subline)}</span>
</div></footer>`;
}

const RENDERERS: Record<Block["type"], (b: Block, t: Theme, o?: RenderOptions) => string> = {
  nav: renderNav, hero: renderHero, logos: renderLogos, features: renderFeatures, stats: renderStats,
  testimonials: renderTestimonials, cta: renderCta, about: renderAbout, gallery: renderGallery,
  pricing: renderPricing, faq: renderFaq, team: renderTeam, bloglist: renderBlog, contact: renderContact,
  video: renderVideo, footer: renderFooter,
};

/* ─────────────────────────── page + document assembly ─────────────────────────── */

function renderBlock(b: Block, theme: Theme, opts: Required<RenderOptions>, cssAcc: string[]): string {
  const renderer = RENDERERS[b.type] ?? renderCta;
  const inner = renderer(b, theme, opts);
  const styleAttr = b.styles.paddingY ? ` style="--py:${b.styles.paddingY}px"` : "";

  if (b.animation) {
    const preset = presetByKey(b.animation);
    if (preset) {
      const animParams = (b.props as { _anim?: AnimParams })._anim;
      const a = presetCss(preset, animParams);
      const kfName = `tk_${b.id.replace(/[^a-zA-Z0-9_]/g, "")}`;
      const kf = a.keyframes.replace(/@keyframes tk[A-Za-z]+/, `@keyframes ${kfName}`);
      if (opts.mode === "interactive") {
        cssAcc.push(kf, `[data-teka-id="${b.id}"].tk-in{animation:${kfName} ${a.duration}ms ${a.easing} ${a.delay}ms both}`);
      } else {
        cssAcc.push(kf, `.anim-${b.id}{animation:${kfName} ${a.duration}ms ${a.easing} ${a.delay}ms both}`);
      }
    }
  }

  if (opts.mode === "interactive") {
    const sel = opts.selectedId === b.id ? " tk-canvas-selected" : "";
    return `<div data-teka-id="${b.id}" data-teka-anim="${b.animation ? b.animation : ""}"${styleAttr} class="tk-block${sel}" role="group" aria-label="${esc(b.type)} block">${inner}</div>`;
  }
  // static mode keeps data-teka-id markers so the code view can round-trip edits
  if (b.animation) return `<div data-teka-id="${b.id}" class="anim-${b.id}"${styleAttr}>${inner}</div>`;
  return `<div data-teka-id="${b.id}"${styleAttr}>${inner}</div>`;
}

export function renderPage(page: Page, manifest: Manifest, options: RenderOptions = {}): string {
  const opts: Required<RenderOptions> = { mode: "interactive", selectedId: null, showSelection: true, linkBase: "", ...options };
  const css: string[] = [];
  const body = page.blocks.map((b) => renderBlock(b, manifest.theme, opts, css)).join("\n");
  const isInteractive = opts.mode === "interactive";
  const dir = manifest.theme.dir ?? "ltr";
  const lang = dir === "rtl" ? "fa" : "en";

  return `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(page.name)}</title>
${fontLink(manifest.theme)}
<style>
${themeCss(manifest.theme)}
${isInteractive ? interactiveCss() : ""}
${css.join("\n")}
@media(prefers-reduced-motion:reduce){[data-teka-anim],.tk-in,[class^="anim-"]{animation:none!important;opacity:1!important;filter:none!important;transform:none!important}}
</style>
</head>
<body>
${body}
${isInteractive ? bridgeScript() : ""}
</body>
</html>`;
}

export function manifestToHtml(manifest: Manifest, pageId: string, options: RenderOptions = {}): string {
  const page = manifest.pages.find((p) => p.id === pageId) ?? manifest.pages[0];
  if (!page) throw new Error("manifest has no pages to render");
  return renderPage(page, manifest, options);
}

/** Single-file export: all pages concatenated with page anchors (v1 honest scope: home page full document). */
export function exportHtml(manifest: Manifest): string {
  return manifestToHtml(manifest, manifest.pages[0]?.id ?? "", { mode: "static" });
}
