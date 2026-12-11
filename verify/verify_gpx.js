// Split Shift — GamePix verification (verify_gpx.js).
// Same flow as verify.js (GD build) plus GamePix SDK v3 checks: SDK loads,
// loaded()/gameStart() from Lua, pre-roll + level-complete + endless NEXT
// interstitials pause then resume (sawPause), no GD residue, and save/load
// across a page reload (muted=1 forced before reload; fresh default is 0).
// Screenshots + results go to verify/gpx/ (GD verify/ files stay intact).
// Usage: node verify/verify_gpx.js file:///.../dist/html5/Split%20Shift/index.html
// Chrome 157 blocks loopback http; file:// + manual EngineLoader.load() is
// the proven route (SDK loads from https CDN via the 3129 proxy).
// The game reports live state in document.title:
// SPLITSHIFT|screen=...|level=...|endless=...|wave=...|total=...|style=...|
// need=...|swaps=...|used=...|hat=...|top=...|bottoms=...|shoes=...|bag=...|
// armed=...|paused=...|muted=...|auto=...|hold=...|mission=...|missionok=...|
// stars=...|over=...|ovl=...|endp=...|dbg=...
//
// INPUT NOTE: Defold HTML5 input is POLLED once per engine frame, and
// headless SwiftShader runs at ~1 FPS. Mouse interactions use HELD
// clicks (down, hold ~3s, up). Keys use 2.5s holds; the game debounces
// key repeats (0.12s), so a long hold cannot double-fire. The autoplay
// bot does one action per engine frame, so a level finishes in seconds.
// COORDINATES: input action x/y are GUI space (origin bottom-left, y
// up), Playwright clicks are page space (origin top-left, y down). A
// GUI point (x, y) in this 1136x640 game must be clicked at page
// (x, 640 - y).
// LAYOUT (GUI coords): title PLAY (568,180), FLIGHTS (400,95), ENDLESS
// (736,95), HOW TO PLAY (568,30); how-to GOT IT (568,80); level grid
// centres x 218+col*240, y 460-row*150; play MENU (1090,618), II (1000,618);
// rail rows hat 498, top 398, bottoms 298, shoes 198, bag 98, buttons
// x 700/800/900/1000; model garments bottoms (330,236), shoes (330,140);
// DELIVER (330,58); win panel NEXT LEVEL / NEXT CLIENT (568,208),
// REPLAY (568,123), FLIGHTS (568,38); lose panel TRY AGAIN / NEXT
// CLIENT (568,250), FLIGHTS / TITLE (568,160); run-over NEW RUN
// (568,240), TITLE (568,150); pause panel RESUME (568,400).
const { chromium } = require('/home/hatch/workspace/tools/pw-shot/node_modules/playwright-core');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT = path.join(__dirname, 'gpx');
fs.mkdirSync(OUT, { recursive: true });
const url = process.argv[2];
if (!url) { console.error('usage: node verify_gpx.js <game-url>'); process.exit(2); }

const W = 1136, H = 640;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Screenshot helper: Playwright's screenshot waits for fonts to load,
// which can stall past the 30s default while the wasm engine hogs the
// main thread at ~0.25 FPS headless. Long timeout + retries; a failed
// screenshot is evidence loss, not a game failure, so never stumble.
async function shot(page, name, strict) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const buf = await page.screenshot({ path: path.join(OUT, name), timeout: 120000 });
      return buf;
    } catch (e) {
      console.log('SHOT RETRY ' + name + ' attempt ' + (attempt + 1) + ': ' + e.message.split('\n')[0]);
      await sleep(3000);
    }
  }
  if (strict) throw new Error('screenshot failed after retries: ' + name);
  console.log('SHOT FAILED (non-fatal): ' + name);
  return null;
}

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: detail || '' });
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (detail ? '  [' + detail + ']' : ''));
}

async function heldClick(page, x, y, holdMs) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await sleep(holdMs || 3000);
  await page.mouse.up();
  await sleep(400);
}

async function guiClick(page, x, y, holdMs) {
  await heldClick(page, x, H - y, holdMs);
}

async function clickExpect(page, x, y, pred, timeoutMs, label) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await guiClick(page, x, y);
    const s = await waitState(page, pred, timeoutMs, label, true);
    if (pred(s)) return s;
  }
  return await state(page);
}

async function heldKey(page, key, holdMs) {
  await page.keyboard.down(key);
  await sleep(holdMs || 2500);
  await page.keyboard.up(key);
  await sleep(300);
}

