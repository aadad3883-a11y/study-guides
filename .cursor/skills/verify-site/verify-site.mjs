#!/usr/bin/env node
// Study Guides local verification. Serve a decoded copy, drive it in Chrome, fail closed.
// Usage: node .cursor/skills/verify-site/verify-site.mjs [doctor]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const ARTIFACTS = path.join(ROOT, 'artifacts', 'verify-site');
const RUN_DIR = path.join(ROOT, '.cursor', 'skills', 'verify-site', '.run');
const PID_FILE = path.join(RUN_DIR, 'server.pid');
const PORT_FILE = path.join(RUN_DIR, 'port');
const SITE_DIR = path.join(RUN_DIR, 'site');
const BASE_REF = process.env.VERIFY_BASE || 'origin/main';

const fails = [];
const notes = [];
function fail(msg) { fails.push(msg); console.log(`  x ${msg}`); }
function note(msg) { notes.push(msg); console.log(`  - ${msg}`); }
function pass(name) { console.log(`[PASS] ${name}`); }
function section(name) { console.log(`\n== ${name} ==`); }

function git(args, opts = {}) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts });
}

function cacheName(src, re) {
  const m = String(src || '').match(re);
  return m ? m[1] : null;
}

function isContentFile(f) {
  if (f.startsWith('.cursor/') || f.startsWith('artifacts/') || f === 'package.json' || f === 'package-lock.json' || f === '.gitignore' || f === 'verify-pwa.mjs' || f.startsWith('.github/')) return false;
  return /\.(html|css|js|json|png|b64|webmanifest)$/i.test(f) || f === 'sw.js' || f === 'manifest.json' || f.startsWith('my-calendar-2027/') || f.startsWith('assets-src/');
}

const SECRET_RES = [
  /AKIA[0-9A-Z]{16}/,
  /ghp_[A-Za-z0-9]{20,}/,
  /github_pat_[A-Za-z0-9_]{20,}/,
  /sk-[A-Za-z0-9]{20,}/,
  /sk-ant-[A-Za-z0-9\-_]{20,}/,
  /xox[baprs]-[A-Za-z0-9-]{10,}/,
  /AIza[0-9A-Za-z\-_]{20,}/,
  /-----BEGIN (?:RSA |OPENSSH |EC |DSA )?PRIVATE KEY-----/,
  /(?:api[_-]?key|secret[_-]?key|access[_-]?token|auth[_-]?token)\s*[:=]\s*['"][^'"]{8,}['"]/i,
];

function changedFiles() {
  const names = new Set();
  const add = (out) => String(out || '').split('\n').map((s) => s.trim()).filter(Boolean).forEach((f) => names.add(f));
  try { add(git(['diff', '--name-only', BASE_REF])); } catch { /* base may be missing until fetch */ }
  try { add(git(['diff', '--name-only', '--cached'])); } catch {}
  try { add(git(['ls-files', '--others', '--exclude-standard'])); } catch {}
  return [...names];
}

function decodeIcon(src, dest) {
  const buf = Buffer.from(fs.readFileSync(src, 'utf8').replace(/\s+/g, ''), 'base64');
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, buf);
}

function copyFile(rel) {
  const from = path.join(ROOT, rel);
  const to = path.join(SITE_DIR, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

function stageSite() {
  fs.rmSync(SITE_DIR, { recursive: true, force: true });
  fs.mkdirSync(SITE_DIR, { recursive: true });
  for (const f of ['index.html', 'finance-guide.html', 'ai-agent-mastery.html', 'ai-skill-tree-2027.html', 'reframe-guide.html', 'tokens.css', 'manifest.json', 'sw.js', '.nojekyll']) {
    if (fs.existsSync(path.join(ROOT, f))) copyFile(f);
  }
  for (const f of ['index.html', 'styles.css', 'app.js', 'data.json', 'manifest.json', 'sw.js']) copyFile(path.join('my-calendar-2027', f));
  decodeIcon(path.join(ROOT, 'assets-src', 'icon-192.png.b64'), path.join(SITE_DIR, 'icon-192.png'));
  decodeIcon(path.join(ROOT, 'assets-src', 'icon-512.png.b64'), path.join(SITE_DIR, 'icon-512.png'));
  decodeIcon(path.join(ROOT, 'assets-src', 'mycal-icon-192.png.b64'), path.join(SITE_DIR, 'my-calendar-2027', 'icon-192.png'));
  decodeIcon(path.join(ROOT, 'assets-src', 'mycal-icon-512.png.b64'), path.join(SITE_DIR, 'my-calendar-2027', 'icon-512.png'));
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
    s.on('error', reject);
  });
}

