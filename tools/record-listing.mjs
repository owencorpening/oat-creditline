#!/usr/bin/env node
// Records the extension shots of the CreditLine Chrome Web Store listing video
// on the live photo pages. See docs/listing-video/recording-steps.md and
// docs/listing-video/script.md.
//
//   node tools/record-listing.mjs --setup
//       Once, by Owen: opens the demo profile with the extension loaded and
//       its options tab open, for him to paste his web app URL and token.
//       Nothing here reads, types or films them. Close the window when done.
//   node tools/record-listing.mjs [--only unsplash,commons] [--out DIR]
//       Records the shots (default ~/Videos/creditline-listing/clips/).
//   node tools/record-listing.mjs --open URL
//       For Owen's own Spectacle take of the right-click menu: the demo
//       profile with the extension loaded, its options tab closed, a
//       maximized window on URL. Records nothing; ends when the window closes.
//   node tools/record-listing.mjs --test [--fake-web-app]
//       A test of this recorder, not footage: a separate profile
//       (~/.config/creditline-demo-chrome-test) holding a made-up web app
//       URL and token, so every toast shows an error and nothing downloads.
//       --fake-web-app answers that made-up URL from a local stand-in that
//       says "Success", so the download shots can be tested too. Default
//       output ~/Videos/creditline-listing/test-run/.
//
// How it works
// - Browser: Google Chrome (channel "chrome"), headed, 1280x800, with its own
//   profile in ~/.config/creditline-demo-chrome, never ~/.config/google-chrome.
//   Branded Chrome ignores --load-extension, so every run loads extension/
//   unpacked through the DevTools protocol (Extensions.loadUnpacked, allowed by
//   --enable-unsafe-extension-debugging). The extension's ID comes from the
//   folder's path, so its saved settings are found again only when it's loaded
//   from the same folder as at --setup: the path is kept in the profile's
//   creditline-demo.json and checked.
// - A load counts as a new install, so the extension opens its options tab.
//   The recorder closes that tab at once and never films it. Only the shot
//   tabs are filmed (Page.startScreencast on that tab alone).
// - The capture is the extension's own: Extensions.triggerAction is a click on
//   its toolbar button, which logs the page's main image through the same code
//   as the right-click menu. Chrome's native menus can't be filmed from here, so
//   the right-click itself is a shot Owen films (script.md, shot 2). A small dot
//   shows the pointer.
// - Downloads go to <out>/downloads/, never ~/Downloads (the image watcher
//   would move them into the asset inbox).
// - Stop rules: a bot check (Cloudflare's "Just a moment", a CAPTCHA, "verify
//   you are human"), a sign-in page or an HTTP error marks the shot "needs
//   Owen" with a screenshot, and the site isn't tried again in that run.
//   Nothing tries to get past one. If the extension opens its options tab
//   instead of logging (no settings saved), the shot is marked "needs Owen:
//   run --setup".
//
// Writes <out>/<shot>.mp4 (1280x800, 25 fps), <out>/<shot>-frame.png from the
// toast or the page, and <out>/results.json with each shot's status, the toast
// text and the times of its moments (marks, in seconds from the clip's start),
// which tools/render-listing-video.sh reads for its in-points.

import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = os.homedir();
const PROFILE = path.join(HOME, '.config', 'creditline-demo-chrome');
const TEST_PROFILE = path.join(HOME, '.config', 'creditline-demo-chrome-test');
const OUT_BASE = path.join(HOME, 'Videos', 'creditline-listing');
const W = 1280, H = 800, FPS = 25;
// Made up for --test: no such deployment. It has the shape the extension checks for.
const TEST_WEB_APP_URL = 'https://script.google.com/macros/s/TEST-not-a-real-deployment/exec';
const TEST_TOKEN = 'test-token-not-real';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => Date.now() / 1000;

// The shots this records, in script.md's order. Pages are public and openly
// licensed: Unsplash License, Pexels License, Wikimedia Commons (CC BY-SA).
export const SHOTS = [
  { id: 'unsplash', site: 'unsplash.com', url: 'https://unsplash.com/photos/walton-lighthouse-on-rocky-breakwater-Nhs0sLAn1Is' },
  { id: 'pexels', site: 'pexels.com', url: 'https://www.pexels.com/photo/red-lighthouse-on-top-of-hills-beside-sea-693751/' },
  { id: 'commons', site: 'wikimedia.org', url: 'https://commons.wikimedia.org/wiki/File:Belle_Tout_lighthouse_March_2017.jpg', review: true },
  { id: 'downloads', kind: 'downloads' },
  { id: 'meta', kind: 'meta', of: ['unsplash', 'pexels', 'commons'] },   // the first that saved one
];

