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
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/68b94f6a-727f-41af-ab94-2494777c0fb3/v13_shots';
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

async function waitFrames(page, n = 3) {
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
  await waitFrames(page, 4);

  // 1. Default Graphic Noir Title Screen over Zone 01 (Containment Wing)
  const bootCheck = await page.evaluate(() => ({
    style: window.__az.getRenderStyle(),
    zoneId: window.__az.getSession().zoneId,
    titleVisible: !document.querySelector('.v12-title')?.classList.contains('v12-hidden'),
    scrollX: document.documentElement.scrollWidth - window.innerWidth,
    scrollY: document.documentElement.scrollHeight - window.innerHeight,
  }));
  console.log('Boot check:', JSON.stringify(bootCheck));
  assert.equal(bootCheck.style, 'graphic_noir', 'Must boot in Graphic Noir by default');
  assert.equal(bootCheck.zoneId, 'escape_pen', 'Campaign must start in Zone 01 Containment Wing');
  assert.equal(bootCheck.titleVisible, true);
  assert.equal(bootCheck.scrollX, 0);
  assert.equal(bootCheck.scrollY, 0);
  await page.screenshot({ path: path.join(OUT_DIR, '01_noir_title_escape.png') });

  // 2. Enter Play in Containment Wing -> verify Climb Through Window + Jump!
  await page.evaluate(() => window.__az.enterPlay());
  await waitFrames(page, 3);

  // Position right in front of the north holding cell window (z=17.2)
  const preClimb = await page.evaluate(() => {
    const s = window.__az.getSession();
    s.playerPos.x = -12.0;
    s.playerPos.z = 18.4;
    s.playerYaw = Math.PI;
    s.playerPitch = -0.05;
    s.update(0.016, { moveX: 0, moveY: 0, sprintHeld: false, crouchHeld: false, proneHeld: false, scanHeld: false, cameraDeltaX: 0, cameraDeltaY: 0 });
    return { zBefore: s.playerPos.z, actLabel: s.getHudState().actLabel, winCount: s.valley.windows.length };
  });
  console.log('Pre-climb:', JSON.stringify(preClimb));
  assert.equal(preClimb.actLabel, 'CLIMB', 'Facing cell window must display CLIMB context act');
  await waitFrames(page, 3);
  await page.screenshot({ path: path.join(OUT_DIR, '02_window_climb_prompt.png') });

  const postClimbAndJump = await page.evaluate(() => {
    const s = window.__az.getSession();
    const started = window.__az.jumpOrClimb();
    for (let i = 0; i < 20; i++) {
      s.update(0.03, { moveX: 0, moveY: 0, sprintHeld: false, crouchHeld: false, proneHeld: false, scanHeld: false, cameraDeltaX: 0, cameraDeltaY: 0 });
    }
    const zAfterClimb = s.playerPos.z;
    const anyBroken = s.valley.windows.some((w) => w.kind === 'window' && w.broken);

    // Move clear of window & verify vertical jump apex (~1.15m)!
    s.playerPos.z = 14.5;
    const jumped = window.__az.jumpOrClimb();
    let peakJumpY = 0;
    for (let i = 0; i < 8; i++) {
      s.update(0.05, { moveX: 0, moveY: 0, sprintHeld: false, crouchHeld: false, proneHeld: false, scanHeld: false, cameraDeltaX: 0, cameraDeltaY: 0 });
      if (s.playerJumpY > peakJumpY) peakJumpY = s.playerJumpY;
    }
    return { started, zAfterClimb, anyBroken, jumped, peakJumpY };
  });
  console.log('Climb & Jump:', JSON.stringify(postClimbAndJump));
  assert.equal(postClimbAndJump.started, true, 'Must climb through holding-cell window');
  assert.ok(postClimbAndJump.zAfterClimb < 17.0, `Cole must exit window to z < 17.0 (got ${postClimbAndJump.zAfterClimb})`);
  assert.equal(postClimbAndJump.anyBroken, true, 'Window glass must shatter when climbed through');
  assert.equal(postClimbAndJump.jumped, true, 'Must jump cleanly on open ground');
  assert.ok(postClimbAndJump.peakJumpY > 0.9, `Expected jump apex > 0.9m, got ${postClimbAndJump.peakJumpY}`);

  // 3. Verify 6-Zone Campaign Board + Skills/Instinct Dossier Tabs
  await page.evaluate(() => window.__az.openMap('campaign'));
  await waitFrames(page, 2);
  const campaignCheck = await page.evaluate(() => ({
    zoneCards: document.querySelectorAll('.v12-zone-card').length,
    scrollX: document.documentElement.scrollWidth - window.innerWidth,
    scrollY: document.documentElement.scrollHeight - window.innerHeight,
  }));
  console.log('Campaign board:', JSON.stringify(campaignCheck));
  assert.equal(campaignCheck.zoneCards, 6, 'Campaign board must display all 6 zones');
  assert.equal(campaignCheck.scrollX, 0);
  assert.equal(campaignCheck.scrollY, 0);
  await page.screenshot({ path: path.join(OUT_DIR, '03_campaign_6_zones.png') });

  await page.evaluate(() => window.__az.openMap('skills'));
  await waitFrames(page, 2);
  await page.screenshot({ path: path.join(OUT_DIR, '04_skills_instinct_pack.png') });
  await page.evaluate(() => window.__az.closeMap());

  // 4. Switch to Zone 02 (Haven Roadblock) & verify exact 7-button mobile HUD + multi-viewport precision
  await page.evaluate(() => window.__az.loadZone('haven_road', true));
  await waitFrames(page, 3);

  const hud780 = await measureHud(page);
  console.log('HUD 780x360:', JSON.stringify({ maxErr: hud780.maxErr, scrollX: hud780.scrollX, scrollY: hud780.scrollY }));
  assert.ok(hud780.maxErr <= 0.1, `HUD 780 error ${hud780.maxErr}`);
  assert.equal(hud780.scrollX, 0);
  assert.equal(hud780.scrollY, 0);

  for (const [w, h] of [[844, 390], [667, 375]]) {
    await page.setViewportSize({ width: w, height: h });
    await waitFrames(page, 2);
    const m = await measureHud(page);
    assert.ok(m.maxErr <= 0.1, `HUD ${w}x${h} error ${m.maxErr}`);
    assert.equal(m.scrollX, 0);
    assert.equal(m.scrollY, 0);
  }
  await page.setViewportSize({ width: 780, height: 360 });
  await waitFrames(page, 2);

  // Capture Graphic Noir Haven Road view
  await page.evaluate(() => {
    const s = window.__az.getSession();
    s.playerPos.x = 5.4;
    s.playerPos.z = 47.0;
    s.playerYaw = Math.PI;
    s.playerPitch = -0.025;
    s.companions[0].x = 3.7; s.companions[0].z = 43.0; s.companions[0].yawRad = Math.PI;
    s.companions[1].x = 7.2; s.companions[1].z = 43.4; s.companions[1].yawRad = Math.PI;
    for (const g of s.guards) { g.state = 'patrol'; g.suspicion = 0; }
    s.update(0.016, { moveX: 0, moveY: 0, sprintHeld: false, crouchHeld: false, proneHeld: false, scanHeld: false, cameraDeltaX: 0, cameraDeltaY: 0 });
  });
  await waitFrames(page, 3);
  await page.screenshot({ path: path.join(OUT_DIR, '05_noir_haven_road.png') });

  // 5. Verify Gun Balance: NO auto-fire before Instinct, torso shot wounds (not insta-kill), Instinct unlocks exact head auto-fire!
  const gunCheck = await page.evaluate(() => {
    const s = window.__az.getSession();
    for (const c of s.companions) c.recall();
    const g = s.guards.find((x) => x.id === 'rb_1');
    g.state = 'patrol'; g.suspicion = 0;
    const barrierX = s.valley.roadX(33.4) - 2.3;
    s.playerPos.x = barrierX;
    s.playerPos.z = 34.4;
    s.stance = 'crouch';
    s.setWeapon('pistol');
    s.ammo.pistol = 4;
    s.instinctUnlocked = false;

    const dx = g.headPos.x - s.playerPos.x;
    const dz = g.headPos.z - s.playerPos.z;
    s.playerYaw = Math.atan2(dx, dz);
    s.playerPitch = Math.atan2(g.headPos.y - 1.48, Math.hypot(dx, dz));
    s.setAds(true);

    // Step 0.5s with Instinct LOCKED -> must NOT auto-fire!
    for (let i = 0; i < 16; i++) {
      s.update(0.03, { moveX: 0, moveY: 0, sprintHeld: false, crouchHeld: true, proneHeld: false, scanHeld: false, cameraDeltaX: 0, cameraDeltaY: 0 });
    }
    const ammoWhileLocked = s.ammo.pistol;

    // Aim at torso and fire manually -> wounds guard, does NOT insta-kill!
    s.playerPitch = Math.atan2(g.headPos.y - 0.55 - 1.48, Math.hypot(dx, dz));
    s.update(0.016, { moveX: 0, moveY: 0, sprintHeld: false, crouchHeld: true, proneHeld: false, scanHeld: false, cameraDeltaX: 0, cameraDeltaY: 0 });
    s.firePlayerWeapon();
    const aliveAfterBodyShot = g.alive;
    const hpAfterBodyShot = g.hp;

    // Now unlock Instinct and aim strictly at the exact head center
    window.__az.unlockSkill('instinct');
    s.fireCooldown = 0;
    const dx2 = g.headPos.x - s.playerPos.x;
    const dz2 = g.headPos.z - s.playerPos.z;
    const eyeY = s.camera.position.y;
    s.playerYaw = Math.atan2(dx2, dz2);
    s.playerPitch = Math.atan2(g.headPos.y - eyeY, Math.hypot(dx2, dz2));
    s.update(0.05, { moveX: 0, moveY: 0, sprintHeld: false, crouchHeld: true, proneHeld: false, scanHeld: false, cameraDeltaX: 0, cameraDeltaY: 0 });
    return {
      ammoWhileLocked,
      aliveAfterBodyShot,
      hpAfterBodyShot,
      instinctUnlocked: s.instinctUnlocked,
    };
  });
  console.log('Gun balance check:', JSON.stringify(gunCheck));
  assert.equal(gunCheck.ammoWhileLocked, 4, 'ADS must NOT auto-fire before Instinct is unlocked');
  assert.equal(gunCheck.aliveAfterBodyShot, true, 'Single pistol torso shot must NOT insta-kill guard');
  assert.ok(gunCheck.hpAfterBodyShot < 2, 'Torso shot must wound guard');
  await waitFrames(page, 2);
  await page.screenshot({ path: path.join(OUT_DIR, '06_noir_cover_ads_instinct.png') });

  const driftAds = maxDrift(hud780, await measureHud(page));
  assert.equal(driftAds, 0, `HUD drift in ADS must be 0, got ${driftAds}`);

  // Complete Instinct exact-headshot auto-fire
  const instinctKill = await page.evaluate(() => {
    const s = window.__az.getSession();
    const g = s.guards.find((x) => x.id === 'rb_1');
    for (let i = 0; i < 12; i++) {
      const dx = g.headPos.x - s.camera.position.x;
      const dy = g.headPos.y - s.camera.position.y;
      const dz = g.headPos.z - s.camera.position.z;
      s.playerYaw = Math.atan2(dx, dz);
      s.playerPitch = Math.atan2(dy, Math.hypot(dx, dz));
      s.update(0.03, { moveX: 0, moveY: 0, sprintHeld: false, crouchHeld: true, proneHeld: false, scanHeld: false, cameraDeltaX: 0, cameraDeltaY: 0 });
    }
    return { aliveAfterInstinct: g.alive, ammoAfterInstinct: s.ammo.pistol };
  });
  console.log('Instinct kill:', JSON.stringify(instinctKill));
  assert.equal(instinctKill.aliveAfterInstinct, false, 'Exact skull-aim Instinct auto-fire must kill guard');

  // 6. Verify Zone 04 Cedar Strip Mall (shatterable storefronts in Graphic Noir)
  await page.evaluate(() => {
    window.__az.loadZone('strip_mall', true);
    const s = window.__az.getSession();
    s.playerPos.x = -2;
    s.playerPos.z = 11;
    s.playerYaw = Math.PI;
    s.playerPitch = -0.02;
    s.update(0.016, { moveX: 0, moveY: 0, sprintHeld: false, crouchHeld: false, proneHeld: false, scanHeld: false, cameraDeltaX: 0, cameraDeltaY: 0 });
  });
  await waitFrames(page, 3);
  await page.screenshot({ path: path.join(OUT_DIR, '07_noir_strip_mall.png') });

  console.log('E2E summary:', JSON.stringify({ consoleErrors, pageErrors, failedRequests }));
  await browser.close();

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join('; ')}`);
  console.log('ALL ALPHA Z 13.0 GRAPHIC NOIR E2E CHECKS PASSED!');
}

main().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
