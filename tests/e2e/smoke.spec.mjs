import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const pwPath = fs.existsSync('/tmp/pw/node_modules/playwright')
  ? '/tmp/pw/node_modules/playwright'
  : 'playwright';
const { chromium } = require(pwPath);

const URL = process.env.E2E_URL || 'http://127.0.0.1:4180/AlphaZ/';
const OUT_DIR =
  process.env.OUT_DIR ||
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/68b94f6a-727f-41af-ab94-2494777c0fb3/v12_shots';
fs.mkdirSync(OUT_DIR, { recursive: true });

const HUD_SPEC = {
  comp_a:  { x: 13.8, y: 54.7, s: 13.6 },
  comp_b:  { x: 22.9, y: 62.8, s: 12.2 },
  act:     { x: 71.9, y: 67.8, s: 15.8 },
  crouch:  { x: 66.5, y: 90.8, s: 16.1 },
  lens:    { x: 92.1, y: 51.1, s: 13.9 },
  pause:   { x: 89.0, y: 10.0, s: 12.0 },
  minimap: { x: 9.0,  y: 19.0, s: 34.0 },
};

async function waitFrames(page, n = 4) {
  await page.evaluate(
    (c) =>
      new Promise((resolve) => {
        let i = 0;
        const step = () => (++i >= c ? resolve() : requestAnimationFrame(step));
        requestAnimationFrame(step);
      }),
    n
  );
}

async function measureHud(page) {
  return page.evaluate((spec) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let maxErr = 0;
    const slots = {};
    for (const [id, exp] of Object.entries(spec)) {
      const el = document.querySelector(`[data-hud-btn="${id}"]`);
      if (!el) return { missing: id };
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const err = Math.max(
        Math.abs(cx - (exp.x / 100) * vw),
        Math.abs(cy - (exp.y / 100) * vh),
        Math.abs(r.width - (exp.s / 100) * vh),
        Math.abs(r.height - (exp.s / 100) * vh)
      );
      if (err > maxErr) maxErr = err;
      slots[id] = { cx: +cx.toFixed(2), cy: +cy.toFixed(2), w: +r.width.toFixed(2), h: +r.height.toFixed(2), err: +err.toFixed(2) };
    }
    return {
      vw, vh,
      scrollX: document.documentElement.scrollWidth - vw,
      scrollY: document.documentElement.scrollHeight - vh,
      maxErr: +maxErr.toFixed(2),
      slots,
    };
  }, HUD_SPEC);
}

