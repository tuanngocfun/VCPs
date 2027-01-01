import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { spyOnEngine } from "./engine-spy.mjs";

const desktop = { viewport: { width: 1280, height: 800 } };
const canvas = "[data-testid=skyline-canvas]";
const value = (page, role) => page.locator(".skyline-view [data-role=" + role + "]").textContent();

// Hold browser time between inputs so a slow CI host never changes the release
// point. The observer reads the arrow, never writes game state or calls drop.
async function start(page, baseUrl) {
  const time = new Date("2026-01-01T12:00:00Z");
  await page.clock.install({ time });
  await page.clock.pauseAt(new Date(time.getTime() + 1000));
  await page.goto(baseUrl + "/play/skyline-shift");
  await page.locator(canvas).waitFor();
  await spyOnEngine(page, "/games/skyline-shift/skylineEngine.js", "SkylineEngine", ["update"]);
  await page.clock.runFor(32);
}

async function lineUp(page) {
  for (let i = 0; i < 120; i++) {
    const offset = await page.evaluate(() => {
      const game = window.__engine;
      return Math.abs(game.load.landing - game.top);
    });
    if (offset < 10) return;
    await page.clock.runFor(offset > 50 ? 80 : 32);
  }
  assert.fail("the crane never reached the gold strip");
}

// Exercise the actual seven-cabinet code when its revision is available.
// Source archives and shallow clones can replay the same v1 snapshot writes.
async function legacyWriter(page) {
  const base = "93014658520656e77fc366e401f555788eea54c6";
  for (const name of ["persist", "tokens", "storage"]) {
    const source = spawnSync("git", ["show", base + ":arcade-trio/public/js/" + name + ".js"], { encoding: "utf8" });
    if (source.status !== 0) return false;
    await page.route("**/legacy/" + name + ".js", route => route.fulfill({
      contentType: "application/javascript", body: source.stdout
    }));
  }
  return true;
}

