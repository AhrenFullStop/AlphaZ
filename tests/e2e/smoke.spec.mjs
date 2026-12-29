import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const pwPath = fs.existsSync('/tmp/pw/node_modules/playwright')
  ? '/tmp/pw/node_modules/playwright'
  : 'playwright';
const { chromium } = require(pwPath);

const URL = process.env.E2E_URL || 'http://127.0.0.1:4180/AlphaZ/?qa=1';
const OUT_DIR = process.env.OUT_DIR || path.resolve('scratch/v10_qa');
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

async function waitFrames(page, n = 2) {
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
      '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--enable-webgl', '--ignore-gpu-blocklist', '--no-sandbox',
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
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('favicon')) failedRequests.push(`${r.status()} ${r.url()}`); });

  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__az), null, { timeout: 15000 });

  // Seed mid-game save with all 5 heroes + pistol + shotgun + C4 + radar unlocked
  await page.evaluate(() => {
    const s = window.__az.saveStore.getState();
    s.supplies = 600;
    s.mutagen = 120;
    s.bioFeed = 12;
    s.records['escape_cell'] = { cleared: true, bestGrade: 'A', soloCleared: true, zeroLossCleared: true, bestTimeSec: 40 };
    s.records['r1_s1_oakridge'] = { cleared: true, bestGrade: 'A', soloCleared: true, zeroLossCleared: true, bestTimeSec: 55 };
    s.unlockedWeapons = ['none', 'pistol', 'shotgun'];
    s.equippedWeapon = 'pistol';
    s.unlockedFeatures = { ...s.unlockedFeatures, bite: true, lure: true, scan: true, radar: true, c4: true, explosives: true, blueprintDrops: true, mutagenBench: true };
    for (const c of ['normie', 'crawler', 'skittish', 'brute', 'kamikaze']) {
      if (s.heroes?.[c]) { s.heroes[c].unlocked = true; s.heroes[c].level = 2; }
    }
    localStorage.setItem('alpha_z_save_v3', JSON.stringify(s));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__az), null, { timeout: 15000 });

  // 1. World Map + Painted Art + Zero Colosseum + 0 scrollbars
  await page.evaluate(() => window.__az.enterLairHub());
  await page.waitForSelector('.az-wm-bg', { timeout: 8000 });
  await waitFrames(page, 2);
  const wmCheck = await page.evaluate(async () => {
    const urls = [
      './art/haven_valley_map.jpg', './art/portrait_hound.jpg', './art/portrait_vent.jpg',
      './art/portrait_twitch.jpg', './art/portrait_bruce.jpg', './art/portrait_fuse.jpg',
    ];
    const artOk = (await Promise.all(urls.map((u) => new Promise((res) => {
      const i = new Image(); i.onload = () => res(i.naturalWidth > 0); i.onerror = () => res(false); i.src = u;
    })))).every(Boolean);
    const body = (document.body.innerText + ' ' + document.body.innerHTML).toLowerCase();
    const hasColosseum = ['colosseum', 'the_pit', 'az-pit-', 'pit arena'].some((t) => body.includes(t));
    return {
      artOk, hasColosseum,
      scrollX: document.documentElement.scrollWidth - window.innerWidth,
      scrollY: document.documentElement.scrollHeight - window.innerHeight,
    };
  });
  assert.equal(wmCheck.artOk, true, 'All 6 painted art assets must load');
  assert.equal(wmCheck.hasColosseum, false, 'Zero Colosseum residue');
  assert.equal(wmCheck.scrollX, 0);
  assert.equal(wmCheck.scrollY, 0);
  await page.screenshot({ path: path.join(OUT_DIR, '01_world_map_780.png') });

  // 2. Hero Lab Bruce cel-shaded framing
  await page.click('[data-tab="roster"]');
  await waitFrames(page, 2);
  await page.click('[data-lab-hero="brute"]');
  await waitFrames(page, 3);
  await page.screenshot({ path: path.join(OUT_DIR, '02_hero_lab_bruce_780.png') });

  // 3. Launch r1_s2_strip_mall with pistol equipped + normie & brute
  await page.evaluate(() => {
    const az = window.__az;
    const lvl = az.getLevelById('r1_s2_strip_mall');
    az.startMission(lvl, { normie: 1, crawler: 0, skittish: 0, brute: 1, kamikaze: 0 });
    if (!az.getSession()) az.startMission(lvl, { normie: 1, crawler: 0, skittish: 0, brute: 1, kamikaze: 0 });
  });
  await page.waitForFunction(() => Boolean(window.__az.getSession()), null, { timeout: 25000 });
  await waitFrames(page, 2);

  const progBase = await page.evaluate(() => window.__az.getRendererInfo().programs);
  const hud780 = await measureHud(page);
  assert.ok(hud780.maxErr <= 0.1, `HUD 780 error ${hud780.maxErr}`);
  assert.equal(hud780.scrollX, 0);
  assert.equal(hud780.scrollY, 0);

  // Verify smart LENS button shows ADS when pistol equipped
  const lensLblArmed = await page.evaluate(() => document.querySelector('[data-el="lens-label"]')?.textContent?.trim());
  assert.equal(lensLblArmed, 'ADS', 'LENS button should display ADS when pistol is equipped');
  await page.screenshot({ path: path.join(OUT_DIR, '03_pistol_hip_780.png') });

  // Drift tests: Crouch, Prone, ADS ON, Hold-A, Pause
  await page.evaluate(() => window.__az.getSession().toggleCrouch());
  await waitFrames(page, 2);
  const driftCrouch = maxDrift(hud780, await measureHud(page));
  await page.evaluate(() => window.__az.getSession().setProne(true));
  await waitFrames(page, 2);
  const driftProne = maxDrift(hud780, await measureHud(page));
  await page.evaluate(() => window.__az.getSession().setProne(false));

  // Activate ADS via smart LENS/ADS toggle & test auto-fire on HEAD AIM!
  const adsSetup = await page.evaluate(() => {
    const s = window.__az.getSession();
    // Settle camera eye-height interpolation to standing after setProne(false)
    for (let i = 0; i < 20; i++) {
      s.update(0.05, { moveX: 0, moveY: 0, cameraDeltaX: 0, cameraDeltaY: 0, sprintHeld: false, scanHeld: false, touchMode: true });
    }
    // Pick an unaware guard inside strip mall and line Cole straight at his HEAD!
    const g = s.humans.find((h) => h.alive && h.def.archetype === 'guard' && !h.inWatchtowerId && !h.def.interiorOfBuildingId);
    if (!g) return { ok: false };
    g.state = 'patrol';
    g.suspicion = 0;
    g.waitTimer = 6.0;
    const fx = Math.sin(g.facingYaw);
    const fz = Math.cos(g.facingYaw);
    // Position 5.5m behind guard with clear LOS
    s.alphaPos.set(g.pos.x - fx * 5.5, 0, g.pos.z - fz * 5.5);
    const headY = g.pos.y + 1.54;
    const eyeY = s.alphaPos.y + s.cameraRig.getEyeHeight();
    const dx = g.pos.x - s.alphaPos.x;
    const dz = g.pos.z - s.alphaPos.z;
    const hDist = Math.hypot(dx, dz);
    const yawTo = Math.atan2(dx, -dz);
    const pitchTo = Math.atan2(headY - eyeY, hDist);
    s.cameraRig.orbitYaw = yawTo;
    s.cameraRig.fpPitch = pitchTo;
    s.alphaFacingYaw = Math.atan2(dx, dz);
    s.toggleLensOrAim(); // Enters ADS
    s.alphaShootCooldown = 2.0; // Hold fire during screenshot so 04 captures pre-fire golden head-lock
    const ammoBefore = s.getHUDState().ammo;
    const actBefore = s.getHUDState().actLabel;
    // Step 0.06s so head lock engages visibly (BEFORE auto-fire fires at 0.11s)
    s.update(0.06, { moveX: 0, moveY: 0, cameraDeltaX: 0, cameraDeltaY: 0, sprintHeld: false, scanHeld: false, touchMode: true });
    const hudLock = s.getHUDState();
    return {
      ok: true,
      targetId: g.id,
      ammoBefore,
      actDuringAds: actBefore,
      isAiming: hudLock.isAiming,
      aimLocked: hudLock.aimLocked,
      aimHeadLocked: hudLock.aimHeadLocked,
      aimLockProgress: hudLock.aimLockProgress,
      hpBefore: g.hp,
      scopeVisible: !document.querySelector('[data-el="scope-overlay"]')?.classList.contains('az-hidden'),
    };
  });
  assert.equal(adsSetup.ok, true);
  assert.equal(adsSetup.isAiming, true, 'ADS must be active');
  assert.equal(adsSetup.scopeVisible, true, 'Scope reticle overlay must be visible during ADS');
  assert.equal(adsSetup.actDuringAds, 'FIRE', 'ACT button must be locked to FIRE during ADS');
  assert.equal(adsSetup.aimHeadLocked, true, 'ADS reticle must lock onto guard HEAD');
  const driftAds = maxDrift(hud780, await measureHud(page));
  await waitFrames(page, 1);
  await page.screenshot({ path: path.join(OUT_DIR, '04_ads_head_lock_780.png') });

  // Now advance simulation 0.12s -> AUTO-FIRE ON HEAD AIM fires automatically!
  const autoFireRes = await page.evaluate((targetId) => {
    const s = window.__az.getSession();
    const g = s.humans.find((h) => h.id === targetId);
    if (g) g.waitTimer = 6.0;
    s.alphaShootCooldown = 0;
    s.aimLockTimer = 0;
    for (let i = 0; i < 6; i++) {
      s.update(0.025, { moveX: 0, moveY: 0, cameraDeltaX: 0, cameraDeltaY: 0, sprintHeld: false, scanHeld: false, touchMode: true });
    }
    const hud = s.getHUDState();
    return {
      ammoAfter: hud.ammo,
      targetAlive: Boolean(g?.alive),
      targetHp: g?.hp ?? 0,
      callout: hud.callout?.text || '',
      hitMarkerHeadshot: hud.hitMarkerHeadshot,
    };
  }, adsSetup.targetId);
  await waitFrames(page, 1);
  assert.equal(autoFireRes.ammoAfter, adsSetup.ammoBefore - 1, 'Auto-fire must expend 1 round automatically on head aim');
  assert.equal(autoFireRes.targetAlive, false, 'Headshot auto-fire must drop standard guard in 1 shot');
  assert.ok(autoFireRes.callout.includes('HEADSHOT'), `Expected HEADSHOT callout, got: ${autoFireRes.callout}`);
  await page.screenshot({ path: path.join(OUT_DIR, '05_headshot_autofire_780.png') });

  // Test upward 3D pitch aiming on watchtower sniper!
  const sniperCheck = await page.evaluate(() => {
    const s = window.__az.getSession();
    const sn = s.humans.find((h) => h.alive && h.def.archetype === 'sniper');
    if (!sn) return { ok: false };
    s.alphaPos.set(sn.pos.x, 0, sn.pos.z + 12);
    const eyeY = s.cameraRig.getEyeHeight();
    const dx = sn.pos.x - s.alphaPos.x;
    const dy = (sn.pos.y + 1.54) - eyeY;
    const dz = sn.pos.z - s.alphaPos.z;
    s.cameraRig.orbitYaw = Math.atan2(dx, -dz);
    s.cameraRig.fpPitch = Math.atan2(dy, Math.hypot(dx, dz));
    const t = s.queryCrosshairTarget(true);
    return { ok: true, lockedKind: t?.kind ?? null, lockedId: t?.humanId ?? null, isHeadAim: Boolean(t?.isHeadAim) };
  });
  assert.equal(sniperCheck.isHeadAim, true, '3D pitch aiming must lock watchtower sniper HEAD');

  // Exit ADS, test Hold-A AimOrderArc + oil fire / combo
  await page.evaluate(() => {
    const s = window.__az.getSession();
    if (s.getHUDState().isAiming) s.toggleLensOrAim();
    s.alphaPos.set(-3, 0, 17);
    s.cameraRig.orbitYaw = 0;
    s.cameraRig.fpPitch = -0.14;
    s.beginCompanionAim('A');
  });
  await waitFrames(page, 2);
  const driftAimA = maxDrift(hud780, await measureHud(page));
  await page.screenshot({ path: path.join(OUT_DIR, '06_hold_a_arc_780.png') });
  await page.evaluate(() => window.__az.getSession().commitCompanionOrder('A', true));

  // Trigger Pause/Map drift
  await page.click('[data-hud-btn="minimap"]');
  await waitFrames(page, 2);
  const driftPause = maxDrift(hud780, await measureHud(page));
  await page.click('[data-btn="resume-pause"]');
  await waitFrames(page, 2);

  // Trigger oil fire + blackout combo
  await page.evaluate(() => {
    const s = window.__az.getSession();
    const cage = s.obstacles.find((o) => o.def.kind === 'feral_cage');
    const oil = s.obstacles.find((o) => o.def.kind === 'oil_slick');
    const gen = s.obstacles.find((o) => o.def.kind === 'generator');
    if (cage) s.openFeralCage(cage);
    if (oil) {
      s.igniteOilSlick(oil);
      s.alphaPos.set(oil.def.x - 1.5, 0, oil.def.z + 7.5);
      s.cameraRig.orbitYaw = Math.atan2(oil.def.x - s.alphaPos.x, -(oil.def.z - s.alphaPos.z));
      s.cameraRig.fpPitch = -0.16;
    }
    if (gen) s.triggerBlackout(gen);
  });
  await waitFrames(page, 2);
  await page.screenshot({ path: path.join(OUT_DIR, '07_oil_combo_780.png') });

  const progAfterMall = await page.evaluate(() => window.__az.getRendererInfo().programs);
  assert.equal(progAfterMall - progBase, 0, `programsDeltaMall must be 0, got ${progAfterMall - progBase}`);

  // Check 844x390 and 667x375 HUD accuracy & 0 scrollbars
  await page.setViewportSize({ width: 844, height: 390 });
  await waitFrames(page, 2);
  const hud844 = await measureHud(page);
  assert.ok(hud844.maxErr <= 0.1 && hud844.scrollX === 0 && hud844.scrollY === 0);

  await page.setViewportSize({ width: 667, height: 375 });
  await waitFrames(page, 2);
  const hud667 = await measureHud(page);
  assert.ok(hud667.maxErr <= 0.1 && hud667.scrollX === 0 && hud667.scrollY === 0);

  // Switch to r1_s3_pinecrest_hoa -> Riot Heavy shield block + ADS won't waste ammo on intact frontal shield!
  await page.setViewportSize({ width: 780, height: 360 });
  await page.evaluate(() => {
    const az = window.__az;
    const lvl = az.getLevelById('r1_s3_pinecrest_hoa');
    az.startMission(lvl, { normie: 1, crawler: 0, skittish: 0, brute: 1, kamikaze: 0 });
    if (az.getSession()?.level?.id !== 'r1_s3_pinecrest_hoa') {
      az.startMission(lvl, { normie: 1, crawler: 0, skittish: 0, brute: 1, kamikaze: 0 });
    }
  });
  await page.waitForFunction(() => window.__az.getSession()?.level?.id === 'r1_s3_pinecrest_hoa', null, { timeout: 25000 });
  await waitFrames(page, 2);
  const hoaBase = await page.evaluate(() => window.__az.getRendererInfo().programs);
  const heavyRes = await page.evaluate(() => {
    const s = window.__az.getSession();
    const h = s.humans.find((x) => x.def.archetype === 'heavy');
    const hpBefore = h.hp;
    const hy = Number.isFinite(h.facingYaw) ? h.facingYaw : 0;
    const fx = Math.sin(hy);
    const fz = Math.cos(hy);
    // Frontal body shot -> blocked!
    s.alphaPos.set(h.pos.x + fx * 3.4, 0, h.pos.z + fz * 3.4);
    s.damageHumanByGunfire(h, 40, false);
    const hpAfterFront = h.hp;
    const calloutFront = s.getHUDState().callout?.text || '';
    // ADS directly at his chest/shield -> must NOT waste ammo auto-firing!
    const eyeY = s.cameraRig.getEyeHeight();
    s.cameraRig.orbitYaw = Math.atan2(h.pos.x - s.alphaPos.x, -(h.pos.z - s.alphaPos.z));
    s.cameraRig.fpPitch = Math.atan2((h.pos.y + 1.05) - eyeY, 3.4);
    s.toggleLensOrAim();
    const ammoPre = s.getHUDState().ammo;
    for (let i = 0; i < 12; i++) {
      s.update(0.03, { moveX: 0, moveY: 0, cameraDeltaX: 0, cameraDeltaY: 0, sprintHeld: false, scanHeld: false, touchMode: true });
    }
    const ammoPostShieldAds = s.getHUDState().ammo;
    // Flank from behind -> full 40 dmg!
    s.alphaPos.set(h.pos.x - fx * 3.4, 0, h.pos.z - fz * 3.4);
    s.damageHumanByGunfire(h, 40, false);
    return {
      frontDmg: hpBefore - hpAfterFront,
      calloutFront,
      ammoWastedOnShield: ammoPre - ammoPostShieldAds,
      flankDmg: hpAfterFront - h.hp,
    };
  });
  const hoaAfter = await page.evaluate(() => window.__az.getRendererInfo().programs);
  assert.equal(heavyRes.frontDmg, 0, 'Riot Heavy shield must block frontal body shot');
  assert.ok(heavyRes.calloutFront.includes('SHIELD BLOCKED'));
  assert.equal(heavyRes.ammoWastedOnShield, 0, 'ADS auto-fire must not waste ammo into blocked Riot Shield');
  assert.equal(heavyRes.flankDmg, 40, 'Flank shot must damage Riot Heavy normally');
  assert.equal(hoaAfter - hoaBase, 0, 'programsDeltaHoa must be 0');

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join('; ')}`);

  console.log(JSON.stringify({
    wmCheck,
    hudMaxErr: { '780': hud780.maxErr, '844': hud844.maxErr, '667': hud667.maxErr },
    drift: { crouch: driftCrouch, prone: driftProne, ads: driftAds, aimA: driftAimA, pause: driftPause },
    adsSetup,
    autoFireRes,
    sniperCheck,
    heavyRes,
    programs: { mallBase: progBase, mallAfter: progAfterMall, hoaBase, hoaAfter },
    errors: { console: consoleErrors.length, page: pageErrors.length, http: failedRequests.length },
  }, null, 2));

  assert.equal(Math.max(driftCrouch, driftProne, driftAds, driftAimA, driftPause), 0, 'maxDriftPx must be 0');
  await browser.close();
}

main().catch((err) => { console.error('E2E FAILED:', err); process.exit(1); });
