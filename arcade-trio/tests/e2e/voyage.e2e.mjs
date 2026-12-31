import assert from "node:assert/strict";

const DESKTOP = { viewport: { width: 1280, height: 800 } };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const FERRY = "dialog.ferry[open]";
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem("arcade-trio:last-ferry:v1")));
const freePlay = page => page.evaluate(() =>
  ["stats", "tokens", "chess"].map(key => localStorage.getItem(`arcade-trio:${key}:v1`))
);

async function choose(page, id, stop, pace, gesture = "click") {
  const dialog = page.locator(FERRY);
  await dialog.locator(`[data-route="${id}"]`)[gesture]();
  await dialog.locator(`[data-stop="${stop}"]`)[gesture]();
  await depart(page, id, stop, pace, gesture);
}

async function depart(page, id, stop, pace, gesture) {
  const dialog = page.locator(FERRY);
  await dialog.locator(`[data-pace="${pace}"]`)[gesture]();
  await dialog.locator("[data-depart]")[gesture]();
  await dialog.waitFor({ state: "hidden" });
  const game = page.locator(`[data-voyage="${id}/${stop}"]`);
  await game.locator(".ferry-progress").waitFor();
  await game.locator('[data-game-container] :is([data-testid="tetris-canvas"], [data-testid="alien-canvas"], [data-testid="chess-board"], .stage-canvas)').waitFor();
}

async function result(page, status) {
  await page.locator(`${FERRY} [data-result="${status}"]`).waitFor({ timeout: 5000 });
}