export async function runSkylineE2E({ baseUrl, runWithErrorGuards }) {
  await runWithErrorGuards("Progress: an old Tetris save cannot replay an interrupted Chess receipt", desktop, async page => {
    const old = await page.context().newPage();
    const url = baseUrl + "/api/health";
    await old.goto(url);
    const hasBase = await legacyWriter(old);
    const key = "arcade-trio:stats:v1";
    for (let trial = 0; trial < 5; trial++) {
      await old.evaluate(() => localStorage.clear());
      const current = await page.context().newPage();
      await current.goto(url);
      await current.evaluate(async key => {
        const { createStorage } = await import("/js/storage.js");
        const remove = Storage.prototype.removeItem;
        Storage.prototype.removeItem = function (name) {
          if (name.startsWith(key + ":delta:")) throw new Error("cleanup interrupted");
          remove.call(this, name);
        };
        const stats = createStorage();
        stats.recordChess("win");
        stats.recordSkyline(1234, 12);
        await navigator.locks.request(key, () => {});
        const saved = JSON.parse(localStorage.getItem(key));
        if (saved.chess.wins !== 1 || !saved.applied.some(id => localStorage.getItem(id))) {
          throw new Error("test must interrupt cleanup after the snapshot includes the win");
        }
      }, key);
      await current.close();
      const legacy = await old.evaluate(async ({ hasBase, key }) => {
        if (hasBase) {
          const { createStorage } = await import("/legacy/storage.js");
          createStorage().updateTetris(321, 2);
        } else {
          const { applied, ...saved } = JSON.parse(localStorage.getItem(key));
          saved.tetris = { highScore: 321, bestLines: 2 };
          localStorage.setItem(key, JSON.stringify(saved));
        }
        return JSON.parse(localStorage.getItem(key));
      }, { hasBase, key });
      assert.equal(legacy.chess.wins, 1);
      assert.equal(legacy.applied, undefined);
      await page.goto(url);
      for (let i = 0; i < 2; i++) {
        await page.reload();
        const stats = await page.evaluate(async key => {
          const { createStorage } = await import("/js/storage.js");
          const snapshot = createStorage().getStats();
          await navigator.locks.request(key, () => {});
          return snapshot;
        }, key);
        assert.equal(stats.chess.wins, 1);
        assert.deepEqual(stats.tetris, { highScore: 321, bestLines: 2 });
        assert.deepEqual(stats.skyline, { highScore: 1234, bestHeight: 12 });
      }
    }
  });

  await runWithErrorGuards("Skyline: old and new tabs retain all records and tokens in either write order", desktop, async page => {
    const old = await page.context().newPage();
    await old.goto(baseUrl + "/api/health");
    await page.goto(baseUrl + "/api/health");
    const hasBase = await legacyWriter(old);
    const writeOld = () => old.evaluate(async hasBase => {
      if (hasBase) {
        const { createStorage } = await import("/legacy/storage.js");
        const { createTokens, TOKENS } = await import("/legacy/tokens.js");
        const stats = createStorage(), tray = createTokens();
        stats.updateTetris(450, 5);
        stats.recordChess("win");
        stats.updateAlien(160, 2);
        stats.recordTidewall(50, 4);
        stats.recordHockey(true);
        stats.recordLevel("signwright", "first", 8);
        stats.recordLevel("quarterTurn", "last", 6);
        for (const { id } of TOKENS) tray.award(id);
        return stats.getStats();
      }
      const { TOKENS } = await import("/js/tokens.js");
      const stats = {
        tetris: { highScore: 450, bestLines: 5 }, chess: { wins: 1, draws: 0, losses: 0 },
        alien: { highScore: 160, bestWave: 2 }, tidewall: { bestDistance: 50, bestFloats: 4 },
        hockey: { wins: 1, losses: 0 }, signwright: { first: 8 }, quarterTurn: { last: 6 }
      };
      const earned = Object.fromEntries(TOKENS.filter(t => t.game !== "skyline-shift").map(t => [t.id, 1]));
      localStorage.setItem("arcade-trio:stats:v1", JSON.stringify(stats));
      localStorage.setItem("arcade-trio:tokens:v1", JSON.stringify({ schemaVersion: 1, earned }));
      return stats;
    }, hasBase);
    const writeNew = () => page.evaluate(async () => {
      const { createStorage } = await import("/js/storage.js");
      const { createTokens } = await import("/js/tokens.js");
      createStorage().recordSkyline(3000, 15);
      const tray = createTokens();
      for (const id of ["sky-port", "sky-chain", "sky-pier"]) tray.award(id);
    });
    for (const skylineFirst of [true, false]) {
      await page.evaluate(() => localStorage.clear());
      if (skylineFirst) await writeNew();
      const expected = await writeOld();
      if (!skylineFirst) await writeNew();
      await page.reload();
      const actual = await page.evaluate(async () => {
        const { createStorage } = await import("/js/storage.js");
        const { createTokens, TOKENS } = await import("/js/tokens.js");
        const tray = createTokens();
        return { stats: createStorage().getStats(), count: tray.count(), duplicates: TOKENS.filter(t => tray.award(t.id)) };
      });
      assert.deepEqual(actual.stats, { ...expected, skyline: { highScore: 3000, bestHeight: 15 } });
      assert.equal(actual.count, 27);
      assert.deepEqual(actual.duplicates, []);
    }
  });

  await runWithErrorGuards("Skyline: keyboard plays through all districts, earns tokens and saves a live run", desktop, async page => {
    await start(page, baseUrl);
    await page.keyboard.press("b");
    await page.clock.runFor(32);
    assert.equal(await value(page, "brakes"), "on");
    for (let floor = 1; floor <= 20; floor++) {
      await lineUp(page);
      await page.keyboard.press(floor % 2 ? "Space" : "ArrowDown");
      await page.keyboard.press("Space");
      await page.clock.runFor(1104);
      assert.equal(await value(page, "height"), String(floor));
      assert.equal(await value(page, "brakes"), "×2");
      assert.equal(await value(page, "district"), floor < 5 ? "Old Port" : floor < 12 ? "High Line" : floor < 20 ? "Cloudbank" : "Star Pier");
    }
    assert.equal(await value(page, "score"), "6500");
    await page.reload();
    await page.locator(canvas).waitFor();
    await page.clock.runFor(32);
    assert.equal(await value(page, "record"), "20");
    assert.equal(await value(page, "best"), "6500");
    assert.equal(await value(page, "height"), "0");
    await page.locator('[data-action="back-hub"]').click();
    await page.locator('[data-action="games"]').click();
    assert.match(await page.locator('[data-stats-for="skyline-shift"]').textContent(), /20 floors/);
    const earned = await page.locator(".token.is-earned").allTextContents();
    assert.deepEqual(earned.map(text => text.trim().split(/\s+/)[0]), ["5F", "×3", "20F"]);
  });

  await runWithErrorGuards("Skyline: pause freezes a flight, three misses end the shift and retry restores lives", desktop, async page => {
    await start(page, baseUrl);
    await page.locator(canvas).click();
    await page.clock.runFor(160);
    await page.keyboard.press("p");
    const photo = () => page.locator(canvas).evaluate(el => el.toDataURL());
    const before = await photo();
    await page.keyboard.press("Space");
    await page.clock.runFor(1600);
    assert.equal(await photo(), before);
    await page.keyboard.press("p");
    await page.clock.runFor(880);
    assert.equal(await value(page, "lives"), "2 lives");
    for (const lives of ["1 life", "0 lives"]) {
      const drop = page.locator(".stage-panel [data-action=drop]");
      await drop.focus();
      await page.keyboard.press("Enter");
      await page.clock.runFor(1056);
      assert.equal(await value(page, "lives"), lives);
      if (lives === "1 life") assert.equal(await drop.evaluate(el => el === document.activeElement), true);
    }
    const result = page.locator("[data-testid=skyline-result]");
    await result.waitFor();
    await result.getByText("Build again").click();
    await page.clock.runFor(32);
    assert.equal(await result.isVisible(), false);
    assert.equal(await value(page, "lives"), "3 lives");
    await page.keyboard.press("b");
    await page.keyboard.press("r");
    await page.clock.runFor(32);
    assert.equal(await value(page, "brakes"), "×2");
  });

  await runWithErrorGuards("Skyline: paused controls, keyboard retry focus and next Space", desktop, async page => {
    await start(page, baseUrl);
    const panel = page.locator(".stage-panel");
    const drop = panel.locator("[data-action=drop]");
    const brake = panel.locator("[data-action=brake]");
    const pause = panel.locator("[data-action=pause]");
    await page.keyboard.press("p");
    for (const button of [drop, brake]) {
      assert.ok(await button.isDisabled());
      assert.ok(await button.evaluate(el => Number(getComputedStyle(el).opacity) < 1));
    }
    await page.keyboard.press("p");
    assert.ok(await drop.isEnabled());
    assert.ok(await brake.isEnabled());
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press("Space");
      await page.clock.runFor(1056);
    }
    assert.ok(await pause.isDisabled());
    assert.ok(await page.getByText("Build again").evaluate(el => el === document.activeElement));
    await page.keyboard.press("Enter");
    assert.ok(await drop.evaluate(el => el === document.activeElement));
    assert.ok(await pause.isEnabled());
    await page.keyboard.press("Space");
    await page.clock.runFor(1056);
    assert.equal(await value(page, "lives"), "2 lives");
  });

  await runWithErrorGuards("Skyline: retry a blocked save alongside another tab and refresh the live HUD", desktop, async page => {
    await start(page, baseUrl);
    await page.evaluate(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (window.blockSaves) throw new DOMException("Full", "QuotaExceededError");
        write.call(this, key, value);
      };
      window.blockSaves = true;
    });
    await lineUp(page);
    await page.keyboard.press("Space");
    await page.clock.runFor(1104);
    const notice = page.locator(".save-notice");
    assert.ok(await notice.isVisible());
    assert.equal(await value(page, "best"), "150");
    const other = await page.context().newPage();
    await other.goto(baseUrl + "/api/health");
    await other.evaluate(async () => {
      const { createStorage } = await import("/js/storage.js");
      createStorage().recordSkyline(3000, 15);
    });
    for (let i = 0; i < 30 && await value(page, "best") !== "3000"; i++) {
      await page.clock.runFor(64);
    }
    assert.equal(await value(page, "best"), "3000");
    assert.equal(await value(page, "record"), "15");
    assert.ok(await notice.isVisible());
    await page.evaluate(() => { window.blockSaves = false; });
    await notice.getByText("Retry save").click();
    assert.ok(await notice.isHidden());
    const saved = await other.evaluate(async () => (await import("/js/storage.js")).createStorage().getStats().skyline);
    assert.deepEqual(saved, { highScore: 3000, bestHeight: 15 });
  });

  await runWithErrorGuards("Skyline: shortcut 8, settings and the seven story routes stay separate", desktop, async page => {
    await page.goto(baseUrl);
    await page.locator("[data-room][data-ready]").waitFor();
    await page.keyboard.press("8");
    await page.locator(canvas).waitFor();
    await page.locator("[data-story]").click();
    const dialog = page.locator("dialog.ferry[open]");
    assert.equal(await dialog.locator("[data-route]").count(), 7);
    assert.equal(await dialog.locator('[data-route="skyline-shift"]').count(), 0);
    await dialog.locator("[data-dismiss]").click();
    await page.locator("[data-testid=skyline-paused]").waitFor();
    await page.keyboard.press("p");
    await page.locator("[data-action=open-settings]").click();
    await page.keyboard.press("b");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Escape");
    await page.locator("[data-testid=skyline-paused]").waitFor();
    assert.equal(await value(page, "brakes"), "×2");
    assert.equal(await value(page, "lives"), "3 lives");
  });

  for (const [width, height] of [[320, 568], [390, 844], [844, 390]]) {
    const phone = { viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: "reduce" };
    await runWithErrorGuards("Skyline: touch and controls at " + width + "×" + height, phone, async page => {
      await start(page, baseUrl);
      for (const element of [canvas, ".skyline-view .stage-buttons", "[data-switch=skyline-shift]"]) {
        const box = await page.locator(element).boundingBox();
        assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height,
          element + " off screen " + JSON.stringify(box));
      }
      await page.locator(".stage-panel [data-action=brake]").tap();
      await page.clock.runFor(32);
      assert.equal(await value(page, "brakes"), "on");
      await lineUp(page);
      await page.locator(canvas).tap();
      await page.clock.runFor(1168);
      assert.equal(await value(page, "score"), "150");
      assert.equal(await value(page, "height"), "1");
    });
  }
}