function waitHttp(url, tries = 40) {
  return new Promise((resolve, reject) => {
    const tick = (n) => {
      http.get(url, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) resolve(res.statusCode);
        else if (n <= 0) reject(new Error(`server not ready: ${url}`));
        else setTimeout(() => tick(n - 1), 100);
      }).on('error', () => {
        if (n <= 0) reject(new Error(`server not ready: ${url}`));
        else setTimeout(() => tick(n - 1), 100);
      });
    };
    tick(tries);
  });
}

function readPid() {
  try { return Number(fs.readFileSync(PID_FILE, 'utf8').trim()); } catch { return 0; }
}

function killStarted() {
  const pid = readPid();
  if (pid) {
    try { process.kill(pid, 'SIGTERM'); } catch {}
  }
  fs.rmSync(PID_FILE, { force: true });
  fs.rmSync(PORT_FILE, { force: true });
}

async function launch() {
  fs.mkdirSync(RUN_DIR, { recursive: true });
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  killStarted();
  stageSite();
  const port = await freePort();
  const child = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', SITE_DIR], {
    stdio: 'ignore',
    detached: true,
  });
  child.unref();
  fs.writeFileSync(PID_FILE, String(child.pid));
  fs.writeFileSync(PORT_FILE, String(port));
  const base = `http://127.0.0.1:${port}`;
  await waitHttp(`${base}/index.html`);
  return { base, port, pid: child.pid };
}

function doctor(base) {
  section('Doctor');
  const pid = readPid();
  if (!pid) fail('no verification server pid file');
  else {
    try { process.kill(pid, 0); note(`server pid ${pid} is running`); }
    catch { fail(`server pid ${pid} is not running`); }
  }
  return waitHttp(`${base}/index.html`).then((code) => {
    if (code !== 200) fail(`hub returned HTTP ${code}`);
    else note(`hub HTTP ${code} at ${base}/`);
    return waitHttp(`${base}/my-calendar-2027/index.html`);
  }).then((code) => {
    if (code !== 200) fail(`calendar returned HTTP ${code}`);
    else note(`calendar HTTP ${code}`);
    if (fails.length === 0) pass('Doctor');
  });
}