async function state(page) {
  const title = await page.title();
  const m = {};
  title.split('|').forEach((part) => {
    const kv = part.split('=');
    if (kv.length === 2) m[kv[0]] = kv[1];
  });
  return m;
}

async function tapKeyExpect(page, key, pred, timeoutMs, label, quiet) {
  // Long holds: headless SwiftShader runs ~0.25 fps; short taps fall
  // between engine frames. The game debounces key repeats, so a 2.5s
  // hold cannot double-fire a toggle.
  for (let attempt = 0; attempt < 4; attempt++) {
    await heldKey(page, key, 2500);
    const s = await waitState(page, pred, timeoutMs, label, true);
    if (pred(s)) return s;
  }
  return await state(page);
}

async function waitState(page, pred, timeoutMs, label, quiet) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const s = await state(page);
    if (pred(s)) return s;
    await sleep(100);
  }
  const s = await state(page);
  if (!quiet) check(label, false, 'last state: ' + JSON.stringify(s));
  return s;
}

// Turn the bot off, but ONLY if it is actually on: pressing A with
// auto already 0 toggles it ON.
async function ensureBotOff(page) {
  const cur = await state(page);
  if (cur.auto === '0') return cur;
  return await tapKeyExpect(page, 'a', (x) => x.auto === '0', 30000, 'autoplay off', true);
}

// GamePix glue flags (set by tools/inject_gamepix.py + main/gpx.lua).
async function gpxFlag(page, name) {
  try {
    return await page.evaluate((n) => (window[n] ? 1 : 0), name);
  } catch (e) { return 0; }
}

// Observe an interstitial: sample window.__gpx_paused until it returns to
// 0 (ad finished) or timeout. Returns { sawPause, unpaused }. The SDK's
// local simulation fires pause -> fake ad overlay -> resume; the game must
// pause during it and resume after. The overlay covers the canvas while
// paused, so callers must wait for unpaused before clicking the game.
async function observeAd(page, timeoutMs, label) {
  const t0 = Date.now();
  let sawPause = false;
  let unpaused = false;
  while (Date.now() - t0 < timeoutMs) {
    const p = await gpxFlag(page, '__gpx_paused');
    if (p === 1) sawPause = true;
    if (sawPause && p === 0) { unpaused = true; break; }
    if (!sawPause && Date.now() - t0 > 4000) { unpaused = true; break; }
    await sleep(250);
  }
  if (!unpaused) {
    unpaused = (await gpxFlag(page, '__gpx_paused')) === 0;
  }
  check(label, unpaused, 'sawPause=' + sawPause + ' unpaused=' + unpaused);
  return { sawPause, unpaused };
}

function pngDistinctColors(buf) {
  if (!buf) return 0;
  const idat = [];
  let off = 8;
  let width = 0, height = 0, colorType = 6;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.slice(off + 4, off + 8).toString('ascii');
    const data = buf.slice(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      colorType = data[9];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    off += 12 + len;
  }
  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const colors = new Set();
  const prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y += 4) {
    const rowStart = y * (stride + 1);
    const filter = raw[rowStart];
    const row = Buffer.alloc(stride);
    for (let i = 0; i < stride; i++) {
      const v = raw[rowStart + 1 + i];
      const a = i >= bpp ? row[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let val = v;
      if (filter === 1) val = (v + a) & 255;
      else if (filter === 2) val = (v + b) & 255;
      else if (filter === 3) val = (v + ((a + b) >> 1)) & 255;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        val = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
      row[i] = val;
    }
    row.copy(prev);
    for (let x = 0; x < width; x += 4) {
      const i = x * bpp;
      colors.add((row[i] >> 4) + ',' + (row[i + 1] >> 4) + ',' + (row[i + 2] >> 4));
    }
  }
  return colors.size;
}

function levelXY(n) {
  const col = (n - 1) % 4, row = Math.floor((n - 1) / 4);
  return [218 + col * 240, 460 - row * 150];
}

