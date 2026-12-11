// Renders the logo to every size the web, Android and iOS apps need. Run with `npm run icons`.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

/**
 * The mark, on a 512 grid: a K drawn as an open ledger. The stem is the spine, the arms are two pages
 * lifting off it. Keep in step with `Logo` in src/components/controls.tsx.
 */
const SPINE = '<rect x="122" y="104" width="62" height="304" rx="31"';
const PAGE_UP = '<path d="M208 236V226C208 158 262 104 330 104h48a16 16 0 0 1 16 16v2c0 72-58 130-130 130h-40a16 16 0 0 1-16-16z"';
const PAGE_DOWN = '<path d="M208 276v10c0 68 54 122 122 122h48a16 16 0 0 0 16-16v-2c0-72-58-130-130-130h-40a16 16 0 0 0-16 16z"';

const defs = `<defs>
  <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5a2f1f"/><stop offset="1" stop-color="#24120b"/></linearGradient>
  <linearGradient id="c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffc2a3"/><stop offset="1" stop-color="#e07f56"/></linearGradient>
  <linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff8f1"/><stop offset="1" stop-color="#f3dfcd"/></linearGradient>
</defs>`;
/** `scale` shrinks the mark toward the centre (maskable and adaptive icons need a safe zone). */
const mark = (scale = 1, solid) => `<g transform="translate(256 256) scale(${scale}) translate(-258 -256)">
  ${SPINE} fill="${solid ?? 'url(#w)'}"/>${PAGE_UP} fill="${solid ?? 'url(#c)'}"/>${PAGE_DOWN} fill="${solid ?? 'url(#w)'}"/></g>`;
const bg = (rx) => `<rect width="512" height="512" rx="${rx}" fill="url(#g)"/>`;
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${defs}${body}</svg>`;
const png = (src, size, out) => writeFileSync(out, new Resvg(src, { fitTo: { mode: 'width', value: size } }).render().asPng());

const icon = svg(bg(116) + mark(1));
const maskable = svg(bg(0) + mark(0.8));
const square = svg(bg(0) + mark(0.96));

/* ---------- web ---------- */
mkdirSync('public/icons', { recursive: true });
writeFileSync('public/favicon.svg', icon);
png(icon, 32, 'public/icons/favicon-32.png');
png(icon, 192, 'public/icons/icon-192.png');
png(icon, 512, 'public/icons/icon-512.png');
png(maskable, 192, 'public/icons/maskable-192.png');
png(maskable, 512, 'public/icons/maskable-512.png');
png(square, 180, 'public/icons/apple-touch-icon.png');
// Android status-bar badge: white silhouette, only the alpha channel is used
png(svg(mark(1.4, '#fff')), 96, 'public/icons/badge.png');

/* ---------- Android ---------- */
const res = 'android/app/src/main/res';
if (existsSync(res)) {
  const round = svg(`<circle cx="256" cy="256" r="256" fill="url(#g)"/>${mark(0.84)}`);
  // adaptive layers are 108dp with the middle 66dp always visible
  const foreground = svg(mark(0.62));
  const mono = svg(mark(0.62, '#fff'));
  for (const [d, k] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
    const dir = `${res}/mipmap-${d}`;
    mkdirSync(dir, { recursive: true });
    png(icon, 48 * k, `${dir}/ic_launcher.png`);
    png(round, 48 * k, `${dir}/ic_launcher_round.png`);
    png(foreground, 108 * k, `${dir}/ic_launcher_foreground.png`);
    png(mono, 108 * k, `${dir}/ic_launcher_monochrome.png`);
  }
}

/* ---------- iOS ---------- */
const ios = 'ios/App/App/Assets.xcassets';
if (existsSync(ios)) {
  png(square, 1024, `${ios}/AppIcon.appiconset/AppIcon-512@2x.png`);
  const splash = svg(`<rect width="512" height="512" fill="#24120b"/>${mark(0.2)}`);
  for (const n of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) png(splash, 2732, `${ios}/Splash.imageset/${n}`);
}

/* ---------- 1200x630 link-preview card, rendered with a system font and committed as a PNG ---------- */
const text = 'font-family="Segoe UI, Inter, Helvetica, Arial, sans-serif"';
const card = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">${defs}
  <defs>
    <linearGradient id="bgc" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#211915"/><stop offset="1" stop-color="#130d0b"/></linearGradient>
    <radialGradient id="glow" cx="0.85" cy="0.1" r="0.7"><stop offset="0" stop-color="#ffb59a" stop-opacity="0.22"/><stop offset="1" stop-color="#ffb59a" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bgc)"/><rect width="1200" height="630" fill="url(#glow)"/>
  <g transform="translate(96 155) scale(0.625)">${bg(116)}${mark(1)}</g>
  <g ${text}>
    <text x="476" y="270" font-size="104" font-weight="700" fill="#f7ebe4" letter-spacing="-3">Khata</text>
    <text x="480" y="340" font-size="38" font-weight="500" fill="#ffb59a">Personal and company money, offline</text>
    <text x="480" y="410" font-size="30" fill="#f7ebe4" fill-opacity="0.66">Log a purchase in two taps. Reads bank and</text>
    <text x="480" y="452" font-size="30" fill="#f7ebe4" fill-opacity="0.66">wallet SMS. Private, offline, no account.</text>
  </g>
  <rect x="96" y="540" width="1008" height="1" fill="#f7ebe4" fill-opacity="0.12"/>
  <text x="96" y="584" ${text} font-size="24" fill="#f7ebe4" fill-opacity="0.5">chocolatewafer.github.io/Khata</text>
</svg>`;
writeFileSync('public/social-card.png', new Resvg(card, { font: { loadSystemFonts: true, defaultFontFamily: 'Segoe UI' } }).render().asPng());
console.log('icons written');