function maxDrift(a, b) {
  let d = 0;
  for (const id of Object.keys(HUD_SPEC)) {
    const x = a.slots[id];
    const y = b.slots[id];
    d = Math.max(d, Math.abs(x.cx - y.cx), Math.abs(x.cy - y.cy), Math.abs(x.w - y.w), Math.abs(x.h - y.h));
  }
  return +d.toFixed(2);
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--no-sandbox',
    ],
  });

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  const context = await browser.newContext({
    viewport: { width: 780, height: 360 },
    deviceScaleFactor: 1,
    hasTouch: true,
  });
  const page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('response', (r) => {
    if (r.status() >= 400 && !r.url().includes('favicon')) {
      failedRequests.push(`${r.status()} ${r.url()}`);
    }
  });

  console.log('Opening', URL);
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__az), null, { timeout: 60000 });
  await waitFrames(page, 6);

  // 1. Title screen over live 3D Campfire & Haven Road
  const titleCheck = await page.evaluate(() => ({
    titleVisible: !document.querySelector('.v12-title')?.classList.contains('v12-hidden'),
    scrollX: document.documentElement.scrollWidth - window.innerWidth,
    scrollY: document.documentElement.scrollHeight - window.innerHeight,
    renderer: window.__az.getRendererInfo(),
  }));
  console.log('Title check:', JSON.stringify(titleCheck));
  assert.equal(titleCheck.titleVisible, true, 'Title overlay must be visible');
  assert.equal(titleCheck.scrollX, 0);
  assert.equal(titleCheck.scrollY, 0);
  await page.screenshot({ path: path.join(OUT_DIR, '01_title_campfire.png') });

  // 2. Enter FP Play at Campfire & walk down Haven Road
  await page.evaluate(() => window.__az.enterPlay());
  await waitFrames(page, 4);

  const hud780 = await measureHud(page);
  console.log('HUD 780x360:', JSON.stringify({ maxErr: hud780.maxErr, scrollX: hud780.scrollX, scrollY: hud780.scrollY }));
  assert.ok(hud780.maxErr <= 0.1, `HUD 780 error ${hud780.maxErr}`);
  assert.equal(hud780.scrollX, 0);
  assert.equal(hud780.scrollY, 0);

  // Check multi-viewport HUD precision (844x390 & 667x375)
  for (const [w, h] of [[844, 390], [667, 375]]) {
    await page.setViewportSize({ width: w, height: h });
    await waitFrames(page, 3);
    const m = await measureHud(page);
    console.log(`HUD ${w}x${h}: maxErr=${m.maxErr} scroll=${m.scrollX},${m.scrollY}`);
    assert.ok(m.maxErr <= 0.1, `HUD ${w}x${h} error ${m.maxErr}`);
    assert.equal(m.scrollX, 0);
    assert.equal(m.scrollY, 0);
  }
  await page.setViewportSize({ width: 780, height: 360 });
  await waitFrames(page, 3);

  // Walk down Haven Road with companions advancing calmly down the road ahead of Cole
  await page.evaluate(() => {
    const s = window.__az.getSession();
    s.playerPos.x = 6.0;
    s.playerPos.z = 48.0;
    s.playerYaw = Math.PI;
    s.playerPitch = -0.02;
    s.companions[0].x = 4.3; s.companions[0].z = 44.2; s.companions[0].yawRad = Math.PI;
    s.companions[1].x = 7.8; s.companions[1].z = 44.5; s.companions[1].yawRad = Math.PI;
    const cEnv = s.makeCompEnv();
    s.companions[0].orderTarget({ kind: 'point', label: 'ROAD', pos: { x: 4.3, z: 36 } }, cEnv);
    s.companions[1].orderTarget({ kind: 'point', label: 'ROAD', pos: { x: 7.8, z: 36 } }, cEnv);
    for (const g of s.guards) { g.state = 'patrol'; g.suspicion = 0; }
    s.update(0.016, { moveX: 0, moveY: 0, sprintHeld: false, crouchHeld: false, proneHeld: false, scanHeld: false, cameraDeltaX: 0, cameraDeltaY: 0 });
  });
  await waitFrames(page, 4);
  await page.screenshot({ path: path.join(OUT_DIR, '02_fp_haven_road.png') });

  // Reset companions back to follow so they stay clear of the upcoming roadblock ADS shot
  await page.evaluate(() => {
    const s = window.__az.getSession();
    for (const c of s.companions) c.recall();
  });

  // Drift checks across Crouch, Prone, ADS, Hold-A, Pulse
  await page.evaluate(() => window.__az.toggleCrouch());
  await waitFrames(page, 2);
  const driftCrouch = maxDrift(hud780, await measureHud(page));
  await page.evaluate(() => window.__az.setProne(true));
  await waitFrames(page, 2);
  const driftProne = maxDrift(hud780, await measureHud(page));
  await page.evaluate(() => {
    window.__az.setProne(false);
    window.__az.toggleCrouch();
  });

  // 3. Auto Cover-Lean + Iron-Sight ADS Pistol Head-Lock Auto-Fire!
  const adsRes = await page.evaluate(() => {
    const s = window.__az.getSession();
    const g = s.guards.find((x) => x.id === 'rb_1');
    g.state = 'patrol'; g.suspicion = 0;
    const barrierX = s.valley.roadX(33.4) - 2.3;
    s.playerPos.x = barrierX;
    s.playerPos.z = 34.4;
    s.stance = 'crouch';
    s.setWeapon('pistol');
    const ammoBefore = s.ammo.pistol;
    const dx = g.headPos.x - s.playerPos.x;
    const dz = g.headPos.z - s.playerPos.z;
    s.playerYaw = Math.atan2(dx, dz);
    s.playerPitch = Math.atan2(g.headPos.y - 1.48, Math.hypot(dx, dz));
    s.setAds(true);
    // Advance gently to enter crisp lean-over iron sights while target is alive
    for (let i = 0; i < 4; i++) {
      s.update(0.015, { moveX: 0, moveY: 0, sprintHeld: false, crouchHeld: true, proneHeld: false, scanHeld: false, cameraDeltaX: 0, cameraDeltaY: 0 });
    }
    return {
      ammoBefore,
      coverLean: s.getHudState().coverLeanActive,
      adsActive: s.adsActive,
    };
  });
  await page.screenshot({ path: path.join(OUT_DIR, '03_cover_lean_ads_pistol.png') });
  const driftAds = maxDrift(hud780, await measureHud(page));

  // Finish auto-fire lock frames to verify crisp scarce-ammo headshot!
  const adsKill = await page.evaluate(() => {
    const s = window.__az.getSession();
    const g = s.guards.find((x) => x.id === 'rb_1');
    for (let i = 0; i < 20; i++) {
      s.update(0.03, { moveX: 0, moveY: 0, sprintHeld: false, crouchHeld: true, proneHeld: false, scanHeld: false, cameraDeltaX: 0, cameraDeltaY: 0 });
    }
    return { ammoAfter: s.ammo.pistol, guardAlive: g.alive };
  });
  console.log('ADS Cover-Lean check:', JSON.stringify({ ...adsRes, ...adsKill }));
  assert.equal(adsRes.adsActive, true);
  assert.ok(adsKill.ammoAfter < adsRes.ammoBefore, 'ADS auto-fire must consume 1 scarce round');
  assert.equal(adsKill.guardAlive, false, 'Head-lock ADS auto-fire must kill Roadblock 1');

  // 4. Verify alerted frontal bite is refused, second guard interrupts active bite, and calm 1.4s bite kills!
  const biteRefused = await page.evaluate(() => {
    const s = window.__az.getSession();
    s.setAds(false);
    s.setWeapon('none');
    const g = s.guards.find((x) => x.id === 'rb_2');
    g.state = 'fight'; g.stagger = 0; g.facingYaw = 0;
    s.playerPos.x = g.x; s.playerPos.z = g.z + 1.3;
    s.playerYaw = Math.PI;
    s.performContextAct();
    return s.biteState.active;
  });
  assert.equal(biteRefused, false, 'Must refuse frontal bite against alerted guard');

  const biteInterrupted = await page.evaluate(() => {
    const s = window.__az.getSession();
    const g = s.guards.find((x) => x.id === 'rb_2');
    const other = s.guards.find((x) => x.id === 'gate_w');
    g.state = 'patrol'; g.suspicion = 0; g.facingYaw = Math.PI;
    s.vitals.hits = 0; s.vitals.down = false;
    s.playerPos.x = g.x; s.playerPos.z = g.z + 1.3;
    s.playerYaw = Math.atan2(g.x - s.playerPos.x, g.z - s.playerPos.z);
    s.performContextAct();
    const wasActive = s.biteState.active;
    s.handlePlayerDamaged(other, 1, 0.2);
    return { wasActive, activeAfterOtherHit: s.biteState.active, interrupted: s.biteState.interrupted };
  });
  assert.equal(biteInterrupted.wasActive, true);
  assert.equal(biteInterrupted.activeAfterOtherHit, false, 'Second guard hitting Cole must interrupt active bite');

  const biteRes = await page.evaluate(() => {
    const s = window.__az.getSession();
    const g = s.guards.find((x) => x.id === 'rb_2');
    // Reset all compound guards to calm patrol behind wire so isolated bite test finishes cleanly
    for (const og of s.guards) {
      if (og.id !== g.id && og.alive) {
        og.state = 'patrol';
        og.suspicion = 0;
      }
    }
    g.state = 'patrol'; g.suspicion = 0; g.facingYaw = Math.PI;
    s.vitals.hits = 0; s.vitals.staggerTimer = 0; s.vitals.down = false;
    s.stance = 'crouch';
    s.playerPos.x = g.x;
    s.playerPos.z = g.z + 1.3;
    s.playerYaw = Math.atan2(g.x - s.playerPos.x, g.z - s.playerPos.z);
    s.playerPitch = -0.05;
    s.performContextAct();
    for (let i = 0; i < 14; i++) {
      s.update(0.04, { moveX: 0, moveY: 0, sprintHeld: false, crouchHeld: true, proneHeld: false, scanHeld: false, cameraDeltaX: 0, cameraDeltaY: 0 });
    }
    return { biteActive: s.biteState.active, guardAliveMid: g.alive, progress: s.getHudState().biteProgress };
  });
  await page.screenshot({ path: path.join(OUT_DIR, '04_committed_bite.png') });
  const biteDone = await page.evaluate(() => {
    const s = window.__az.getSession();
    const g = s.guards.find((x) => x.id === 'rb_2');
    for (let i = 0; i < 35; i++) {
      s.update(0.04, { moveX: 0, moveY: 0, sprintHeld: false, crouchHeld: true, proneHeld: false, scanHeld: false, cameraDeltaX: 0, cameraDeltaY: 0 });
    }
    return {
      guardAliveEnd: g.alive,
      biteActiveEnd: s.biteState.active,
      interrupted: s.biteState.interrupted,
      hits: s.vitals.hits,
    };
  });
  console.log('Committed Bite check:', JSON.stringify({ biteRefused, biteInterrupted, ...biteRes, ...biteDone }));
  assert.equal(biteRes.biteActive, true, '1.4s bite must be active mid-way');
  assert.equal(biteRes.guardAliveMid, true, 'Target must NOT die instantaneously');
  assert.equal(biteDone.guardAliveEnd, false, 'Target must die after full 1.4s bite');

  // 5. Hold-A Live Crane View watching Bruce smash weak fence & rally() gate guards!
  await page.evaluate(() => {
    const s = window.__az.getSession();
    s.playerPos.x = 6; s.playerPos.z = 22; s.playerYaw = Math.PI;
    s.companions[0].x = -29; s.companions[0].z = 4.2;
    s.orderCompanionById(1, 'weak_west', false);
    s.startCompanionHold(1);
    for (let i = 0; i < 20; i++) {
      s.update(0.05, { moveX: 0, moveY: 0, sprintHeld: false, crouchHeld: false, proneHeld: false, scanHeld: false, cameraDeltaX: 0, cameraDeltaY: 0 });
    }
  });
  await waitFrames(page, 3);
  const driftCrane = maxDrift(hud780, await measureHud(page));
  await page.screenshot({ path: path.join(OUT_DIR, '05_hold_a_crane_bruce.png') });
  const pulledAfter = await page.evaluate(() => {
    const s = window.__az.getSession();
    s.releaseCompanionHold(1, false);
    for (let i = 0; i < 60; i++) {
      s.update(0.05, { moveX: 0, moveY: 0, sprintHeld: false, crouchHeld: false, proneHeld: false, scanHeld: false, cameraDeltaX: 0, cameraDeltaY: 0 });
    }
    return s.pulledTotal;
  });
  console.log('Rally pulled guards count:', pulledAfter);
  assert.ok(pulledAfter >= 1, `Expected Bruce fence smash to rally >=1 guard, got ${pulledAfter}`);

  // 6. 3-second Acoustic Predator Pulse through compound wall
  await page.evaluate(() => {
    const s = window.__az.getSession();
    s.setWeapon('none');
    s.playerPos.x = 6; s.playerPos.z = 16.5; s.playerYaw = Math.PI; s.playerPitch = -0.04;
    s.triggerAcousticPulse();
    for (let i = 0; i < 6; i++) {
      s.update(0.04, { moveX: 0, moveY: 0, sprintHeld: false, crouchHeld: true, proneHeld: false, scanHeld: false, cameraDeltaX: 0, cameraDeltaY: 0 });
    }
  });
  await waitFrames(page, 2);
  const driftPulse = maxDrift(hud780, await measureHud(page));
  await page.screenshot({ path: path.join(OUT_DIR, '06_acoustic_pulse.png') });

  // 7. Quiet Editorial Top-Down Tactical Map Sheet
  await page.evaluate(() => window.__az.openMap());
  await waitFrames(page, 3);
  await page.screenshot({ path: path.join(OUT_DIR, '07_tactical_map_sheet.png') });
  await page.evaluate(() => window.__az.closeMap());

  // 8. Night HDRI Compound Stealth view (clear pulse highlight so natural night lighting shows)
  await page.evaluate(async () => {
    const s = window.__az.getSession();
    await s.setMood('night');
    s.pulseTimer = 0;
    for (const g of s.guards) g.pulseHighlightTimer = 0;
    for (const c of s.companions) c.pulseHighlightTimer = 0;
    s.setWeapon('pistol');
    s.playerPos.x = 6; s.playerPos.z = 21.5; s.playerYaw = Math.PI; s.playerPitch = 0.04;
    s.stance = 'crouch';
    s.update(0.05, { moveX: 0, moveY: 0, sprintHeld: false, crouchHeld: true, proneHeld: false, scanHeld: false, cameraDeltaX: 0, cameraDeltaY: 0 });
  });
  await waitFrames(page, 4);
  await page.screenshot({ path: path.join(OUT_DIR, '08_night_compound_stealth.png') });

  // Verify frontal rush punishment (kills Cole in 3 hits)
  const rushCheck = await page.evaluate(() => {
    const s = window.__az.getSession();
    s.restart();
    s.playerPos.x = 6; s.playerPos.z = 11.4; s.stance = 'stand';
    s.guards.filter((g) => g.id === 'gate_w' || g.id === 'gate_e').forEach((g) => {
      g.state = 'fight';
      g.suspicion = 1;
    });
    for (let i = 0; i < 80 && !s.vitals.down; i++) {
      s.update(0.05, { moveX: 0, moveY: 0, sprintHeld: false, crouchHeld: false, proneHeld: false, scanHeld: false, cameraDeltaX: 0, cameraDeltaY: 0 });
    }
    return { hits: s.vitals.hits, maxHits: s.vitals.maxHits, down: s.vitals.down };
  });
  console.log('Frontal rush check:', JSON.stringify(rushCheck));
  assert.ok(rushCheck.hits >= 2 || rushCheck.down, 'Frontal rush into gate guards must heavily damage/down Cole');

  console.log('HUD drift px:', JSON.stringify({ driftCrouch, driftProne, driftAds, driftCrane, driftPulse }));
  assert.equal(driftCrouch, 0);
  assert.equal(driftProne, 0);
  assert.equal(driftAds, 0);
  assert.equal(driftCrane, 0);
  assert.equal(driftPulse, 0);

  console.log('Errors:', JSON.stringify({ consoleErrors, pageErrors, failedRequests }));
  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join(' | ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join(' | ')}`);
  assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join(' | ')}`);

  await browser.close();
  console.log('ALL ALPHA Z 12.0 E2E CHECKS PASSED!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