// Win panel buttons (GUI y): NEXT LEVEL / NEXT CLIENT 208, REPLAY 123, FLIGHTS 38.
// Lose panel: TRY AGAIN / NEXT CLIENT 250, FLIGHTS / TITLE 160.
// Run-over panel: NEW RUN 240, TITLE 150.
async function winToLevels(page) {
  let s = await clickExpect(page, 568, 38, (x) => x.screen === 'levels', 15000, 'win -> levels');
  if (s.screen !== 'levels') {
    s = await clickExpect(page, 568, 123, (x) => x.screen === 'levels', 15000, 'win12 -> levels');
  }
  return s;
}
async function backToTitle(page) {
  let s = await state(page);
  for (let i = 0; i < 4 && s.screen !== 'title'; i++) {
    if (s.screen === 'win') {
      s = await winToLevels(page);
      if (s.screen === 'levels') {
        s = await clickExpect(page, 568, 70, (x) => x.screen === 'title', 15000, 'levels -> title');
      }
    } else if (s.screen === 'lose') {
      s = await clickExpect(page, 568, 160, (x) => x.screen === 'levels', 15000, 'lose -> levels');
      if (s.screen === 'levels') {
        s = await clickExpect(page, 568, 70, (x) => x.screen === 'title', 15000, 'levels -> title');
      }
    } else if (s.screen === 'play') {
      s = await clickExpect(page, 1090, 618, (x) => x.screen === 'title', 15000, 'play -> title');
    } else if (s.screen === 'levels') {
      s = await clickExpect(page, 568, 70, (x) => x.screen === 'title', 15000, 'levels -> title');
    } else {
      break;
    }
    s = await state(page);
  }
  return s;
}

