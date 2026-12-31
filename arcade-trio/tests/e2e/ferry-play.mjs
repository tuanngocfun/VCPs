import assert from "node:assert/strict";
import { spyOnEngine } from "./engine-spy.mjs";
import { TABLE } from "../../public/games/glide-hockey/hockeyEngine.js";
import { RAIL } from "../../public/games/glide-hockey/hockeyArt.js";
import { WORLD_WIDTH, WORLD_HEIGHT } from "../../public/games/alien-shooter/alienEngine.js";
import { solve as signs } from "../../public/games/signwright/signwrightEngine.js";
import { LEVELS as boards } from "../../public/games/signwright/signwrightLevels.js";
import { solve as towers } from "../../public/games/quarter-turn/quarterEngine.js";
import { LEVELS as roofs } from "../../public/games/quarter-turn/quarterLevels.js";
import { puzzleLevel, TACTICS } from "../../public/js/voyage.js";

const keys = { up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight", cw: "e", ccw: "q", ride: "Space" };
const docks = ["drop", "left left drop right right drop", "drop up right right right right drop"];

// Read positions from the live game. All steering goes through the browser's
// mouse and keyboard. Do not write engine state or change the simulation clock.
export async function observeActions(page) {
  await spyOnEngine(page, "/games/alien-shooter/alienEngine.js", "AlienEngine", ["update"]);
  await spyOnEngine(page, "/games/glide-hockey/hockeyEngine.js", "HockeyEngine", ["update"]);
}

async function steer(page, ship) {
  const canvas = page.locator(ship ? '[data-testid="alien-canvas"]' : ".stage-canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  const move = (x, y) => page.mouse.move(box.x + x * box.width, box.y + y * box.height);
  await page.waitForFunction(ship => ship ? window.__engine?.player : window.__engine?.puck, ship);
  if (ship) {
    await move(0.5, 0.88);
    await page.mouse.down();
  }
  try {
    // A rally can keep a comeback match in play for over three minutes.
    const deadline = Date.now() + (ship ? 120000 : 240000);
    while (Date.now() < deadline) {
      const target = await page.evaluate(ship => {
        if (document.querySelector(".ferry[open] [data-result]")) return null;
        const game = window.__engine;
        if (!ship) {
          const { puck, mallets } = game;
          return { x: puck.x, y: puck.y, guard: mallets[0].y };
        }
        const enemy = game.enemies.filter(e => e.y > -20 && e.y < game.player.y - 60)
          .sort((a, b) => b.y - a.y)[0];
        return { x: enemy?.x, nova: game.novaCharge >= 1 && game.enemyBullets.length >= 4 };
      }, ship);
      if (!target) return;
      if (ship) {
        if (target.nova) await page.keyboard.press("e");
        await move((target.x ?? WORLD_WIDTH / 2) / WORLD_WIDTH, (WORLD_HEIGHT - 55) / WORLD_HEIGHT);
      } else {
        const attack = target.y > TABLE.h * 0.55 && target.y < target.guard;
        const x = TABLE.w / 2 + (target.x - TABLE.w / 2) * (attack ? 1.08 : 0.4);
        const y = attack ? target.y : TABLE.h - 70;
        // The desktop table is rotated with our goal on the left.
        await move((TABLE.h - y + RAIL) / (TABLE.h + 2 * RAIL), (x + RAIL) / (TABLE.w + 2 * RAIL));
      }
    }
    assert.fail("Timed out playing " + (ship ? "Alien Shooter" : "Glide Hockey"));
  } finally {
    if (ship) await page.mouse.up();
  }
}

async function runTidewall(page, index) {
  const obstacles = [[32, "up"], [56, "down"], [102, "up"], [125, "up"], [169, "down"],
    [188, "up"], [205, "down"], [247, "up"]];
  await page.keyboard.press("Space");
  for (const [distance, action] of obstacles.slice(0, [2, 5, 8][index])) {
    await page.waitForFunction(metres => parseInt(document.querySelector('[data-testid=tidewall-distance]').textContent) >= metres,
      distance - 4, { timeout: 12000 });
    await page.keyboard.press(keys[action]);
  }
  await page.locator(".ferry[open] [data-result]").waitFor({ timeout: 12000 });
}

export async function playStage(page, stage) {
  const { id, index } = stage;
  if (id === "tetris") {
    for (const step of docks[index].split(" ")) await page.keyboard.press(step === "drop" ? "Space" : keys[step]);
  } else if (id === "chess") {
    for (const move of TACTICS[index][1].split(" ").filter((_, i) => i % 2 === 0)) {
      await page.locator(`[data-square="${move.slice(0, 2)}"].is-mine`).click();
      await page.locator(`[data-square="${move.slice(2)}"]`).click();
    }
  } else if (id === "alien-shooter" || id === "glide-hockey") {
    await steer(page, id === "alien-shooter");
  } else if (id === "tidewall") {
    await runTidewall(page, index);
  } else if (id === "signwright") {
    const path = signs(puzzleLevel(stage, boards), { limit: 80000 });
    for (const [i, step] of path.entries()) {
      await page.keyboard.press(keys[step]);
      await page.waitForFunction(n => Number(document.querySelector('[data-testid=signwright-moves]').textContent) === n,
        i + 1, { timeout: 3000 });
    }
  } else {
    // Bell lift's longer, entirely on-foot solution exercises the optional shortcut.
    const path = index === 1 ? "cw left left left up cw cw left down down up up right cw cw down right right right ccw down".split(" ")
      : towers(puzzleLevel(stage, roofs), { fewestTurns: true });
    for (const step of path) {
      await page.keyboard.press(keys[step]);
      // Less motion is enabled through Settings. Let the view consume one queued action.
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    }
    if (index === 1) assert.equal(await page.locator("[data-testid=quarter-turns]").textContent(), "6");
  }
}
