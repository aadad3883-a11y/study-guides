#!/usr/bin/env node
// Study Guides PWA offline-cache check. Deterministic pass/fail.
// Usage: node verify-pwa.mjs [--check-bump] [--root <dir>]
//   --check-bump  also compare HEAD with HEAD~1 and FAIL if a cached file changed
//                 without the sw.js cache version going up.
// Exit 0 only if every check passes, else 1.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const checkBump = argv.includes('--check-bump');
const rootIdx = argv.indexOf('--root');
const ROOT = rootIdx >= 0 && argv[rootIdx + 1] ? path.resolve(argv[rootIdx + 1]) : path.dirname(fileURLToPath(import.meta.url));

const results = [];
function report(name, fails, notes = []) {
  const ok = fails.length === 0;
  results.push(ok);
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}`);
  for (const n of notes) console.log(`       - ${n}`);
  for (const f of fails) console.log(`       x ${f}`);
}

function readText(p) { return fs.readFileSync(p, 'utf8'); }
function exists(p) { return fs.existsSync(p); }
function sizeOf(p) { try { return fs.statSync(p).size; } catch { return -1; } }

// Normalise a local reference to a path relative to ROOT. './' stays './'.
function norm(ref) {
  let s = String(ref).trim().split('#')[0].split('?')[0];
  if (s === '' || s === '.' || s === './' || s === '/') return './';
  s = s.replace(/^\/+/, '').replace(/^\.\//, '');
  return s;
}
function isExternal(ref) {
  const s = String(ref).trim();
  return /^[a-z][a-z0-9+.-]*:/i.test(s) || s.startsWith('//') || s.startsWith('#');
}
function attrs(html, names) {
  const out = [];
  const re = new RegExp(`\\b(?:${names.join('|')})\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'gi');
  let m;
  while ((m = re.exec(html))) out.push(m[1] ?? m[2] ?? m[3] ?? '');
  return out;
}

const indexPath = path.join(ROOT, 'index.html');
const swPath = path.join(ROOT, 'sw.js');
const manifestPath = path.join(ROOT, 'manifest.json');

const indexHtml = exists(indexPath) ? readText(indexPath) : null;
const swSrc = exists(swPath) ? readText(swPath) : null;

// Local refs in index.html (href + src)
const localRefs = indexHtml == null ? [] : attrs(indexHtml, ['href', 'src']).filter((r) => !isExternal(r));
const linkedGuides = [...new Set(localRefs.map(norm).filter((r) => r.endsWith('.html') && r !== 'index.html'))];

// Icons referenced by manifest.json
let manifestIcons = [];
let manifestErr = null;
try {
  const man = JSON.parse(readText(manifestPath));
  manifestIcons = (man.icons || []).map((i) => norm(i.src)).filter(Boolean);
} catch (e) {
  manifestErr = exists(manifestPath) ? `manifest.json unreadable: ${e.message}` : 'manifest.json missing';
}

// Precache list from sw.js: const ASSETS = [ ... ];
function precacheList(src) {
  if (src == null) return null;
  const m = src.match(/\bASSETS\s*=\s*\[([\s\S]*?)\]/);
  if (!m) return null;
  const items = [];
  const re = /'([^']*)'|"([^"]*)"|`([^`]*)`/g;
  let x;
  while ((x = re.exec(m[1]))) items.push(x[1] ?? x[2] ?? x[3]);
  return items;
}
const precache = precacheList(swSrc);
const precacheSet = new Set((precache || []).map(norm));

