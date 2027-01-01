import assert from "node:assert/strict";

// Two actual tabs release their writes at a common wall-clock deadline. No
// fake Storage, reload-time repairs or messages between the writers.
export async function runProgressE2E({ baseUrl, runWithErrorGuards }) {
  for (const blocked of [true, false]) {
    const label = blocked ? "simultaneous retries after quota failure" : "ordinary concurrent writes";
    await runWithErrorGuards("Progress: " + label, {}, async page => {
      const other = await page.context().newPage();
      const reader = await page.context().newPage();
      const tabs = [page, other];
      const url = baseUrl + "/api/health";
      await Promise.all([...tabs, reader].map(tab => tab.goto(url)));
      const count = blocked ? 100 : 1;
      const failures = [];
      for (let trial = 0; trial < 15; trial++) {
        await reader.evaluate(() => localStorage.clear());
        await Promise.all(tabs.map((tab, index) => tab.evaluate(async ({ index, blocked, count }) => {
          const { createStorage } = await import("/js/storage.js");
          const { createTokens } = await import("/js/tokens.js");
          const stats = createStorage(), tray = createTokens();
          const write = Storage.prototype.setItem;
          const record = () => {
            for (let i = 0; i < count; i++) stats.recordChess("win");
            stats.recordHockey(index === 0);
            stats.recordSkyline(index ? 1000 : 2000, index ? 20 : 10);
            tray.award(index ? "tetris-four" : "chess-win");
            tray.award(index ? "sky-port" : "sky-chain");
          };
          if (blocked) {
            Storage.prototype.setItem = () => { throw new DOMException("Full", "QuotaExceededError"); };
            try {
              record();
              if (stats.retry() || tray.retry()) throw new Error("failed saves reported success");
            } finally {
              Storage.prototype.setItem = write;
            }
          }
          window.commitProgress = () => {
            if (!blocked) record();
            for (let i = 0; i < 3; i++) {
              if (!stats.retry() || !tray.retry()) throw new Error("retry failed");
            }
          };
        }, { index, blocked, count })));

        const deadline = Date.now() + 60;
        await Promise.all(tabs.map(tab => tab.evaluate(at => {
          while (Date.now() < at) { /* align independent browser tasks */ }
          window.commitProgress();
        }, deadline)));
        await reader.reload();
        const result = await reader.evaluate(async () => {
          const { createStorage } = await import("/js/storage.js");
          const { createTokens, TOKENS } = await import("/js/tokens.js");
          const { chess, hockey, skyline } = createStorage().getStats();
          const tray = createTokens();
          const earned = TOKENS.filter(t => tray.has(t.id)).map(t => t.id).sort();
          return { wins: chess.wins, hockey, skyline, earned };
        });
        try {
          assert.deepEqual(result, {
            wins: 2 * count, hockey: { wins: 1, losses: 1 },
            skyline: { highScore: 2000, bestHeight: 20 },
            earned: ["chess-win", "sky-chain", "sky-port", "tetris-four"]
          });
        } catch {
          failures.push(result);
        }
      }
      assert.equal(failures.length, 0, label + " failed " + failures.length + "/15, first " + JSON.stringify(failures[0]));
    });
  }
}
