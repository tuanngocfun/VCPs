import assert from "node:assert/strict";

const DESKTOP = { viewport: { width: 1280, height: 800 } };
const ROOM = "[data-room][data-ready]";
const PLAY = '[data-action="play-nearby"]';
const GAMES = ["tetris", "alien-shooter", "chess", "tidewall", "glide-hockey", "signwright", "quarter-turn", "skyline-shift"];
const cabinet = (page, game) => page.locator(`[data-cabinet="${game}"]`);

async function enter(page, baseUrl) {
  await page.goto(baseUrl);
  await page.locator(ROOM).waitFor();
  assert.equal(await page.locator(ROOM).getAttribute("data-near"), "");
  assert.equal(await page.locator(PLAY).isVisible(), false);
}

async function position(page) {
  return page.locator(ROOM).evaluate(({ dataset }) => [Number(dataset.x), Number(dataset.z)]);
}

async function atCabinet(page, game) {
  await page.locator(`${ROOM}[data-near="${game}"]`).waitFor({ timeout: 8000 });
  await page.locator(PLAY).waitFor({ timeout: 1500 });
  const title = game.split("-").map((part) => part[0].toUpperCase() + part.slice(1)).join(" ");
  assert.equal(await page.locator(PLAY).getAttribute("aria-label"), `Play ${title}`);
  assert.equal(new URL(page.url()).pathname, "/", "walking up to a machine should wait for confirmation");
}

async function playing(page, game) {
  await page.waitForURL(`**/play/${game}`, { timeout: 5000 });
  const board = ':is([data-testid="tetris-canvas"], [data-testid="alien-canvas"], [data-testid="chess-board"], .stage-canvas)';
  await page.locator(`[data-active-game="${game}"] [data-game-container] ${board}`).waitFor({ timeout: 5000 });
  assert.equal(await page.locator("[data-room]").count(), 0);
}

async function checkCabinets(page) {
  const { overflow, ids, blocked } = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll("[data-cabinet]")];
    const covered = buttons.filter((button) => {
      const screen = button.querySelector("[data-attract]");
      if (screen?.dataset.attract !== button.dataset.cabinet) return true;
      const { left, top, right, bottom, width, height } = screen.getBoundingClientRect();
      if (!width || !height || left < 0 || top < 0 || right > innerWidth || bottom > innerHeight) return true;
      const hit = document.elementFromPoint(left + width / 2, top + height / 2);
      return !hit || !button.contains(hit);
    });
    return {
      overflow: document.documentElement.scrollWidth > innerWidth,
      ids: buttons.map((button) => button.dataset.cabinet),
      blocked: covered.map((button) => button.dataset.cabinet)
    };
  });
  assert.equal(overflow, false);
  assert.deepEqual(ids.sort(), [...GAMES].sort());
  assert.deepEqual(blocked, [], "each demo must be fully visible and accept a click or tap on its cabinet");
}

