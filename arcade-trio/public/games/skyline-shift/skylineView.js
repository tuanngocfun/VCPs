import { createStage } from "../../js/stage.js";
import { SIZE, SkylineEngine } from "./skylineEngine.js";
import { createSkylineArt } from "./skylineArt.js";

export function mount(container, { storage, tokens, sound, settings }) {
  let game = new SkylineEngine();
  let best = storage.getStats().skyline;
  const draw = createSkylineArt();
  const stage = createStage(container, {
    id: "skyline", label: "Skyline Shift. Drop when the arrow points to the lit rooftop strip.",
    world: () => SIZE,
    keys: { Space: "drop", ArrowDown: "drop", KeyB: "brake" },
    actions: { drop, brake, restart },
    onPause: syncControls,
    isLive: () => game.phase !== "over",
    legend: [["Drop", "Space", "↓"], ["Brake", "B"], ["Pause", "P"], ["Restart", "R"]],
    panel: `
      <div class="skyline-heading"><span data-role="district"></span><span data-role="lives"></span></div>
      <dl class="stage-stats">
        <div class="is-main"><dt>Floors</dt><dd data-role="height">0</dd></div>
        <div class="is-main"><dt>Score</dt><dd data-role="score">0</dd></div>
        <div><dt>Best height</dt><dd data-role="record">0</dd></div>
        <div><dt>High score</dt><dd data-role="best">0</dd></div>
      </dl>
      <div class="stage-buttons">
        <button class="key-btn is-primary" data-action="drop">Drop</button>
        <button class="key-btn" data-action="brake">Brake <span data-role="brakes"></span></button>
        <button class="key-btn" data-action="pause">Pause</button>
        <button class="key-btn" data-action="restart">Restart</button>
      </div>
      <p class="skyline-tip">Land the arrow on the mint strip. Hit gold to chain bonuses and refill a brake. Each brake slows one load.</p>
      <p role="status" class="sr-only" data-role="report"></p>`
  });
  const brakeButton = stage.$('[data-action="brake"]');
  const dropButton = stage.$('[data-action="drop"]');

  const pauseButton = stage.$('.stage-panel [data-action="pause"]');

  function syncControls() {
    // Keep keyboard focus through a flight. The engine rejects repeat inputs.
    const busy = stage.paused || game.phase !== "aim";
    const noBrake = busy || !game.brakes || game.braking;
    if (brakeButton.ariaDisabled !== String(noBrake)) brakeButton.ariaDisabled = String(noBrake);
    if (dropButton.ariaDisabled !== String(busy)) dropButton.ariaDisabled = String(busy);
    const over = game.phase === "over";
    if (pauseButton.disabled !== over) pauseButton.disabled = over;
  }

  function drop() {
    if (!stage.paused && game.drop()) {
      syncControls();
      sound.play("drop");
    }
  }

  function brake() {
    if (game.brake()) {
      syncControls();
      sound.play("rotate");
    }
  }

  function restart(event) {
    game = new SkylineEngine();
    stage.hideResult();
    syncControls();
    if (event.detail === 0) dropButton.focus();
    stage.show("report", "New shift");
  }

  function report(event) {
    if (event.type === "miss") {
      sound.play("splash");
      stage.show("report", "Miss. Lives left " + game.lives);
      return;
    }
    sound.play(game.combo ? "powerup" : "lock");
    stage.show("report", (game.combo ? "Perfect. " : "") + game.height + " floors. Score " + game.score);
    if (game.height === 5) tokens.award("sky-port");
    if (game.height === 20) tokens.award("sky-pier");
    if (game.combo === 3) tokens.award("sky-chain");
    if (game.height > best.bestHeight || game.score > best.highScore) {
      best = storage.recordSkyline(game.score, game.height).skyline;
    }
  }

  const refreshBest = () => { best = storage.getStats().skyline; };
  stage.listen(window, "focus", refreshBest);
  stage.listen(window, "storage", refreshBest);
  stage.listen(stage.canvas, "pointerdown", event => {
    if (event.isPrimary && event.button === 0) drop();
  });
  stage.start((g, dt) => {
    const wasOver = game.phase === "over";
    const event = game.update(dt);
    if (event) report(event);
    const over = game.phase === "over";
    if (over && !wasOver) {
      sound.play("gameover");
      stage.showResult({
        title: "Shift complete", badge: game.district,
        rows: [["Floors", game.height], ["Score", game.score]],
        buttons: [["restart", "Build again"]]
      });
      stage.$('[data-role="result"] button').focus({ preventScroll: true });
    }
    stage.show("district", game.district);
    stage.show("lives", game.lives + (game.lives === 1 ? " life" : " lives"));
    stage.show("height", game.height);
    stage.show("score", game.score);
    stage.show("best", best.highScore);
    stage.show("record", best.bestHeight);
    stage.show("brakes", game.braking ? "on" : "×" + game.brakes);
    syncControls();
    draw(g, game, settings.get("reduceMotion"));
  });

  return { pause: () => stage.setPaused(true), unmount: () => stage.destroy() };
}
