#!/usr/bin/env node
// Records the extension shots of the CreditLine Chrome Web Store listing video
// on the live photo pages. See docs/listing-video/recording-steps.md and
// docs/listing-video/script.md.
//
//   node tools/record-listing.mjs [--only pexels,commons] [--out DIR]
//       Records the shots (default ~/Videos/creditline-listing/clips/).
//   node tools/record-listing.mjs --open URL
//       For Owen's own Spectacle take of the right-click menu: the demo
//       profile with the extension loaded, a maximized window on URL.
//       Records nothing; ends when the window closes.
//   node tools/record-listing.mjs --test
//       A test of this recorder, not footage: a separate profile
//       (~/.config/creditline-demo-chrome-test). Default output
//       ~/Videos/creditline-listing/test-run/.
//
// CreditLine needs no settings (it saves to Downloads/CreditLine), so there
// is no setup step.
//
// How it works
// - Browser: Google Chrome (channel "chrome"), headed, 1280x800, with its own
//   profile in ~/.config/creditline-demo-chrome, never ~/.config/google-chrome.
//   Branded Chrome ignores --load-extension, so every run loads extension/
//   unpacked through the DevTools protocol (Extensions.loadUnpacked, allowed by
//   --enable-unsafe-extension-debugging).
// - Only the shot tabs are filmed (Page.startScreencast on that tab alone).
// - The capture is the extension's own: Extensions.triggerAction is a click on
//   its toolbar button, which logs the page's main image through the same code
//   as the right-click menu. Chrome's native menus can't be filmed from here, so
//   the right-click itself is a shot Owen films (script.md, shot 2). A small dot
//   shows the pointer.
// - The profile's Downloads folder is <out>/downloads/, never ~/Downloads (the
//   image watcher would move the captures into the asset inbox), so the
//   extension saves to <out>/downloads/CreditLine/.
// - Stop rules: a bot check (Cloudflare's "Just a moment", a CAPTCHA, "verify
//   you are human"), a sign-in page or an HTTP error marks the shot "needs
//   Owen" with a screenshot, and the site isn't tried again in that run.
//   Nothing tries to get past one.
//
// Writes <out>/<shot>.mp4 (1280x800, 25 fps), <out>/<shot>-frame.png from the
// toast or the page, and <out>/results.json with each shot's status, the toast
// text and the times of its moments (marks, in seconds from the clip's start),
// which tools/render-listing-video.sh reads for its in-points.

import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = os.homedir();
const PROFILE = path.join(HOME, '.config', 'creditline-demo-chrome');
const TEST_PROFILE = path.join(HOME, '.config', 'creditline-demo-chrome-test');
const OUT_BASE = path.join(HOME, 'Videos', 'creditline-listing');
const W = 1280, H = 800, FPS = 25;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => Date.now() / 1000;

// The shots this records, in script.md's order. Pages are public and openly
// licensed: Unsplash License, Pexels License, Wikimedia Commons (CC BY-SA).
export const SHOTS = [
  { id: 'unsplash', site: 'unsplash.com', url: 'https://unsplash.com/photos/walton-lighthouse-on-rocky-breakwater-Nhs0sLAn1Is' },
  { id: 'pexels', site: 'pexels.com', url: 'https://www.pexels.com/photo/red-lighthouse-on-top-of-hills-beside-sea-693751/' },
  { id: 'commons', site: 'wikimedia.org', url: 'https://commons.wikimedia.org/wiki/File:Belle_Tout_lighthouse_March_2017.jpg', review: true },
  { id: 'downloads', kind: 'downloads' },
  { id: 'sidecar', kind: 'sidecar', of: ['unsplash', 'pexels', 'commons'] },   // the first that saved one
];

function parseArgs() {
  const a = process.argv.slice(2);
  const opt = { test: false, only: null, out: null, open: null };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--test') opt.test = true;
    else if (a[i] === '--only') opt.only = a[++i].split(',');
    else if (a[i] === '--out') opt.out = path.resolve(a[++i]);
    else if (a[i] === '--open') opt.open = a[++i];
    else throw new Error(`unknown option ${a[i]}`);
  }
  if (opt.open && opt.test) throw new Error('--open is for the real demo profile; --test makes its own');
  if (opt.open && !/^https:\/\//.test(opt.open)) throw new Error('--open needs an https:// address');
  opt.profile = opt.test ? TEST_PROFILE : PROFILE;
  opt.out = opt.out || path.join(OUT_BASE, opt.test ? 'test-run' : 'clips');
  return opt;
}

