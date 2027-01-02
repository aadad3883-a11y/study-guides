#!/usr/bin/env node
// Deterministic polish checks: colour tokens unchanged, type/spacing scales, hub icons, cache bump.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.env.VERIFY_BASE || 'origin/main';
const fails = [];
const notes = [];
function fail(m) { fails.push(m); console.log('  x ' + m); }
function note(m) { notes.push(m); console.log('  - ' + m); }

const FILES = [
  'index.html',
  'finance-guide.html',
  'ai-agent-mastery.html',
  'ai-skill-tree-2027.html',
  'reframe-guide.html',
  'my-calendar-2027/styles.css',
  'my-calendar-2027/index.html',
  'manifest.json',
  'my-calendar-2027/manifest.json',
  'tokens.css',
];

function gitShow(rel) {
  try { return execFileSync('git', ['show', `${BASE}:${rel}`], { cwd: ROOT, encoding: 'utf8' }); }
  catch { return null; }
}

function colours(text) {
  const hex = text.match(/#[0-9A-Fa-f]{3,8}\b/g) || [];
  const rgb = text.match(/rgba?\([^)]+\)/g) || [];
  return [...hex, ...rgb].sort();
}

function styleText(file, text) {
  if (file.endsWith('.css')) return text;
  return [...text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');
}

function fontSizes(css) {
  const out = new Set();
  for (const m of css.matchAll(/font-size\s*:\s*([^;{}]+)/gi)) out.add(m[1].trim());
  for (const m of css.matchAll(/(?<![\w-])font\s*:\s*(?:(?:normal|italic|bold|[1-9]00)\s+)*([^;{}]+)/gi)) {
    const size = m[1].trim().split(/[\/\s]/)[0];
    if (size && size !== 'inherit') out.add(size);
  }
  return [...out];
}

function spacingValues(css) {
  const vals = [];
  const re = /(?<![\w-])(?:padding|margin|gap|row-gap|column-gap|padding-(?:top|right|bottom|left)|margin-(?:top|bottom))\s*:\s*([^;{}]+)/gi;
  let m;
  while ((m = re.exec(css))) {
    for (const n of m[1].matchAll(/(-?\d+(?:\.\d+)?)px/g)) vals.push(Number(n[1]));
  }
  return vals;
}

console.log('Study Guides polish check');

console.log('\n== Colour tokens vs ' + BASE + ' ==');
let colourChanges = 0;
for (const f of FILES) {
  if (f === 'tokens.css') continue;
  const before = gitShow(f);
  const afterPath = path.join(ROOT, f);
  if (!before || !fs.existsSync(afterPath)) { fail('missing ' + f); continue; }
  const a = colours(before);
  const b = colours(fs.readFileSync(afterPath, 'utf8'));
  const as = a.join('|');
  const bs = b.join('|');
  if (as !== bs) {
    colourChanges += 1;
    const missing = a.filter((c) => !b.includes(c));
    const added = b.filter((c) => !a.includes(c));
    fail(`${f} colour drift missing=[${missing.join(', ')}] added=[${added.join(', ')}]`);
  } else note(`${f}: ${a.length} colour token(s) unchanged`);
}
if (fs.existsSync(path.join(ROOT, 'tokens.css'))) {
  const tok = colours(fs.readFileSync(path.join(ROOT, 'tokens.css'), 'utf8'));
  if (tok.length) fail('tokens.css must not introduce colour values: ' + tok.join(', '));
  else note('tokens.css has no colour values');
}

console.log('\n== Type scale ==');
const ALLOWED_FS = new Set([
  'var(--fs-caption)', 'var(--fs-small)', 'var(--fs-body)',
  'var(--fs-title)', 'var(--fs-section)', 'var(--fs-display)',
  'inherit', '.92em',
]);
for (const f of FILES.filter((x) => x.endsWith('.html') || x.endsWith('.css'))) {
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p)) continue;
  let css = styleText(f, fs.readFileSync(p, 'utf8'));
  css = css.replace(/svg text\{[^}]+\}/g, '');
  const sizes = fontSizes(css);
  const extras = sizes.filter((s) => {
    if (ALLOWED_FS.has(s)) return false;
    if (f.includes('calendar') && /^(9px|1\.65rem|1\.15rem|\.58rem|\.56rem)$/.test(s)) return false;
    if (/^(3[6-9]|[4-9]\d|\d{3,})px$/.test(s)) return false; // leftover decorative sizes
    return true;
  });
  const ui = sizes.filter((s) => ALLOWED_FS.has(s) && s !== 'inherit' && s !== '.92em');
  if (ui.length > 6) fail(`${f} uses ${ui.length} type-scale steps: ${ui.join(', ')}`);
  if (extras.length) fail(`${f} leftover font sizes: ${extras.join(', ')}`);
  else note(`${f} type sizes: ${sizes.join(', ') || '(none)'}`);
}

console.log('\n== Spacing scale ==');
for (const f of FILES.filter((x) => x.endsWith('.html') || x.endsWith('.css'))) {
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p)) continue;
  const css = styleText(f, fs.readFileSync(p, 'utf8'));
  const bad = spacingValues(css).filter((n) => Math.abs(n) > 2 && Math.abs(n) % 4 !== 0);
  if (bad.length) fail(`${f} spacing not on 4px scale: ${[...new Set(bad)].join(', ')}`);
  else note(`${f} padding/margin/gap on 4px scale`);
}

console.log('\n== Icons and cache ==');
const hub = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const hubIcons = (hub.match(/<a class="card"[\s\S]*?<\/a>/g) || []).filter((c) => c.includes('<svg class="icon'));
if (hubIcons.length < 4) fail(`hub cards with line icons: ${hubIcons.length}`);
else note(`hub cards with line icons: ${hubIcons.length}`);
if (/class="ico">[📈🧠🌳🗣]/.test(hub)) fail('hub still uses emoji card icons');

const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
if (!/CACHE\s*=\s*['"]study-guides-v22['"]/.test(sw)) fail('sw.js cache is not study-guides-v22');
else note('sw.js cache study-guides-v22');
if (!sw.includes('./tokens.css')) fail('tokens.css missing from sw.js ASSETS');
else note('tokens.css listed in sw.js');

if (colourChanges === 0) note('colour-diff: zero changes');

const ok = fails.length === 0;
console.log(`\nRESULT: ${ok ? 'PASS' : 'FAIL'} (${fails.length} failure(s))`);
process.exit(ok ? 0 : 1);