export async function runRoomE2E({ baseUrl, runWithErrorGuards }) {
  await runWithErrorGuards("Room: painted CRT edges win over neighbouring silhouettes", {
    viewport: { width: 600, height: 600 }
  }, async page => {
    await enter(page, baseUrl);
    const hits = [];
    for (const x of [143.009, 456.991]) {
      const y = 232.933;
      const hit = await page.evaluate(([x, y]) =>
        document.elementFromPoint(x, y)?.closest("[data-cabinet]")?.dataset.cabinet, [x, y]);
      await page.mouse.click(x, y);
      await page.locator('[data-room][data-near]:not([data-near=""])').waitFor({ timeout: 8000 });
      hits.push([hit, await page.locator(ROOM).getAttribute("data-near")]);
    }
    assert.deepEqual(hits, [["tetris", "tetris"], ["chess", "chess"]]);
  });

  await runWithErrorGuards("Room: lower CRT clicks reach the visible machine across aspect ratios", DESKTOP, async page => {
    await enter(page, baseUrl);
    for (const [width, height] of [[500, 500], [600, 600], [768, 768], [1280, 800], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      for (const game of ["tetris", "chess"]) {
        const point = await cabinet(page, game).evaluate(button => {
          const rect = button.querySelector("canvas").getBoundingClientRect();
          const x = innerWidth === 600 ? (button.dataset.cabinet === "tetris" ? 160.60 : 439.40) : rect.left + rect.width / 2;
          const y = innerWidth === 600 ? 229.33 : rect.top + rect.height * 0.82;
          return { x, y, hit: document.elementFromPoint(x, y)?.closest("[data-cabinet]")?.dataset.cabinet };
        });
        assert.equal(point.hit, game, width + "×" + height + " " + game);
        await page.mouse.click(point.x, point.y);
        await atCabinet(page, game);
      }
    }
    await cabinet(page, "chess").focus();
    await page.keyboard.press("Enter");
    await playing(page, "chess");
  });

  await runWithErrorGuards("Room: walk to a cabinet, play, and return via browser history", DESKTOP, async (page) => {
    await enter(page, baseUrl);
    const spawn = await position(page);
    await page.keyboard.press("e");
    await page.keyboard.press("Enter");
    assert.deepEqual(await position(page), spawn, "no game opens from the entrance");

    await page.keyboard.down("w");
    await atCabinet(page, "alien-shooter");
    await page.keyboard.up("w");
    const reached = await position(page);
    assert.ok(reached[1] < spawn[1], "W walks forward");
    await page.keyboard.press("e");
    await playing(page, "alien-shooter");
    await page.goBack();
    await atCabinet(page, "alien-shooter");
    assert.deepEqual(await position(page), reached);
    await page.keyboard.press("Enter");
    await playing(page, "alien-shooter");
  });

  await runWithErrorGuards("Room: approach and play all eight machines with the mouse", DESKTOP, async (page) => {
    await enter(page, baseUrl);
    await checkCabinets(page);
    for (const game of GAMES) {
      const from = await position(page);
      await cabinet(page, game).click();
      await atCabinet(page, game);
      assert.notDeepEqual(await position(page), from, `the avatar must move to ${game}`);
      await cabinet(page, game).click();
      await playing(page, game);
      await page.locator('[data-action="back-hub"]').click();
      await atCabinet(page, game);
    }
  });

  await runWithErrorGuards("Room: changing destination immediately disarms the previous cabinet", {
    ...DESKTOP, reducedMotion: "reduce"
  }, async (page) => {
    await enter(page, baseUrl);
    await cabinet(page, "tetris").click();
    await atCabinet(page, "tetris");
    // Dispatch both inputs in one task so a render frame cannot hide the race.
    const state = await cabinet(page, "chess").evaluate((button) => {
      button.click();
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "e", bubbles: true }));
      return { path: location.pathname, near: document.querySelector("[data-room]")?.dataset.near };
    });
    assert.deepEqual(state, { path: "/", near: "" }, "E must not launch the previous game");
    await atCabinet(page, "chess");
    await page.keyboard.press("e");
    await playing(page, "chess");
  });

  await runWithErrorGuards("Room: holding Enter cannot confirm a cabinet or chase successive sparks", DESKTOP, async (page) => {
    await enter(page, baseUrl);
    await cabinet(page, "chess").focus();
    await page.keyboard.down("Enter");
    await atCabinet(page, "chess");
    // A second down without keyup is a real native key repeat in Playwright.
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    assert.equal(new URL(page.url()).pathname, "/", "arriving still needs a fresh confirmation");

    await page.locator('[data-action="rush"]').click();
    await page.locator("[data-spark]").focus();
    await page.keyboard.down("Enter");
    await page.waitForFunction(() => document.querySelector("[data-rush-score]").textContent === "1");
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    await page.waitForTimeout(900);
    assert.equal(await page.locator("[data-rush-score]").textContent(), "1", "one pickup per activation");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector("[data-rush-score]").textContent === "2");
  });

  await runWithErrorGuards("Room: Settings and losing focus release held movement keys", DESKTOP, async (page) => {
    await enter(page, baseUrl);
    const [x] = await position(page);
    await page.keyboard.down("Shift");
    await page.keyboard.down("ArrowRight");
    await page.waitForFunction((x) => Number(document.querySelector("[data-room]").dataset.x) > x + 0.25, x);
    await page.locator('[data-action="open-settings"]').click();
    await page.keyboard.up("ArrowRight");
    await page.keyboard.up("Shift");
    const paused = await position(page);
    await page.keyboard.down("w");
    await page.waitForTimeout(200);
    await page.keyboard.up("w");
    await page.keyboard.press("e");
    assert.deepEqual(await position(page), paused);
    await page.keyboard.press("Escape");
    await page.locator("dialog.settings-dialog").waitFor({ state: "hidden" });

    await page.keyboard.down("a");
    await page.waitForFunction((x) => Number(document.querySelector("[data-room]").dataset.x) < x - 0.25, paused[0]);
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    const blurred = await position(page);
    await page.waitForTimeout(200);
    assert.deepEqual(await position(page), blurred, "no drifting after focus leaves the page");
    await page.keyboard.up("a");
  });

  await runWithErrorGuards("Room: collect sparks by touch and cancel the run without saving", {
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true
  }, async (page) => {
    await enter(page, baseUrl);
    await page.locator('[data-action="rush"]').tap();
    const active = page.locator("[data-room].is-rushing");
    await active.waitFor();
    for (const score of [1, 2]) {
      const before = await position(page);
      await page.locator("[data-spark]").tap();
      await page.waitForFunction((n) => Number(document.querySelector("[data-rush-score]").textContent) === n,
        score, { timeout: 4500 });
      assert.notDeepEqual(await position(page), before);
    }
    await page.keyboard.press("Escape");
    await active.waitFor({ state: "hidden" });
    assert.equal(await page.locator("[data-spark]").isVisible(), false);
    assert.equal(await page.evaluate(() => localStorage.getItem("arcade-trio:spark-rush:v1")), null);
    await cabinet(page, "tetris").tap();
    await atCabinet(page, "tetris");
  });

  await runWithErrorGuards("Room: keyboard navigation and reduced motion", {
    ...DESKTOP, reducedMotion: "reduce"
  }, async (page) => {
    await enter(page, baseUrl);
    assert.equal(await page.locator("html.no-motion").count(), 1);
    const target = cabinet(page, "chess");
    assert.equal(await page.getByRole("button", { name: /chess/i }).count(), 1);
    await target.focus();
    await page.keyboard.press("Enter");
    await atCabinet(page, "chess");
    await page.locator('[data-action="games"]').press("Enter");
    await page.locator('[data-action="room"]').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.dataset.action), "room");
    await page.keyboard.press("Enter");
    await atCabinet(page, "chess");
    assert.equal(await page.evaluate(() => document.activeElement.dataset.action), "games");
    await page.locator('[data-action="tokens"]').press("Enter");
    assert.equal(await page.evaluate(() => document.activeElement.id), "token-title");
    await page.locator('[data-action="room"]').click();
    await atCabinet(page, "chess");
    assert.equal(await page.evaluate(() => window.scrollY), 0);
    await page.locator(PLAY).press("Enter");
    await playing(page, "chess");
  });

  await runWithErrorGuards("Room: touch-drag on the floor, cancel and rotate the phone", {
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true
  }, async (page) => {
    await enter(page, baseUrl);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    await touch("touchStart", [{ x: 150, y: 585 }]);
    await page.waitForFunction(() => Number(document.querySelector("[data-room]").dataset.x) < -0.15);
    await touch("touchMove", [{ x: 240, y: 585 }]);
    await page.waitForFunction(() => Number(document.querySelector("[data-room]").dataset.x) > 0.15);
    await touch("touchCancel", []);
    const stopped = await position(page);
    await page.waitForTimeout(350);
    assert.deepEqual(await position(page), stopped, "canceled touches must clear the target");
    await page.setViewportSize({ width: 844, height: 390 });
    await cabinet(page, "glide-hockey").tap();
    await atCabinet(page, "glide-hockey");
  });

  await runWithErrorGuards("Room: Spark Rush pauses on blur and in Settings, then saves the completed score", {
    ...DESKTOP, reducedMotion: "reduce"
  }, async (page) => {
    await enter(page, baseUrl);
    await page.locator('[data-action="rush"]').click();
    await page.locator("[data-spark]").click();
    await page.locator('[data-rush-score]').filter({ hasText: /^1$/ }).waitFor({ timeout: 4500 });
    const timer = page.locator("[data-rush-clock]");
    async function checkPaused() {
      const frozen = await timer.textContent();
      await page.waitForTimeout(1200);
      assert.equal(await timer.textContent(), frozen);
    }
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await checkPaused();
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.locator('[data-action="open-settings"]').click();
    await checkPaused();
    await page.keyboard.press("Escape");
    const result = page.locator(".room-result");
    await result.waitFor({ timeout: 24000 });
    assert.match(await result.textContent(), /Best 1$/);
    assert.equal(await page.locator("[data-spark]").isVisible(), false);
    await page.reload();
    assert.match(await page.locator('[data-action="rush"]').getAttribute("title"), /Best 1$/);
  });

  for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
    await runWithErrorGuards(`Room: touch controls at ${viewport.width}×${viewport.height}`, {
      viewport, hasTouch: true, isMobile: true
    }, async (page) => {
      await enter(page, baseUrl);
      await checkCabinets(page);
      const game = viewport.width < viewport.height ? "signwright" : "quarter-turn";
      await cabinet(page, game).tap();
      await atCabinet(page, game);
      await page.locator(PLAY).tap();
      await playing(page, game);
      await page.locator('[data-action="back-hub"]').tap();
      await atCabinet(page, game);
    });
  }
}