function attachPageGuards(page, label) {
  page.on('pageerror', (err) => fail(`${label} pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') fail(`${label} console error: ${msg.text()}`);
  });
  page.on('response', (res) => {
    const url = res.url();
    if (!url.startsWith('http://127.0.0.1')) return;
    if (res.status() >= 400) fail(`${label} HTTP ${res.status()} ${url}`);
  });
}

async function checkInternalLinks(page, base, label) {
  const hrefs = await page.$$eval('a[href], link[href], img[src], script[src]', (els) =>
    els.map((el) => el.getAttribute('href') || el.getAttribute('src')).filter(Boolean)
  );
  const seen = new Set();
  for (const href of hrefs) {
    if (/^(https?:|mailto:|javascript:|data:|#)/i.test(href) || href.startsWith('//')) continue;
    const abs = new URL(href, page.url()).href;
    if (!abs.startsWith(base)) continue;
    if (seen.has(abs)) continue;
    seen.add(abs);
    const res = await page.request.get(abs);
    if (res.status() >= 400) fail(`${label} broken internal link ${href} -> HTTP ${res.status()}`);
  }
  if (seen.size === 0) fail(`${label} found 0 internal links`);
  else note(`${label} checked ${seen.size} internal link(s)`);
}

async function shot(page, name) {
  const file = path.join(ARTIFACTS, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  note(`screenshot ${path.relative(ROOT, file)}`);
}

async function visit(page, url, label) {
  const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
  if (!res) fail(`${label} navigation returned no response`);
  else if (res.status() >= 400) fail(`${label} HTTP ${res.status()}`);
}

async function drive(base) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const vp of [
      { name: 'desktop', width: 1920, height: 1080 },
      { name: 'mobile', width: 390, height: 844 },
    ]) {
      section(`Browse ${vp.name} ${vp.width}px`);
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await context.newPage();
      attachPageGuards(page, vp.name);

      await visit(page, `${base}/`, `${vp.name} hub`);
      const cards = await page.locator('a.card').count();
      if (cards < 1) fail(`${vp.name} hub has ${cards} guide cards`);
      else note(`${vp.name} hub cards: ${cards}`);
      const hubTitle = await page.locator('h1').first().textContent();
      if (!hubTitle || !/Study Guides/i.test(hubTitle)) fail(`${vp.name} hub missing Study Guides heading`);
      await checkInternalLinks(page, base, `${vp.name} hub`);
      await shot(page, `${vp.name}-hub`);

      const hrefs = await page.locator('a.card').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
      if (hrefs.length < 1) fail(`${vp.name} hub linked 0 guides`);
      for (const href of hrefs) {
        const url = new URL(href, `${base}/`).href;
        const slug = path.basename(new URL(url).pathname, '.html');
        await visit(page, url, `${vp.name} ${slug}`);
        const bodyText = (await page.locator('body').innerText()).trim();
        if (bodyText.length < 40) fail(`${vp.name} ${slug} looks empty`);
        if (slug === 'finance-guide') {
          const n = await page.locator('section.sec').count();
          if (n < 1) fail(`${vp.name} finance-guide has ${n} sections`);
          else note(`${vp.name} finance-guide sections: ${n}`);
        } else if (slug === 'ai-agent-mastery') {
          const n = await page.locator('section.step').count();
          if (n < 1) fail(`${vp.name} ai-agent-mastery has ${n} steps`);
          else note(`${vp.name} ai-agent-mastery steps: ${n}`);
        } else if (slug === 'ai-skill-tree-2027') {
          const n = await page.locator('li.skill').count();
          if (n < 1) fail(`${vp.name} ai-skill-tree-2027 has ${n} skills`);
          else note(`${vp.name} ai-skill-tree-2027 skills: ${n}`);
        } else if (slug === 'reframe-guide') {
          const n = await page.locator('article.term').count();
          if (n !== 12) fail(`${vp.name} reframe-guide has ${n} term cards (expected 12)`);
          else note(`${vp.name} reframe-guide term cards: ${n}`);
          const empty = await page.locator('article.term').evaluateAll((els) =>
            els.filter((el) => (el.textContent || '').trim().length < 20).length
          );
          if (empty) fail(`${vp.name} reframe-guide has ${empty} empty term card(s)`);
          if ((await page.locator('#theme').count()) < 1) fail(`${vp.name} reframe-guide has no #theme button`);
          if ((await page.locator('#pwa-all-guides, a.back').count()) < 1) fail(`${vp.name} reframe-guide has no hub link`);
        }
        await checkInternalLinks(page, base, `${vp.name} ${slug}`);
        await shot(page, `${vp.name}-${slug}`);
      }

      await visit(page, `${base}/my-calendar-2027/?month=1`, `${vp.name} calendar`);
      await page.waitForSelector('button.day[data-date]', { timeout: 10000 });
      const days = await page.locator('button.day[data-date]').count();
      if (days < 1) fail(`${vp.name} calendar rendered ${days} days`);
      else note(`${vp.name} calendar days: ${days}`);
      await checkInternalLinks(page, base, `${vp.name} calendar`);
      await shot(page, `${vp.name}-calendar`);
      await context.close();
    }

    section('Interactions');
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    attachPageGuards(page, 'interact');

    await visit(page, `${base}/`, 'interact hub');
    await page.locator('a.card[href="./finance-guide.html"]').click();
    await page.waitForURL(/finance-guide\.html/);
    if ((await page.locator('section.sec').count()) < 1) fail('opening finance guide from hub showed 0 sections');
    else note('hub -> finance-guide');

    const themeBtn = page.locator('#theme');
    if ((await themeBtn.count()) < 1) fail('finance-guide has no #theme button');
    const before = await page.locator('html').getAttribute('data-theme');
    const bgBefore = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await themeBtn.click();
    const mid = await page.locator('html').getAttribute('data-theme');
    const bgMid = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    if (!mid || mid === before) fail(`theme toggle did not change data-theme (was ${before})`);
    if (bgMid === bgBefore) fail('theme toggle did not change body background');
    await shot(page, `theme-${mid}`);
    await themeBtn.click();
    const after = await page.locator('html').getAttribute('data-theme');
    const bgAfter = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    if (after !== before) fail(`second theme toggle did not restore ${before}, got ${after}`);
    if (bgAfter !== bgBefore) fail('second theme toggle did not restore body background');
    await shot(page, `theme-${after}`);
    note(`theme toggle ${before} -> ${mid} -> ${after}`);

    await page.locator('#pwa-all-guides').click();
    await page.waitForURL((u) => u.pathname.endsWith('/') || u.pathname.endsWith('/index.html'));
    if ((await page.locator('a.card').count()) < 1) fail('All Guides returned to a hub with 0 cards');
    else note('finance-guide -> hub');

    await page.locator('a.card[href="./ai-agent-mastery.html"]').click();
    await page.waitForURL(/ai-agent-mastery\.html/);
    await page.locator('#pwa-all-guides').click();
    await page.waitForURL((u) => u.pathname.endsWith('/') || u.pathname.endsWith('/index.html'));
    note('hub <-> ai-agent-mastery');

    await page.locator('a.card[href="./ai-skill-tree-2027.html"]').click();
    await page.waitForURL(/ai-skill-tree-2027\.html/);
    await page.locator('a.back').click();
    await page.waitForURL(/index\.html|\/$/);
    if ((await page.locator('a.card').count()) < 1) fail('skill tree back link returned to a hub with 0 cards');
    else note('hub <-> ai-skill-tree-2027');

    const reframeCard = page.locator('a.card[href="./reframe-guide.html"]');
    if ((await reframeCard.count()) < 1) fail('hub has no reframe-guide card');
    else {
      await reframeCard.click();
      await page.waitForURL(/reframe-guide\.html/);
      const terms = await page.locator('article.term').count();
      if (terms !== 12) fail(`opening reframe guide from hub showed ${terms} term cards (expected 12)`);
      else note('hub -> reframe-guide (12 term cards)');

      const reframeTheme = page.locator('#theme');
      if ((await reframeTheme.count()) < 1) fail('reframe-guide has no #theme button');
      else {
        const rBefore = await page.locator('html').getAttribute('data-theme');
        const rBgBefore = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
        await reframeTheme.click();
        const rMid = await page.locator('html').getAttribute('data-theme');
        const rBgMid = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
        if (!rMid || rMid === rBefore) fail(`reframe theme toggle did not change data-theme (was ${rBefore})`);
        if (rBgMid === rBgBefore) fail('reframe theme toggle did not change body background');
        await shot(page, `reframe-theme-${rMid}`);
        await reframeTheme.click();
        const rAfter = await page.locator('html').getAttribute('data-theme');
        const rBgAfter = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
        if (rAfter !== rBefore) fail(`reframe second theme toggle did not restore ${rBefore}, got ${rAfter}`);
        if (rBgAfter !== rBgBefore) fail('reframe second theme toggle did not restore body background');
        await shot(page, `reframe-theme-${rAfter}`);
        note(`reframe theme toggle ${rBefore} -> ${rMid} -> ${rAfter}`);
      }

      const reframeHub = page.locator('#pwa-all-guides, a.back').first();
      if ((await page.locator('#pwa-all-guides, a.back').count()) < 1) fail('reframe-guide has no hub link');
      else {
        await reframeHub.click();
        await page.waitForURL((u) => u.pathname.endsWith('/') || u.pathname.endsWith('/index.html'));
        if ((await page.locator('a.card').count()) < 1) fail('reframe hub link returned to a hub with 0 cards');
        else note('reframe-guide -> hub');
      }
    }

    await visit(page, `${base}/my-calendar-2027/?month=1`, 'interact calendar');
    await page.waitForSelector('button.day[data-date]');
    const janTitle = (await page.locator('#monthTitle').textContent()) || '';
    const janDays = await page.locator('button.day[data-date]').count();
    if (janDays < 1) fail('calendar January rendered 0 days');
    await page.locator('#next').click();
    const febTitle = (await page.locator('#monthTitle').textContent()) || '';
    const febDays = await page.locator('button.day[data-date]').count();
    if (!febTitle || febTitle === janTitle) fail(`calendar next month did not change title (${janTitle} -> ${febTitle})`);
    if (febDays < 1) fail('calendar February rendered 0 days');
    await shot(page, 'calendar-next-month');
    await page.locator('#prev').click();
    const backTitle = (await page.locator('#monthTitle').textContent()) || '';
    if (backTitle !== janTitle) fail(`calendar prev did not restore ${janTitle}, got ${backTitle}`);
    note(`calendar month ${janTitle} -> ${febTitle} -> ${backTitle}; days ${janDays}/${febDays}`);
    await context.close();
  } finally {
    await browser.close();
  }
}