function parseArgs() {
  const a = process.argv.slice(2);
  const opt = { setup: false, test: false, fake: false, only: null, out: null, open: null };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--setup') opt.setup = true;
    else if (a[i] === '--test') opt.test = true;
    else if (a[i] === '--fake-web-app') opt.fake = true;
    else if (a[i] === '--only') opt.only = a[++i].split(',');
    else if (a[i] === '--out') opt.out = path.resolve(a[++i]);
    else if (a[i] === '--open') opt.open = a[++i];
    else throw new Error(`unknown option ${a[i]}`);
  }
  if (opt.fake && !opt.test) throw new Error('--fake-web-app is for --test runs only');
  if ((opt.setup || opt.open) && opt.test) throw new Error('--setup and --open are for the real demo profile; --test makes its own');
  if (opt.open && !/^https:\/\//.test(opt.open)) throw new Error('--open needs an https:// address');
  opt.profile = opt.test ? TEST_PROFILE : PROFILE;
  opt.out = opt.out || path.join(OUT_BASE, opt.test ? 'test-run' : 'clips');
  return opt;
}

// ---------- the browser ----------

function ffmpeg(argv) {
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...argv], { stdio: 'inherit' });
}

// The --fake-web-app stand-in: answers the made-up web app URL with "Success",
// as Code.gs does. Only the test profile ever points at it.
async function startFakeWebApp(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const key = path.join(dir, 'key.pem'), cert = path.join(dir, 'cert.pem');
  if (!fs.existsSync(cert)) {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert,
      '-days', '7', '-subj', '/CN=script.google.com'], { stdio: 'ignore' });
  }
  let hits = 0;
  const srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (req, res) => {
    hits++;
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Success');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { port: srv.address().port, hits: () => hits, close: () => srv.close() };
}