// Cache version from sw.js
function cacheVersion(src) {
  if (src == null) return { ok: false, why: 'sw.js missing' };
  const lit = src.match(/\bCACHE\s*=\s*['"`](study-guides-v(\d+))['"`]/);
  if (lit) return { ok: true, name: lit[1], n: Number(lit[2]) };
  const ver = src.match(/\bVERSION\s*=\s*['"`]v(\d+)['"`]/);
  const concat = /\bCACHE\s*=\s*['"`]study-guides-['"`]\s*\+\s*VERSION\b/.test(src);
  if (ver && concat) return { ok: true, name: 'study-guides-v' + ver[1], n: Number(ver[1]) };
  return { ok: false, why: "no cache name matching 'study-guides-v<N>' found in sw.js" };
}

console.log(`Study Guides PWA check — root: ${ROOT}${checkBump ? ' (--check-bump)' : ''}`);

// Check 1: every linked local .html guide exists and is non-empty
{
  const fails = [];
  const notes = [];
  if (indexHtml == null) fails.push('index.html missing');
  if (indexHtml != null && linkedGuides.length === 0) fails.push('index.html links no local .html guide');
  for (const g of linkedGuides) {
    const p = path.join(ROOT, g);
    const sz = sizeOf(p);
    if (sz < 0) fails.push(`linked guide missing on disk: ${g}`);
    else if (sz === 0) fails.push(`linked guide is empty: ${g}`);
    else notes.push(`${g} exists (${sz} bytes)`);
  }
  report('Check 1: linked .html guides exist and are non-empty', fails, notes);
}

// Check 2: guides + shell assets are in the sw.js precache list
{
  const fails = [];
  const notes = [];
  if (precache == null) fails.push('sw.js missing or has no ASSETS precache array');
  if (manifestErr) fails.push(manifestErr);
  const required = [...new Set(['./', 'index.html', 'manifest.json', ...linkedGuides, ...manifestIcons])];
  for (const r of required) {
    if (precache != null && !precacheSet.has(r)) fails.push(`not in sw.js precache: ${r === './' ? './' : './' + r}`);
  }
  if (fails.length === 0) notes.push(`${required.length} required entries all precached (${precache.length} entries in ASSETS)`);
  report('Check 2: guides + core shell assets listed in sw.js precache', fails, notes);
}

// Check 3: versioned cache name (+ optional bump check)
{
  const fails = [];
  const notes = [];
  const cur = cacheVersion(swSrc);
  if (!cur.ok) fails.push(cur.why);
  else notes.push(`cache name: ${cur.name}`);

  if (checkBump) {
    const git = (args, opts = {}) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts });
    let inRepo = false;
    try { inRepo = git(['rev-parse', '--is-inside-work-tree']).trim() === 'true'; } catch { inRepo = false; }
    if (!inRepo) {
      notes.push('bump check skipped: not a git repository');
    } else {
      let parent = null;
      try { parent = git(['rev-parse', '--verify', '-q', 'HEAD~1']).trim(); } catch { parent = null; }
      if (!parent) {
        let shallow = false;
        try { shallow = git(['rev-parse', '--is-shallow-repository']).trim() === 'true'; } catch {}
        if (shallow) fails.push('bump check cannot run: shallow clone has no HEAD~1 (use fetch-depth: 0)');
        else notes.push('bump check skipped: no parent commit (HEAD~1)');
      } else {
        const prefix = git(['rev-parse', '--show-prefix']).trim(); // '' at repo root
        const changed = git(['diff', '--name-only', 'HEAD~1', 'HEAD']).split('\n').map((s) => s.trim()).filter(Boolean)
          .filter((f) => f.startsWith(prefix)).map((f) => f.slice(prefix.length));
        let prevSw = null;
        try { prevSw = git(['show', `HEAD~1:${prefix}sw.js`]); } catch { prevSw = null; }
        const prev = cacheVersion(prevSw);
        // union of precache lists (before + after) so a removed entry still counts
        const cached = new Set([...precacheSet, ...(precacheList(prevSw) || []).map(norm)]);
        cached.delete('./');
        cached.add('index.html');
        const hits = [];
        for (const f of changed) {
          if (cached.has(f)) hits.push(f);
          const b64 = f.match(/^assets-src\/(.+)\.b64$/); // icons are stored base64 and decoded at deploy
          if (b64 && cached.has(b64[1])) hits.push(`${f} (source of cached ${b64[1]})`);
          if (f === 'sw.js') {
            // a precache-list change alters what gets cached
            const a = JSON.stringify((precacheList(prevSw) || []).map(norm).sort());
            const b = JSON.stringify((precache || []).map(norm).sort());
            if (a !== b) hits.push('sw.js (precache list changed)');
          }
        }
        const bumped = cur.ok && (!prev.ok || cur.n > prev.n);
        notes.push(`compared HEAD~1 (${parent.slice(0, 7)}) -> HEAD: ${changed.length} file(s) changed; version ${prev.ok ? prev.name : '(none)'} -> ${cur.ok ? cur.name : '(invalid)'}`);
        if (hits.length === 0) notes.push('no cached file changed in this commit');
        else if (bumped) notes.push(`cached file(s) changed and version bumped: ${hits.join(', ')}`);
        else fails.push(`cached file(s) changed without bumping the sw.js cache version: ${hits.join(', ')}`);
      }
    }
  }
  report(`Check 3: versioned cache name${checkBump ? ' + version bump when cached files change' : ''}`, fails, notes);
}

// Check 4: no broken local href/src in index.html
{
  const fails = [];
  const notes = [];
  if (indexHtml == null) fails.push('index.html missing');
  const seen = new Set();
  for (const ref of localRefs) {
    const n = norm(ref);
    if (seen.has(n)) continue;
    seen.add(n);
    const target = n === './' ? 'index.html' : n;
    const p = path.join(ROOT, target);
    if (!exists(p)) fails.push(`broken local reference: ${ref}`);
    else if (fs.statSync(p).isFile() && sizeOf(p) === 0) fails.push(`local reference points to an empty file: ${ref}`);
  }
  if (fails.length === 0) notes.push(`${seen.size} local href/src reference(s) resolve`);
  report('Check 4: no broken local href/src references in index.html', fails, notes);
}

const passed = results.filter(Boolean).length;
const allOk = passed === results.length;
console.log(`RESULT: ${allOk ? 'PASS' : 'FAIL'} (${passed}/${results.length} checks passed)`);
process.exit(allOk ? 0 : 1);
