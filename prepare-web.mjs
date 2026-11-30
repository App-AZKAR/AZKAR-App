// Builds ./www from the files in the repository root. Safe to run many times.
// - checks that index.html is the exact approved file (integrity.json)
// - puts the Arabic font inside the app (so it works offline) and removes Google Fonts links
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const WWW = path.join(ROOT, 'www');
const MIN_HTML = 150000;

const fail = (m) => { console.error('x ' + m); if (process.env.GITHUB_ACTIONS) console.log('::error::' + m); process.exit(1); };
const ok = (m) => console.log('v ' + m);
const warn = (m) => { console.log('! ' + m); if (process.env.GITHUB_ACTIONS) console.log('::warning::' + m); };

// ---------- 1) check the source ----------
const srcHtml = path.join(ROOT, 'index.html');
if (!fs.existsSync(srcHtml)) fail('index.html is missing from the repository');
const buf = fs.readFileSync(srcHtml);
if (buf.length < MIN_HTML) fail(`index.html is too small (${buf.length} bytes) - the upload was probably cut`);
const text = buf.toString('utf8');
for (const marker of ['<!DOCTYPE html', '</html>', 'Capacitor', 'LocalNotifications']) {
  if (!text.includes(marker)) fail(`index.html does not look right (missing: ${marker})`);
}
const sha = crypto.createHash('sha256').update(buf).digest('hex');
const integrityFile = path.join(ROOT, 'integrity.json');
if (fs.existsSync(integrityFile)) {
  let want;
  try { want = JSON.parse(fs.readFileSync(integrityFile, 'utf8')); } catch { fail('integrity.json is not valid JSON'); }
  if (want.bytes !== buf.length || want.sha256 !== sha) {
    fail(`index.html is not the approved version (size ${buf.length}, expected ${want.bytes}; sha256 ${sha.slice(0, 12)}..., expected ${String(want.sha256).slice(0, 12)}...)`);
  }
  ok(`index.html matches integrity.json (${buf.length} bytes, sha256 ${sha.slice(0, 12)}...)`);
} else {
  warn('integrity.json not found - skipping the exact-file check');
}

// ---------- 2) fresh www ----------
fs.rmSync(WWW, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
fs.mkdirSync(WWW, { recursive: true });

// ---------- 3) the font ----------
function bundleFont() {
  const pkg = path.join(ROOT, 'node_modules', '@fontsource', 'amiri-quran');
  const filesDir = path.join(pkg, 'files');
  if (!fs.existsSync(filesDir)) return null;
  const fontsOut = path.join(WWW, 'fonts');
  const rules = [];
  const cssFile = path.join(pkg, '400.css');
  if (fs.existsSync(cssFile)) {
    const blocks = fs.readFileSync(cssFile, 'utf8').match(/@font-face\s*\{[^}]*\}/g) || [];
    for (const block of blocks) {
      const m = block.match(/url\(\s*['"]?(?:\.\/)?files\/([^)'"\s]+\.woff2)['"]?\s*\)/);
      if (!m) continue;
      const name = m[1];
      const from = path.join(filesDir, name);
      if (!fs.existsSync(from)) continue;
      fs.mkdirSync(fontsOut, { recursive: true });
      fs.copyFileSync(from, path.join(fontsOut, name));
      const range = (block.match(/unicode-range:\s*([^;}]+)/) || [])[1];
      rules.push(
        "@font-face{font-family:'Amiri Quran';font-style:normal;font-weight:400;font-display:swap;" +
        `src:url(fonts/${name}) format('woff2')` + (range ? `;unicode-range:${range.trim()}` : '') + '}'
      );
    }
  }
  if (!rules.length) { // fallback: any Arabic 400 file
    const found = fs.readdirSync(filesDir).find((f) => /arabic-400-normal\.woff2$/.test(f));
    if (found) {
      fs.mkdirSync(fontsOut, { recursive: true });
      fs.copyFileSync(path.join(filesDir, found), path.join(fontsOut, found));
      rules.push(`@font-face{font-family:'Amiri Quran';font-style:normal;font-weight:400;font-display:swap;src:url(fonts/${found}) format('woff2')}`);
    }
  }
  return rules.length ? rules.join('') : null;
}

let html = text;
const fontCss = bundleFont();
if (fontCss) {
  html = html.replace(/<link\b[^>]*fonts\.(?:googleapis|gstatic)\.com[^>]*>\s*/gi, '');
  if (html.split('</head>').length !== 2) fail('index.html must contain exactly one </head>');
  html = html.replace('</head>', () => `<style id="adhkar-local-font">${fontCss}</style>\n</head>`);
  if (/fonts\.(googleapis|gstatic)\.com/.test(html)) fail('Google Fonts links are still in the page after bundling');
  ok('Arabic font bundled inside the app (works offline)');
} else {
  warn('Amiri Quran font package not found - the app will use the phone font if offline');
}

// ---------- 4) write the page and the small files ----------
const tmp = path.join(WWW, 'index.html.tmp');
fs.writeFileSync(tmp, html, 'utf8');
fs.renameSync(tmp, path.join(WWW, 'index.html'));
for (const f of ['manifest.webmanifest', 'adhkar-icon-192.png', 'adhkar-icon-512.png', 'adhkar-icon-maskable.png']) {
  const from = path.join(ROOT, f);
  if (fs.existsSync(from)) fs.copyFileSync(from, path.join(WWW, f));
  else warn(`${f} not found - skipped`);
}

// ---------- 5) final check ----------
const outSize = fs.statSync(path.join(WWW, 'index.html')).size;
if (outSize < MIN_HTML) fail(`www/index.html is too small (${outSize} bytes)`);
ok(`www is ready (index.html ${outSize} bytes)`);