async function launch(opt, fake, maximized = false) {
  fs.mkdirSync(opt.profile, { recursive: true });
  const args = ['--enable-unsafe-extension-debugging', '--no-first-run', '--no-default-browser-check',
    maximized ? '--start-maximized' : `--window-size=${W},${H + 140}`];
  if (fake) args.push(`--host-resolver-rules=MAP script.google.com 127.0.0.1:${fake.port}`, '--ignore-certificate-errors');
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
const isOptionsPage = (url, id) => url.startsWith(`chrome-extension://${id}/options.html`);

// Loads extension/ unpacked and closes the options tab a fresh load opens,
// unless keepOptions (--setup). Returns the extension's ID.
async function loadExtension(ctx, browser, keepOptions) {
  const keep = ctx.pages()[0] || await ctx.newPage();   // the start tab stays open all run
  // The options tab is closed as soon as its address is known, never filmed.
  const prefix = 'chrome-extension://';
  const closeOptions = (p) => p.waitForLoadState('commit')
    .then(() => { if (p.url().startsWith(prefix) && p.url().includes('/options.html')) return p.close(); })
    .catch(() => {});
  if (!keepOptions) ctx.on('page', closeOptions);
  const { id } = await browser.send('Extensions.loadUnpacked', { path: extensionDir() });
  await sleep(1500);
  if (!keepOptions) {
    for (const p of ctx.pages()) if (p !== keep && isOptionsPage(p.url(), id)) await p.close().catch(() => {});
    ctx.off('page', closeOptions);   // from here on, photoShot watches for it
  }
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
  const { ctx, browser, id, out, log } = env;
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
  const options = [];
  const onPage = (p) => p.waitForLoadState('commit').then(() => { if (isOptionsPage(p.url(), id)) options.push(p); }).catch(() => {});
  ctx.on('page', onPage);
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
  ctx.off('page', onPage);
  res.marks.end = rec.mark();
  const mp4 = path.join(out, `${shot.id}.mp4`);
  await rec.stop(mp4);
  for (const p of options) await p.close().catch(() => {});
  await page.close();
  if (options.length) {
    res.status = 'needs Owen';
    res.note = 'the extension opened its options tab instead of logging: no settings in this profile; run --setup';
  } else if (!toast) {
    res.status = 'error';
    res.note = res.note || 'no toast within 20 s';
  } else if (/^\u2717/.test(res.toast)) {
    res.status = env.test ? 'ok (test: error toast expected)' : 'error toast';
  }
  if (res.marks.toast != null) still(mp4, res.marks.toast + 1, path.join(out, `${shot.id}-frame.png`));
  log(`${shot.id}: ${res.status}${res.note ? ' (' + res.note + ')' : ''}`);
  return res;
}

// chrome://downloads, zoomed so the names read in a small player.
async function downloadsShot(env, shot) {
  const { ctx, out, log } = env;
  const res = { shot: shot.id, status: 'ok', note: '', files: fs.readdirSync(env.downloads), marks: {} };
  if (!res.files.length) res.note = 'nothing downloaded in this run (the web app didn\u2019t accept a row)';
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

// The .meta.json saved beside the image, opened in a tab.
async function metaShot(env, shot, names) {
  const { ctx, out, log } = env;
  const res = { shot: shot.id, status: 'ok', note: '', marks: {} };
  const of = shot.of.find((s) => names[s] && fs.existsSync(path.join(env.downloads, `${names[s]}.meta.json`)));
  const file = of && path.join(env.downloads, `${names[of]}.meta.json`);
  res.of = of || null;
  if (!file) {
    res.status = env.test ? 'skipped (test: nothing downloaded)' : 'needs Owen';
    res.note = `no .meta.json from ${shot.of.join(', ')} in ${env.downloads}`;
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
  log(`${shot.id}: ${res.status} (${of}'s .meta.json)`);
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

function profileNote(profile) { return path.join(profile, 'creditline-demo.json'); }

async function setup(opt) {
  const { ctx, browser } = await launch(opt);
  const { id } = await loadExtension(ctx, browser, true);
  fs.writeFileSync(profileNote(opt.profile), JSON.stringify({ extensionPath: extensionDir(), extensionId: id, setupAt: new Date().toISOString() }, null, 1) + '\n');
  console.log(`CreditLine ${id} loaded from ${extensionDir()} into ${opt.profile}.
In the CreditLine options tab: paste your web app URL and secret token, click Save.
Then close the Chrome window; this command ends when it closes.`);
  await new Promise((r) => ctx.on('close', r));
  console.log('Closed. The settings stay in that profile; the recorder never reads them.');
}

// The demo profile must have been set up (--setup) with the extension in this
// same folder, or its saved settings aren't there. Returns an error or null.
function profileProblem(opt) {
  const note = profileNote(opt.profile);
  if (!fs.existsSync(note)) {
    return 'needs Owen: no demo profile set up yet. Run: node tools/record-listing.mjs --setup  (see docs/listing-video/recording-steps.md)';
  }
  const was = JSON.parse(fs.readFileSync(note, 'utf8')).extensionPath;
  if (was !== extensionDir()) {
    return `needs Owen: the profile was set up with the extension in ${was}, and this is ${extensionDir()}.
The extension's ID, and so its saved settings, follow its folder. Run this from that checkout, or run --setup again from this one.`;
  }
  return null;
}

async function openForOwen(opt) {
  const problem = profileProblem(opt);
  if (problem) { console.error(problem); return 3; }
  const { ctx, browser } = await launch(opt, null, true);
  const { keep } = await loadExtension(ctx, browser, false);
  await keep.goto(opt.open);
  console.log('Ready: right-click the photo for your take. Close the window when done.');
  await new Promise((r) => ctx.on('close', r));
  return 0;
}

async function record(opt) {
  if (!opt.test) {
    const problem = profileProblem(opt);
    if (problem) { console.error(problem); return 3; }
  }
  fs.mkdirSync(opt.out, { recursive: true });
  const downloads = path.join(opt.out, 'downloads');
  fs.rmSync(downloads, { recursive: true, force: true });
  fs.mkdirSync(downloads, { recursive: true });
  const fake = opt.fake ? await startFakeWebApp(path.join(opt.out, '.fake-web-app')) : null;
  setDownloadFolder(opt.profile, downloads);
  const { ctx, browser } = await launch(opt, fake);
  // Playwright sends downloads to its own folder under made-up names; back to
  // Chrome's own handling, so the extension's names and the folder above hold.
  await browser.send('Browser.setDownloadBehavior', { behavior: 'default' });
  const { id } = await loadExtension(ctx, browser, false);
  const sw = await serviceWorker(ctx, id);
  if (opt.test) {
    // The test profile only: made-up settings, so nothing reaches a real Sheet.
    await sw.evaluate(({ u, t }) => chrome.storage.local.set({ webAppUrl: u, token: t }), { u: TEST_WEB_APP_URL, t: TEST_TOKEN });
  }
  await sw.evaluate(() => new Promise((r) => chrome.downloads.erase({}, r)));   // an empty chrome://downloads
  const log = (s) => console.log(s);
  const env = { ctx, browser, id, out: opt.out, downloads, log, test: opt.test };
  const shots = SHOTS.filter((s) => !opt.only || opt.only.includes(s.id));
  const results = [];
  const names = {};
  for (const shot of shots) {
    log(`${shot.id}: recording`);
    let r;
    try {
      if (shot.kind === 'downloads') r = await downloadsShot(env, shot);
      else if (shot.kind === 'meta') r = await metaShot(env, shot, names);
      else r = await photoShot(env, shot);
    } catch (e) {
      r = { shot: shot.id, status: 'error', note: e.message.split('\n')[0] };
      log(`${shot.id}: error (${r.note})`);
    }
    if (r.toast) { const m = /^Name: (.+)$/m.exec(r.toast); if (m) names[shot.id] = m[1].trim(); }
    results.push(r);
    if (shot.url) await sleep(3000);                    // gentle on the sites
  }
  await ctx.close();
  if (fake) { log(`fake web app answered ${fake.hits()} request(s)`); fake.close(); }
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
  if (opt.setup) { await setup(opt); return 0; }
  return opt.open ? openForOwen(opt) : record(opt);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().then((rc) => process.exit(rc), (e) => { console.error(e); process.exit(2); });
}