function checkCacheBump() {
  section('Service worker cache bump');
  let baseSw = null;
  try { baseSw = git(['show', `${BASE_REF}:sw.js`]); }
  catch { fail(`cannot read ${BASE_REF}:sw.js`); return; }
  const curSw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const prev = cacheName(baseSw, /\bCACHE\s*=\s*['"](study-guides-v\d+)['"]/);
  const cur = cacheName(curSw, /\bCACHE\s*=\s*['"](study-guides-v\d+)['"]/);
  if (!cur) fail('sw.js has no study-guides-vN cache name');
  else note(`cache ${prev || '(none)'} -> ${cur}`);

  let files = [];
  try { files = git(['diff', '--name-only', BASE_REF]).split('\n').map((s) => s.trim()).filter(Boolean); }
  catch { fail(`cannot diff against ${BASE_REF}`); return; }
  const content = files.filter(isContentFile);
  if (content.length === 0) note(`no content files changed versus ${BASE_REF}`);
  else if (cur && prev && cur !== prev) note(`content changed and cache bumped: ${content.join(', ')}`);
  else fail(`content changed versus ${BASE_REF} without bumping sw.js cache (${content.join(', ')})`);

  let baseCal = null;
  try { baseCal = git(['show', `${BASE_REF}:my-calendar-2027/sw.js`]); } catch { baseCal = null; }
  const curCal = fs.readFileSync(path.join(ROOT, 'my-calendar-2027', 'sw.js'), 'utf8');
  const prevCal = cacheName(baseCal, /\bCACHE\s*=\s*['"](my-calendar-2027-v\d+)['"]/);
  const nowCal = cacheName(curCal, /\bCACHE\s*=\s*['"](my-calendar-2027-v\d+)['"]/);
  const calChanged = files.filter((f) => f.startsWith('my-calendar-2027/') && f !== 'my-calendar-2027/sw.js');
  if (calChanged.length && nowCal && prevCal && nowCal === prevCal) {
    fail(`calendar content changed without bumping my-calendar-2027/sw.js cache (${calChanged.join(', ')})`);
  } else if (calChanged.length) note(`calendar cache ${prevCal} -> ${nowCal}`);
}

function checkSecrets() {
  section('Secret scan');
  const files = changedFiles().filter((f) => fs.existsSync(path.join(ROOT, f)) && fs.statSync(path.join(ROOT, f)).isFile());
  if (files.length === 0) {
    note('no changed files to scan');
    return;
  }
  let hits = 0;
  for (const f of files) {
    let text;
    try { text = fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch { continue; }
    const lines = text.split(/\n/);
    lines.forEach((line, i) => {
      if (SECRET_RES.some((re) => re.test(line))) {
        hits += 1;
        fail(`${f}:${i + 1}`);
      }
    });
  }
  if (hits === 0) note(`scanned ${files.length} changed file(s); no secret-like matches`);
}

async function main() {
  const doctorOnly = process.argv[2] === 'doctor';
  console.log(`Study Guides verify-site — root ${ROOT}`);
  try { git(['rev-parse', '--verify', BASE_REF]); }
  catch {
    try { git(['fetch', 'origin', 'main']); } catch {}
  }

  const launched = await launch();
  console.log(`Serving ${launched.base} (pid ${launched.pid})`);
  try {
    await doctor(launched.base);
    if (!doctorOnly) {
      await drive(launched.base);
      checkCacheBump();
      checkSecrets();
      const shots = fs.readdirSync(ARTIFACTS).filter((f) => f.endsWith('.png'));
      if (shots.length < 1) fail('no screenshots written');
      else note(`${shots.length} screenshot(s) in artifacts/verify-site`);
    }
  } finally {
    killStarted();
    fs.rmSync(SITE_DIR, { recursive: true, force: true });
  }

  const ok = fails.length === 0;
  console.log(`\nRESULT: ${ok ? 'PASS' : 'FAIL'} (${fails.length} failure(s))`);
  if (!ok) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  killStarted();
  process.exit(1);
});