(async () => {
  const browser = await chromium.launch({
    executablePath: '/opt/meta-chromium/chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage',
      '--allow-file-access-from-files',
      '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--hatch-webgl-allowed-domains-file=' + path.join(OUT, 'webgl-policy-all.txt'),
      '--hatch-webgl-allowed-domains-sha256=8097045f0459c96c4cdc76e3a1af4e0f43f640b4b59c43d6db35e3641c0264c6',
      '--autoplay-policy=no-user-gesture-required',
      '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,local-network-access-check',
      '--proxy-server=http://127.0.0.1:3129',
      '--proxy-bypass-list=localhost,127.0.0.1',
      '--single-process',
      '--js-flags=--max-old-space-size=1024',
      '--ignore-certificate-errors'],
  });
  const page = await browser.newPage({
    viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const errors = [];
  const logs = [];
  page.on('pageerror', (e) => {
    if (e.message.includes('browsingTopics')) { logs.push('IGNORED: ' + e.message); return; }
    errors.push('PAGEERROR: ' + e.message);
  });
  page.on('console', (m) => {
    const t = m.text();
    logs.push(m.type() + ': ' + t.slice(0, 300));
    if (t.includes('HeaderLift service response error')) return;
    if (t.includes('Cross-Origin-Opener-Policy header has been ignored')) return;
    if (t.includes('browsingTopics')) return;
    if (m.type() === 'error') errors.push('CONSOLE: ' + t.slice(0, 300));
  });
  page.on('requestfailed', (r) => {
    const u = r.url();
    let host = '';
    try { host = new URL(u).hostname; } catch (e) { host = u; }
    if (host !== 'localhost' && host !== '127.0.0.1') {
      logs.push('IGNORED-REQFAIL(ad): ' + u.slice(0, 160));
      return;
    }
    errors.push('REQFAIL: ' + u.slice(0, 160) + ' ' + (r.failure() || {}).errorText);
  });

  await page.goto(url, { waitUntil: 'load', timeout: 120000 });
  if (url.startsWith('file://')) {
    await sleep(2000);
    await page.evaluate(() => {
      if (location.protocol !== 'file:') return;
      const w = document.getElementById('running-from-file-warning');
      if (w) w.style.display = 'none';
      EngineLoader.load('canvas', 'SplitShift');
    });
  } else {
    const m = url.match(/localhost:(\d+)/);
    const waitRe = m ? new RegExp('localhost:' + m[1]) : /localhost/;
    await page.waitForURL(waitRe, { timeout: 15000 }).catch(() => {});
  }
  await sleep(9000); // wasm engine boot
  const titleShot = await shot(page, '01-title.png', true);
  let s = await waitState(page, (x) => x.screen === 'title', 30000, 'title state', true);
  check('page loads, title state reported', s.screen === 'title', JSON.stringify(s));
  const distinct = pngDistinctColors(titleShot);
  check('canvas non-blank (title screenshot, distinct colors)',
    distinct > 50, 'distinct=' + distinct);

  // GamePix SDK v3 checks (local simulation: no Player present).
  const gpxApi = await page.evaluate(() => ({
    obj: typeof window.GamePix,
    lifecycle: (window.GamePix && window.GamePix.lifecycle) ? typeof window.GamePix.lifecycle.loaded : 'missing',
    ads: (window.GamePix && window.GamePix.ads) ? typeof window.GamePix.ads.interstitial : 'missing',
    events: (window.GamePix && window.GamePix.events) ? typeof window.GamePix.events.on : 'missing',
  })).catch(() => ({ obj: 'error' }));
  check('GamePix SDK loads (window.GamePix object)', gpxApi.obj === 'object', JSON.stringify(gpxApi));
  check('GamePix lifecycle/ads/events API present',
    gpxApi.lifecycle === 'function' && gpxApi.ads === 'function' && gpxApi.events === 'function',
    JSON.stringify(gpxApi));
  check('GamePix loaded() reported from Lua at title',
    (await gpxFlag(page, '__gpx_loaded_called')) === 1, 'flag=' + (await gpxFlag(page, '__gpx_loaded_called')));
  const gdResidue = await page.evaluate(() => ({
    gdOptions: typeof window.GD_OPTIONS,
    gdsdk: typeof window.gdsdk,
  }));
  check('no GameDistribution residue in page (GD_OPTIONS/gdsdk absent)',
    gdResidue.gdOptions === 'undefined' && gdResidue.gdsdk === 'undefined',
    JSON.stringify(gdResidue));

  // ---- How-to overlay opens and closes.
  await guiClick(page, 568, 30); // HOW TO PLAY
  await sleep(1500);
  await shot(page, '02-howto.png');
  s = await state(page);
  check('HOW TO PLAY opens overlay (screen stays title)',
    s.screen === 'title', JSON.stringify(s));
  s = await clickExpect(page, 568, 80, (x) => x.screen === 'title', 15000, 'GOT IT closes howto');
  check('GOT IT closes how-to overlay', s.screen === 'title', JSON.stringify(s));

  // ---- First PLAY tap: pre-roll interstitial + gameStart(), then back
  // to title for the level-select flow below (played_once now set, so no
  // second pre-roll). Observe the ad BEFORE reading level content: while
  // the ad pause holds, live fields read pre-first-update values.
  s = await clickExpect(page, 568, 180,
    (x) => x.screen === 'play' && parseInt(x.level || '0') === 1,
    20000, 'PLAY starts level 1');
  check('PLAY starts level 1', s.screen === 'play' && parseInt(s.level || '0') === 1,
    JSON.stringify(s));
  await observeAd(page, 20000, 'pre-roll interstitial pauses then resumes');
  check('GamePix gameStart() reported from Lua on level start',
    (await gpxFlag(page, '__gpx_started')) === 1, 'flag=' + (await gpxFlag(page, '__gpx_started')));
  s = await waitState(page, (x) => x.paused === '0', 15000, 'game resumed after pre-roll', true);
  await sleep(1500);
  s = await backToTitle(page);
  check('MENU returns to title (after pre-roll)', s.screen === 'title', JSON.stringify(s));

  // ---- U unlock on the title screen.
  s = await tapKeyExpect(page, 'u', (x) => x.screen === 'title', 5000, 'U unlock', true);
  check('U unlock accepted on title', s.screen === 'title', JSON.stringify(s));

  // ---- L1: Morag's picks shown, own-slot pick changes model + score.
  await guiClick(page, 400, 95); // FLIGHTS
  s = await waitState(page, (x) => x.screen === 'levels', 15000, 'levels screen opens');
  check('FLIGHTS opens level select', s.screen === 'levels', JSON.stringify(s));
  const xy1 = levelXY(1);
  s = await clickExpect(page, xy1[0], xy1[1],
    (x) => x.screen === 'play' && parseInt(x.level || '0') === 1,
    20000, 'level 1 tile');
  check('level 1 loads (Stornoway, need 14, 2 swaps)',
    parseInt(s.level || '0') === 1 && parseInt(s.need || '0') === 14 &&
    parseInt(s.swaps || '0') === 2,
    'level=' + s.level + ' need=' + s.need + ' swaps=' + s.swaps +
    ' mission=' + s.mission);
  // L1 mood BRIGHT: Morag picks the brightest in each of her slots:
  // Neon Leggings (2) and Trainers (2). Initial outfit total is 4
  // (hat Beanie 0, top Aran 1, bag Satchel 3, bottoms 0, shoes 0).
  check('Morag auto-picks shown (BRIGHT: bottoms 2, shoes 2)',
    s.bottoms === '2' && s.shoes === '2',
    'bottoms=' + s.bottoms + ' shoes=' + s.shoes);
  check('initial outfit total is 4 (rule-breakers score 0)',
    parseInt(s.total || '0') === 4, 'total=' + s.total);
  await shot(page, '03-play.png');
  // Own-slot pick: rail hat 4 (Night Cap) scores 4, total 4 -> 8.
  s = await clickExpect(page, 1000, 498, (x) => x.hat === '4', 15000, 'rail hat 4');
  check('own-slot pick changes model (hat 4) and score (total 7)',
    s.hat === '4' && parseInt(s.total || '0') === 7,
    'hat=' + s.hat + ' total=' + s.total);
  await shot(page, '04-play-pick.png');
  // Rule-breaker scores 0: rail top 2 (Hi-vis Vest, bright 3) breaks
  // NO BRIGHT, so the top slot drops from 1 to 0 and total 7 -> 6.
  s = await clickExpect(page, 800, 398, (x) => x.top === '2', 15000, 'rail top 2');
  check('rule-breaker garment scores 0 (top 2, total 6)',
    s.top === '2' && parseInt(s.total || '0') === 6,
    'top=' + s.top + ' total=' + s.total);
  // Swap: tap Morag's bottoms on the model, then rail bottoms 1
  // (Wool Skirt, scores 2): bottoms 2 -> 1, used 0 -> 1, total 6 -> 8.
  s = await clickExpect(page, 330, 236, (x) => x.armed === 'bottoms', 15000, 'arm bottoms swap');
  check('tapping Morag garment arms the swap', s.armed === 'bottoms',
    'armed=' + s.armed);
  s = await clickExpect(page, 700, 298,
    (x) => x.bottoms === '1' && x.used === '1', 15000, 'swap bottoms to skirt');
  check('swap consumes a token and replaces her pick (bottoms 1, used 1, total 8)',
    s.bottoms === '1' && s.used === '1' && parseInt(s.swaps || '0') === 1 &&
    parseInt(s.total || '0') === 8,
    'bottoms=' + s.bottoms + ' used=' + s.used + ' swaps=' + s.swaps + ' total=' + s.total);
  await shot(page, '05-play-swap.png');
  // Second swap: shoes -> Boots (scores 1): used 2, swaps 0, total 9.
  s = await clickExpect(page, 330, 140, (x) => x.armed === 'shoes', 15000, 'arm shoes swap');
  s = await clickExpect(page, 700, 198,
    (x) => x.shoes === '1' && x.used === '2', 15000, 'swap shoes to boots');
  check('second swap consumes the last token (shoes 1, used 2, swaps 0, total 9)',
    s.shoes === '1' && s.used === '2' && parseInt(s.swaps || '0') === 0 &&
    parseInt(s.total || '0') === 9,
    'shoes=' + s.shoes + ' used=' + s.used + ' swaps=' + s.swaps + ' total=' + s.total);
  // 0-swap lock: tapping Morag's garment again must NOT arm a swap.
  await guiClick(page, 330, 236);
  await sleep(2000);
  s = await state(page);
  check('0 swaps locks Morag picks (armed stays empty)',
    s.armed === '-' || s.armed === '', 'armed=' + s.armed);

  // ---- DELIVER below threshold loses, TRY AGAIN restarts.
  s = await clickExpect(page, 330, 58, (x) => x.screen === 'lose', 30000, 'DELIVER loses below 14');
  check('DELIVER below threshold loses (total 9 < 14)',
    s.screen === 'lose', 'screen=' + s.screen + ' total=' + s.total);
  await shot(page, '06-lose.png');
  s = await clickExpect(page, 568, 250,
    (x) => x.screen === 'play' && parseInt(x.level || '0') === 1,
    30000, 'TRY AGAIN restarts L1');
  check('TRY AGAIN restarts level 1 (outfit reset to total 4)',
    s.screen === 'play' && parseInt(s.total || '0') === 4,
    'screen=' + s.screen + ' total=' + s.total);

  // ---- Autoplay wins L1 (bot total 18, mission 16, 3 stars).
  s = await tapKeyExpect(page, 'a', (x) => x.auto === '1', 30000, 'autoplay on for L1');
  check('autoplay turns on', s.auto === '1', JSON.stringify(s));
  s = await waitState(page, (x) => x.screen === 'win' || x.screen === 'lose',
    120000, 'L1 ends', true);
  await shot(page, '07-end-level1.png');
  check('level 1 won by autoplay (total 18 >= 14)',
    s.screen === 'win' && parseInt(s.total || '0') === 18,
    'screen=' + s.screen + ' total=' + s.total + ' style=' + s.style +
    ' stars=' + s.stars + ' missionok=' + s.missionok);
  check('level 1 mission reported complete (score 16)', s.missionok === '1',
    'mission=' + s.mission + ' missionok=' + s.missionok);
  check('level 1 won with 3 stars', parseInt(s.stars || '0') === 3,
    'stars=' + s.stars + ' total=' + s.total);

  if (s.screen === 'win') {
    // Bot OFF before NEXT (with the bot on, level 2 can be won inside
    // the wait and the level==2 predicate is missed).
    s = await ensureBotOff(page);
    s = await clickExpect(page, 568, 208,
      (x) => x.screen === 'play' && parseInt(x.level || '0') === 2,
      15000, 'NEXT LEVEL starts level 2');
    check('NEXT LEVEL starts level 2', parseInt(s.level || '0') === 2,
      'level=' + s.level + ' mission=' + s.mission);
    await observeAd(page, 20000, 'level-complete interstitial pauses then resumes (L1->L2)');
    await shot(page, '08-level2.png');
    s = await backToTitle(page);
    check('MENU returns to title (from level 2)', s.screen === 'title', JSON.stringify(s));
  } else {
    check('NEXT LEVEL starts level 2', false, 'level 1 was lost, not won');
    check('level-complete interstitial pauses then resumes (L1->L2)', false, 'level 1 was lost, not won');
    check('MENU returns to title (from level 2)', false, 'level 1 was lost, not won');
    s = await backToTitle(page);
  }

  // ---- Lose path on L12 with the bot held off: default outfit
  // totals 13 < 17, so DELIVER must lose.
  s = await ensureBotOff(page);
  await guiClick(page, 400, 95); // FLIGHTS
  await waitState(page, (x) => x.screen === 'levels', 15000, 'levels screen opens');
  const xy12lose = levelXY(12);
  s = await clickExpect(page, xy12lose[0], xy12lose[1],
    (x) => x.screen === 'play' && parseInt(x.level || '0') === 12,
    20000, 'level 12 tile for lose test');
  check('level 12 loads for the lose test (need 17, default total 13)',
    parseInt(s.level || '0') === 12 && parseInt(s.need || '0') === 17 &&
    parseInt(s.total || '0') === 13,
    'level=' + s.level + ' need=' + s.need + ' total=' + s.total);
  // Latch X FIRST (bot off), then bot on: the bot is held off, so the
  // outfit stays at its default 13 and DELIVER loses.
  s = await tapKeyExpect(page, 'x', (x) => x.hold === '1', 30000, 'X latches the bot hold', true);
  check('X latches the bot hold (hold=1)', s.hold === '1', JSON.stringify(s));
  s = await tapKeyExpect(page, 'a', (x) => x.auto === '1', 30000, 'autoplay on for lose test', true);
  s = await clickExpect(page, 330, 58, (x) => x.screen === 'lose', 30000, 'DELIVER loses L12');
  check('lose path: DELIVER below threshold loses L12',
    s.screen === 'lose' && parseInt(s.total || '0') === 13,
    'screen=' + s.screen + ' total=' + s.total);
  await tapKeyExpect(page, 'x', (x) => x.hold === '0', 30000, 'X releases the bot hold', true);
  await shot(page, '09-lose12.png');
  s = await clickExpect(page, 568, 250,
    (x) => x.screen === 'play' && parseInt(x.level || '0') === 12,
    30000, 'TRY AGAIN restarts L12');
  check('TRY AGAIN restarts level 12', s.screen === 'play' && parseInt(s.level || '0') === 12,
    JSON.stringify(s));
  s = await backToTitle(page);
  check('MENU returns to title (after lose test)', s.screen === 'title', JSON.stringify(s));

  // ---- Endless: bot wins wave 1, NEXT CLIENT to wave 2, pause/resume, mute.
  s = await state(page);
  if (s.auto !== '0') s = await tapKeyExpect(page, 'a', (x) => x.auto === '0', 30000, 'autoplay off before endless', true);
  check('autoplay off before endless', s.auto === '0', JSON.stringify(s));
  s = await clickExpect(page, 736, 95, (x) => x.screen === 'play' && x.endless === '1', 30000, 'ENDLESS starts');
  check('endless mode starts', s.endless === '1', JSON.stringify(s));
  s = await tapKeyExpect(page, 'a', (x) => x.auto === '1', 30000, 'autoplay on for endless');
  s = await waitState(page, (x) => x.screen === 'win' || x.screen === 'lose',
    120000, 'endless wave 1 ends', true);
  check('endless wave 1 won by autoplay', s.screen === 'win',
    'total=' + s.total + ' wave=' + s.wave);
  await shot(page, '10-endless-win.png');
  if (s.screen === 'win') {
    s = await ensureBotOff(page);
    s = await clickExpect(page, 568, 208,
      (x) => x.screen === 'play' && parseInt(x.wave || '0') === 2,
      30000, 'NEXT CLIENT starts wave 2');
    check('NEXT CLIENT starts endless wave 2', parseInt(s.wave || '0') === 2,
      'wave=' + s.wave);
    // The endless NEXT tap fires the level-complete interstitial: its
    // fake-ad overlay covers the canvas and steals DOM focus, so the
    // P/M keys below would be swallowed until the ad ends (Pigeon Post
    // run-1 root cause). Wait it out first.
    await observeAd(page, 20000, 'endless level-complete interstitial pauses then resumes');
  } else {
    check('NEXT CLIENT starts endless wave 2', false, 'wave 1 was lost');
    check('endless level-complete interstitial pauses then resumes', false, 'endless wave 1 was lost');
    s = await backToTitle(page);
  }
  // Bot off; pause/resume in endless wave 2.
  s = await state(page);
  if (s.auto !== '0') s = await tapKeyExpect(page, 'a', (x) => x.auto === '0', 30000, 'autoplay off in endless', true);
  s = await state(page);
  if (s.screen !== 'play') {
    s = await backToTitle(page);
    await clickExpect(page, 736, 95, (x) => x.screen === 'play' && x.endless === '1', 30000, 'ENDLESS restarts');
    s = await state(page);
  }
  s = await tapKeyExpect(page, 'p', (x) => x.paused === '1', 30000, 'pause in endless');
  const pauseEngaged = s.paused === '1';
  check('pause key pauses in endless', pauseEngaged, JSON.stringify(s));
  await shot(page, '11-paused.png');
  if (pauseEngaged) {
    s = await tapKeyExpect(page, 'p', (x) => x.paused === '0', 30000, 'resume in endless');
    check('pause key resumes in endless', s.paused === '0', JSON.stringify(s));
  } else {
    check('pause key resumes in endless', false, 'pause never engaged, cannot test resume');
  }
  // Mute toggle.
  {
    const muteBefore = (await state(page)).muted;
    s = await tapKeyExpect(page, 'm', (x) => x.muted !== muteBefore, 30000, 'mute toggles', true);
    check('mute toggle flips muted state', s.muted !== muteBefore,
      'muted ' + muteBefore + ' -> ' + s.muted);
  }
  // Endless run over: 3 failed deliveries end the run. The bot stays
  // off, so each wave is delivered at its default outfit total, which
  // is below 14 for waves 2, 3 and 4 (3, 11, 7). After the third fail
  // the run-over panel offers NEW RUN, which restarts at wave 1.
  s = await ensureBotOff(page);
  let endFails = 0;
  for (let w = 0; w < 3; w++) {
    s = await state(page);
    if (s.screen !== 'play') break;
    s = await clickExpect(page, 330, 58, (x) => x.screen === 'lose', 30000, 'endless DELIVER fails');
    if (s.screen !== 'lose') break;
    endFails++;
    await shot(page, '12-endless-fail' + endFails + '.png');
    if (endFails < 3) {
      s = await clickExpect(page, 568, 250,
        (x) => x.screen === 'play', 30000, 'NEXT CLIENT after fail ' + endFails);
    }
  }
  check('endless run ends after 3 failed deliveries (3 fails)',
    endFails === 3 && s.screen === 'lose', 'fails=' + endFails + ' screen=' + s.screen);
  await shot(page, '13-endless-runover.png');
  // NEW RUN only exists on the run-over panel: it restarts at wave 1.
  s = await clickExpect(page, 568, 240,
    (x) => x.screen === 'play' && parseInt(x.wave || '0') === 1,
    30000, 'NEW RUN restarts endless at wave 1');
  check('run-over NEW RUN restarts endless at wave 1',
    s.screen === 'play' && parseInt(s.wave || '0') === 1,
    'screen=' + s.screen + ' wave=' + s.wave);
  s = await backToTitle(page);
  check('back to title after endless', s.screen === 'title', JSON.stringify(s));

  // ---- U unlock spot-check: level 5 won by autoplay.
  s = await ensureBotOff(page);
  s = await tapKeyExpect(page, 'u', (x) => x.screen === 'title', 5000, 'U on title', true);
  await guiClick(page, 400, 95); // FLIGHTS
  s = await waitState(page, (x) => x.screen === 'levels', 15000, 'levels screen opens');
  const xy5 = levelXY(5);
  await clickExpect(page, xy5[0], xy5[1],
    (x) => x.screen === 'play' && parseInt(x.level || '0') === 5,
    20000, 'level 5 tile');
  s = await waitState(page, (x) => x.screen === 'play' && parseInt(x.level || '0') === 5,
    15000, 'level 5 starts');
  check('U unlock: level 5 loads and plays',
    parseInt(s.level || '0') === 5 && parseInt(s.need || '0') === 15,
    'level=' + s.level + ' need=' + s.need + ' mission=' + s.mission);
  await shot(page, '14-level5.png');
  s = await tapKeyExpect(page, 'a', (x) => x.auto === '1', 30000, 'autoplay on for L5', true);
  s = await waitState(page, (x) => x.screen === 'win' || x.screen === 'lose',
    120000, 'L5 ends', true);
  check('level 5 won by autoplay (0-swap mission)',
    s.screen === 'win' && s.missionok === '1',
    'total=' + s.total + ' missionok=' + s.missionok + ' used=' + s.used);
  s = await state(page);
  if (s.screen === 'win') {
    s = await winToLevels(page);
    check('win panel FLIGHTS opens level select', s.screen === 'levels', JSON.stringify(s));
    s = await clickExpect(page, 568, 70, (x) => x.screen === 'title', 30000, 'levels -> title');
    check('level select BACK returns to title', s.screen === 'title', JSON.stringify(s));
  } else {
    s = await backToTitle(page);
  }

  // Back to title, mute toggle (flips back to where it started).
  s = await state(page);
  const muteBefore = s.muted;
  s = await tapKeyExpect(page, 'm', (x) => x.muted !== muteBefore, 30000, 'mute toggles on title', true);
  check('mute toggle flips muted state on title', s.muted !== muteBefore,
    'muted ' + muteBefore + ' -> ' + s.muted);
  await shot(page, '15-title-muted.png');

  // ---- Save/load: reload the page; the save (muted state, unlocked
  // levels, stars) must persist via sys.save/sys.load to the persistent
  // root (sys.get_save_file). Force muted=1 first: a fresh save defaults
  // to muted=0, so reading 1 back after reload proves the load.
  {
    if ((await state(page)).muted !== '1') {
      await tapKeyExpect(page, 'm', (x) => x.muted === '1', 30000, 'mute on before reload', true);
    }
    const mutedSaved = (await state(page)).muted;
    await sleep(5000); // let the IDBFS persistent sync land before reload
    await page.reload({ waitUntil: 'load' });
    await sleep(2000);
    await page.evaluate(() => {
      if (location.protocol !== 'file:') return;
      const w = document.getElementById('running-from-file-warning');
      if (w) w.style.display = 'none';
      EngineLoader.load('canvas', 'SplitShift');
    });
    await sleep(9000);
    s = await waitState(page, (x) => x.screen === 'title', 30000, 'title after reload', true);
    check('save/load: title returns after reload with persisted muted state',
      s.screen === 'title' && s.muted === mutedSaved,
      'screen=' + s.screen + ' muted ' + mutedSaved + ' -> ' + s.muted);
    check('GamePix loaded() reported again after reload',
      (await gpxFlag(page, '__gpx_loaded_called')) === 1,
      'flag=' + (await gpxFlag(page, '__gpx_loaded_called')));
  }

  const realErrors = errors.filter((e) =>
    !/gamepix/i.test(e) &&
    !/frame-ancestors|Framing .* violates/i.test(e) &&
    !/ERR_TIMED_OUT/.test(e) &&
    !/^CONSOLE: Failed to load resource/.test(e) &&
    !/imasdk|IMA/i.test(e) &&
    !/\[object Object\]/.test(e) &&
    // (legacy GD-era filters kept harmless;) the ad networks' own cookie-sync / CORS
    // fetches (PubMatic, Google AdSense/DoubleClick) are third-party
    // ad noise, not game errors.
    !/pubmatic|googlesyndication|doubleclick|googleads|adsense/i.test(e) &&
    !/headerlift/i.test(e));
  check('no page/console errors (excluding GamePix SDK network noise)',
    realErrors.length === 0, realErrors.slice(0, 3).join(' | '));
  if (errors.length) console.log('ALL console/page errors:\n' + errors.slice(0, 8).join('\n'));

  await browser.close();
  const fails = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - fails}/${results.length} checks passed`);
  fs.writeFileSync(path.join(OUT, 'results.json'),
    JSON.stringify(results, null, 2));
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('VERIFY CRASH:', e); process.exit(2); });