// ---------- the browser ----------

function ffmpeg(argv) {
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...argv], { stdio: 'inherit' });
}

async function launch(opt, maximized = false) {
  fs.mkdirSync(opt.profile, { recursive: true });
  const args = ['--enable-unsafe-extension-debugging', '--no-first-run', '--no-default-browser-check',
    maximized ? '--start-maximized' : `--window-size=${W},${H + 140}`];
  const ctx = await chromium.launchPersistentContext(opt.profile, {
    channel: 'chrome', headless: false,
    viewport: maximized ? null : { width: W, height: H },
    args,
    ignoreDefaultArgs: ['--disable-extensions', '--enable-automation'],
  });
  const browser = await ctx.browser().newBrowserCDPSession();
  return { ctx, browser };
}

const extensionDir = () => path.join(ROOT, 'extension');
// Loads extension/ unpacked. Returns the extension's ID and the start tab,
// which stays open all run.
// Twice, because the profile is kept between runs: the first load goes on with
// the service worker of an earlier run while the version is the same, even
// after an edit to background.js. The second one reads the files again.
// (chrome.runtime.reload() leaves the extension turned off here.)
async function loadExtension(ctx, browser) {
  const keep = ctx.pages()[0] || await ctx.newPage();
  await browser.send('Extensions.loadUnpacked', { path: extensionDir() });
  await sleep(1500);
  const { id } = await browser.send('Extensions.loadUnpacked', { path: extensionDir() });
  await sleep(1500);
  return { id, keep };
}

async function serviceWorker(ctx, id) {
  const match = (w) => w.url().startsWith(`chrome-extension://${id}/`);
  return ctx.serviceWorkers().find(match) || ctx.waitForEvent('serviceworker', { predicate: match, timeout: 10000 });
}

// ---------- pages ----------

const SIGN_IN = /accounts\.google\.com|\/(login|signin|sign-in|join)(\/|\?|$)|Special:UserLogin/i;
async function blocked(page, response) {
  const url = page.url();
  if (SIGN_IN.test(url)) return `sign-in page (${new URL(url).host})`;
  if (response && [401, 403, 429, 503].includes(response.status())) return `HTTP ${response.status()} (bot check?)`;
  if (response && response.status() >= 400) return `HTTP ${response.status()}`;
  const title = await page.title().catch(() => '');
  if (/just a moment|attention required|access denied|are you a robot/i.test(title)) return `bot check ("${title}")`;
  const text = (await page.evaluate(() => (document.body ? document.body.innerText : '')).catch(() => '')).slice(0, 4000);
  if (/verify you are human|checking your browser|captcha|unusual traffic|not a robot/i.test(text)) return 'bot check (CAPTCHA)';
  if (await page.$('iframe[src*="challenges.cloudflare"], iframe[src*="recaptcha"], iframe[src*="hcaptcha"]')) return 'bot check (challenge frame)';
  if (text.trim().length < 40) return 'empty page (bot check?)';
  return null;
}