export async function runVoyageE2E({ baseUrl, runWithErrorGuards }) {
  for (const [width, height] of [[320, 568], [667, 375], [390, 844]]) {
    await runWithErrorGuards(`Last Ferry: keyboard focus stays visible at ${width}×${height}`, {
      viewport: { width, height }
    }, async page => {
      const visibleFocus = async () => {
        const info = await page.evaluate(() => {
          const dialog = document.querySelector("dialog.ferry[open]");
          const active = document.activeElement;
          const box = active.getBoundingClientRect();
          const bounds = dialog.getBoundingClientRect();
          return {
            label: active.textContent,
            visible: dialog.contains(active) && box.height > 0 && box.top >= bounds.top - 1 &&
              box.bottom <= bounds.bottom + 1 && box.left >= bounds.left - 1 && box.right <= bounds.right + 1
          };
        });
        assert.ok(info.visible, "offscreen focus on " + info.label);
      };
      await page.goto(baseUrl);
      await page.locator("[data-story]").press("Enter");
      await visibleFocus();
      const status = await page.locator(".ferry [role=status]").elementHandle();
      for (const selector of ['[data-route=tetris]', '[data-stop="0"]', '[data-pace="0"]', '[data-depart]']) {
        for (let i = 0; i < 20 && !(await page.locator(selector + ":focus").count()); i++) {
          await page.keyboard.press("Tab");
          await visibleFocus();
        }
        assert.equal(await page.locator(selector + ":focus").count(), 1);
        if (selector === "[data-depart]") break;
        await page.keyboard.press("Enter");
        await visibleFocus();
      }
      assert.match(await status.textContent(), /Manual drop/);
      assert.ok(await status.evaluate(node => node.isConnected));
      await page.keyboard.press("Enter");
      await page.locator('[data-testid="tetris-canvas"]').waitFor();
      await page.keyboard.press("Space");
      await result(page, "won");
      await visibleFocus();
      await page.keyboard.press("Enter");
      await visibleFocus();
      assert.equal(await page.locator('[data-stop="1"][aria-pressed=true]').count(), 1);
    });
  }

  await runWithErrorGuards("Last Ferry: two live tabs keep the best stamps and refresh the map", DESKTOP, async (a, context) => {
    const b = await context.newPage();
    await Promise.all([a.goto(baseUrl), b.goto(baseUrl)]);
    await a.locator("[data-story]").click();
    await choose(a, "tetris", 0, 2);
    await a.keyboard.press("Space");
    await result(a, "won");
    await b.locator('[data-cabinet="tetris"][data-stamps="2--"]').waitFor();
    await b.locator("[data-story]").click();
    await b.locator('[data-stop="1"][aria-pressed=true]').waitFor();
    await choose(b, "tetris", 0, 0);
    assert.deepEqual((await saved(b)).marks, { "tetris/0": 2 });
    await b.keyboard.press("Space");
    await result(b, "won");
    assert.equal((await saved(a)).marks["tetris/0"], 2);
    await a.locator("[data-map]").click();
    await b.locator("[data-next]").click();
    await depart(b, "tetris", 1, 0, "click");
    for (const key of ["ArrowLeft", "ArrowLeft", "Space", "ArrowRight", "ArrowRight", "Space"]) {
      await b.keyboard.press(key);
    }
    await result(b, "won");
    await a.locator('[data-route=tetris] span', { hasText: '2/3' }).waitFor();
    await a.locator("[data-route=tetris]").click();
    await a.locator('[data-stop="2"][aria-pressed=true]').waitFor();
    await a.locator('[data-pace="1"]').click();
    await b.reload();
    assert.deepEqual((await saved(b)).marks, { "tetris/0": 2, "tetris/1": 0 });
  });

  await runWithErrorGuards("Last Ferry: keyboard map and three dock stops keep free-play records intact", DESKTOP, async page => {
    await page.goto(baseUrl);
    const records = await freePlay(page);
    await page.locator("[data-story]").press("Enter");
    const dialog = page.locator(FERRY);
    await dialog.waitFor();
    assert.equal(await dialog.locator("[data-route]").count(), 7);
    await page.keyboard.press("1");
    assert.ok(await dialog.isVisible(), "arcade shortcuts must stay outside the story dialog");
    assert.ok(await page.locator("[data-room]").isVisible());
    await choose(page, "tetris", 0, 1);
    await page.keyboard.press("Space");
    await result(page, "won");
    assert.deepEqual((await saved(page)).marks, { "tetris/0": 1 });

    await dialog.locator("[data-next]").click();
    await depart(page, "tetris", 1, 0, "click");
    for (const key of ["ArrowLeft", "ArrowLeft", "Space", "ArrowRight", "ArrowRight", "Space"]) {
      await page.keyboard.press(key);
    }
    await result(page, "won");
    await dialog.locator("[data-next]").click();
    await depart(page, "tetris", 2, 2, "click");
    for (const key of ["Space", "ArrowUp", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight", "Space"]) {
      await page.keyboard.press(key);
    }
    await result(page, "won");
    const marks = { "tetris/0": 1, "tetris/1": 0, "tetris/2": 2 };
    await dialog.locator(".ferry-radio").waitFor();
    assert.deepEqual((await saved(page)).marks, marks);
    assert.deepEqual(await freePlay(page), records, "mission line clears cannot award a free-play token or high score");
    await dialog.locator("[data-map]").click();
    await dialog.locator('[data-route="tetris"]').waitFor();
    await page.reload();
    assert.deepEqual((await saved(page)).marks, marks, "route stamps must survive reload");
    await page.locator('[data-action="back-hub"]').click();
    await page.locator('[data-cabinet="tetris"][data-stamps="102"]').waitFor();
    await page.locator('[data-cabinet="chess"]').click();
    await page.locator('[data-room][data-near="chess"]').waitFor();
    await page.locator("[data-story]").click();
    await dialog.locator('[data-route="chess"][aria-pressed="true"]').waitFor();
  });

  await runWithErrorGuards("Last Ferry: a wrong answer, retry and checkmate preserve a local chess game on touch", PHONE, async page => {
    const move = async (from, to) => {
      await page.locator(`[data-square="${from}"]`).tap();
      await page.locator(`[data-square="${to}"]`).tap();
    };
    await page.goto(`${baseUrl}/play/chess`);
    await page.locator('[data-mode="local"]').tap();
    await move("e2", "e4");
    await page.locator("[data-ply]").waitFor();
    const records = await freePlay(page);
    assert.ok(records[2], "the local game must have a real autosave");

    await page.locator("[data-story]").tap();
    assert.ok(await page.locator(FERRY).evaluate(el => el.scrollWidth <= el.clientWidth), "the map fits the phone");
    await choose(page, "chess", 0, 2, "tap");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the mission fits the phone");
    await move("g1", "g2");
    await result(page, "lost");
    assert.deepEqual((await saved(page)).marks, {});
    await page.locator(`${FERRY} [data-retry]`).tap();
    await move("g1", "g7");
    await result(page, "won");
    assert.deepEqual((await saved(page)).marks, { "chess/0": 2 });
    assert.deepEqual(await freePlay(page), records);
    await page.locator(`${FERRY} [data-free]`).tap();
    await page.locator('[data-square="e4"] [data-piece="wP"]').waitFor();
    assert.deepEqual(await page.locator("[data-ply]").allTextContents(), ["e4"]);
    assert.equal(await page.locator("[data-voyage]").count(), 0);
  });

  await runWithErrorGuards("Last Ferry: travel between routes, solve the sign puzzle and return to the room", DESKTOP, async page => {
    await page.goto(baseUrl);
    for (const id of ["alien-shooter", "tidewall", "glide-hockey", "quarter-turn", "signwright"]) {
      await page.locator("[data-story]").click();
      await choose(page, id, 0, 0);
      assert.equal(await page.locator("[data-game-container]").count(), 1);
      assert.deepEqual((await saved(page)).marks, {});
    }
    // Push BLOCKS down, then cross the wall on the top row.
    const solution = ["Down", "Up", "Up", "Up", "Right", "Right", "Right", "Right", "Right"];
    for (const [step, direction] of solution.entries()) {
      await page.keyboard.press("Arrow" + direction);
      await page.waitForFunction(n => Number(document.querySelector('[data-testid="signwright-moves"]').textContent) === n,
        step + 1, { timeout: 2000 });
    }
    await result(page, "won");
    assert.deepEqual((await saved(page)).marks, { "signwright/0": 0 });
    await page.locator(`${FERRY} [data-free]`).click();
    await page.locator('[data-action="back-hub"]').click();
    await page.locator("[data-room][data-ready]").waitFor();
    assert.equal(await page.locator(".ferry-progress").count(), 0);
  });

  await runWithErrorGuards("Last Ferry: the final stamp brings the ferry home and Escape returns to the arcade", DESKTOP, async page => {
    // Resume a player with twenty stamps. The final stamp still requires actual play.
    await page.addInitScript(() => {
      const marks = {};
      for (const cabinet of ["tetris", "alien-shooter", "chess", "tidewall", "glide-hockey", "signwright", "quarter-turn"]) {
        for (let stop = 0; stop < 3; stop++) marks[`${cabinet}/${stop}`] = 1;
      }
      delete marks["tetris/0"];
      localStorage.setItem("arcade-trio:last-ferry:v1", JSON.stringify({ marks, pace: 0 }));
    });
    await page.goto(baseUrl);
    await page.locator("[data-story]").click();
    const dialog = page.locator(FERRY);
    assert.match(await dialog.textContent(), /20 of 21 stamps/i);
    await depart(page, "tetris", 0, 0, "click");
    await page.keyboard.press("Space");
    await result(page, "won");
    assert.equal(Object.keys((await saved(page)).marks).length, 21);
    assert.match(await dialog.locator("h3").textContent(), /home at last/i);
    assert.equal(await dialog.locator("[data-next]").count(), 0);
    await page.keyboard.press("Escape");
    await page.locator("[data-room][data-ready]").waitFor();
    assert.equal(await dialog.count(), 0);
  });
}
