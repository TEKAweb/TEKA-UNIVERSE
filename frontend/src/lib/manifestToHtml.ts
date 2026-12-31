/**
 * TEKA UNIVERSE — manifest → standalone HTML renderer.
 * One renderer serves: editor canvas (interactive), public preview (static),
 * export (static) and the code view (round-trips via data-teka-id markers).
 */

import { BREAKPOINTS, BREAKPOINT_MAX_WIDTH, PRIMITIVE_TYPES, TOKEN_GROUPS, tokensFor, resolveToken, flattenPage } from "./manifest";
import type { Block, BlockStyles, DesignTokens, Manifest, Page, Theme, ComponentDef } from "./manifest";

export type RenderMode = "interactive" | "static";

export interface RenderOptions {
  mode?: RenderMode;
  selectedId?: string | null;
  /** Every selected block id (multi-select); selectedId is the primary one. */
  selectedIds?: string[];
  showSelection?: boolean;
  /** URL base prepended to internal page links ("/about" → "<linkBase>/about")
   *  so multi-page sites stay navigable from preview/published URLs. */
  linkBase?: string;
  /** The whole manifest (needed for component instances); set by renderPage. */
  manifest?: Manifest;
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

/* Persian families are self-hosted (jsDelivr) with font-display:swap — they are
   not on Google Fonts, so a Google link would silently 404 and fall back. */
const PERSIAN_FONT_PRELOAD: Record<string, string> = {
  Estedad: "https://cdn.jsdelivr.net/gh/aminabedi68/Estedad@8.5/fonts/Estedad%5Bwght%5D.woff2",
};

const PERSIAN_FONT_FACES: Record<string, string> = {
  Estedad: `@font-face{font-family:'Estedad';src:url('https://cdn.jsdelivr.net/gh/aminabedi68/Estedad@8.5/fonts/Estedad%5Bwght%5D.woff2') format('woff2');font-weight:100 900;font-display:swap;font-style:normal}`,
  Shabnam: `@font-face{font-family:'Shabnam';src:url('https://cdn.jsdelivr.net/gh/rastikerdar/shabnam-font@v5.0.1/dist/Shabnam.woff2') format('woff2');font-weight:400;font-display:swap;font-style:normal}`,
  Vazirmatn: `@font-face{font-family:'Vazirmatn';src:url('https://cdn.jsdelivr.net/gh/rastikerdar/vazirmatn@v33.003/fonts/webfonts/Vazirmatn-Regular.woff2') format('woff2');font-weight:400;font-display:swap;font-style:normal}
@font-face{font-family:'Vazirmatn';src:url('https://cdn.jsdelivr.net/gh/rastikerdar/vazirmatn@v33.003/fonts/webfonts/Vazirmatn-Bold.woff2') format('woff2');font-weight:700;font-display:swap;font-style:normal}`,
};

function fontLink(theme: Theme): string {
  const families = [theme.fonts.display, theme.fonts.body];
  const google = families.filter((f) => !PERSIAN_FONT_FACES[f]);
  const faces = families
    .filter((f, i) => PERSIAN_FONT_FACES[f] && families.indexOf(f) === i)
    .map((f) => PERSIAN_FONT_FACES[f])
    .join("\n");
  const link = google.length
    ? `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?${google.map((f) => `family=${f.replace(/ /g, "+")}:wght@400;500;600;700;900`).join("&")}&display=swap">`
    : "";
  return `${link}${faces ? `<style>${faces}</style>` : ""}`;
}

/** Preload the display face only when it is a self-hosted Persian font. */
function fontPreload(theme: Theme): string {
  const url = PERSIAN_FONT_PRELOAD[theme.fonts.display];
  return url ? `<link rel="preload" as="font" type="font/woff2" href="${url}" crossorigin>` : "";
}

/** The palette/font/radius variables follow the design tokens when a token of
 *  the same role exists, so editing `color.primary` (or `font.display`…) in the
 *  Design System panel re-themes every element that uses the role. */
function themeCss(theme: Theme, tokens: DesignTokens): string {
  const p = theme.palette;
  const color = (name: string, fallback: string) => String(resolveToken(`$color.${name}`, tokens) ?? fallback);
  const font = (name: string, fallback: string) => String(resolveToken(`$font.${name}`, tokens) ?? fallback);
  const radius = Number(resolveToken("$radius.md", tokens) ?? theme.radius);
  const tk = TOKEN_GROUPS.filter((g) => tokens[g]).map((g) =>
    Object.entries(tokens[g]!).map(([k, v]) => `--tk-${g}-${k.replace(/[^\w-]/g, "")}:${v}`).join(";")).join(";");
  return `:root{
  --bg:${color("bg", p.bg)};--surface:${color("surface", p.surface)};--text:${color("text", p.text)};--muted:${color("muted", p.muted)};
  --accent:${color("primary", p.accent)};--accent2:${color("secondary", p.accent2)};--radius:${radius}px;
  ${tk}
  --line:${p.mode === "dark" ? "rgba(255,255,255,.09)" : "rgba(0,0,0,.09)"};
  --card:${p.mode === "dark" ? p.surface : "#fff"};
}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--bg);color:var(--text);font-family:'${font("body", theme.fonts.body)}',system-ui,sans-serif;line-height:1.6;-webkit-font-smoothing:antialiased;overflow-x:hidden}
h1,h2,h3,.tk-display{font-family:'${font("display", theme.fonts.display)}',system-ui,sans-serif;line-height:1.15;letter-spacing:-0.01em}
.tk-container{display:var(--disp,flex);flex-direction:var(--fd,column);justify-content:var(--jc,flex-start);align-items:var(--ai,stretch);flex-wrap:var(--fw,nowrap);gap:var(--gap,0px);grid-template-columns:var(--gtc,none);width:100%}
.tk-heading{font-size:var(--fs,clamp(26px,3.6vw,40px));font-weight:var(--fwt,700);line-height:var(--lh,1.15)}
.tk-text{font-size:var(--fs,17px);color:var(--tc,var(--muted));line-height:var(--lh,1.6)}
.tk-image{overflow:hidden;border-radius:var(--br,calc(var(--radius) * .6));background:var(--surface)}
.tk-image img{width:100%;height:100%;object-fit:cover;display:block}
.tk-image .tk-image-ph{width:100%;aspect-ratio:16/9;background:linear-gradient(135deg,color-mix(in srgb,var(--accent) 35%,var(--surface)),var(--surface))}
.tk-block[data-teka-instance]{outline-offset:-1px}
a{color:inherit;text-decoration:none}
img{max-width:100%;display:block}
.wrap{max-width:1120px;margin:0 auto;padding:0 24px}
.tk-section{padding:var(--py,72px) var(--px,0px)}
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
/* mobile-first: the nav collapses to brand + CTA, the hero breathes */
.tk-nav-links{display:flex;gap:24px;align-items:center}
@media(max-width:720px){
  .tk-nav-links{display:none}
  .tk-h1{font-size:clamp(30px,8.4vw,44px)}
  .tk-h2{font-size:clamp(22px,6.4vw,32px)}
  .wrap{padding:0 18px}
  .tk-section{padding:var(--py,72px) var(--px,0px)}
}
.tk-muted{color:var(--muted)}
[data-teka-anim]{opacity:0}
[data-teka-anim].tk-in{animation-fill-mode:both;opacity:1}
[data-teka-id]{position:relative}
.tk-primitive{position:relative}
.tk-block-label{position:absolute;top:6px;inset-inline-start:6px;font:600 10px/1.6 ui-monospace,monospace;background:var(--accent);color:#fff;padding:2px 8px;border-radius:6px;opacity:0;pointer-events:none;transition:opacity .15s;z-index:9}
html[dir="rtl"] .tk-block-label{inset-inline-start:auto;inset-inline-end:6px}
/* ── Iran-native: floating actions ───────────────────────────── */
.tk-fab{position:fixed;bottom:22px;z-index:60;display:inline-flex;align-items:center;gap:10px;padding:12px 18px;border-radius:999px;color:#fff;font-weight:600;font-size:14px;box-shadow:0 12px 32px -8px rgba(0,0,0,.45);transition:transform .25s cubic-bezier(.2,.8,.2,1),box-shadow .25s;text-decoration:none}
.tk-fab:hover{transform:translateY(-2px) scale(1.03);box-shadow:0 18px 40px -10px rgba(0,0,0,.5)}
.tk-fab svg{width:20px;height:20px;flex:none}
.tk-fab-end{inset-inline-end:22px}
.tk-fab-start{inset-inline-start:22px}
@media(max-width:640px){.tk-fab{bottom:16px;padding:11px 15px;font-size:13px}.tk-fab-end{inset-inline-end:16px}.tk-fab-start{inset-inline-start:16px}}
/* ── Iran-native: smart contact form ─────────────────────────── */
.tk-form{display:grid;gap:12px}
.tk-field{width:100%;background:var(--bg);border:1px solid var(--line);border-radius:calc(var(--radius) * .7);padding:12px 14px;color:var(--text);font:inherit;transition:border-color .2s,box-shadow .2s}
.tk-field:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 22%,transparent)}
.tk-field::placeholder{color:var(--muted)}
.tk-note{font-size:12.5px;color:var(--muted);line-height:1.7}
/* ── Iran-native: Enamad badge ───────────────────────────────── */
.tk-enamad{display:inline-flex;align-items:center;gap:10px;padding:6px 10px;border:1px solid var(--line);border-radius:10px;background:var(--card)}
.tk-enamad img{width:88px;height:auto}
@media(prefers-reduced-motion:reduce){.tk-fab,.tk-fab:hover{transition:none;transform:none}}
`;
}

/**
 * Contact-form behaviour for generated sites. WhatsApp composes a wa.me deep
 * link on the client (no server, no secret); Telegram posts to the TEKA contact
 * endpoint, which holds the bot token encrypted server-side.
 */
function contactFormScript(): string {
  return `<script>
(function(){
  function wire(form){
    if(form.dataset.tkWired==='1')return;form.dataset.tkWired='1';
    form.addEventListener('submit',function(e){
      e.preventDefault();
      var val=function(n){var el=form.querySelector('[data-f="'+n+'"]');return el?el.value.trim():'';};
      var name=val('name'),phone=val('phone'),message=val('message');
      var note=form.querySelector('[data-form-note]');
      var text='سلام، '+name+' هستم.\n'+message+'\nشماره تماس: '+phone;
      var channel=form.getAttribute('data-channel')||'none';
      if(channel==='whatsapp'){
        var num=form.getAttribute('data-phone')||'';
        window.open('https://wa.me/'+num+'?text='+encodeURIComponent(text),'_blank','noopener');
        if(note)note.hidden=false;
      }else if(channel==='telegram'){
        var id=form.getAttribute('data-channel-id')||'';
        fetch('/api/v1/contact/'+encodeURIComponent(id)+'/submit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:name,phone:phone,message:message})})
          .then(function(r){if(!r.ok)throw new Error('send failed');if(note)note.hidden=false;form.reset();})
          .catch(function(){if(note){note.hidden=false;note.textContent='ارسال نشد — لطفاً مستقیم تماس بگیرید.';}});
      }else if(note){note.hidden=false;}
    });
  }
  document.querySelectorAll('form[data-channel]').forEach(wire);
})();
</script>`;
}

function interactiveCss(): string {
  return `
[data-teka-id]{cursor:default}
[data-teka-locked="1"]{cursor:lock}
.tk-canvas-hover{outline:1.5px solid var(--accent2);outline-offset:-1px}
.tk-canvas-selected{outline:2px solid var(--accent);outline-offset:-2px}
.tk-canvas-selected::before{content:"";position:absolute;inset:0;background:color-mix(in srgb,var(--accent) 6%,transparent);pointer-events:none}
.tk-canvas-selected .tk-block-label{opacity:1}
.tk-block-hidden{outline:1.5px dashed color-mix(in srgb,var(--muted) 60%,transparent);outline-offset:-2px;background:color-mix(in srgb,var(--muted) 6%,transparent)!important;min-height:44px}
.tk-drag-over-top{box-shadow:inset 0 3px 0 0 var(--accent2)}
.tk-drag-over-bottom{box-shadow:inset 0 -3px 0 0 var(--accent2)}
.tk-drag-over-into{outline:2px dashed var(--accent2)!important;outline-offset:-6px}
/* alignment guides + spacing labels (drawn during a drag by the bridge) */
.tk-guide{position:fixed;z-index:2147483647;pointer-events:none;background:var(--accent2)}
.tk-guide-v{width:1px;top:0;bottom:0}
.tk-guide-h{height:1px;left:0;right:0}
.tk-gap{position:fixed;z-index:2147483647;pointer-events:none;font:600 10px/1.4 ui-monospace,monospace;background:var(--accent2);color:#fff;padding:1px 5px;border-radius:4px;transform:translate(-50%,-50%)}
.tk-handle{position:absolute;z-index:5;width:12px;height:12px;background:#fff;border:1.5px solid var(--accent);border-radius:2px;box-shadow:0 1px 4px rgba(0,0,0,.35)}
.tk-handle-e{top:50%;right:-6px;margin-top:-6px;cursor:ew-resize}
.tk-handle-s{bottom:-6px;left:50%;margin-left:-6px;cursor:ns-resize}
body.tk-tool-hand [data-teka-id]{cursor:grab!important}
body.tk-tool-hand .tk-canvas-hover,body.tk-tool-hand .tk-handle{display:none!important}
`;
}

/* ─────────────────────────── bridge script (interactive mode only) ─────────────────────────── */

function bridgeScript(): string {
  return `<script>
(function(){
  var SELECTED=null,IDS=[];
  function post(m){parent.postMessage(Object.assign({source:'teka-canvas'},m),'*')}
  function el(id){return document.querySelector('[data-teka-id="'+id+'"]')}
  function labelFor(el){var id=el.getAttribute('data-teka-id');var l=el.querySelector('.tk-block-label');if(!l){l=document.createElement('div');l.className='tk-block-label';l.textContent=id;el.appendChild(l)}l.textContent=id}
  function clearHandles(el){Array.prototype.forEach.call(el.querySelectorAll('.tk-handle'),function(h){h.remove()})}
  function addHandles(el){
    clearHandles(el);
    var e=document.createElement('div');e.className='tk-handle tk-handle-e';el.appendChild(e);
    var sh=document.createElement('div');sh.className='tk-handle tk-handle-s';el.appendChild(sh);
    function start(ev,prop){
      ev.preventDefault();ev.stopPropagation();
      var r=el.getBoundingClientRect();var sx=ev.clientX,sy=ev.clientY;
      var w0=r.width,py0=parseFloat(getComputedStyle(el).getPropertyValue('--py'))||72;
      var last=null;
      function move(mv){
        var v;
        if(prop==='maxWidth'){v=Math.round((w0+(mv.clientX-sx))/8)*8;v=Math.max(240,Math.min(1600,v))}
        else{v=Math.round((py0+(mv.clientY-sy))/8)*8;v=Math.max(0,Math.min(400,v))}
        if(v!==last){last=v;post({type:'resize',id:el.getAttribute('data-teka-id'),prop:prop,value:v})}
      }
      function up(){document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',up);post({type:'resize-end',id:el.getAttribute('data-teka-id'),prop:prop,value:last})}
      document.addEventListener('pointermove',move);document.addEventListener('pointerup',up);
    }
    e.addEventListener('pointerdown',function(ev){start(ev,'maxWidth')});
    sh.addEventListener('pointerdown',function(ev){start(ev,'paddingY')});
  }
  function mark(ids,primary){
    IDS=ids||[];Array.prototype.forEach.call(document.querySelectorAll('[data-teka-id]'),function(x){x.classList.remove('tk-canvas-selected');clearHandles(x)});
    IDS.forEach(function(id){var x=el(id);if(x)x.classList.add('tk-canvas-selected')});
    SELECTED=primary?el(primary):null;
    if(SELECTED&&!SELECTED.hasAttribute('data-teka-locked'))addHandles(SELECTED);
  }
  function select(el,additive){
    var id=el.getAttribute('data-teka-id');
    post({type:'select',id:id,additive:!!additive});
  }
  /* ── drag helpers: the dragged element, marks on other nodes, alignment guides, spacing labels ── */
  var DRAG=null;
  function dragging(){return DRAG}
  document.addEventListener('dragstart',function(e){var t=e.target.closest?e.target.closest('[data-teka-id]'):null;DRAG=t?t.getAttribute('data-teka-id'):null},true);
  function clearDragMarks(except){Array.prototype.forEach.call(document.querySelectorAll('[data-teka-id]'),function(x){if(x!==except)x.classList.remove('tk-drag-over-top','tk-drag-over-bottom','tk-drag-over-into')})}
  var GUIDES=[];
  function clearGuides(){GUIDES.forEach(function(g){g.remove()});GUIDES=[]}
  function guide(kind,x,y,len){
    var g=document.createElement('div');g.className='tk-guide tk-guide-'+kind;
    if(kind==='v'){g.style.left=x+'px';g.style.top=y+'px';g.style.height=len+'px';g.style.bottom='auto'}
    else{g.style.top=y+'px';g.style.left=x+'px';g.style.width=len+'px';g.style.right='auto'}
    document.body.appendChild(g);GUIDES.push(g);
  }
  function gapLabel(x,y,text){var g=document.createElement('div');g.className='tk-gap';g.style.left=x+'px';g.style.top=y+'px';g.textContent=text;document.body.appendChild(g);GUIDES.push(g)}
  /* Alignment guides: the pointer snaps (visually) to the edges/centres of the target's siblings;
     a spacing label shows the gap between the two neighbouring edges. */
  function showGuides(target,ev){
    clearGuides();
    var parent=target.parentElement;if(!parent)return;
    var tr=target.getBoundingClientRect();
    var sibs=Array.prototype.filter.call(parent.children,function(c){return c!==target&&c.hasAttribute&&c.hasAttribute('data-teka-id')});
    var tol=6;
    sibs.forEach(function(s){
      var r=s.getBoundingClientRect();
      [[r.left,'edge'],[r.right,'edge'],[(r.left+r.right)/2,'center']].forEach(function(gx){
        if(Math.abs(ev.clientX-gx[0])<tol){guide('v',gx[0],Math.min(r.top,tr.top),Math.abs(Math.max(r.bottom,tr.bottom)-Math.min(r.top,tr.top)));
          var gap=null;if(Math.abs(r.bottom-tr.top)<400&&r.bottom<=tr.top)gap=Math.round(tr.top-r.bottom);else if(Math.abs(tr.bottom-r.top)<400&&tr.bottom<=r.top)gap=Math.round(r.top-tr.bottom);
          if(gap!==null)gapLabel(gx[0],(r.bottom<=tr.top?(r.bottom+tr.top)/2:(tr.bottom+r.top)/2),gap+'px');}
      });
      [[r.top,'edge'],[r.bottom,'edge'],[(r.top+r.bottom)/2,'center']].forEach(function(gy){
        if(Math.abs(ev.clientY-gy[0])<tol)guide('h',Math.min(r.left,tr.left),gy[0],Math.abs(Math.max(r.right,tr.right)-Math.min(r.left,tr.left)));
      });
    });
  }
  function hook(el){
    labelFor(el);
    var locked=el.hasAttribute('data-teka-locked');
    if(!locked){
      el.addEventListener('mouseenter',function(){if(el!==SELECTED)el.classList.add('tk-canvas-hover')});
      el.addEventListener('mouseleave',function(){el.classList.remove('tk-canvas-hover')});
      el.addEventListener('click',function(e){e.stopPropagation();select(el,e.shiftKey)});
      el.addEventListener('dblclick',function(e){
        var t=e.target.closest('[data-teka-text]');if(!t)return;e.preventDefault();e.stopPropagation();
        t.setAttribute('contenteditable','true');t.focus();
        t.addEventListener('blur',function(){t.removeAttribute('contenteditable');
          post({type:'text-edit',id:el.getAttribute('data-teka-id'),field:t.getAttribute('data-teka-text'),value:t.textContent.trim()})},{once:true});
        t.addEventListener('keydown',function(ev){if(ev.key==='Escape'||(ev.key==='Enter'&&!ev.shiftKey&&t.tagName!=='TEXTAREA')){ev.preventDefault();t.blur()}});
      });
      el.setAttribute('draggable','true');
      el.addEventListener('dragstart',function(e){e.dataTransfer.setData('text/plain',el.getAttribute('data-teka-id'));e.dataTransfer.effectAllowed='move';e.style.opacity='.4';e.stopPropagation()});
      el.addEventListener('dragend',function(e){el.style.opacity='';clearGuides();clearDragMarks()});
      /* drop zone: middle band of a container = "into", otherwise before / after (innermost node wins) */
      function zoneOf(e){
        var r=el.getBoundingClientRect(),y=e.clientY-r.top,x=e.clientX-r.left;
        var into=el.classList.contains('tk-container')||el.querySelector('[data-teka-id]');
        var mid=(y>r.height*.3&&y<r.height*.7)&&(into||x>r.width*.3&&x<r.width*.7);
        return mid&&into?'into':(y<r.height/2?'before':'after');
      }
      function mark(zone){
        el.classList.toggle('tk-drag-over-top',zone==='before');el.classList.toggle('tk-drag-over-bottom',zone==='after');el.classList.toggle('tk-drag-over-into',zone==='into');
      }
      el.addEventListener('dragover',function(e){
        var from=dragging();if(!from||from===el.getAttribute('data-teka-id'))return;
        e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';
        var z=zoneOf(e);mark(z);clearDragMarks(el);showGuides(el,e);
      });
      el.addEventListener('dragleave',function(){el.classList.remove('tk-drag-over-top','tk-drag-over-bottom','tk-drag-over-into');clearGuides()});
      el.addEventListener('drop',function(e){
        e.preventDefault();e.stopPropagation();
        var from=e.dataTransfer.getData('text/plain')||dragging(),to=el.getAttribute('data-teka-id'),position=zoneOf(e);
        el.classList.remove('tk-drag-over-top','tk-drag-over-bottom','tk-drag-over-into');clearGuides();
        if(from&&to&&from!==to)post({type:'reorder',fromId:from,toId:to,position:position});
      });
    }
    el.addEventListener('contextmenu',function(e){e.preventDefault();e.stopPropagation();post({type:'context',id:el.getAttribute('data-teka-id'),x:e.clientX,y:e.clientY})});
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-teka-id]'),hook);
  document.addEventListener('click',function(e){if(e.target===document.body||e.target===document.documentElement){post({type:'select',id:null})}});
  document.addEventListener('contextmenu',function(e){if(e.target===document.body||e.target===document.documentElement){e.preventDefault();post({type:'context',id:null,x:e.clientX,y:e.clientY})}});
  window.addEventListener('message',function(ev){
    var d=ev.data||{};
    if(d.type==='teka-select-ids'){mark(d.ids||[],d.primary||null)}
    if(d.type==='teka-tool'){document.body.classList.toggle('tk-tool-hand',d.tool==='hand')}
    if(d.type==='teka-reveal'){var x=el(d.id);if(x){x.scrollIntoView({block:'center',behavior:'smooth'});x.classList.add('tk-canvas-hover');setTimeout(function(){x.classList.remove('tk-canvas-hover')},900)}}
    if(d.type==='teka-play'){document.querySelectorAll('[data-teka-anim]').forEach(function(x){x.classList.remove('tk-in');void x.offsetWidth;x.classList.add('tk-in')})}
  });
  var io=new IntersectionObserver(function(entries){
    entries.forEach(function(en){if(en.isIntersecting){var x=en.target;var delay=parseInt(x.getAttribute('data-anim-delay')||'0',10);x.style.animationDelay=delay+'ms';x.classList.add('tk-in');io.unobserve(x)}});
  },{threshold:.15});
  Array.prototype.forEach.call(document.querySelectorAll('[data-teka-anim]'),function(x){io.observe(x)});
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
  <nav class="tk-nav-links" aria-label="Main">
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


/* ─────────────────────────── Iran-native blocks ─────────────────────────── */

const WHATSAPP_ICON = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.5 14.4c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.22 3.08.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.7.63.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35M12.05 21.5h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.9-9.88 2.64 0 5.12 1.03 6.99 2.9a9.82 9.82 0 0 1 2.89 6.99c0 5.45-4.44 9.88-9.89 9.88m8.42-18.3A11.82 11.82 0 0 0 12.05 0C5.5 0 .16 5.33.15 11.89c0 2.1.55 4.14 1.59 5.95L.05 24l6.3-1.65a11.88 11.88 0 0 0 5.68 1.45h.01c6.55 0 11.89-5.33 11.9-11.89 0-3.18-1.24-6.16-3.48-8.41"/></svg>`;
const TELEGRAM_ICON = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.94 3.15 1.53 11.02c-1.14.46-1.13 1.1-.21 1.38l5.24 1.64 2.03 6.22c.25.68.13.95.84.95.55 0 .79-.25 1.1-.55l2.64-2.57 5.49 4.06c1.01.56 1.74.27 1.99-.94l3.61-17.02c.37-1.48-.57-2.15-1.53-1.72"/></svg>`;

/** Normalizes an Iranian phone number into the international form wa.me needs. */
function waNumber(raw: unknown): string {
  const digits = String(raw ?? "").replace(/[^0-9]/g, "");
  if (!digits) return "";
  if (digits.startsWith("0098")) return digits.slice(2);
  if (digits.startsWith("98")) return digits;
  if (digits.startsWith("0")) return `98${digits.slice(1)}`;
  if (digits.startsWith("9")) return `98${digits}`;
  return digits;
}

function waLink(phone: unknown, message: unknown): string {
  const number = waNumber(phone);
  const text = encodeURIComponent(String(message ?? "").slice(0, 500));
  return number ? `https://wa.me/${number}?text=${text}` : `https://wa.me/?text=${text}`;
}

function tgLink(username: unknown, phone: unknown, message: unknown): string {
  const user = String(username ?? "").replace(/^@/, "").trim();
  const text = encodeURIComponent(String(message ?? "").slice(0, 500));
  if (user) return `https://t.me/${encodeURIComponent(user)}?text=${text}`;
  const number = waNumber(phone);
  if (number) return `https://t.me/+${number}`;
  return "https://t.me/";
}

/**
 * Floating actions. On the published site the button is `position:fixed` and
 * floats over the page; inside the editor canvas a viewport-fixed element is
 * both hard to select and composited oddly inside the scaled iframe, so the
 * editor renders the same button inline (still fully editable) with a note
 * that it floats on the real site.
 */
function renderFloating(b: Block, kind: "whatsapp" | "telegram", opts?: RenderOptions): string {
  const endSide = b.props.position !== "bottom-left"; // default: bottom-right (inset-inline-end)
  const color = String(b.props.color ?? (kind === "whatsapp" ? "#25D366" : "#0088CC"));
  const href = kind === "whatsapp"
    ? waLink(b.props.phone, b.props.message)
    : tgLink(b.props.username, b.props.phone, b.props.message);
  const label = String(b.props.cta ?? (kind === "whatsapp" ? "Chat on WhatsApp" : "Message on Telegram"));
  const icon = kind === "whatsapp" ? WHATSAPP_ICON : TELEGRAM_ICON;
  const button = `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer" class="tk-fab ${endSide ? "tk-fab-end" : "tk-fab-start"}" style="background:${esc(color)}" aria-label="${esc(label)}">${icon}<span data-teka-text="cta">${esc(label)}</span></a>`;

  if (opts?.mode === "interactive") {
    return `<div class="wrap" style="display:flex;flex-wrap:wrap;align-items:center;gap:14px;padding:18px 0">
      <span class="tk-fab" style="position:static;background:${esc(color)}">${icon}<span data-teka-text="cta">${esc(label)}</span></span>
      <span class="tk-note">این دکمه در سایت نهایی ثابت و شناور است (${endSide ? "پایین راست" : "پایین چپ"}).</span>
    </div>`;
  }
  return button;
}

function renderWhatsapp(b: Block, _t: Theme, opts?: RenderOptions): string {
  return renderFloating(b, "whatsapp", opts);
}

function renderTelegram(b: Block, _t: Theme, opts?: RenderOptions): string {
  return renderFloating(b, "telegram", opts);
}

/**
 * Smart contact form. Delivery channels:
 *  - whatsapp → a prefilled wa.me deep link (no server, no secret);
 *  - telegram → POST /api/v1/contact/:channelId/submit (the bot token lives
 *    encrypted on the server and never reaches the page);
 *  - none → the form still validates and shows the site's phone number.
 */
function renderContactForm(b: Block): string {
  const channel = b.props.channel === "telegram" ? "telegram" : b.props.channel === "none" ? "none" : "whatsapp";
  const phone = String(b.props.phone ?? "");
  const channelId = String(b.props.channelId ?? "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  const submitLabel = String(b.props.submitLabel ?? "Send message");
  const success = String(b.props.successMessage ?? "Your message was sent.");
  const action = channel === "whatsapp"
    ? `data-channel="whatsapp" data-phone="${esc(waNumber(phone))}"`
    : channel === "telegram"
      ? `data-channel="telegram" data-channel-id="${esc(channelId)}"`
      : `data-channel="none"`;

  return `<section class="tk-section"><div class="wrap tk-grid tk-g2" style="align-items:center">
  <div>
    <h2 class="tk-h2 tk-display" data-teka-text="headline">${esc(b.props.headline)}</h2>
    ${b.props.subline ? `<p class="tk-sub tk-muted" data-teka-text="subline" style="margin-top:12px">${esc(b.props.subline)}</p>` : ""}
    ${channel === "none" && phone ? `<p class="tk-note">برای تماس مستقیم: <span dir="ltr">${esc(phone)}</span></p>` : ""}
  </div>
  <form class="tk-card tk-form" ${action} onsubmit="return false">
    <input class="tk-field" name="name" data-f="name" placeholder="${esc(b.props.namePlaceholder ?? "Full name")}" required />
    <input class="tk-field" name="phone" data-f="phone" inputmode="tel" placeholder="${esc(b.props.phonePlaceholder ?? "Phone number")}" required />
    <textarea class="tk-field" name="message" data-f="message" rows="4" placeholder="${esc(b.props.messagePlaceholder ?? "Your message…")}" required></textarea>
    <button class="tk-btn tk-primary" type="submit" data-teka-text="submitLabel" style="justify-content:center">${esc(submitLabel)}</button>
    <p class="tk-note" data-form-note hidden>${esc(success)}</p>
  </form>
</div></section>`;
}

/**
 * Enamad trust badge. The official snippet is a <script>, which must NEVER run
 * inside the editor iframe (same-origin as the app session). We therefore accept
 * the snippet, extract only its image/link URLs, and render a plain anchor.
 */
function renderEnamad(b: Block): string {
  const script = String(b.props.script ?? "");
  const imgFromScript = script.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1] ?? "";
  const image = String(b.props.imageUrl ?? "") || imgFromScript;
  const code = String(b.props.code ?? "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  const href = image
    ? (script.match(/<a[^>]+href=["']([^"']+)["']/i)?.[1] ?? "https://trustseal.enamad.ir/")
    : "https://trustseal.enamad.ir/";
  const alt = String(b.props.headline ?? "نماد اعتماد الکترونیکی");

  const badge = image
    ? `<img src="${esc(image)}" alt="${esc(alt)}" loading="lazy" />`
    : `<span style="display:inline-flex;align-items:center;gap:8px;font-size:12.5px" class="tk-muted">
         <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 3l7 3v5c0 4.4-3 8.4-7 10-4-1.6-7-5.6-7-10V6l7-3z"/><path d="M9.5 12.2l1.8 1.8 3.4-3.6"/></svg>
         <span>${esc(alt)}<br /><span style="font-size:11px;opacity:.7">تصویر یا اسکریپت نشان را از اینماد بگیرید</span></span>
       </span>`;
  return `<div class="wrap" style="display:flex;justify-content:center;padding:12px 0">
  <a class="tk-enamad" href="${esc(href)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(alt)}"${code ? ` data-enamad="${esc(code)}"` : ""}>
    ${badge}
  </a>
</div>`;
}

/* ─────────────────────────── v5 · primitives ─────────────────────────── */

function renderContainer(): string { return ""; }

function renderHeading(b: Block, _t: Theme, _o?: RenderOptions, ctx?: RenderCtx): string {
  const level = /^1|2|3|4|5|6$/.test(String(b.props.level ?? "2")) ? String(b.props.level) : "2";
  const text = ctx ? bindProps(b.props.headline, ctx) : esc(b.props.headline);
  return `<h${level} class="tk-heading tk-display" data-teka-text="headline" style="margin:0">${text}</h${level}>`;
}
function renderText(b: Block, _t: Theme, _o?: RenderOptions, ctx?: RenderCtx): string {
  const text = ctx ? bindProps(b.props.subline, ctx) : esc(b.props.subline);
  return `<p class="tk-text" data-teka-text="subline" style="margin:0">${text}</p>`;
}
function renderButton(b: Block, _t: Theme, o?: RenderOptions, ctx?: RenderCtx): string {
  const label = ctx ? bindProps(b.props.cta, ctx) : esc(b.props.cta);
  const href = pageHref(b.props.href ?? "#", o?.linkBase);
  return `<a href="${href}" class="tk-btn tk-primary" data-teka-text="cta" style="align-self:flex-start">${label}</a>`;
}
function renderImage(b: Block, _t: Theme, _o?: RenderOptions, ctx?: RenderCtx): string {
  const src = String(ctx ? bindProps(b.props.imageUrl, ctx) : (b.props.imageUrl ?? "")).trim();
  const alt = ctx ? bindProps(b.props.headline, ctx) : esc(b.props.headline);
  return src
    ? `<img src="${esc(src)}" alt="${alt}" loading="lazy" data-teka-img="imageUrl" />`
    : `<div class="tk-image-ph" title="image placeholder"></div>`;
}

const RENDERERS: Record<Block["type"], (b: Block, t: Theme, o?: RenderOptions, ctx?: RenderCtx) => string> = {
  container: renderContainer, heading: renderHeading, text: renderText, button: renderButton, image: renderImage,
  component: () => "",
  nav: renderNav, hero: renderHero, logos: renderLogos, features: renderFeatures, stats: renderStats,
  testimonials: renderTestimonials, cta: renderCta, about: renderAbout, gallery: renderGallery,
  pricing: renderPricing, faq: renderFaq, team: renderTeam, bloglist: renderBlog, contact: renderContact,
  video: renderVideo, footer: renderFooter,
  whatsapp: renderWhatsapp, telegram: renderTelegram, contactForm: renderContactForm, enamad: renderEnamad,
};

/* ─────────────────────────── page + document assembly ─────────────────────────── */

/* Every BlockStyles key maps to one CSS custom property consumed by the
 * wrapper rule below — a property that is not rendered here does not exist. */
const STYLE_VARS: Record<string, string> = {
  paddingY: "--py", paddingX: "--px", maxWidth: "--mw", minHeight: "--mh", marginTop: "--mt", marginBottom: "--mb",
  opacity: "--op", radius: "--br", border: "--bd", shadow: "--sh", background: "--bg", textColor: "--tc", textAlign: "--ta", align: "--ta",
  /* v5 · layout, size, typography */
  direction: "--fd", justify: "--jc", alignItems: "--ai", wrap: "--fw", gap: "--gap", width: "--w", height: "--hgt",
  fontFamily: "--ff", fontSize: "--fs", fontWeight: "--fwt", lineHeight: "--lh", letterSpacing: "--ls",
};
const PX_KEYS = new Set(["paddingY", "paddingX", "maxWidth", "minHeight", "marginTop", "marginBottom", "radius", "gap", "width", "height", "fontSize"]);
const LINEAR_KEYS = new Set(["lineHeight", "letterSpacing"]);

/** One style entry → its CSS variable. Token references ("$group.name") resolve
 *  to the token's current value; a dangling reference emits nothing so the
 *  element falls back to the inherited default instead of breaking. */
function styleVar(key: string, raw: string | number | undefined, tokens: DesignTokens): string | null {
  const name = STYLE_VARS[key];
  if (!name || raw === undefined || raw === "") return null;
  if (key === "columns") {
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 2) return null;
    return `${name}:${Math.round(n)}`;
  }
  const value = resolveToken(raw, tokens);
  if (value === undefined) return null;
  if (PX_KEYS.has(key)) return `${name}:${Number(value)}px`;
  if (LINEAR_KEYS.has(key)) return `${name}:${Number(value)}`;
  return `${name}:${String(value)}`;
}

function styleVars(styles: Partial<BlockStyles>, tokens: DesignTokens): string {
  const parts: string[] = [];
  for (const [key, raw] of Object.entries(styles)) {
    const part = styleVar(key, raw, tokens);
    if (part) parts.push(part);
  }
  // grid vs flex is a display switch driven by the presence of `columns`
  if (styles.columns !== undefined && styles.columns !== null) {
    const n = Number(resolveToken(styles.columns, tokens));
    if (Number.isFinite(n) && n >= 2) parts.push(`--gtc:repeat(${Math.round(n)},minmax(0,1fr))`, "--disp:grid");
  } else if (styles.direction !== undefined || styles.justify !== undefined || styles.gap !== undefined) {
    parts.push("--disp:flex");
  }
  return parts.join(";");
}

/** Wrapper rule fed by the variables above; every default is a no-op. */
const BLOCK_STYLE_CSS = `[data-teka-id]{background:var(--bg,transparent);opacity:var(--op,1);border-radius:var(--br,0);border:var(--bd,none);box-shadow:var(--sh,none);min-height:var(--mh,0);margin-block:var(--mt,0) var(--mb,0);text-align:var(--ta,inherit);color:var(--tc,inherit);max-width:var(--mw,none);margin-inline:auto;width:var(--w,auto);height:var(--hgt,auto);font-family:var(--ff,inherit);font-size:var(--fs,inherit);font-weight:var(--fwt,inherit);line-height:var(--lh,inherit);letter-spacing:var(--ls,inherit)}`;

/** Breakpoint overrides are emitted as media queries that only re-declare the
 *  overridden variables — the desktop (base) values stay untouched. */
function responsiveCss(b: Block, cssAcc: string[], tokens: DesignTokens, idOverride?: string): void {
  const sel = `[data-teka-id="${idOverride ?? b.id}"]`;
  for (const bp of BREAKPOINTS) {
    const overrides = b.responsive?.[bp];
    const vars = overrides ? styleVars(overrides, tokens) : "";
    const hide = b.hiddenOn?.includes(bp);
    if (!vars && !hide) continue;
    const rules: string[] = [];
    if (vars) rules.push(sel + "{" + vars + "}");
    if (hide) rules.push(sel + "{display:none}");
    cssAcc.push(`@media(max-width:${BREAKPOINT_MAX_WIDTH[bp]}px){${rules.join("")}}`);
  }
}

/* ─────────────────────────── v5 · render context ─────────────────────────── */

interface RenderCtx {
  tokens: DesignTokens;
  /** Set while rendering the definition tree of a component instance. */
  instance?: { node: Block; def: ComponentDef; props: Record<string, string> };
}

/** `{{key}}` placeholders inside a component definition receive the instance's property values. */
function bindProps(text: unknown, ctx: RenderCtx): string {
  if (!ctx.instance || typeof text !== "string") return esc(text);
  const values = ctx.instance.props;
  return esc(text.replace(/\{\{(\w+)\}\}/g, (m, key: string) => (key in values ? String(values[key]) : m)));
}

const INSTANCE_SEP = "::";
/** Canvas id of a definition node rendered inside an instance. */
export function instanceNodeId(instanceId: string, defNodeId: string): string { return `${instanceId}${INSTANCE_SEP}${defNodeId}`; }
export function parseInstanceId(id: string): { instanceId: string; defNodeId: string } | null {
  const i = id.indexOf(INSTANCE_SEP);
  return i > 0 ? { instanceId: id.slice(0, i), defNodeId: id.slice(i + INSTANCE_SEP.length) } : null;
}

/** Definition node + instance overrides merged into one effective node for rendering. */
function effectiveInstanceNode(defNode: Block, ctx: RenderCtx): Block {
  const inst = ctx.instance!;
  const ov = inst.node.overrides?.[defNode.id];
  const variantStyles = defNode.id === inst.def.root.id && inst.node.variant ? inst.def.variants?.find((v) => v.name === inst.node.variant)?.styles : undefined;
  const styles = { ...defNode.styles, ...(variantStyles ?? {}), ...(ov?.styles ?? {}) };
  const responsive: NonNullable<Block["responsive"]> = {};
  for (const bp of BREAKPOINTS) {
    const merged = { ...(defNode.responsive?.[bp] ?? {}), ...(ov?.responsive?.[bp] ?? {}) };
    if (Object.keys(merged).length) responsive[bp] = merged;
  }
  const hiddenOn = [...(defNode.hiddenOn ?? [])];
  const { _hidden, ...rest } = ov?.props ?? {};
  return { ...defNode, props: { ...defNode.props, ...rest }, styles, responsive: Object.keys(responsive).length ? responsive : undefined, hiddenOn: hiddenOn.length ? hiddenOn : undefined, hidden: defNode.hidden || _hidden === true };
}

function renderBlock(b: Block, theme: Theme, opts: Required<RenderOptions>, cssAcc: string[], ctx: RenderCtx, canvasId: string = b.id): string {
  /* ── component instance: the instance wrapper IS the definition root's box ── */
  if (b.type === "component") {
    const def = opts.manifest?.components?.find((c) => c.id === b.ref);
    if (!def) {
      // dangling reference: visible on the canvas so it can be fixed, absent from the published site
      if (opts.mode !== "interactive") return "";
      return `<div data-teka-id="${canvasId}" class="tk-block tk-block-hidden" role="group" aria-label="missing component">⚠ ${esc(b.name || b.ref || "component")}</div>`;
    }
    if (b.hidden) {
      if (opts.mode !== "interactive") return "";
      return `<div data-teka-id="${canvasId}" class="tk-block tk-block-hidden" role="group" aria-label="hidden block">${esc(b.name || def.name)}</div>`;
    }
    const values: Record<string, string> = {};
    for (const p of def.props ?? []) values[p.key] = String(b.props?.[p.key] ?? p.defaultValue ?? "");
    const ictx: RenderCtx = { tokens: { ...ctx.tokens, ...def.tokens }, instance: { node: b, def, props: values } };
    const root = effectiveInstanceNode(def.root, ictx);
    // definition root (+ variant + root override) ← instance wrapper styles win
    const merged: Block = {
      ...root,
      id: b.id,
      ref: b.ref,
      name: b.name ?? def.name,
      locked: b.locked,
      styles: { ...root.styles, ...b.styles },
      responsive: mergeResponsive(root.responsive, b.responsive),
      hiddenOn: [...new Set([...(root.hiddenOn ?? []), ...(b.hiddenOn ?? [])])],
    };
    return renderNodeContent(merged, theme, opts, cssAcc, ictx, canvasId, b.type);
  }
  // definition nodes rendered inside an instance carry the instance's overrides
  const effective = ctx.instance ? effectiveInstanceNode(b, ctx) : b;
  return renderNodeContent(effective, theme, opts, cssAcc, ctx, canvasId, b.type);
}

function mergeResponsive(a: Block["responsive"], b: Block["responsive"]): Block["responsive"] {
  const out: NonNullable<Block["responsive"]> = {};
  for (const bp of BREAKPOINTS) {
    const merged = { ...(a?.[bp] ?? {}), ...(b?.[bp] ?? {}) };
    if (Object.keys(merged).length) out[bp] = merged;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Renders one node (its own template, children and responsive rules) under a canvas id. */
function renderNodeContent(b: Block, theme: Theme, opts: Required<RenderOptions>, cssAcc: string[], ctx: RenderCtx, canvasId: string, wrapperType: Block["type"] = b.type): string {
  const renderer = RENDERERS[b.type] ?? renderCta;
  const inner = renderer(b, theme, opts, ctx);
  responsiveCss(b, cssAcc, ctx.tokens, canvasId);
  const styleAttr = b.styles && Object.keys(b.styles).length ? ` style="${styleVars(b.styles, ctx.tokens)}"` : "";
  const kids = Array.isArray(b.children) ? b.children.filter((c) => c && typeof c === "object") : [];
  // nodes inside an instance are addressed as "<instanceId>::<definitionNodeId>"
  const childrenHtml = kids.map((child) => {
    const childId = ctx.instance ? instanceNodeId(ctx.instance.node.id, child.id) : child.id;
    return renderBlock(child, theme, opts, cssAcc, ctx, childId);
  }).join("");

  if (b.animation) {
    const preset = presetByKey(b.animation);
    if (preset) {
      const animParams = (b.props as { _anim?: AnimParams })._anim;
      const a = presetCss(preset, animParams);
      const kfName = `tk_${b.id.replace(/[^a-zA-Z0-9_]/g, "")}`;
      const kf = a.keyframes.replace(/@keyframes tk[A-Za-z]+/, `@keyframes ${kfName}`);
      if (opts.mode === "interactive") {
        cssAcc.push(kf, `[data-teka-id="${canvasId}"].tk-in{animation:${kfName} ${a.duration}ms ${a.easing} ${a.delay}ms both}`);
      } else {
        cssAcc.push(kf, `.anim-${b.id}{animation:${kfName} ${a.duration}ms ${a.easing} ${a.delay}ms both}`);
      }
    }
  }

  if (b.hidden) {
    // a hidden block is omitted from the published site (together with its subtree);
    // on the canvas it stays selectable as a dashed placeholder so it can be shown again
    if (opts.mode !== "interactive") return "";
    return `<div data-teka-id="${canvasId}" class="tk-block tk-block-hidden" role="group" aria-label="hidden block">${esc(b.name || b.type)}</div>`;
  }
  const isContainer = wrapperType === "container" || (b.type === "container");
  const content = isContainer ? childrenHtml : `${inner}${kids.length ? `<div class="tk-children" style="display:flex;flex-direction:column;gap:var(--gap,0px)">${childrenHtml}</div>` : ""}`;
  // "inside an instance" = addressed through an instance id that is not the instance wrapper itself
  const isInstanceNode = !!ctx.instance && canvasId !== ctx.instance.node.id;
  const nested = ctx.instance ? ' data-teka-instance="1"' : "";

  if (opts.mode === "interactive") {
    const sel = opts.selectedIds?.includes(canvasId) ? " tk-canvas-selected" : "";
    const primitive = wrapperType === "container" || b.type === "container" ? " tk-container" : PRIMITIVE_TYPES.includes(b.type) ? " tk-primitive" : "";
    const comp = wrapperType === "component" ? ` data-teka-component="${esc(b.ref ?? "")}"` : "";
    return `<div data-teka-id="${canvasId}"${comp}${b.locked ? ' data-teka-locked="1"' : ""}${nested} data-teka-anim="${b.animation ? b.animation : ""}"${styleAttr} class="tk-block${primitive}${sel}" role="group" aria-label="${esc(b.type)} block">${content}</div>`;
  }
  // static mode keeps data-teka-id markers so the code view can round-trip edits
  const idAttr = isInstanceNode ? "" : ` data-teka-id="${b.id}"`;
  if (b.animation) return `<div${idAttr} class="anim-${b.id}"${styleAttr}>${content}</div>`;
  return `<div${idAttr}${styleAttr}>${content}</div>`;
}

export function renderPage(page: Page, manifest: Manifest, options: RenderOptions = {}): string {
  const opts: Required<RenderOptions> = { mode: "interactive", selectedId: null, selectedIds: [], showSelection: true, linkBase: "", manifest, ...options };
  const tokens = tokensFor(manifest, page);
  const ctx: RenderCtx = { tokens };
  const css: string[] = [];
  const body = (page.blocks ?? []).map((b) => renderBlock(b, manifest.theme, opts, css, ctx)).join("\n");
  const isInteractive = opts.mode === "interactive";
  const dir = manifest.theme.dir ?? "ltr";
  const lang = dir === "rtl" ? "fa" : "en";

  return `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(page.name)}</title>
${fontPreload(manifest.theme)}${fontLink(manifest.theme)}
<style>
${themeCss(manifest.theme, tokens)}
${BLOCK_STYLE_CSS}
${isInteractive ? interactiveCss() : ""}
${css.join("\n")}
@media(prefers-reduced-motion:reduce){[data-teka-anim],.tk-in,[class^="anim-"]{animation:none!important;opacity:1!important;filter:none!important;transform:none!important}}
</style>
</head>
<body>
${body}
${isInteractive ? bridgeScript() : ""}
${flattenPage(page).some((b) => b.type === "contactForm") ? contactFormScript() : ""}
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