// The pointer stand-in: a dark dot with a light ring, eased between moves.
async function addDot(page) {
  await page.evaluate(({ x, y }) => {
    const d = document.createElement('div');
    d.id = '__demo_dot';
    d.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;` +
      'background:#1E2226;border:3px solid #fff;box-shadow:0 0 0 1px #1E2226;z-index:2147483647;pointer-events:none;' +
      'transition:left .7s ease,top .7s ease,transform .15s';
    document.documentElement.appendChild(d);
  }, { x: W * 0.62, y: H * 0.7 });
}
async function moveDot(page, x, y, press = true) {
  // Re-appended each move, so it stays above the review dialog (same z-index, later wins).
  await page.evaluate(({ x, y }) => {
    const d = document.getElementById('__demo_dot');
    if (d) { document.documentElement.appendChild(d); d.style.left = x + 'px'; d.style.top = y + 'px'; }
  }, { x, y });
  await sleep(800);
  if (press) {
    await page.evaluate(() => { const d = document.getElementById('__demo_dot'); if (d) d.style.transform = 'scale(.7)'; });
    await sleep(150);
    await page.evaluate(() => { const d = document.getElementById('__demo_dot'); if (d) d.style.transform = ''; });
  }
}

// The centre of the largest image in view: the photo.
function photoCentre(page) {
  return page.evaluate(() => {
    let best = null, area = 0;
    for (const img of document.images) {
      const r = img.getBoundingClientRect();
      const w = Math.min(r.right, innerWidth) - Math.max(r.left, 0), h = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
      if (w > 0 && h > 0 && w * h > area) { area = w * h; best = { x: Math.max(r.left, 0) + w / 2, y: Math.max(r.top, 0) + h / 2 }; }
    }
    return best || { x: innerWidth / 2, y: innerHeight / 2 };
  });
}

// The Save button of the review dialog, which is in a closed shadow root:
// found through the DevTools protocol (DOM.getDocument pierce).
async function saveButton(cdp) {
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  const text = (n) => (n.children || []).map((c) => (c.nodeType === 3 ? c.nodeValue : text(c))).join('');
  let hit = null;
  const walk = (n, inBox) => {
    const attrs = {};
    for (let i = 0; i < (n.attributes || []).length; i += 2) attrs[n.attributes[i]] = n.attributes[i + 1];
    if (attrs.id === 'ial-review') inBox = true;
    if (inBox && n.nodeName === 'BUTTON' && attrs.class === 'save') hit = n;
    for (const c of [...(n.children || []), ...(n.shadowRoots || [])]) if (!hit) walk(c, inBox);
  };
  walk(root, false);
  if (!hit) return null;
  const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId: hit.backendNodeId });
  const q = model.content;
  return { x: (q[0] + q[2] + q[4] + q[6]) / 4, y: (q[1] + q[3] + q[5] + q[7]) / 4, label: text(hit) };
}

// ---------- video: a screencast of one tab ----------

async function startRec(page, dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  cdp.on('Page.screencastFrame', (f) => {
    const file = path.join(dir, `f${String(frames.length).padStart(5, '0')}.jpg`);
    fs.writeFileSync(file, Buffer.from(f.data, 'base64'));
    frames.push({ file, t: now() });   // arrival time: the same clock as the marks
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  const t0 = now();
  return {
    t0,
    mark: () => +(now() - t0).toFixed(2),
    async stop(mp4) {
      await cdp.send('Page.stopScreencast').catch(() => {});
      const tEnd = now();
      await cdp.detach().catch(() => {});
      if (!frames.length) return false;
      // Frames come when the page changes; each is held until the next. Laid
      // out at a constant 25 fps as links, output frame k showing the last
      // frame that had arrived by t0 + k/25.
      const seq = path.join(dir, 'seq');
      fs.mkdirSync(seq);
      const n = Math.max(1, Math.round((tEnd - t0) * FPS));
      for (let k = 0, j = 0; k < n; k++) {
        const t = t0 + k / FPS;
        while (j + 1 < frames.length && frames[j + 1].t <= t) j++;
        fs.symlinkSync(frames[j].file, path.join(seq, `${String(k).padStart(6, '0')}.jpg`));
      }
      ffmpeg(['-framerate', String(FPS), '-i', path.join(seq, '%06d.jpg'),
        '-vf', `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,format=yuv420p`,
        '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-r', String(FPS), '-an', '-movflags', '+faststart', mp4]);
      fs.rmSync(dir, { recursive: true, force: true });
      return true;
    },
  };
}

function still(mp4, at, png) {
  try { ffmpeg(['-ss', String(Math.max(0, at)), '-i', mp4, '-frames:v', '1', png]); } catch { /* clip shorter than at */ }
}

// The tab target of a page, which Extensions.triggerAction needs.
async function tabTarget(browser, page) {
  const { targetInfos } = await browser.send('Target.getTargets', { filter: [{ type: 'tab' }] });
  const hits = targetInfos.filter((t) => t.url === page.url());
  return hits.length === 1 ? hits[0].targetId : null;
}

// ---------- shots ----------

async function photoShot(env, shot) {
  const { browser, ctx, id, out, log } = env;
  const res = { shot: shot.id, url: shot.url, status: 'ok', note: '', toast: null, marks: {} };
  const page = await ctx.newPage();
  await page.bringToFront();
  const resp = await page.goto(shot.url, { waitUntil: 'load', timeout: 45000 }).catch((e) => e);
  const why = resp instanceof Error ? `couldn't load: ${resp.message.split('\n')[0]}` : await blocked(page, resp);
  if (why) {
    res.status = 'needs Owen';
    res.note = why;
    await page.screenshot({ path: path.join(out, `${shot.id}-blocked.png`) }).catch(() => {});
    await page.close();
    return res;
  }
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(1500);
  await addDot(page);
  const rec = await startRec(page, path.join(out, '.frames', shot.id));
  await sleep(2000);                                   // lead-in
  const c = await photoCentre(page);
  await moveDot(page, c.x, c.y);
  const target = await tabTarget(browser, page);
  if (!target) throw new Error(`no single tab target for ${page.url()}`);
  res.marks.trigger = rec.mark();
  await browser.send('Extensions.triggerAction', { id, targetId: target });
  if (shot.review) {
    const dialog = await page.waitForSelector('#ial-review', { state: 'attached', timeout: 15000 }).catch(() => null);
    if (dialog) {
      res.marks.review = rec.mark();
      await page.evaluate(() => { const d = document.getElementById('__demo_dot'); if (d) document.documentElement.appendChild(d); });
      await sleep(4000);                               // time to read what was found
      const cdp = await ctx.newCDPSession(page);
      const save = await saveButton(cdp);
      await cdp.detach().catch(() => {});
      if (save) {
        await moveDot(page, save.x + 16, save.y + 8, false);   // beside the label, not on it
        res.marks.save = rec.mark();
        await page.mouse.click(save.x, save.y);
      } else {
        res.note = 'no Save button found in the review dialog';
      }
    } else {
      res.note = 'the review dialog didn\u2019t open';
    }
  }
  const toast = await page.waitForSelector('#ial-toast', { state: 'attached', timeout: 20000 }).catch(() => null);
  if (toast) {
    res.marks.toast = rec.mark();
    res.toast = await toast.evaluate((el) => el.innerText).catch(() => null);
    await sleep(5500);                                 // the toast stays 6 s
  } else {
    await sleep(1500);
  }
  res.marks.end = rec.mark();
  const mp4 = path.join(out, `${shot.id}.mp4`);
  await rec.stop(mp4);
  await page.close();
  if (!toast) {
    res.status = 'error';
    res.note = res.note || 'no toast within 20 s';
  } else if (/^\u2717/.test(res.toast)) {
    res.status = 'error toast';
  }
  if (res.marks.toast != null) still(mp4, res.marks.toast + 1, path.join(out, `${shot.id}-frame.png`));
  log(`${shot.id}: ${res.status}${res.note ? ' (' + res.note + ')' : ''}`);
  return res;
}

// chrome://downloads, zoomed so the names read in a small player.
async function downloadsShot(env, shot) {
  const { ctx, out, log } = env;
  const res = { shot: shot.id, status: 'ok', note: '', files: savedFiles(env.downloads), marks: {} };
  if (!res.files.length) res.note = 'nothing saved in this run';
  const page = await ctx.newPage();
  await page.bringToFront();
  await page.goto('chrome://downloads/');
  await page.evaluate(() => { document.documentElement.style.zoom = '1.4'; });
  await sleep(800);
  const rec = await startRec(page, path.join(out, '.frames', shot.id));
  await sleep(5000);
  res.marks.end = rec.mark();
  const mp4 = path.join(out, `${shot.id}.mp4`);
  await rec.stop(mp4);
  await page.close();
  still(mp4, 2, path.join(out, `${shot.id}-frame.png`));
  log(`${shot.id}: ${res.status}${res.note ? ' (' + res.note + ')' : ''}`);
  return res;
}

// Every file the extension saved in this run, as paths under the downloads folder.
function savedFiles(dir) {
  return fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).filter((f) => fs.statSync(path.join(dir, f)).isFile()).sort() : [];
}

// Two addresses of the same page: no query, fragment or trailing slash.
const samePage = (a, b) => {
  const n = (u) => String(u || '').split(/[?#]/)[0].replace(/\/+$/, '').replace(/^https?:\/\/www\./, 'https://');
  return n(a) === n(b);
};

// The .json the extension saved beside a shot's image: the one whose
// sourceUrl is that shot's page.
function sidecarOf(dir, shot) {
  for (const f of savedFiles(dir).filter((x) => x.endsWith('.json'))) {
    try {
      if (samePage(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).sourceUrl, shot.url)) return path.join(dir, f);
    } catch { /* not a sidecar */ }
  }
  return null;
}

// The .json saved beside the image, opened in a tab.
async function sidecarShot(env, shot) {
  const { ctx, out, log } = env;
  const res = { shot: shot.id, status: 'ok', note: '', marks: {} };
  const of = shot.of.find((s) => sidecarOf(env.downloads, SHOTS.find((x) => x.id === s)));
  const file = of && sidecarOf(env.downloads, SHOTS.find((x) => x.id === of));
  res.of = of || null;
  if (!file) {
    res.status = 'needs Owen';
    res.note = `no .json from ${shot.of.join(', ')} in ${env.downloads}`;
    log(`${shot.id}: ${res.status} (${res.note})`);
    return res;
  }
  const page = await ctx.newPage();
  await page.bringToFront();
  await page.goto('file://' + file);
  await page.evaluate(() => {
    document.documentElement.style.zoom = '2';
    document.body.style.cssText += ';margin:28px 36px;white-space:pre-wrap;word-break:break-all;';
  });
  await sleep(800);
  const rec = await startRec(page, path.join(out, '.frames', shot.id));
  await sleep(6000);
  res.marks.end = rec.mark();
  const mp4 = path.join(out, `${shot.id}.mp4`);
  await rec.stop(mp4);
  await page.close();
  still(mp4, 2, path.join(out, `${shot.id}-frame.png`));
  log(`${shot.id}: ${res.status} (${of}'s .json)`);
  return res;
}

// ---------- main ----------

// The profile's download folder, set in its Preferences while Chrome is closed.
function setDownloadFolder(profile, dir) {
  const file = path.join(profile, 'Default', 'Preferences');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const prefs = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  prefs.download = { ...(prefs.download || {}), default_directory: dir, prompt_for_download: false, directory_upgrade: true };
  prefs.savefile = { ...(prefs.savefile || {}), default_directory: dir };
  fs.writeFileSync(file, JSON.stringify(prefs));
}

async function openForOwen(opt) {
  const { ctx, browser } = await launch(opt, true);
  const { keep } = await loadExtension(ctx, browser);
  await keep.goto(opt.open);
  console.log('Ready: right-click the photo for your take. Close the window when done.');
  await new Promise((r) => ctx.on('close', r));
  return 0;
}

async function record(opt) {
  fs.mkdirSync(opt.out, { recursive: true });
  const downloads = path.join(opt.out, 'downloads');
  fs.rmSync(downloads, { recursive: true, force: true });
  fs.mkdirSync(downloads, { recursive: true });
  setDownloadFolder(opt.profile, downloads);
  const { ctx, browser } = await launch(opt);
  // Playwright sends downloads to its own folder under made-up names; back to
  // Chrome's own handling, so the extension's names and the folder above hold.
  await browser.send('Browser.setDownloadBehavior', { behavior: 'default' });
  const { id } = await loadExtension(ctx, browser);
  const sw = await serviceWorker(ctx, id);
  await sw.evaluate(() => chrome.storage.local.clear());   // the default folder, CreditLine
  await sw.evaluate(() => new Promise((r) => chrome.downloads.erase({}, r)));   // an empty chrome://downloads
  const log = (s) => console.log(s);
  const env = { ctx, browser, id, out: opt.out, downloads, log, test: opt.test };
  const shots = SHOTS.filter((s) => !opt.only || opt.only.includes(s.id));
  const results = [];
  for (const shot of shots) {
    log(`${shot.id}: recording`);
    let r;
    try {
      if (shot.kind === 'downloads') r = await downloadsShot(env, shot);
      else if (shot.kind === 'sidecar') r = await sidecarShot(env, shot);
      else r = await photoShot(env, shot);
    } catch (e) {
      r = { shot: shot.id, status: 'error', note: e.message.split('\n')[0] };
      log(`${shot.id}: error (${r.note})`);
    }
    results.push(r);
    if (shot.url) await sleep(3000);                    // gentle on the sites
  }
  await ctx.close();
  fs.rmSync(path.join(opt.out, '.frames'), { recursive: true, force: true });
  const prev = fs.existsSync(path.join(opt.out, 'results.json')) ? JSON.parse(fs.readFileSync(path.join(opt.out, 'results.json'), 'utf8')) : [];
  const merged = [...prev.filter((p) => !results.some((r) => r.shot === p.shot)), ...results];
  fs.writeFileSync(path.join(opt.out, 'results.json'), JSON.stringify(merged, null, 1) + '\n');
  console.log(`\n${opt.test ? 'TEST RUN, not footage. ' : ''}Clips in ${opt.out}`);
  console.log('shot | status | note | toast');
  for (const r of results) console.log(`${r.shot} | ${r.status} | ${r.note || ''} | ${(r.toast || '').replace(/\n/g, ' / ')}`);
  return results.every((r) => r.status.startsWith('ok') || r.status.startsWith('skipped')) ? 0 : 1;
}

async function main() {
  const opt = parseArgs();
  return opt.open ? openForOwen(opt) : record(opt);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().then((rc) => process.exit(rc), (e) => { console.error(e); process.exit(2); });
}
